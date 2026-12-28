"""Optional UI regression suite. Build first. Uses an existing Chromium + Python
Playwright; serves only dist on loopback, aborts nonlocal requests. No audio, real
credentials or provider calls. Screenshots and results go OUTSIDE the checkout.
Run: python qa/folio_smoke.py /path/to/evidence [--chromium /path/to/chromium]
"""
import argparse, contextlib, functools, http.server, json, pathlib, shutil, threading
from urllib.parse import urlsplit
from tool_actions import choose_tool, timing
from playwright.sync_api import sync_playwright, expect

ROOT=pathlib.Path(__file__).resolve().parents[1]
def fixture(mode):
    songs=[dict(id=k,path='',fileName=k+'.flac',title=t,artist=a,album='',durationMs=200000,addedAt=0) for k,t,a in [('folio-1','Quiet Platform','Studio Demo'),('folio-2','Contour / 轮廓','Atelier 04')]]
    pairs=[(0,'The station is still.','站台很安静。'),(47000,'A little light fills the room.','微光照进房间。'),(78000,'The window is open.','窗户开着。')]
    if mode=='long':
        songs[0]['title']='輪郭のない街 · The Unabridged Field Recording / Étude du matin — 第二乐章'
        songs[0]['artist']='Studio-Kollektiv / スタジオ・アーカイブの長い作家名'
        pairs[1]=(47000,'An exceptionally long reference line for a small window, with العربية and français, and a single unbroken token: '+'relecture'*9,'用一行很长的中日双语文字来检查排版；内容应当换行，而不是挤出阅读区。'*3)
    lines=[dict(t=t,end=t+30000,text=s,translation='' if mode=='plain' else tr) for t,s,tr in pairs]
    d=dict(version=1,hash=songs[0]['id'],title=songs[0]['title'],artist=songs[0]['artist'],source='manual',sourceLang='en',targetLang='简体中文',translator='',offsetMs=0,lines=lines)
    return dict(songs=[] if mode=='empty' else songs,subs={} if mode=='empty' else {'folio-1':d},settings=dict(motion='off'),keys={})

class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

