"""Offline real-bundle regression for editor/IPC payloads/SRT and LRC gaps.
Run after npm run build:
  python qa/subtitle_timing.py /path/to/evidence --chromium /path/to/chromium
Uses only fictional subtitle data. The fake desktop bridge never loads media;
browser export tests exercise the preview mock, not a native file dialog.
"""
import argparse, functools, http.server, json, pathlib, shutil, threading
from urllib.parse import urlsplit
from tool_actions import choose_tool, timing
from playwright.sync_api import sync_playwright, expect

ROOT = pathlib.Path(__file__).resolve().parents[1]
KEY = "floatlyric-mock-v2"
ID = "timing-fixture"
SRT = [(1000, 3000), (4000, 7000), (8003, 8115)]
LRC = [(1000, 4000), (4000, 8000), (8000, 12000)]
def seed(source):
    intervals = SRT if source == "import:srt" else LRC
    lines = [dict(t=t, end=e, text=f"Diagnostic cue {i+1}", translation=f"测试字幕 {i+1}") for i, (t,e) in enumerate(intervals)]
    doc = dict(version=1, hash=ID, title="Cue timing fixture", artist="Synthetic studio", source=source,
               sourceLang="en", targetLang="zh", translator="", offsetMs=0, lines=lines)
    song = dict(id=ID, path="", fileName="fixture.wav", title=doc["title"], artist=doc["artist"],
                album="", durationMs=30000, addedAt=0, hasSubtitle=True, lineCount=len(lines),
                hasTranslation=True, source=source)
    return dict(songs=[song], subs={ID:doc}, settings={"motion":"off"}, keys={})

