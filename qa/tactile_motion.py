"""Production bundle tactile QA. Real Chromium pointer/keyboard/CDP touch events;
synthetic library/overlay data only, no physical haptics, network or native audio."""
import argparse, functools, json, pathlib, threading
from http.server import ThreadingHTTPServer
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
from folio_smoke import ROOT, Handler, fixture
from overlay_review import BRIDGE, DEFAULT, LINE

def main():
    ap=argparse.ArgumentParser();ap.add_argument('out',type=pathlib.Path);ap.add_argument('--chromium',required=True);a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')))
    threading.Thread(target=srv.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{srv.server_port}'
    checks={};errors=[];external=[];measure={}
    def yes(label,condition=True):
        assert condition,label
        checks[label]=True
    def center(loc):
        b=loc.bounding_box();return (b['x']+b['width']/2,b['y']+b['height']/2)
    def point(x,y):return {'x':x,'y':y,'id':0,'radiusX':5,'radiusY':5,'force':1}
    def sec(value):return max(float(x.strip().rstrip('s'))/(1000 if x.strip().endswith('ms') else 1) if not x.strip().endswith('ms') else float(x.strip()[:-2])/1000 for x in value.split(','))
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=a.chromium,headless=True,args=['--no-sandbox','--mute-audio'])
        def ctx(w=1080,h=720,motion='system',os='no-preference',touch=False,overlay=False):
            c=browser.new_context(viewport={'width':w,'height':h},locale='zh-CN',reduced_motion=os,has_touch=touch,is_mobile=touch,device_scale_factor=1)
            state=fixture('normal');state['settings'].update(motion=motion,overlay=DEFAULT)
            script="localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(state,ensure_ascii=False))+");"
            if overlay:
                script='window.qaOverlayInitial='+json.dumps(DEFAULT)+';window.qaInitialLine='+json.dumps(LINE,ensure_ascii=False)+';'+BRIDGE.replace("motion:'off'","motion:"+json.dumps(motion))
            c.add_init_script(script)
            def route(r):
                if urlsplit(r.request.url).netloc==urlsplit(origin).netloc or r.request.url.startswith(('data:','blob:')):r.continue_()
                else:external.append(r.request.url);r.abort()
            c.route('**/*',route)
            page=c.new_page();page.set_default_timeout(8000);page.on('pageerror',lambda e:errors.append(str(e)));page.goto(origin+('/?overlay=1' if overlay else ''))
            if overlay:expect(page.locator('.ov-orig')).to_have_text(LINE['text'])
            else:expect(page.locator('.folio-line').first).to_be_visible()
            return c,page
        # Mouse: immediate press, static hit rect, release = actual action once.
        c,pg=ctx()
        button=lambda name:pg.get_by_role('button',name=name,exact=True)
        play=pg.locator('.folio-play');box=play.bounding_box();x,y=center(play)
        pg.mouse.move(x,y);pg.wait_for_timeout(200)
        rest=play.evaluate("e=>getComputedStyle(e).backgroundColor")
        pg.screenshot(path=str(a.out/'player-rest.png'))
        pg.mouse.down();expect(play).to_have_attribute('data-pressed','true');pg.wait_for_timeout(90)
        press_color=play.evaluate("e=>getComputedStyle(e).backgroundColor")
        transform=play.locator('.play-ico').evaluate("e=>getComputedStyle(e).transform")
        yes('mouse hold visual feedback without moving hit target',rest!=press_color and transform!='none' and box==play.bounding_box())
        yes('mouse hold does not start playback',play.get_attribute('aria-label')=='播放')
        pg.screenshot(path=str(a.out/'player-pressed.png'))
        pg.mouse.up();expect(play).to_have_attribute('aria-label','暂停');expect(play).not_to_have_attribute('data-pressed','true')
        yes('one click commits native action exactly once')
        play.click();expect(play).to_have_attribute('aria-label','播放')
        pg.mouse.move(x,y);pg.mouse.down();pg.mouse.move(2,2);pg.mouse.up()
        expect(play).not_to_have_attribute('data-pressed','true');expect(play).to_have_attribute('aria-label','播放')
        yes('release outside clears press without play')
        play.focus();pg.keyboard.down('Space');expect(play).to_have_attribute('data-pressed','true')
        yes('keyboard focus visible while held',play.evaluate("e=>e.matches(':focus-visible')"))
        pg.keyboard.up('Space');expect(play).to_have_attribute('aria-label','暂停');expect(play).not_to_have_attribute('data-pressed','true')
        yes('keyboard native activation and release')
        # Seek while the preview playback clock continues; pin value only during
        # actual drag and then restore media-following without a deferred seek.
        seek=pg.get_by_role('slider',name='播放进度');sx,sy=center(seek);sb=seek.bounding_box()
        pg.mouse.move(sb['x']+6,sy);pg.mouse.down();pg.mouse.move(sb['x']+sb['width']*.56,sy,steps=8)
        expect(seek).to_have_attribute('data-scrubbing','true')
        v1=int(seek.input_value());yes('live seek moved to target',90000<v1<132000)
        pg.wait_for_timeout(390);v2=int(seek.input_value());yes('scrub thumb remains pinned against clock ticks',v1==v2)
        pg.screenshot(path=str(a.out/'player-seek.png'))
        pg.mouse.move(sb['x']+sb['width']*.39,sy,steps=5);before_release=int(seek.input_value());pg.mouse.up()
        expect(seek).not_to_have_attribute('data-scrubbing','true')
        pg.wait_for_timeout(260);v3=int(seek.input_value())
        yes('release restores real-time progress without a second seek',before_release<=v3<before_release+1200)
        play.click();seek.focus();seek.press('Home');expect(seek).to_have_value('0')
        seek.press('End');expect(seek).to_have_value('200000')
        yes('keyboard range full endpoints')
        # Volume popover is focused on open and immediately removed on Escape.
        button('音量').click();vol=pg.get_by_role('slider',name='调整音量')
        expect(vol).to_be_focused();vol.press('Home');expect(vol).to_have_value('0');pg.wait_for_function('document.querySelector("audio").volume===0')
        vol.press('ArrowRight');pg.wait_for_function('document.querySelector("audio").volume===.01')
        vol.press('End');pg.wait_for_function('document.querySelector("audio").volume===1')
        pg.screenshot(path=str(a.out/'volume-open.png'))
        pg.keyboard.press('Escape');expect(button('音量')).to_be_focused();expect(vol).to_have_count(0)
        yes('volume native keyboard values, focus and immediate close')
        # Settings disclosure and switch press visual state are independent from
        # settings changes; no network and no lingering active state.
        button('设置').click();dlg=pg.get_by_role('dialog',name='设置');dlg.get_by_role('button',name='歌词',exact=True).click()
        switch=dlg.get_by_role('switch',name='识别后翻译');old=switch.get_attribute('aria-checked')
        tx,ty=center(switch);pg.mouse.move(tx,ty);pg.mouse.down();expect(switch).to_have_attribute('data-pressed','true')
        yes('switch press before activation',switch.get_attribute('aria-checked')==old)
        pg.wait_for_timeout(85);pg.screenshot(path=str(a.out/'switch-pressed.png'));pg.mouse.up()
        expect(switch).to_have_attribute('aria-checked','true' if old=='false' else 'false')
        expect(switch).not_to_have_attribute('data-pressed','true')
        dlg.get_by_role('button',name='服务连接',exact=True).click();dlg.locator('[data-service=asr]').click()
        summary=dlg.locator('.advanced summary');summary.focus();summary.press('Enter');expect(dlg.locator('.advanced')).to_have_attribute('open','')
        yes('keyboard disclosure remains native and content present')
        pg.screenshot(path=str(a.out/'settings-disclosed.png'))
        dlg.get_by_role('button',name='关闭设置').click();expect(button('设置')).to_be_focused()
        # Collapse reveals different content without moving transport position.
        play_box=play.bounding_box();button('收起封面').click();expect(button('显示封面')).to_be_focused();expect(pg.locator('.folio-record')).to_be_hidden()
        yes('compact transition keeps transport geometry',play.bounding_box()==play_box)
        pg.screenshot(path=str(a.out/'compact-settled.png'))
        measure['mouse']={'rest':rest,'pressed':press_color,'glyph_transform':transform,'seek_drag':v1,'seek_pinned':v2,'seek_follow':v3}
        c.close()

        # Real CDP touch events emulate touchscreen gestures including cancel.
        c,pg=ctx(390,700,touch=True);client=c.new_cdp_session(pg);play=pg.locator('.folio-play')
        yes('coarse pointer recognized',pg.evaluate("matchMedia('(any-pointer:coarse)').matches"))
        button_bounds=pg.locator('.folio-control-row button').evaluate_all("els=>els.map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}})")
        yes('touch transport has 44px primary targets',all(k['w']>=44 and k['h']>=44 for k in button_bounds))
        yes('touch transport contained',all(k['x']>=0 and k['right']<=390 and k['bottom']<=700 for k in button_bounds))
        yes('touch targets do not overlap',all(min(x['right'],y['right'])-max(x['x'],y['x'])<1 or min(x['bottom'],y['bottom'])-max(x['y'],y['y'])<1 for i,x in enumerate(button_bounds) for y in button_bounds[i+1:]))
        x,y=center(play);client.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[point(x,y)]})
        expect(play).to_have_attribute('data-pressed','true');pg.wait_for_timeout(95)
        pg.screenshot(path=str(a.out/'touch-pressed.png'))
        client.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
        expect(play).to_have_attribute('aria-label','暂停');expect(play).not_to_have_attribute('data-pressed','true')
        pg.wait_for_timeout(180)
        yes('touch release no sticky hover',play.evaluate("e=>getComputedStyle(e).backgroundColor")=='rgba(0, 0, 0, 0)')
        x,y=center(play);client.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[point(x,y)]});expect(play).to_have_attribute('data-pressed','true')
        client.send('Input.dispatchTouchEvent',{'type':'touchCancel','touchPoints':[]})
        expect(play).not_to_have_attribute('data-pressed','true');expect(play).to_have_attribute('aria-label','暂停')
        yes('touch cancel clears without duplicate action')
        seek=pg.get_by_role('slider',name='播放进度');b=seek.bounding_box();sy=b['y']+b['height']/2
        client.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[point(b['x']+12,sy)]});expect(seek).to_have_attribute('data-scrubbing','true')
        for f in [.2,.4,.6]:client.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[point(b['x']+b['width']*f,sy)]})
        v=int(seek.input_value());yes('real touch scrub updates native value',100000<v<140000)
        client.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});expect(seek).not_to_have_attribute('data-scrubbing','true')
        yes('touch scrub release cleans visual state')
        pg.screenshot(path=str(a.out/'touch-compact.png'))
        # 320 compact extreme: no horizontal overflow and no overlapping transport.
        pg.set_viewport_size({'width':320,'height':500});pg.wait_for_timeout(100)
        ge=pg.locator('.folio-control-row button').evaluate_all("els=>els.map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom}})")
        yes('320px touch controls contained',all(k['x']>=-1 and k['right']<=321 for k in ge))
        yes('320px touch controls nonoverlap',all(min(x['right'],y['right'])-max(x['x'],y['x'])<1 or min(x['bottom'],y['bottom'])-max(x['y'],y['y'])<1 for i,x in enumerate(ge) for y in ge[i+1:]))
        measure['touch']={'bounds':button_bounds,'seek':v}
        c.close()

        # Preference matrix: color feedback still available with reduced
        # motion; explicit "on" wins OS reduce, explicit off wins OS default.
        for motion,os_pref,animated in [('system','reduce',False),('off','no-preference',False),('on','reduce',True),('system','no-preference',True)]:
            c,pg=ctx(motion=motion,os=os_pref);play=pg.locator('.folio-play');x,y=center(play)
            pg.mouse.move(x,y);pg.mouse.down();expect(play).to_have_attribute('data-pressed','true');pg.wait_for_timeout(90)
            glyph=play.locator('.play-ico').evaluate("e=>({time:getComputedStyle(e).transitionDuration,transform:getComputedStyle(e).transform})")
            yes(f'motion {motion}/{os_pref}: correct spatial preference', (glyph['transform']!='none')==animated)
            yes(f'motion {motion}/{os_pref}: color press retained',play.evaluate("e=>getComputedStyle(e).backgroundColor")!='rgba(0, 0, 0, 0)')
            if not animated:yes(f'motion {motion}/{os_pref}: immediate transition',sec(glyph['time'])<.01)
            pg.mouse.up();c.close()

        # Overlay: rail is fixed; hover/press never alters measured card/root or
        # invokes a geometry IPC; keyboard and touch controls remain recoverable.
        c,pg=ctx(560,300,overlay=True)
        pg.mouse.move(1,280);pg.wait_for_timeout(250);rail=pg.locator('.ov-controls');expect(rail).to_have_css('opacity','0')
        card=pg.locator('.overlay-card');cb=card.bounding_box();rb=pg.locator('.overlay-root').bounding_box()
        start_fit=pg.evaluate("window.qaCalls.filter(x=>x.cmd==='overlay_fit_height').length")
        card.hover();expect(rail).to_have_css('opacity','1');bg=pg.get_by_role('button',name='切换悬浮窗背景');x,y=center(bg)
        pg.mouse.move(x,y);pg.mouse.down();expect(bg).to_have_attribute('data-pressed','true');pg.wait_for_timeout(90)
        yes('overlay press preserves measured lyric and rail geometry',cb==card.bounding_box() and rb==pg.locator('.overlay-root').bounding_box())
        pg.screenshot(path=str(a.out/'overlay-press.png'),omit_background=True)
        pg.mouse.up();expect(card).to_have_class('overlay-card size-m bg-glass')
        pg.wait_for_timeout(180);yes('hover and background press create no extra resize IPC',start_fit==pg.evaluate("window.qaCalls.filter(x=>x.cmd==='overlay_fit_height').length"))
        pg.evaluate('document.activeElement.blur()');pg.mouse.move(1,280);expect(rail).to_have_css('opacity','0')
        bg.focus();expect(rail).to_have_css('opacity','1');yes('keyboard focus reveals rail')
        pg.get_by_role('button',name='锁定悬浮窗').click();expect(rail).to_have_count(0);expect(pg.locator('.overlay-root')).to_have_attribute('data-locked','true')
        yes('locked overlay hides all controls with no hit shield')
        c.close()
        c,pg=ctx(320,300,touch=True,overlay=True);rail=pg.locator('.ov-controls')
        expect(rail).to_have_css('opacity','1')
        dims=rail.bounding_box();card=pg.locator('.overlay-card').bounding_box()
        yes('touch overlay controls visible without hover and do not overlap lyrics',dims['x']>=0 and dims['x']+dims['width']<=320 and dims['y']+dims['height']<=card['y'])
        pg.screenshot(path=str(a.out/'overlay-touch.png'),omit_background=True)
        c.close();browser.close()
    srv.shutdown()
    yes('no external requests or browser errors',not external and not errors)
    (a.out/'tactile-results.json').write_text(json.dumps({'checks':checks,'measurements':measure},ensure_ascii=False,indent=2))
    print(json.dumps(checks,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
