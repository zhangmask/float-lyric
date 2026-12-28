"""Production Chromium lyric-flow regression. Original synthetic captions,
loopback preview clock; overlay uses fake Tauri IPC. No external service/audio."""
import argparse,functools,json,pathlib,threading
from http.server import ThreadingHTTPServer
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
from folio_smoke import ROOT,Handler,fixture
from overlay_review import BRIDGE,DEFAULT,LINE

def flow_fixture(motion='on'):
    state=fixture('normal');state['settings']['motion']=motion;doc=state['subs']['folio-1'];doc.update(source='import:lrc',targetLang='简体中文')
    text=[('The station is still.','站台很安静。'),('A little light fills the room.','微光照进房间。'),('The window is open.','窗户开着。'),('A paper boat drifts by.','一叶纸船轻轻漂过。'),('The station is still.','站台很安静。'),('Blue shadows cross the floor.','蓝色的影子掠过地板。'),('An unfurled letter is waiting on the windowsill, its corners folded softly in the afternoon light.','一封尚未寄出的信静静等在窗台上，午后的微光照着折角。'),('النافذة مفتوحة، والضوء ينساب إلى الغرفة.','La fenêtre est ouverte, et la lumière entre dans la pièce.'),('The small garden comes to rest.','小小的花园归于沉静。')]
    doc['lines']=[dict(t=i*1600,end=(i+1)*1600,text=s,translation=t) for i,(s,t) in enumerate(text)]
    state['songs'][0]['durationMs']=18000;return state

