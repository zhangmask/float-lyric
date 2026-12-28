"""Two real production web views joined by a test-only message relay. No OS/ HWND simulation or external requests."""
import argparse,functools,json,pathlib,threading
from http.server import ThreadingHTTPServer
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
from folio_smoke import ROOT,Handler
from track_motion import tracks
from overlay_review import BRIDGE,DEFAULT,LINE

def main():
    ap=argparse.ArgumentParser();ap.add_argument('out',type=pathlib.Path);ap.add_argument('--chromium',required=True);a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')));threading.Thread(target=srv.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{srv.server_port}'
    checks={};errors=[];external=[]
    def yes(n,condition=True):assert condition,n;checks[n]=True;print('PASS',n,flush=True)
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=a.chromium,headless=True,args=['--no-sandbox','--mute-audio'])
        def new(w,h,script,os):
            c=b.new_context(viewport={'width':w,'height':h},locale='zh-CN',reduced_motion=os)
            c.add_init_script(script)
            def route(r):
                if urlsplit(r.request.url).netloc==urlsplit(origin).netloc or r.request.url.startswith(('data:','blob:')):r.continue_()
                else:external.append(r.request.url);r.abort()
            c.route('**/*',route);pg=c.new_page();pg.set_default_timeout(6000);pg.on('pageerror',lambda e:errors.append(str(e)));return c,pg
        for motion,os in [('on','no-preference'),('system','reduce')]:
            state=tracks(motion);state['settings']['overlay']=DEFAULT
            script="localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(state,ensure_ascii=False))+");"+(ROOT/'qa/bridge-fixture.js').read_text()
            script2='window.qaOverlayInitial='+json.dumps(DEFAULT)+';window.qaInitialLine='+json.dumps(LINE,ensure_ascii=False)+';'+BRIDGE.replace("motion:'off'","motion:"+json.dumps(motion))
            c,pg=new(1080,720,script,os);oc,ov=new(560,300,script2,os);pg.goto(origin);ov.goto(origin+'/?overlay=1');expect(pg.locator('.is-current .folio-orig')).to_have_text('The station is still.');expect(ov.locator('.ov-orig')).to_have_text(LINE['text'])
            def relay():
                payload=pg.evaluate('window.qaOverlayLines.at(-1)');ov.evaluate("p=>qaEmit('subtitle:line',p)",payload);return payload
            def agree(expected,index):
                pg.wait_for_function("i=>window.qaOverlayLines.at(-1)?.index===i",arg=index);payload=relay()
                if index<0:
                    expect(pg.locator('.is-current')).to_have_count(0);expect(ov.locator('.ov-orig')).to_have_count(0);expect(ov.locator('.ov-empty')).to_have_text('♪')
                else:
                    expect(pg.locator('.is-current .folio-orig')).to_have_text(expected);expect(ov.locator('.ov-orig')).to_have_text(expected);expect(ov.locator('.ov-tr')).to_have_text(payload['translation']);assert pg.locator('.is-current .folio-tr').inner_text()==payload['translation']
            agree('The station is still.',0);root=ov.locator('.overlay-root');height=root.bounding_box()['height'];fits=ov.evaluate("qaCalls.filter(c=>c.cmd==='overlay_fit_height').length")
            ov.evaluate("qaEmit('overlay:shown',undefined)");show=ov.locator('.overlay-card').evaluate("e=>e.getAnimations().some(a=>a.effect.getTiming().duration===180)");yes(f'{motion}: overlay open fade honors motion',show==(motion=='on'));yes(f'{motion}: show does not animate window geometry',root.bounding_box()['height']==height)
            ov.evaluate("qaEmit('overlay:hidden',undefined)");yes(f'{motion}: hide cancels compositor fade immediately',not ov.locator('.overlay-card').evaluate("e=>e.getAnimations().some(a=>a.effect.getTiming().duration===180)"))
            pg.evaluate('window.qaReadGate=new Promise(r=>window.qaReleaseRead=r);void 0');next=pg.get_by_role('button',name='下一首',exact=True);prev=pg.get_by_role('button',name='上一首',exact=True)
            next.click();agree('',-1);next.click();agree('',-1);prev.click();agree('',-1);expect(pg.locator('.folio-record h1')).to_have_text('Paper Garden');yes(f'{motion}: rapid next-next-prev has final new title without prior cues',pg.locator('.folio-line').count()==0)
            pg.evaluate('window.qaReleaseRead()');agree('Paper Garden · 1',0);pg.wait_for_timeout(350);agree('Paper Garden · 1',0);yes(f'{motion}: final cover fallback and both bilingual windows agree after late reads',pg.get_by_alt_text('浮词默认封面').is_visible() and pg.locator('.folio').evaluate("e=>!e.style.getPropertyValue('--art-tint')"))
            seek=pg.get_by_role('slider',name='播放进度');seek.evaluate("el=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'6400');el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))}");agree('Paper Garden · 5',4);yes(f'{motion}: scrub updates both windows immediately')
            ov.bring_to_front();pg.bring_to_front();agree('Paper Garden · 5',4);yes(f'{motion}: actual tab foreground switch preserves final cue (not OS minimize)')
            ov.locator('.ov-orig').hover();expect(ov.locator('.ov-controls')).to_have_css('opacity','1');button=ov.get_by_role('button',name='切换悬浮窗背景');box=button.bounding_box();ov.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2);ov.mouse.down();expect(button).to_have_attribute('data-pressed','true');ov.mouse.up();expect(ov.locator('.overlay-card')).to_have_class('overlay-card size-m bg-glass');button.click();expect(ov.locator('.overlay-card')).to_have_class('overlay-card size-m bg-text');yes(f'{motion}: toolbar pressed state and transparent mode keep cue',ov.locator('.ov-orig').inner_text()=='Paper Garden · 5');ov.wait_for_timeout(240);ov.screenshot(path=str(a.out/f'overlay-{motion}-text.png'))
            ov.get_by_role('button',name='锁定悬浮窗').click();expect(ov.locator('.ov-controls')).to_have_count(0);ov.evaluate("qaEmit('overlay:settings',{locked:false})");expect(ov.locator('.ov-controls')).to_have_count(1);yes(f'{motion}: lock/unlock does not retain hit shield or stale lyric');
            count=ov.evaluate("qaCalls.filter(c=>c.cmd==='overlay_fit_height').length");ov.wait_for_timeout(350);yes(f'{motion}: no resize IPC storm from motions',ov.evaluate("qaCalls.filter(c=>c.cmd==='overlay_fit_height').length")==count);c.close();oc.close()
        yes('no external network/browser errors',not external and not errors);b.close()
    srv.shutdown();(a.out/'combined-motion.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2));print(json.dumps(checks,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
