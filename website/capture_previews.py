"""Capture actual development UI from its local production build; no providers, music, or live site."""
import argparse,functools,json,threading,sys
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
from PIL import Image
sys.dont_write_bytecode=True
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'qa'))
from folio_smoke import fixture,Handler
def main():
 a=argparse.ArgumentParser();a.add_argument('--chromium',required=True);args=a.parse_args()
 data=json.loads((HERE/'preview-lines.json').read_text());out=HERE/'previews';out.mkdir(exist_ok=True)
 srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(HERE.parent/'dist')))
 threading.Thread(target=srv.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{srv.server_port}'
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-sandbox','--mute-audio'])
  for lang,translated in data['translations'].items():
   target='es' if lang=='en' else lang
   state=fixture('normal');doc=state['subs']['folio-1'];doc.update(sourceLang='en',targetLang=target)
   state['settings'].update(targetLang=target)
   for line,orig,tr in zip(doc['lines'],data['original'],translated): line.update(text=orig,translation=tr)
   # English UI on all examples, including languages not offered as development UI.
   ctx=browser.new_context(viewport={'width':1080,'height':720},locale='en-US',reduced_motion='reduce')
   ctx.add_init_script("localStorage.setItem('floatlyric-ui-locale-v1','en');localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(state,ensure_ascii=False))+");")
   external=[]
   def route(r):
    if urlsplit(r.request.url).netloc==urlsplit(origin).netloc or r.request.url.startswith(('data:','blob:')):r.continue_()
    else:external.append(r.request.url);r.abort()
   ctx.route('**/*',route);pg=ctx.new_page();pg.goto(origin)
   pg.locator('.folio-line').nth(1).click();expect(pg.locator('.is-current')).to_contain_text(data['original'][1])
   expect(pg.locator('.folio-orig')).to_have_text(data['original'])
   assert translated[1] in pg.locator('.is-current').inner_text(),lang
   pg.mouse.move(5,5);pg.wait_for_function("document.fonts.status==='loaded'")
   pg.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
   import io
   png=pg.screenshot()
   Image.open(io.BytesIO(png)).convert('RGB').save(out/f'{lang}.webp',quality=76,method=6)
   assert not external,external
   ctx.close();print(lang,'OK',flush=True)
  browser.close()
 srv.shutdown();srv.server_close()
if __name__=='__main__':main()