def main():
    ap=argparse.ArgumentParser();ap.add_argument('out',type=pathlib.Path);ap.add_argument('--chromium',required=True);a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')));threading.Thread(target=srv.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{srv.server_port}'
    results={};errors=[];external=[];measure={}
    def yes(name,cond=True):assert cond,name;results[name]=True
    move="""()=>{let r=document.querySelector('.folio-scroll'),a=document.querySelector('.is-current');return {scroll:r.scrollTop,center:(a.getBoundingClientRect().top+a.getBoundingClientRect().bottom)/2-(r.getBoundingClientRect().top+r.getBoundingClientRect().bottom)/2,animations:r.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().duration===390).length,pair:getComputedStyle(a.querySelector('.folio-pair')).transform,opacity:getComputedStyle(a.querySelector('.folio-pair')).opacity}}"""
    active=lambda pg,i:expect(pg.locator('.is-current')).to_have_attribute('data-idx',str(i))
    seek=lambda pg,ms:pg.locator('.folio-range').evaluate("(el,ms)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,String(ms));el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}",ms)
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=a.chromium,headless=True,args=['--no-sandbox','--mute-audio'])
        def page(w=1080,h=720,motion='on',os='no-preference',overlay=False):
            c=b.new_context(viewport={'width':w,'height':h},locale='zh-CN',reduced_motion=os)
            st=flow_fixture(motion)
            js="localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(st,ensure_ascii=False))+");"
            if overlay:js='window.qaOverlayInitial='+json.dumps(DEFAULT)+';window.qaInitialLine='+json.dumps(LINE,ensure_ascii=False)+';'+BRIDGE.replace("motion:'off'","motion:"+json.dumps(motion))
            c.add_init_script(js)
            def route(r):
                if urlsplit(r.request.url).netloc==urlsplit(origin).netloc or r.request.url.startswith(('data:','blob:')):r.continue_()
                else:external.append(r.request.url);r.abort()
            c.route('**/*',route);pg=c.new_page();pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(origin+('/?overlay=1' if overlay else ''))
            if not overlay:active(pg,0)
            else:expect(pg.locator('.ov-orig')).to_have_text(LINE['text'])
            return c,pg
        c,pg=page();start=pg.evaluate(move);pg.locator('.folio-play').click();pg.wait_for_function("document.querySelector('.is-current')?.dataset.idx==='1' && document.querySelector('.is-current .folio-pair').getAnimations().length>0")
        mid=pg.evaluate(move);yes('new cue and paired text active immediately during movement',mid['animations']>0 and mid['pair']!='none' and float(mid['opacity'])<1);yes('scroll not teleported to target on natural transition',abs(mid['scroll']-start['scroll'])<100)
        pg.screenshot(path=str(a.out/'natural-mid.png'));pg.wait_for_timeout(440);done=pg.evaluate(move);yes('natural transition settles centered with no queued animation',abs(done['center'])<2 and done['animations']==0);yes('scroll travelled naturally',done['scroll']>start['scroll']+35);measure['natural']={'start':start,'mid':mid,'end':done};pg.screenshot(path=str(a.out/'natural-settled.png'))
        # Rapid forward/back seek including repeated same-text cue; no lingering animation.
        for ms,idx in [(6400,4),(1600,1),(11200,7),(3200,2),(0,0)]:
            seek(pg,ms);active(pg,idx);yes(f'seek {ms} is immediate and cancels visual queue',pg.evaluate(move)['animations']==0)
        # Click lyric to jump, not start a delayed follow.
        pg.locator('.folio-line[data-idx="3"]').click();active(pg,3);yes('click-to-jump immediate',pg.evaluate(move)['animations']==0)
        # User scroll interrupts follow; next natural line within 4.5s must not recenter.
        pane=pg.locator('.folio-scroll');pane.hover();pg.mouse.wheel(0,400);pg.wait_for_timeout(140);manual=pane.evaluate('e=>e.scrollTop');active(pg,4);after=pane.evaluate('e=>e.scrollTop');yes('manual scroll not overridden by next natural cue',abs(after-manual)<2);yes('manual hold does not block true active cue',pg.locator('.is-current .folio-orig').inner_text()=='The station is still.');seek(pg,0);active(pg,0);yes('explicit seek returns to follow',abs(pg.evaluate(move)['center'])<2);c.close()
        # Multiline/RTL layout and narrow viewport; no horizontal overflow/word truncation.
        c,pg=page(390,700);seek(pg,9600);active(pg,6);yes('dense multiline wraps in narrow view',pg.locator('.is-current').evaluate('e=>e.scrollWidth<=e.clientWidth+1'));seek(pg,11200);active(pg,7);yes('Arabic shaping RTL retained',pg.locator('.is-current .folio-orig').evaluate('e=>getComputedStyle(e).direction')=='rtl');pg.screenshot(path=str(a.out/'narrow-rtl.png'))
        seek(pg,8000);active(pg,5);pg.locator('.folio-play').click();pg.wait_for_function("document.querySelector('.is-current')?.dataset.idx==='6' && document.querySelector('.is-current .folio-pair').getAnimations().length>0");yes('wrapped rows do not overlap during natural reflow',pg.locator('.folio-scroll').evaluate("e=>{const a=[...e.querySelectorAll('.folio-line')].map(r=>r.getBoundingClientRect());return a.slice(1).every((r,i)=>r.top>=a[i].bottom-1.5)}"));pg.wait_for_timeout(450);yes('long cue stably settles',pg.evaluate(move)['animations']==0);c.close()
        for motion,os in [('off','no-preference'),('system','reduce'),('on','reduce')]:
            c,pg=page(motion=motion,os=os);pg.locator('.folio-play').click();active(pg,1);m=pg.evaluate(move);animated=m['animations']>0;yes(f'motion {motion}/{os}',animated==(motion=='on'));c.close()
        # Overlay receives current line immediately, no stale duplicate or height tween.
        c,pg=page(560,300,overlay=True);pg.wait_for_timeout(250);root=pg.locator('.overlay-root');initial=root.bounding_box()['height'];calls=pg.evaluate("qaCalls.filter(x=>x.cmd==='overlay_fit_height').length")
        new=dict(LINE,text='Der Himmel ist offen.',index=2);pg.evaluate("x=>qaEmit('subtitle:line',x)",new);expect(pg.locator('.ov-orig')).to_have_text(new['text']);yes('overlay uses only current text',pg.locator('.ov-orig').count()==1);yes('fixed-layout overlay fade',pg.locator('.ov-body').evaluate('e=>e.getAnimations().length')==1 and root.bounding_box()['height']==initial)
        pg.wait_for_timeout(100);t=pg.locator('.ov-body').evaluate('e=>e.getAnimations()[0]?.currentTime');pg.evaluate("x=>qaEmit('subtitle:line',x)",dict(new,progress=.8));after=pg.locator('.ov-body').evaluate('e=>e.getAnimations()[0]?.currentTime');yes('progress-only overlay messages do not restart fade',after is None or(t is not None and after>=t));pg.wait_for_timeout(350);yes('overlay opacity settled without resize storm',pg.evaluate("qaCalls.filter(x=>x.cmd==='overlay_fit_height').length")==calls);pg.evaluate("x=>qaEmit('subtitle:line',x)",dict(new,hasLine=False,index=-1,text='',translation=''));expect(pg.locator('.ov-orig')).to_have_count(0);expect(pg.locator('.ov-empty')).to_have_text('♪');yes('overlay gap removes old cue immediately');c.close()
        yes('no external requests or browser errors',not external and not errors);b.close()
    srv.shutdown();(a.out/'lyric-flow.json').write_text(json.dumps({'checks':results,'measurements':measure},ensure_ascii=False,indent=2));print(json.dumps({'checks':results,'measurements':measure},ensure_ascii=False,indent=2))
if __name__=='__main__':main()
