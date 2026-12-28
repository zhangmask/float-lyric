"""Test actual multi-track navigation and real silent-media auto advance."""
import argparse,functools,json,pathlib,threading,io,wave
from http.server import ThreadingHTTPServer
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
from folio_smoke import ROOT,Handler
from lyric_flow import flow_fixture

def tracks(motion='on'):
    st=flow_fixture(motion);a=st['songs'][0];a.update(path='/fixture.wav',durationMs=18000,hasSubtitle=True,hasTranslation=True);d=st['subs']['folio-1'];
    for i,title in [('folio-2','Paper Garden'),('folio-3','Evening Window')]:
        st['songs']=[*st['songs'],dict(a,id=i,title=title,artist='Original Test Studio')];st['subs'][i]=dict(d,hash=i,title=title,lines=[dict(l,text=title+' · '+str(j+1),translation='原创测试 '+str(j+1)) for j,l in enumerate(d['lines'])]);
    # Replace second seed song (the original fixture has an empty second entry).
    st['songs']=[st['songs'][0],st['songs'][-2],st['songs'][-1]];return st

def main():
    ap=argparse.ArgumentParser();ap.add_argument('out',type=pathlib.Path);ap.add_argument('--chromium',required=True);a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    f=io.BytesIO()
    with wave.open(f,'wb') as w:w.setparams((1,2,8000,0,'NONE','not compressed'));w.writeframes(bytes(2*8000*2))
    class Local(Handler):
        def do_GET(self):
            if self.path!='/fixture.wav':return super().do_GET()
            self.send_response(200);self.send_header('Content-Type','audio/wav');self.send_header('Content-Length',str(len(f.getvalue())));self.end_headers();self.wfile.write(f.getvalue())
    srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Local,directory=str(ROOT/'dist')));threading.Thread(target=srv.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{srv.server_port}'
    checks={};errors=[];external=[]
    def yes(name,condition=True):assert condition,name;checks[name]=True;print("PASS",name,flush=True)
    def title(pg,s):expect(pg.locator('.compact-song h1:visible,.folio-record h1:visible')).to_have_text(s)
    def current(pg,t):expect(pg.locator('.is-current .folio-orig')).to_have_text(t)
    def first(pg,selector):return pg.locator(selector).evaluate("e=>e.getAnimations().find(a=>a.effect.getTiming().duration===260)?.effect.getKeyframes()[0]?.transform??null")
    def all_anim(pg):return pg.locator('.folio-player').evaluate("e=>e.getAnimations({subtree:true}).filter(a=>a.effect.getTiming().duration===260).length")
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=a.chromium,headless=True,args=['--no-sandbox','--mute-audio'])
        def page(w=1080,h=720,motion='on',os='no-preference',bridge=False,audio=False):
            c=b.new_context(viewport={'width':w,'height':h},locale='zh-CN',reduced_motion=os);state=tracks(motion)
            js="localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(state,ensure_ascii=False))+");"
            if bridge:
                native=(ROOT/'qa/bridge-fixture.js').read_text()
                if audio:native='\n'.join(l for l in native.splitlines() if 'HTMLMediaElement.prototype' not in l).replace("convertFileSrc() { return ''; }","convertFileSrc() { return location.origin+'/fixture.wav'; }")
                js+=native
            c.add_init_script(js)
            def route(r):
                if urlsplit(r.request.url).netloc==urlsplit(origin).netloc or r.request.url.startswith(('data:','blob:')):r.continue_()
                else:external.append(r.request.url);r.abort()
            c.route('**/*',route);pg=c.new_page();pg.set_default_timeout(5000);pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(origin);title(pg,'Quiet Platform');current(pg,'The station is still.');return c,pg
        c,pg=page();nxt=pg.get_by_role('button',name='下一首',exact=True);prev=pg.get_by_role('button',name='上一首',exact=True);play=pg.locator('.folio-play')
        play.click();nxt.click();title(pg,'Paper Garden');current(pg,'Paper Garden · 1');yes('next arrives from right',first(pg,'.folio-sleeve')=='translateX(12px)');yes('lyrics arrive from same direction',first(pg,'.folio-scroll')=='translateX(8px)');yes('next keeps play state and keyboard focus',play.get_attribute('aria-label')=='暂停' and nxt.evaluate('e=>document.activeElement===e'));pg.screenshot(path=str(a.out/'next-arrival.png'))
        prev.click();title(pg,'Quiet Platform');current(pg,'The station is still.');yes('previous arrives from left',first(pg,'.folio-sleeve')=='translateX(-12px)' and first(pg,'.folio-scroll')=='translateX(-8px)');yes('previous keeps playing',play.get_attribute('aria-label')=='暂停');pg.screenshot(path=str(a.out/'previous-arrival.png'))
        nxt.click();nxt.click();title(pg,'Evening Window');current(pg,'Evening Window · 1');yes('rapid next skips both tracks, no old current lyric',pg.locator('.is-current').count()==1 and pg.get_by_text('Paper Garden · 1',exact=True).count()==0);pg.wait_for_timeout(320);yes('latest transition settles with no backlog',all_anim(pg)==0)
        play.click();prev.click();title(pg,'Paper Garden');yes('paused previous stays paused',play.get_attribute('aria-label')=='播放');pg.get_by_role('button',name='收起封面').click();prev.click();title(pg,'Quiet Platform');yes('compact lyrics-only title transition',first(pg,'.compact-song')=='translateX(-7px)' and pg.locator('.folio-player').get_attribute('data-cover')=='hidden');c.close()
        c,pg=page(360,700);pg.get_by_role('button',name='下一首',exact=True).click();title(pg,'Paper Garden');current(pg,'Paper Garden · 1');yes('narrow title and lyrics remain contained',pg.locator('.folio-player').evaluate('e=>e.scrollWidth<=e.clientWidth+1'));yes('narrow cover stays hidden',pg.locator('.folio-player').get_attribute('data-cover')=='hidden');c.close()
        for motion,os in [('off','no-preference'),('system','reduce'),('on','reduce')]:
            c,pg=page(motion=motion,os=os);pg.get_by_role('button',name='下一首',exact=True).click();title(pg,'Paper Garden');current(pg,'Paper Garden · 1');yes(f'next motion {motion}/{os}',(all_anim(pg)>0)==(motion=='on'));c.close()
        c,pg=page(bridge=True);pg.evaluate('window.qaReadGate=new Promise(r=>window.qaReleaseRead=r);void 0');pg.get_by_role('button',name='下一首',exact=True).click();title(pg,'Paper Garden');expect(pg.get_by_text('正在读取字幕…')).to_be_visible();yes('new title immediate, loading honest and old lyric absent',pg.locator('.folio-line').count()==0);pg.wait_for_function('window.qaOverlayLines.at(-1)?.hasLine===false');yes('pending read clears overlay too');pg.wait_for_timeout(320);pg.get_by_role('button',name='下一首',exact=True).click();title(pg,'Evening Window');pg.evaluate('window.qaReleaseRead()');current(pg,'Evening Window · 1');yes('rapid switch with pending document never restores old song',pg.get_by_text('Paper Garden · 1',exact=True).count()==0);yes('loaded final song lyrics animate in next direction',first(pg,'.folio-scroll')=='translateX(8px)');yes('stored cue content unchanged',pg.evaluate("JSON.parse(localStorage.getItem('floatlyric-mock-v2')).subs['folio-2'].lines[0].text==='Paper Garden · 1'"));c.close()
        c,pg=page(bridge=True,audio=True);pg.locator('audio').evaluate('a=>{a.muted=true;return a.play()}');pg.wait_for_function("document.querySelector('.folio-record h1')?.textContent==='Paper Garden'");current(pg,'Paper Garden · 1');yes('real silent audio ended auto-advances with next motion',first(pg,'.folio-sleeve')=='translateX(12px)');pg.wait_for_function("document.querySelector('audio').paused===false");yes('native media path continues playback');c.close()
        yes('no external requests or browser errors',not external and not errors);b.close()
    srv.shutdown();(a.out/'track-motion.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2));print(json.dumps(checks,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