class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("out",type=pathlib.Path);ap.add_argument("--chromium",default=shutil.which("chromium"));args=ap.parse_args()
    out=args.out;out.mkdir(parents=True,exist_ok=True)
    server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Handler,directory=str(ROOT/"dist")))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    origin=f"http://127.0.0.1:{server.server_port}";result={};errors=[];external=[]
    def yes(name,value=True):
        assert value,name
        result[name]=True
    bridge=(ROOT/"qa/bridge-fixture.js").read_text()
    # Make the overlay frontend consume real main-window payloads in the fake
    # IPC instead of using the static browser overlay preview.
    overlay_bridge=bridge+"""
        const ipc=window.__TAURI_INTERNALS__;
        ipc.metadata.currentWindow.label='overlay';
        ipc.metadata.currentWebview.label='overlay';
        let n=500;const callbacks=new Map(), listeners=new Map();
        ipc.transformCallback=(cb)=>{callbacks.set(++n,cb);return n;};
        const originalInvoke=ipc.invoke.bind(ipc);
        ipc.invoke=async(cmd,args)=>{
          if(cmd==='plugin:event|listen'){listeners.set(args.event,args.handler);return args.handler;}
          if(cmd==='overlay_fit_height')return;
          return originalInvoke(cmd,args);
        };
        window.qaHasListener=event=>listeners.has(event);
        window.qaDeliver=(event,payload)=>callbacks.get(listeners.get(event))({event,payload});
    """
    with sync_playwright() as w:
        browser=w.chromium.launch(executable_path=args.chromium,headless=True,args=["--disable-dev-shm-usage","--mute-audio"])
        def page_for(source, fake=True, overlay=False):
            ctx=browser.new_context(viewport=dict(width=1080,height=720),locale="zh-CN",reduced_motion="reduce",accept_downloads=True)
            state=json.dumps(json.dumps(seed(source),ensure_ascii=False))
            js="if(!sessionStorage.qaSeeded){localStorage.setItem("+json.dumps(KEY)+","+state+");sessionStorage.qaSeeded='1';}"
            if fake:js+=overlay_bridge if overlay else bridge
            ctx.add_init_script(js)
            def route(r):
                if urlsplit(r.request.url).netloc==urlsplit(origin).netloc or r.request.url.startswith(("data:","blob:")):r.continue_()
                else:external.append(r.request.url);r.abort()
            ctx.route("**/*",route)
            pg=ctx.new_page();pg.set_default_timeout(4000);pg.on("pageerror",lambda e:errors.append(str(e)))
            pg.goto(origin,wait_until="networkidle")
            return ctx,pg
        def seek(pg,ms):
            pg.locator(".folio-range").evaluate("""(el,ms)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,String(ms));el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}""",ms)
        def active(pg,ms,index):
            seek(pg,ms)
            if index==-1: expect(pg.locator(".is-current")).to_have_count(0)
            else: expect(pg.locator(".is-current")).to_have_attribute("data-idx",str(index))
            pg.wait_for_function("index=>window.qaOverlayLines.at(-1)?.index===index",arg=index)
            payload=pg.evaluate("window.qaOverlayLines.at(-1)")
            assert payload["hasLine"]==(index>=0),payload
            if index==-1: assert payload["text"]==payload["translation"]=="",payload
            return payload
        def btn(pg,label):return pg.get_by_role("button",name=label,exact=True)
        def data(pg):return pg.evaluate("([k,id])=>JSON.parse(localStorage.getItem(k)).subs[id]",[KEY,ID])
        def intervals(pg):return [(l["t"],l["end"]) for l in data(pg)["lines"]]
        def edit(pg):choose_tool(pg,"编辑字幕");expect(pg.get_by_role("dialog",name="编辑字幕")).to_be_visible()
        def save(pg):pg.get_by_title("保存修改").click();expect(pg.get_by_role("dialog",name="编辑字幕")).to_have_count(0)
        ctx,pg=page_for("import:srt")
        expect(pg.locator(".folio-line")).to_have_count(3)
        yes("SRT before first cue has no active lyric",not active(pg,0,-1)["hasLine"])
        cue=active(pg,1000,0);yes("SRT exact start activates cue",cue["text"]=="Diagnostic cue 1")
        gap=active(pg,3000,-1);yes("SRT exact end clears page and overlay payload",not gap["hasLine"])
        yes("SRT next start and tail gap",active(pg,4000,1)["text"]=="Diagnostic cue 2" and not active(pg,7000,-1)["hasLine"])
        pg.screenshot(path=str(out/"srt-gap.png"))
        # The same page payload is consumed by the actual Overlay React view.
        octx,ov=page_for("import:srt",overlay=True)
        ov.wait_for_function("window.qaHasListener('subtitle:line')")
        ov.evaluate("p=>window.qaDeliver('subtitle:line',p)",cue)
        expect(ov.locator(".ov-orig")).to_have_text(cue["text"]);expect(ov.locator(".ov-tr")).to_have_text(cue["translation"])
        ov.evaluate("p=>window.qaDeliver('subtitle:line',p)",gap)
        expect(ov.locator(".ov-orig")).to_have_count(0);expect(ov.locator(".ov-tr")).to_have_count(0)
        yes("actual overlay renderer clears stale captions for paused SRT gap")
        # A DOM play event is synthetic; the audio element is never given a src.
        pg.locator("audio").evaluate("el=>el.dispatchEvent(new Event('play'))")
        pg.wait_for_function("window.qaOverlayLines.at(-1)?.playing===true")
        playing_gap=pg.evaluate("window.qaOverlayLines.at(-1)")
        assert not playing_gap["hasLine"]
        ov.evaluate("p=>window.qaDeliver('subtitle:line',p)",playing_gap)
        expect(ov.locator(".ov-empty")).to_have_text("♪")
        yes("actual overlay renderer shows neutral marker while playing in gap")
        pg.locator("audio").evaluate("el=>el.dispatchEvent(new Event('pause'))")
        pg.wait_for_function("window.qaOverlayLines.at(-1)?.playing===false")
        octx.close()
        timing(pg);btn(pg,"歌词延后 0.2 秒").click();pg.wait_for_function("([k,id])=>JSON.parse(localStorage.getItem(k)).subs[id].offsetMs===200",arg=[KEY,ID])
        yes("offset-only write preserves original interval data",intervals(pg)==SRT)
        yes("positive offset shifts start and end together",not active(pg,1000,-1)["hasLine"] and active(pg,1200,0)["hasLine"] and not active(pg,3200,-1)["hasLine"])
        edit(pg)
        expect(pg.get_by_role("textbox",name="时间戳").nth(2)).to_have_value("00:08.003")
        pg.get_by_role("textbox",name="原文").first.fill("Edited diagnostic cue")
        pg.get_by_role("textbox",name="译文").nth(1).fill("已编辑测试翻译")
        save(pg)
        yes("editor preserves precise starts/ends and offset during non-time edit",intervals(pg)==SRT and data(pg)["offsetMs"]==200 and data(pg)["lines"][1]["translation"]=="已编辑测试翻译")
        pg.reload(wait_until="networkidle");expect(pg.locator(".folio-line")).to_have_count(3)
        yes("stored edit reopens intact",intervals(pg)==SRT and data(pg)["lines"][0]["text"]=="Edited diagnostic cue")
        expect(timing(pg)).to_have_text("+0.2s")
        yes("after reopen SRT gap still respected",not active(pg,3200,-1)["hasLine"])
        timing(pg);btn(pg,"歌词偏移归零").click();timing(pg);btn(pg,"歌词提前 0.2 秒").click()
        pg.wait_for_function("([k,id])=>JSON.parse(localStorage.getItem(k)).subs[id].offsetMs===-200",arg=[KEY,ID])
        yes("negative offset shifts start/end together in paused UI",active(pg,800,0)["hasLine"] and not active(pg,2800,-1)["hasLine"] and intervals(pg)==SRT)
        timing(pg);btn(pg,"歌词偏移归零").click();timing(pg);btn(pg,"歌词延后 0.2 秒").click()
        pg.wait_for_function("([k,id])=>JSON.parse(localStorage.getItem(k)).subs[id].offsetMs===200",arg=[KEY,ID])
        # Re-timing and structural actions use actual editor UI.
        edit(pg);pg.get_by_role("textbox",name="时间戳").first.fill("00:02.50");save(pg)
        yes("move explicit start and clamp overlap with unchanged next cue",intervals(pg)==[(2500,4000),(4000,7000),(8003,8115)])
        edit(pg);pg.get_by_role("textbox",name="时间戳").first.fill("00:04.00");pg.get_by_title("保存修改").click()
        expect(pg.get_by_text("同步字幕起点不能重复",exact=False)).to_be_visible()
        yes("duplicate retime rejected without modifying persisted data",intervals(pg)==[(2500,4000),(4000,7000),(8003,8115)])
        pg.get_by_role("textbox",name="时间戳").first.fill("00:01.00");save(pg)
        yes("moving quiescent cue retains its currently valid duration",intervals(pg)==[(1000,2500),(4000,7000),(8003,8115)])
        edit(pg);btn(pg,"添加一行").click()
        pg.get_by_role("textbox",name="时间戳").last.fill("00:03.00");pg.get_by_role("textbox",name="原文").last.fill("Inserted diagnostic cue");save(pg)
        yes("inserted cue derives its own end and preserves neighbors",intervals(pg)==[(1000,2500),(3000,4000),(4000,7000),(8003,8115)])
        edit(pg);pg.get_by_role("button",name="删除这一行").nth(1).click();save(pg)
        yes("remove cue does not extend neighboring explicit interval",intervals(pg)==[(1000,2500),(4000,7000),(8003,8115)]);ctx.close()

        ctx,pg=page_for("import:srt",fake=False)
        expect(pg.locator(".folio-line")).to_have_count(3)
        timing(pg);btn(pg,"歌词延后 0.2 秒").click()
        edit(pg);pg.get_by_role("textbox",name="译文").first.fill("导出测试");save(pg)
        choose_tool(pg,"导出字幕")
        with pg.expect_download() as ev:pg.get_by_role("menuitem",name="导出 SRT",exact=False).click()
        exported=pathlib.Path(ev.value.path()).read_text(encoding="utf-8")
        yes("preview SRT export retains gaps, exact milliseconds, short cue and offset",all(s in exported for s in ["00:00:01,200 --> 00:00:03,200","00:00:04,200 --> 00:00:07,200","00:00:08,203 --> 00:00:08,315","导出测试"]))
        (out/"synthetic-export.srt").write_text(exported,encoding="utf-8");ctx.close()
        for source in ["import:lrc","lrclib","asr:synthetic"]:
            ctx,pg=page_for(source)
            expect(pg.locator(".is-current")).to_have_attribute("data-idx","0")
            pg.wait_for_function("window.qaOverlayLines.at(-1)?.index===-1")
            yes(source+" pre-first visual preview remains unchanged")
            yes(source+" after last end keeps last line active",active(pg,15000,2)["text"]=="Diagnostic cue 3")
            if source=="import:lrc":
                edit(pg);pg.get_by_role("button",name="删除这一行").nth(1).click();save(pg)
                yes("LRC structural edit retains inferred continuous bounds",intervals(pg)==[(1000,8000),(8000,12000)])
                pg.reload(wait_until="networkidle");expect(pg.locator(".folio-line")).to_have_count(2)
                yes("LRC structural edit reopens correctly",intervals(pg)==[(1000,8000),(8000,12000)])
            ctx.close()
        browser.close()
    server.shutdown()
    yes("no nonlocal browser requests",not external)
    yes("no uncaught browser errors",not errors)
    (out/"timing-checks.json").write_text(json.dumps(result,ensure_ascii=False,indent=2))
    print(json.dumps(result,ensure_ascii=False,indent=2))
if __name__=="__main__":main()
