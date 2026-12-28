"""Production CSS/React overlay visual and interaction review; fake desktop IPC
only in this suite. Real Windows verification is separate. No protected music."""
import argparse, functools, json, pathlib, threading
from http.server import ThreadingHTTPServer
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
from folio_smoke import ROOT, Handler, fixture

DEFAULT=dict(fontSize='m',width=560,alignment='center',opacity=.94,show='bilingual',background='card',locked=False,x=None,y=None)
LINE=dict(text='Das Fenster ist offen.',translation='النافذة مفتوحة.',hasLine=True,playing=True,index=1,progress=.42)
BRIDGE=r"""
(()=>{let callbacks=new Map,listeners=new Map,seq=1;window.isTauri=true;
const state=window.qaMockSettings={motion:'off',overlay:window.qaOverlayInitial};
window.qaCalls=[];
window.qaEmit=(event,payload)=>{for(const [id,entry] of listeners){if(entry.event===event)callbacks.get(entry.handler)?.({id,event,payload})}};
window.__TAURI_EVENT_PLUGIN_INTERNALS__={unregisterListener(){}};
window.__TAURI_INTERNALS__={metadata:{currentWindow:{label:'overlay'},currentWebview:{label:'overlay'}},
transformCallback(fn){const id=seq++;callbacks.set(id,fn);return id},unregisterCallback(id){callbacks.delete(id)},
async invoke(cmd,args={}){
window.qaCalls.push({cmd,args});
if(cmd==='plugin:event|listen'){const id=seq++;listeners.set(id,args);return id;}
if(cmd==='plugin:event|unlisten'){listeners.delete(args.eventId);return;}
if(cmd==='plugin:event|emit'){if(args.event==='overlay:ready')window.qaEmit('subtitle:line',window.qaInitialLine);return;}
if(cmd==='get_settings')return structuredClone(state);
if(cmd==='overlay_update'){if(window.qaDelayNextUpdate){window.qaDelayNextUpdate=false;await new Promise(r=>window.qaReleaseUpdate=r);}state.overlay={...state.overlay,...args.overlay};window.qaEmit('overlay:settings',state.overlay);return structuredClone(state.overlay);}
if(cmd==='overlay_set_locked'){state.overlay.locked=args.locked;return structuredClone(state.overlay);}
if(['overlay_fit_height','overlay_save_position','overlay_hide'].includes(cmd))return;
throw Error('unexpected overlay QA IPC '+cmd);
}};
})();
"""
def main():
 ap=argparse.ArgumentParser();ap.add_argument('out',type=pathlib.Path);ap.add_argument('--chromium',required=True);a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
 srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')));threading.Thread(target=srv.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{srv.server_port}'
 external=[];errors=[];checks={}
 def yes(label,condition=True):assert condition,label;checks[label]=True
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=a.chromium,args=['--mute-audio','--no-sandbox'],headless=True)
  def context(w,h):
   ctx=b.new_context(viewport={'width':w,'height':h},locale='zh-CN',reduced_motion='reduce')
   def route(r):
    if urlsplit(r.request.url).netloc==urlsplit(origin).netloc or r.request.url.startswith(('data:','blob:')):r.continue_()
    else:external.append(r.request.url);r.abort()
   ctx.route('**/*',route);return ctx
  def screenshot(pg,name,root=True):
   pg.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
   if root:pg.locator('.overlay-root').screenshot(path=str(a.out/f'{name}.png'),omit_background=True)
   else:pg.screenshot(path=str(a.out/f'{name}.png'))
  ctx=context(560,300);ctx.add_init_script('window.qaOverlayInitial='+json.dumps(DEFAULT)+';window.qaInitialLine='+json.dumps(LINE,ensure_ascii=False)+';'+BRIDGE)
  pg=ctx.new_page();pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(origin+'/?overlay=1')
  expect(pg.locator('.ov-orig')).to_have_text(LINE['text']);expect(pg.locator('.ov-tr')).to_have_text(LINE['translation'])
  yes('RTL original+translation',pg.locator('.ov-tr').evaluate("e=>getComputedStyle(e).direction")=='rtl')
  pg.mouse.move(1,250);expect(pg.locator('.ov-controls')).to_have_css('opacity','0')
  # Synthetic review wallpaper only; actual card CSS/DOM unchanged.
  pg.add_style_tag(content="html.overlay-window{background:#e5e1d8!important}")
  screenshot(pg,'overlay-normal')
  card=pg.locator('.overlay-card').bounding_box();pg.locator('.ov-orig').hover()
  expect(pg.locator('.ov-controls')).to_have_css('opacity','1')
  tool=pg.locator('.ov-controls').bounding_box();yes('hover rail does not overlap lyrics',tool['y']+tool['height']<=card['y'])
  yes('no resize on hover',pg.locator('.overlay-card').bounding_box()==card)
  screenshot(pg,'overlay-hover')
  btn=lambda n:pg.get_by_role('button',name=n,exact=True)
  btn('切换显示内容').click();expect(pg.locator('.ov-tr')).to_have_count(0)
  btn('切换显示内容').click();expect(pg.locator('.ov-orig')).to_have_count(0)
  expect(pg.locator('.ov-tr')).to_have_text(LINE['translation'])
  btn('切换显示内容').click();expect(pg.locator('.ov-orig')).to_be_visible()
  yes('three display modes')
  pg.evaluate('window.qaDelayNextUpdate=true')
  btn('切换字号').click();expect(pg.locator('.overlay-card')).to_have_class('overlay-card size-l bg-card')
  pg.wait_for_function('Boolean(window.qaReleaseUpdate)')
  btn('切换字号').click();expect(pg.locator('.overlay-card')).to_have_class('overlay-card size-xl bg-card')
  pg.evaluate('window.qaReleaseUpdate()')
  pg.wait_for_function("window.qaMockSettings.overlay.fontSize==='xl'")
  expect(pg.locator('.overlay-card')).to_have_class('overlay-card size-xl bg-card')
  yes('delayed earlier settings event does not roll back two rapid changes')
  pg.evaluate("()=>window.qaEmit('overlay:settings',{width:380,fontSize:'s',alignment:'start'})")
  pg.set_viewport_size({'width':380,'height':300});pg.evaluate('document.activeElement.blur()');pg.mouse.move(1,295)
  expect(pg.locator('.ov-tr')).to_have_css('text-align','start')
  screenshot(pg,'overlay-compact')
  yes('compact width fits',pg.locator('.overlay-card').evaluate("el=>el.scrollWidth<=el.clientWidth+1"))
  long=dict(LINE,text='An extended original synthetic line stays readable on a small window, even when it contains an exceptionallylongunbrokentesttoken and multiple words.',translation='هذه جملة اختبار طويلة لعرض النص دون قطع أو تداخل، حتى عند استخدام نافذة صغيرة مع لغات متعددة.',index=2)
  pg.evaluate("line=>window.qaEmit('subtitle:line',line)",long)
  expect(pg.locator('.ov-orig')).to_have_text(long['text']);yes('long text not truncated',pg.locator('.ov-orig').evaluate("e=>e.scrollHeight<=e.clientHeight+1 && e.scrollWidth<=e.clientWidth+1"))
  screenshot(pg,'overlay-long-rtl')
  pg.evaluate("line=>window.qaEmit('subtitle:line',line)",LINE)
  pg.evaluate("()=>window.qaEmit('overlay:settings',{background:'text',alignment:'center',fontSize:'m'})")
  pg.add_style_tag(content="html.overlay-window{background:linear-gradient(114deg,#f5f4ec 0 43%,#38515a 43% 100%)!important}")
  pg.evaluate('document.activeElement.blur()');pg.mouse.move(1,295);screenshot(pg,'overlay-text-light-dark')
  yes('keyboard revealed controls',btn('切换悬浮窗背景').focus() is None)
  expect(pg.locator('.ov-controls')).to_have_css('opacity','1')
  pg.evaluate('window.qaDelayNextUpdate=true;window.qaReleaseUpdate=null')
  btn('切换悬浮窗宽度').press('Enter');pg.wait_for_function('Boolean(window.qaReleaseUpdate)')
  btn('锁定悬浮窗').press('Enter')
  expect(pg.locator('.overlay-root')).to_have_attribute('data-locked','true');expect(pg.locator('.ov-controls')).to_have_count(0)
  pg.evaluate('window.qaReleaseUpdate()')
  pg.wait_for_function('window.qaMockSettings.overlay.locked===true')
  yes('lock is queued after prior width update',pg.evaluate("window.qaCalls.filter(x=>x.cmd==='overlay_update').slice(-2).map(x=>Object.keys(x.args.overlay)[0]).join(',')==='width,locked'"))
  pg.evaluate("()=>window.qaEmit('overlay:settings',{locked:false})");expect(pg.locator('.ov-controls')).to_have_count(1)
  btn('关闭悬浮字幕').focus();pg.keyboard.press('Escape');yes('keyboard hide IPC',pg.evaluate("window.qaCalls.some(x=>x.cmd==='overlay_hide')"))
  yes('click-through main recovery event')
  ctx.close()
  # Navigate through actual main settings, no mock desktop routes needed.
  for w,h in [(1080,720),(360,400)]:
   ctx=context(w,h);st=fixture('normal');st['settings'].update(overlay=DEFAULT)
   ctx.add_init_script("localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(st,ensure_ascii=False))+");")
   pg=ctx.new_page();pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(origin)
   pg.get_by_role('button',name='设置',exact=True).click()
   dlg=pg.get_by_role('dialog',name='设置');dlg.get_by_role('button',name='悬浮窗',exact=True).click()
   expect(dlg.get_by_role('heading',name='悬浮窗',exact=True)).to_be_visible()
   screenshot(pg,f'overlay-settings-{w}x{h}',False)
   width=dlg.get_by_role('slider',name='悬浮窗宽度');width.press('Home')
   expect(width).to_have_value('320')
   dlg.get_by_role('button',name='随语言',exact=True).click();expect(dlg.locator('.overlay-preview .overlay-card')).to_have_attribute('data-align','start')
   dlg.get_by_role('button',name='半透明',exact=True).click()
   opacity=dlg.get_by_role('slider',name='悬浮字幕背景不透明度');opacity.press('Home')
   expect(dlg.locator('.overlay-preview .overlay-card')).to_have_css('background-color','rgba(19, 20, 22, 0.3)')
   dlg.get_by_role('button',name='仅文字',exact=True).click();expect(opacity).to_have_count(0)
   lock=dlg.get_by_role('switch',name='悬浮字幕鼠标穿透');lock.click();expect(lock).to_have_attribute('aria-checked','true');lock.click()
   dlg.get_by_role('button',name='重置',exact=True).click()
   show=dlg.get_by_role('switch',name='显示悬浮窗');show.click();expect(show).to_have_attribute('aria-checked','true');show.click()
   yes(f'dedicated settings controls and live swatch {w}x{h}')
   s=pg.evaluate("JSON.parse(localStorage.getItem('floatlyric-mock-v2')).settings.overlay")
   yes(f'persisted overlay settings {w}',s['width']==320 and s['alignment']=='start' and s['background']=='text' and not s['locked'])
   ctx.close()
  b.close()
 yes('no external requests or page exceptions',not external and not errors)
 srv.shutdown()
 (a.out/'checks.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2))
 print(json.dumps(checks,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
