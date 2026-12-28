"""Actual production UI transport and two independent provider detail screens.
Alternative B applies a CSS-only review style, not shipped. No audio or remote API."""
import argparse,functools,json,pathlib,threading
from urllib.parse import urlsplit
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
from folio_smoke import ROOT,Handler,fixture
def main():
 ap=argparse.ArgumentParser();ap.add_argument('out',type=pathlib.Path);ap.add_argument('--chromium',required=True);a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
 srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')));threading.Thread(target=srv.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{srv.server_port}'
 state=fixture('normal');doc=state['subs']['folio-1'];doc.update(sourceLang='de',targetLang='العربية');state['settings'].update(targetLang='العربية')
 for line,de,ar in zip(doc['lines'],['Das Fenster ist offen.','Die Lampe leuchtet.','Der Tisch ist leer.'],['النافذة مفتوحة.','المصباح مضيء.','الطاولة فارغة.']):line.update(text=de,translation=ar)
 metrics=[];external=[];errors=[]
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=a.chromium,headless=True,args=['--mute-audio','--no-sandbox'])
  ctx=b.new_context(viewport={'width':1080,'height':720},locale='zh-CN',reduced_motion='reduce')
  ctx.add_init_script("localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(state))+");")
  def route(r):
   if urlsplit(r.request.url).netloc==urlsplit(origin).netloc or r.request.url.startswith(('data:','blob:')):r.continue_()
   else:external.append(r.request.url);r.abort()
  ctx.route('**/*',route);pg=ctx.new_page();pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(origin)
  btn=lambda label:pg.get_by_role('button',name=label,exact=True)
  pg.locator('.folio-line').nth(1).click();expect(pg.locator('.is-current')).to_contain_text('Die Lampe leuchtet.')
  def measure(name):
   pg.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r))))")
   pg.wait_for_function("""()=>{let a=document.querySelector('.is-current'),p=document.querySelector('.folio-scroll');if(!a||!p||p.clientHeight<100)return false;let x=a.getBoundingClientRect(),r=p.getBoundingClientRect();return x.top>=r.top-1&&x.bottom<=r.bottom+1}""")
   m=pg.evaluate("""()=>{let r=e=>{let x=e.getBoundingClientRect();return {left:x.left,right:x.right,top:x.top,bottom:x.bottom,w:x.width,h:x.height}};let play=r(document.querySelector('.folio-play'));let all=[...document.querySelectorAll('.folio-deck button,.folio-range')].filter(e=>e.checkVisibility()).map(e=>({label:e.getAttribute('aria-label'),...r(e)}));return {w:innerWidth,h:innerHeight,docW:document.documentElement.scrollWidth,docH:document.documentElement.scrollHeight,center:(play.left+play.right)/2,all}}""")
   assert abs(m['center']-m['w']/2)<1 and m['w']==m['docW'] and m['h']==m['docH'],m
   assert all(0<=x['left']<=x['right']<=m['w'] and x['bottom']<=m['h'] and x['w']>=35 and x['h']>=25 for x in m['all']),m
   for i,x in enumerate(m['all']):
    for y in m['all'][i+1:]:
     assert min(x['right'],y['right'])-max(x['left'],y['left'])<1 or min(x['bottom'],y['bottom'])-max(x['top'],y['top'])<1,(x,y)
   seek=m['all'][0]; assert seek['w']>=(170 if m['w']<=520 else 200),m
   metrics.append([name,m]);pg.mouse.click(5,5);pg.mouse.move(5,5);pg.screenshot(path=str(a.out/f'{name}.png'))
  measure('A-desktop')
  btn('收起封面').focus();pg.keyboard.press('Enter');expect(btn('显示封面')).to_be_focused();measure('A-lyrics-only')
  btn('音量').click();slider=pg.get_by_role('slider',name='调整音量');expect(slider).to_be_focused()
  slider.press('Home');expect(slider).to_have_value('0');pg.wait_for_function('document.querySelector("audio").volume===0')
  slider.press('ArrowRight');pg.wait_for_function('document.querySelector("audio").volume===.01')
  slider.press('End');pg.wait_for_function('document.querySelector("audio").volume===1')
  pg.screenshot(path=str(a.out/'A-volume.png'));pg.keyboard.press('Escape');expect(btn('音量')).to_be_focused()
  pg.set_viewport_size({'width':360,'height':400});expect(pg.locator('.folio-record')).to_be_hidden();measure('A-compact')
  btn('音量').click();pg.get_by_role('slider',name='调整音量').press('Home');pg.wait_for_function('document.querySelector("audio").volume===0')
  box=pg.get_by_role('dialog',name='音量').bounding_box();assert box['x']>=0 and box['x']+box['width']<=360
  pg.get_by_role('slider',name='调整音量').press('End');pg.wait_for_function('document.querySelector("audio").volume===1')
  pg.keyboard.press('Escape')
  btn('更多字幕操作').click();pg.keyboard.press('Escape')
  btn('显示封面').click();expect(pg.locator('.folio-record')).to_be_visible();measure('A-compact-reveal')
  pg.set_viewport_size({'width':1080,'height':720});preview=pg.add_style_tag(path=str(ROOT/'qa/transport-strip-preview.css'));expect(pg.locator('.folio-record')).to_be_hidden();measure('B-lyrics-only')
  btn('显示封面').click();expect(pg.locator('.folio-record')).to_be_visible();measure('B-desktop')
  btn('播放').click();expect(btn('暂停')).to_be_visible();btn('暂停').click()
  preview.evaluate('(e)=>e.remove()')
  # Actual service forms, all keys blank and no connection test called.
  btn('设置').click();btn('服务连接').click();pg.mouse.move(5,5);pg.screenshot(path=str(a.out/'services-overview.png'))
  for kind in ['asr','translate']:
   pg.locator(f'[data-service="{kind}"]').click();expect(pg.locator(f'#{kind}-provider')).to_be_visible()
   expect(pg.get_by_role('textbox',name='API Key')).to_have_value('')
   pg.locator('.advanced summary').click();expect(pg.locator(f'#{kind}-base')).to_be_visible()
   pg.wait_for_function("document.querySelector('.advanced').open&&document.querySelector('.pref-sheet').clientHeight>=620")
   assert pg.locator('.field-value').inner_text()==('ElevenLabs 原生 Speech to Text' if kind=='asr' else 'OpenAI Chat Completions')
   pg.screenshot(path=str(a.out/f'{kind}-preset.png'))
   if kind=='asr':
    pg.locator('#asr-provider').select_option('gemini')
    pg.locator('.advanced summary').click();expect(pg.locator('.field-value')).to_have_text('Gemini 原生 generateContent')
    pg.wait_for_function("document.querySelector('.advanced').open&&document.querySelector('.pref-sheet').clientHeight>=620");pg.screenshot(path=str(a.out/'asr-gemini.png'))
   pg.locator(f'#{kind}-provider').select_option('custom')
   expect(pg.locator(f'#{kind}-base')).to_have_value('');expect(pg.get_by_role('textbox',name='API Key')).to_have_value('')
   expect(pg.locator('.field-value')).to_have_text('OpenAI 兼容 Audio Transcriptions' if kind=='asr' else 'OpenAI Chat Completions')
   expect(btn('测试连接')).to_be_disabled();pg.wait_for_function("document.querySelector('.advanced').open&&document.querySelector('.pref-sheet').clientHeight>=620");pg.screenshot(path=str(a.out/f'{kind}-custom.png'))
   btn('服务连接').first.click()
  assert not external and not errors,(external,errors);b.close()
 srv.shutdown();(a.out/'geometry.json').write_text(json.dumps(metrics,ensure_ascii=False,indent=2));print('PASS: A/B transport alignment and no overlapping hit-targets; 360×400, actual audio.volume keyboard; independent native/custom protocols; no remote calls.')
if __name__=='__main__':main()