def main():
    ap=argparse.ArgumentParser();ap.add_argument('out',type=pathlib.Path);ap.add_argument('--chromium',default=shutil.which('chromium'));args=ap.parse_args()
    out=args.out;out.mkdir(parents=True,exist_ok=True);results={};errors=[];external=[]
    httpd=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')))
    threading.Thread(target=httpd.serve_forever,daemon=True).start()
    base='http://127.0.0.1:'+str(httpd.server_port)
    def yes(k,condition=True):
        if not condition: raise AssertionError(k)
        results[k]=True
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=args.chromium,headless=True,args=['--disable-dev-shm-usage','--mute-audio'])
        def page_for(mode='normal',w=1440,h=900,bridge=False,slow=False):
            ctx=browser.new_context(viewport=dict(width=w,height=h),locale='zh-CN',reduced_motion='reduce',accept_downloads=True)
            state=fixture(mode)
            if bridge:
                d=dict(state['subs']['folio-1']);d.update(hash='folio-2',title='Contour / 轮廓')
                state['subs']['folio-2']=d
            script="if(!sessionStorage.qaSeeded){localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(state,ensure_ascii=False))+");sessionStorage.qaSeeded='1';}"
            if bridge: script += (ROOT/'qa/bridge-fixture.js').read_text()
            if slow: script += ";window.qaBootGate=new Promise(r=>window.qaReleaseBoot=r);window.qaReadGate=new Promise(r=>window.qaReleaseRead=r);"
            ctx.add_init_script(script)
            def route(r):
                if urlsplit(r.request.url).netloc==urlsplit(base).netloc or r.request.url.startswith(('data:','blob:')): r.continue_()
                else: external.append(r.request.url);r.abort()
            ctx.route('**/*',route)
            pg=ctx.new_page();pg.set_default_timeout(3500);pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(base,wait_until='networkidle')
            return ctx,pg
        def seek(pg,ms):
            pg.locator('.folio-range').evaluate("""(el, ms) => {Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,String(ms));el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}""",ms)
        def geometry(pg):
            return pg.evaluate("""() => {const r=s=>{const b=document.querySelector(s).getBoundingClientRect();return [b.x,b.y,b.right,b.bottom]}, w=innerWidth,h=innerHeight;return {h,w,scrollWidth:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight,cover:r('.folio-cover'),stage:r('.folio-scroll'),active:r('.is-current'),footer:r('.folio-deck'),track:r('.folio-range'),offset:r('.lyric-tools'),record:r('.folio-record'),controls:[...document.querySelectorAll('.folio-tools button,.folio-deck button')].filter(b=>b.checkVisibility()).map(b=>[b.title,b.getBoundingClientRect().left,b.getBoundingClientRect().right]),hasAudio:!!document.querySelector('audio')?.currentSrc}}""")
        geometries=[]
        for w,h in [(1536,1024),(1440,900),(1080,720),(900,600),(640,600),(390,700)]:
            ctx,pg=page_for(w=w,h=h);seek(pg,47000);expect(pg.locator('.is-current')).to_contain_text('A little light')
            if w==1536: pg.get_by_role('button',name='悬浮字幕',exact=True).click()
            g=geometry(pg);geometries.append(g)
            yes(f'{w}x{h}: contained, active cue visible, no audio',g['scrollWidth']==w and g['height']==h and g['active'][1]>=g['stage'][1]-1 and g['active'][3]<=g['stage'][3]+1 and all(0<=x<=end<=w for _,x,end in g['controls']) and not g['hasAudio'] and g['offset'][2]<=w and g['footer'][3]<=h+1)
            pg.screenshot(path=str(out/f'player-{w}x{h}.png')); ctx.close()
        (out/'geometry.json').write_text(json.dumps(geometries,ensure_ascii=False,indent=2))
        ctx,pg=page_for();btn=lambda label:pg.get_by_role('button',name=label,exact=True)
        btn('播放').click();expect(btn('暂停')).to_be_visible();btn('暂停').click();yes('mock silent transport play/pause')
        btn('前进 10 秒').click();expect(pg.locator('.folio-clock-now')).to_have_text('00:10');btn('后退 10 秒').click();expect(pg.locator('.folio-clock-now')).to_have_text('00:00');yes('10s skip forward/back')
        pg.locator('body').click(position={'x':2,'y':2});pg.keyboard.press('ArrowRight');expect(pg.locator('.folio-clock-now')).to_have_text('00:10');pg.keyboard.press('ArrowLeft');expect(pg.locator('.folio-clock-now')).to_have_text('00:00');pg.keyboard.press('Space');expect(btn('暂停')).to_be_visible();pg.keyboard.press('Space');expect(btn('播放')).to_be_visible();yes('global space/arrow shortcuts')
        timing(pg);btn('歌词延后 0.2 秒').click();expect(timing(pg)).to_have_text('+0.2s');timing(pg);btn('歌词提前 0.2 秒').click();timing(pg);btn('歌词偏移归零').click();expect(timing(pg)).to_have_text('0.0s');yes('offset adjust and reset')
        pg.locator('.folio-speed').click();expect(pg.locator('.folio-speed')).to_have_text('1.25×');yes('speed cycling')
        btn('悬浮字幕').click();expect(btn('悬浮字幕')).to_have_attribute('aria-pressed','true');btn('锁定悬浮窗').click();expect(btn('解锁悬浮窗')).to_be_visible();btn('悬浮字幕').click();yes('mock overlay toggle, lock, hide')
        btn('曲目列表').focus();pg.keyboard.press('Space');expect(pg.get_by_role('dialog',name='曲目列表')).to_be_visible();expect(pg.locator('.folio-library-song[aria-current=true]')).to_be_focused();pg.keyboard.press('Escape');expect(pg.locator('.library-drawer')).to_have_count(0);expect(btn('曲目列表')).to_be_focused();yes('keyboard toolbar activation and drawer dismiss')
        btn('设置').click();expect(pg.get_by_role('dialog',name='设置')).to_be_visible();btn('关闭设置').click();yes('settings open and close')
        timing(pg);btn('歌词延后 0.2 秒').click();choose_tool(pg,'编辑字幕');pg.get_by_role('textbox',name='时间戳').first.fill('oops');pg.get_by_title('保存修改').click();expect(pg.get_by_text('第 1 行时间格式不对',exact=False)).to_be_visible();pg.screenshot(path=str(out/'validation.png'));yes('invalid timestamp surfaced without losing editor');pg.get_by_role('textbox',name='时间戳').first.fill('00:00.00');pg.get_by_role('textbox',name='译文').first.fill('测试编辑后的译文。');pg.get_by_title('保存修改').click();expect(pg.locator('.folio-tr').first).to_have_text('测试编辑后的译文。');yes('edit bilingual cue and save')
        for ext in ['LRC','SRT','TXT']:
            choose_tool(pg,'导出字幕')
            with pg.expect_download() as ev: pg.get_by_role('menuitem',name='导出 '+ext,exact=False).click()
            d=ev.value;content=pathlib.Path(d.path()).read_text(encoding='utf-8');yes('mock download '+ext,'测试编辑后的译文。' in content and d.suggested_filename.lower().endswith('.'+ext.lower()))
        pg.locator('.folio-line').nth(1).click();expect(pg.locator('.folio-clock-now')).to_have_text('00:47');yes('click cue seeks to timestamp')
        btn('下一首').click();expect(pg.locator('h1')).to_have_text('Contour / 轮廓');expect(pg.get_by_text('还没有歌词',exact=True)).to_be_visible();pg.screenshot(path=str(out/'missing-subtitles.png'));yes('missing-subtitle state')
        btn('查找歌词').click();expect(btn('取消')).to_be_focused();btn('发送并识别').click();expect(pg.get_by_role('progressbar')).to_be_visible();pg.screenshot(path=str(out/'mock-job.png'));expect(pg.locator('.folio-line').first).to_be_visible(timeout=8500);yes('mock generation progress and completion')
        btn('更多字幕操作').click();pg.get_by_role('menuitem',name='删除字幕').click();expect(btn('取消')).to_be_focused();pg.keyboard.press('Enter');expect(pg.get_by_role('alertdialog')).to_have_count(0);expect(pg.locator('.folio-line').first).to_be_visible();yes('Enter on Cancel does not delete subtitles');btn('更多字幕操作').click();pg.get_by_role('menuitem',name='删除字幕').click();pg.get_by_role('button',name='删除字幕',exact=True).click();expect(pg.get_by_text('还没有歌词',exact=True)).to_be_visible()
        btn('导入字幕').click();expect(pg.locator('.folio-line').first).to_be_visible();yes('confirmed delete and mock LRC import')
        btn('上一首').click();expect(pg.locator('h1')).to_have_text('Quiet Platform');yes('previous and next song');ctx.close()
        ctx,pg=page_for('plain');expect(pg.get_by_text('仅原文',exact=True)).to_be_visible();yes('absent translation has no empty rows',pg.locator('.folio-tr').count()==0);btn('更多字幕操作').click();expect(pg.get_by_role('menuitem',name='补全译文')).to_be_visible();pg.get_by_role('menuitem',name='补全译文').click();btn('发送并翻译').click();expect(btn('歌词延后 0.2 秒')).to_have_count(0);expect(pg.get_by_role('menuitem',name='编辑字幕')).to_have_count(0);expect(btn('更多字幕操作')).to_be_disabled();yes('in-flight subtitle replacement blocks conflicting edits');expect(pg.get_by_text('翻译完成',exact=True)).to_be_visible();yes('mock fill translation command');ctx.close()
        ctx,pg=page_for('long',640,600);seek(pg,47000);g=geometry(pg);yes('mixed-language long content wraps',g['scrollWidth']==640 and pg.locator('.folio-scroll').evaluate('el=>el.scrollWidth <= el.clientWidth+1') and pg.locator('.folio-record').evaluate('el=>el.scrollWidth <= el.clientWidth+1'));pg.screenshot(path=str(out/'long-multilingual.png'));ctx.close()
        ctx,pg=page_for('empty');expect(pg.get_by_role('heading',name='从一首歌开始。')).to_be_visible();pg.screenshot(path=str(out/'empty.png'));btn('导入歌曲').click();expect(pg.get_by_text('还没有歌词',exact=True)).to_be_visible();yes('empty library and mock audio file import (metadata only)');ctx.close()
        # Exercise actual Player + artwork hook with a local, fake desktop bridge.
        # There is no Rust binary, no file dialog/window and no media data here.
        ctx,pg=page_for(bridge=True);expect(pg.get_by_alt_text('当前曲目的内嵌封面')).to_be_visible()
        yes('synthetic IPC cover wins and theme applies',pg.locator('.folio-cover').get_attribute('src').startswith('data:image/jpeg;base64,') and pg.locator('.folio').evaluate("el=>Boolean(el.style.getPropertyValue('--art-tint'))"))
        timing(pg);pg.get_by_role('button',name='歌词延后 0.2 秒').click();timing(pg);pg.get_by_role('button',name='歌词延后 0.2 秒').click();btn('下一首').click()
        expect(pg.locator('h1')).to_have_text('Contour / 轮廓');expect(pg.get_by_alt_text('浮词默认封面')).to_be_visible()
        yes('new track clears cover and accent immediately',not pg.locator('.folio').evaluate("el=>el.style.getPropertyValue('--art-tint')"))
        timing(pg);btn('歌词提前 0.2 秒').click();pg.wait_for_function("JSON.parse(localStorage.getItem('floatlyric-mock-v2')).subs['folio-2'].offsetMs===-200 && JSON.parse(localStorage.getItem('floatlyric-mock-v2')).subs['folio-1'].offsetMs===400")
        yes('slow offset acknowledgements stay ordered across tracks')
        pg.evaluate('window.qaFailNextSave=true');timing(pg);btn('歌词提前 0.2 秒').click();expect(pg.get_by_text('测试：字幕写入失败',exact=False)).to_be_visible();yes('offset IPC rejection visibly reported')
        timing(pg);btn('歌词偏移归零').click();pg.wait_for_function("JSON.parse(localStorage.getItem('floatlyric-mock-v2')).subs['folio-2'].offsetMs===0")
        btn('上一首').click();expect(timing(pg)).to_have_text('+0.4s')
        timing(pg);btn('歌词延后 0.2 秒').click();choose_tool(pg,'编辑字幕');pg.get_by_role('textbox',name='译文').first.fill('慢写入后保留的编辑。');pg.get_by_title('保存修改').click();expect(pg.locator('.folio-tr').first).to_have_text('慢写入后保留的编辑。')
        pg.reload(wait_until='networkidle');expect(pg.locator('.folio-tr').first).to_have_text('慢写入后保留的编辑。');expect(timing(pg)).to_have_text('+0.6s')
        yes('accepted offset and subsequent edit survive normal webview reload');ctx.close()
        ctx,pg=page_for(bridge=True,slow=True)
        expect(pg.get_by_text('正在打开曲库…',exact=True)).to_be_visible();yes('pending library cannot be mistaken for empty library',btn('导入歌曲').count()==0)
        pg.evaluate('window.qaReleaseBoot()');expect(pg.get_by_text('正在读取字幕…',exact=True)).to_be_visible();yes('unknown local subtitle never offers paid recognition',btn('查找歌词').count()==0)
        pg.evaluate('window.qaReleaseRead()');expect(pg.locator('.is-current')).to_be_visible()
        pg.evaluate('window.qaReadGate=new Promise(r=>window.qaReleaseRead=r);window.qaFailNextRead=true;void 0')
        btn('下一首').click();expect(pg.get_by_text('正在读取字幕…',exact=True)).to_be_visible();expect(pg.locator('.folio-line')).to_have_count(0)
        pg.wait_for_function("window.qaOverlayLines.at(-1)?.hasLine===false")
        yes('slow song switch clears overlay payload as well as page')
        pg.evaluate('window.qaReleaseRead()');expect(btn('重新读取字幕')).to_be_visible();yes('read failure offers safe retry, not ASR',btn('查找歌词').count()==0)
        btn('重新读取字幕').click();expect(pg.locator('.is-current')).to_be_visible();yes('retry restores local cues');ctx.close()
        # Deletion acknowledgements must never clear a different selection or
        # race stale local reads when returning to the original song.
        def gated_delete(pg, fail=False):
            pg.evaluate("fail=>{window.qaDeleteGate=new Promise(r=>window.qaReleaseDelete=r);window.qaFailNextDelete=fail;}", fail)
            btn('更多字幕操作').click()
            pg.get_by_role('menuitem',name='删除字幕').click()
            btn('删除字幕').click()
            pg.wait_for_function("window.qaDeletingId==='folio-1'")
            expect(pg.get_by_text('正在读取字幕…',exact=True)).to_be_visible()
            yes('pending deletion contains no recognition or edit actions',btn('查找歌词').count()==0 and btn('编辑字幕').count()==0)
        ctx,pg=page_for(bridge=True);expect(pg.locator('.is-current')).to_be_visible()
        gated_delete(pg);btn('下一首').click();expect(pg.locator('h1')).to_have_text('Contour / 轮廓')
        expect(pg.locator('.is-current')).to_be_visible()
        pg.evaluate('window.qaReleaseDelete()');expect(pg.get_by_text('已删除字幕缓存',exact=True)).to_be_visible()
        yes('late deletion of A does not clear B',pg.locator('.folio-line').count()==3 and btn('查找歌词').count()==0 and pg.evaluate("!!JSON.parse(localStorage.getItem('floatlyric-mock-v2')).subs['folio-2']"))
        btn('上一首').click();expect(pg.get_by_text('还没有歌词',exact=True)).to_be_visible();yes('only deleted song offers recognition');ctx.close()
        ctx,pg=page_for(bridge=True);expect(pg.locator('.is-current')).to_be_visible()
        gated_delete(pg);btn('下一首').click();expect(pg.locator('.is-current')).to_be_visible()
        btn('上一首').click();expect(pg.get_by_text('正在读取字幕…',exact=True)).to_be_visible()
        pg.evaluate('window.qaReleaseDelete()');expect(pg.get_by_text('还没有歌词',exact=True)).to_be_visible();yes('A to B to A waits for deletion before re-reading');ctx.close()
        ctx,pg=page_for(bridge=True);expect(pg.locator('.is-current')).to_be_visible()
        gated_delete(pg,True);pg.evaluate('window.qaReleaseDelete()');expect(pg.get_by_text('测试：字幕删除失败',exact=False)).to_be_visible()
        expect(pg.locator('.is-current')).to_be_visible();yes('failed delete preserves original subtitles',pg.locator('.folio-line').count()==3 and btn('查找歌词').count()==0 and pg.evaluate("!!JSON.parse(localStorage.getItem('floatlyric-mock-v2')).subs['folio-1']"))
        btn('下一首').click();expect(pg.locator('.is-current')).to_be_visible();btn('上一首').click();expect(pg.locator('.is-current')).to_be_visible();yes('failed delete does not poison later reads');ctx.close()
        ctx,pg=page_for(bridge=True);expect(pg.locator('.is-current')).to_be_visible()
        gated_delete(pg);pg.evaluate('window.qaKeepAfterDelete=true;window.qaReleaseDelete()')
        expect(pg.get_by_text('字幕仍在本机，未确认删除成功',exact=False)).to_be_visible()
        expect(pg.locator('.is-current')).to_be_visible();yes('acknowledged delete with existing data cannot expose paid recognition',btn('查找歌词').count()==0 and pg.evaluate("!!JSON.parse(localStorage.getItem('floatlyric-mock-v2')).subs['folio-1']"));ctx.close()
        ctx,pg=page_for(bridge=True);expect(pg.locator('.is-current')).to_be_visible()
        gated_delete(pg);pg.evaluate('window.qaFailNextRead=true;window.qaReleaseDelete()')
        expect(pg.get_by_text('测试：字幕暂时无法读取',exact=False)).to_be_visible()
        expect(pg.locator('.is-current')).to_be_visible();yes('delete readback error retains known cues without paid recognition',btn('查找歌词').count()==0)
        btn('下一首').click();expect(pg.locator('.is-current')).to_be_visible();btn('上一首').click();expect(pg.get_by_text('还没有歌词',exact=True)).to_be_visible();yes('fresh read can confirm actual absence after uncertain acknowledgement');ctx.close()
        browser.close()
    httpd.shutdown();yes('no external requests',not external);yes('no React/browser exceptions',not errors)
    print(json.dumps(results,ensure_ascii=False,indent=2));(out/'checks.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
if __name__=='__main__': main()
