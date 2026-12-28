"""Production main toolbar review; synthetic local cues only. --before captures
the exact previous production bundle with the identical fixture and viewports."""
import argparse, functools, json, pathlib, threading
from http.server import ThreadingHTTPServer
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
from folio_smoke import ROOT, Handler, fixture

def main():
 ap=argparse.ArgumentParser();ap.add_argument('out',type=pathlib.Path);ap.add_argument('--chromium',required=True);ap.add_argument('--dist',type=pathlib.Path,default=ROOT/'dist');ap.add_argument('--before',action='store_true');a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
 srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(a.dist)));threading.Thread(target=srv.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{srv.server_port}'
 state=fixture('normal');doc=state['subs']['folio-1'];doc.update(sourceLang='de',targetLang='العربية');state['settings'].update(targetLang='العربية',motion='off')
 for line,de,ar in zip(doc['lines'],['Das Fenster ist offen.','Die Lampe leuchtet.','Der Tisch ist leer.'],['النافذة مفتوحة.','المصباح مضيء.','الطاولة فارغة.']):line.update(text=de,translation=ar)
 checks={};metrics=[];errors=[];ext=[]
 def yes(k,v=True):assert v,k;checks[k]=True
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=a.chromium,headless=True,args=['--no-sandbox','--mute-audio'])
  def create(w=1080,h=720,touch=False,rtl=False):
   ctx=b.new_context(viewport=dict(width=w,height=h),locale='zh-CN',reduced_motion='reduce',has_touch=touch)
   ctx.add_init_script("localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(state,ensure_ascii=False))+");")
   def route(r):
    if urlsplit(r.request.url).netloc==urlsplit(origin).netloc or r.request.url.startswith(('data:','blob:')):r.continue_()
    else:ext.append(r.request.url);r.abort()
   ctx.route('**/*',route);pg=ctx.new_page();pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(origin)
   if rtl:pg.evaluate("document.documentElement.dir='rtl'")
   pg.locator('.folio-line').nth(1).click();expect(pg.locator('.is-current')).to_contain_text('Die Lampe leuchtet.')
   return ctx,pg
  def snap(pg,n):
   pg.mouse.move(2,2);pg.evaluate('document.activeElement.blur()')
   pg.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r))))")
   pg.screenshot(path=str(a.out/f'{"before" if a.before else "after"}-{n}.png'))
  ctx,pg=create();btn=lambda n:pg.get_by_role('button',name=n,exact=True)
  snap(pg,'wide')
  btn('收起封面').focus();pg.keyboard.press('Enter');expect(btn('显示封面')).to_be_focused();snap(pg,'lyrics-only')
  pg.set_viewport_size({'width':360,'height':400});expect(pg.locator('.folio-record')).to_be_hidden();snap(pg,'compact')
  if a.before:ctx.close();b.close();srv.shutdown();return
  def geometry(pg,label,minw=28):
   pg.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
   z=pg.evaluate("""()=>{const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,w:r.width,h:r.height}};const bar=rect(document.querySelector('.folio-head'));const hit=[...document.querySelectorAll('.folio-head button,.folio-head .language-link')].filter(e=>e.checkVisibility()).map(e=>({name:e.getAttribute('aria-label')||'语言',...rect(e)}));return {w:innerWidth,h:innerHeight,docW:document.documentElement.scrollWidth,bar,hit}}""")
   assert z['w']==z['docW'],(label,z)
   assert all(0<=r['left']<=r['right']<=z['w']+1 and r['w']>=minw and r['h']>=30 and z['bar']['top']-1<=r['top']<=r['bottom']<=z['bar']['bottom']+1 for r in z['hit']),(label,z)
   for i,x in enumerate(z['hit']):
    for y in z['hit'][i+1:]:assert min(x['right'],y['right'])-max(x['left'],y['left'])<=1 or min(x['bottom'],y['bottom'])-max(x['top'],y['top'])<=1,(label,x,y)
   metrics.append([label,z]);yes(label)
  geometry(pg,'360 compact geometry')
  yes('drag region belongs only to title/spacer, not controls',pg.locator('.toolbar-title-space[data-tauri-drag-region]').count()==1 and pg.locator('.folio-head button[data-tauri-drag-region]').count()==0)
  btn('悬浮字幕').click();expect(btn('锁定悬浮窗')).to_be_visible();geometry(pg,'360 compact overlay open')
  btn('锁定悬浮窗').click();expect(btn('解锁悬浮窗')).to_be_visible();snap(pg,'compact-locked');geometry(pg,'360 compact lock recovery')
  btn('解锁悬浮窗').click();btn('悬浮字幕').click()
  btn('曲目列表').focus();pg.keyboard.press('Enter');expect(pg.get_by_role('dialog',name='曲目列表')).to_be_visible();expect(pg.locator('.folio-library-song[aria-current=true]')).to_be_focused()
  expect(pg.get_by_role('dialog',name='曲目列表').get_by_role('button',name='导入',exact=True)).to_be_visible()
  pg.keyboard.press('Escape');expect(btn('曲目列表')).to_be_focused();yes('library/import keyboard and focus recovery')
  l=pg.get_by_role('combobox',name='译文语言');l.select_option('English');expect(pg.locator('.translation-action')).to_contain_text('English');expect(pg.locator('.folio-tr').first).to_have_text('النافذة مفتوحة.')
  l.select_option('العربية');yes('single target language control does not alter existing translation')
  btn('更多字幕操作').focus();pg.keyboard.press('Enter');menu=pg.get_by_role('menu',name='歌词工具');expect(menu).to_be_visible();expect(pg.get_by_role('menuitem',name='编辑字幕')).to_be_focused()
  box=menu.bounding_box();assert box['x']>=0 and box['x']+box['width']<=360
  pg.keyboard.press('ArrowDown');pg.keyboard.press('Enter');expect(pg.get_by_role('dialog',name='歌词校时')).to_be_visible();pg.keyboard.press('Escape');pg.keyboard.press('Escape');expect(btn('更多字幕操作')).to_be_focused()
  yes('lyric overflow keyboard menus and no offscreen popover')
  btn('设置').click();expect(pg.get_by_role('dialog',name='设置')).to_be_visible();snap(pg,'compact-settings');pg.keyboard.press('Escape');expect(btn('设置')).to_be_focused()
  btn('显示封面').click();expect(pg.locator('.folio-record')).to_be_visible();geometry(pg,'360 manually restored pane');snap(pg,'compact-restored')
  pg.set_viewport_size({'width':1080,'height':720});expect(pg.locator('.folio-record')).to_be_hidden();btn('显示封面').click();expect(pg.locator('.folio-record')).to_be_visible()
  geometry(pg,'wide restored dynamically');expect(pg.locator('.is-current')).to_contain_text('Die Lampe leuchtet.')
  btn('设置').click();snap(pg,'wide-settings');pg.keyboard.press('Escape')
  yes('no duplicate language or tools after resizing',pg.get_by_role('combobox',name='译文语言').count()==1 and btn('更多字幕操作').count()==1)
  ctx.close()
  for w,h in [(1440,900),(900,600),(740,500),(521,450),(420,420)]:
   ctx,pg=create(w,h);geometry(pg,f'{w}x{h} topbar');ctx.close()
  ctx,pg=create(360,400,rtl=True,touch=True);geometry(pg,'RTL touch min 360',34)
  btn=lambda n:pg.get_by_role('button',name=n,exact=True)
  btn('悬浮字幕').tap();geometry(pg,'RTL touch and overlay lock',34);snap(pg,'rtl-touch-locked')
  btn('更多字幕操作').tap();expect(pg.get_by_role('menu',name='歌词工具')).to_be_visible();r=pg.get_by_role('menu',name='歌词工具').bounding_box();assert r['x']>=0 and r['x']+r['width']<=360
  yes('RTL popover opens on-screen and glyph buttons remain touchable')
  ctx.close();b.close()
 yes('no remote requests and no browser errors',not ext and not errors)
 srv.shutdown();(a.out/'header-checks.json').write_text(json.dumps(dict(checks=checks,metrics=metrics),ensure_ascii=False,indent=2));print(json.dumps(checks,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
