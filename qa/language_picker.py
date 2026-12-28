"""Actual nested language pages, licensed region SVGs, keyboard and live UI locale."""
import argparse,functools,json,pathlib,threading
from urllib.parse import urlsplit
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
from folio_smoke import ROOT,Handler,fixture

def main():
 ap=argparse.ArgumentParser();ap.add_argument('out',type=pathlib.Path);ap.add_argument('--chromium',required=True);ap.add_argument('--early',action='store_true');a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
 srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')));threading.Thread(target=srv.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{srv.server_port}'
 dictionaries={f.stem:json.loads(f.read_text()) for f in (ROOT/'src/lib/locales').glob('*.json')};dictionaries['zh-Hans']={}
 state=fixture('normal');state['settings']['targetLang']='ar';doc=state['subs']['folio-1'];doc.update(targetLang='ar',sourceLang='de')
 doc['lines'][0].update(text='Das Fenster ist offen.',translation='النافذة مفتوحة.')
 choices=['en','zh-Hans','zh-Hant','ar','es','pt','de','pl','ru','it','fr','ja','ko']
 if not a.early:choices+=['id','vi','th','ms','fil']
 checks=[];errors=[];external=[]
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=a.chromium,headless=True,args=['--mute-audio'])
  for w,h,initial,touch in [(1080,720,'zh-Hans',False),(360,400,'zh-Hans',True),(1080,720,'ar',False),(360,400,'ar',True)]:
   ctx=b.new_context(viewport=dict(width=w,height=h),locale='zh-CN',has_touch=touch,reduced_motion='reduce')
   ctx.add_init_script("if(!localStorage.getItem('qa-picker')){localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(state))+");localStorage.setItem('floatlyric-ui-locale-v1',"+json.dumps(initial)+");localStorage.setItem('qa-picker','1');}")
   def route(r):
    if urlsplit(r.request.url).netloc==urlsplit(origin).netloc or r.request.url.startswith(('data:','blob:')):r.continue_()
    else:external.append(r.request.url);r.abort()
   ctx.route('**/*',route);pg=ctx.new_page();pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(origin)
   t=lambda k,lang=initial:dictionaries[lang].get(k,k)
   pg.get_by_role('button',name=t('设置'),exact=True).click();dlg=pg.locator('.settings-hub')
   dlg.get_by_role('button',name=t('显示与动效'),exact=True).click()
   entry=dlg.locator('#ui-locale');expect(entry).to_be_visible();entry.click();lst=dlg.get_by_role('listbox')
   expect(lst).to_be_visible();expect(lst.get_by_role('option')).to_have_count(len(choices)+1)
   expect(lst.locator(f'[data-language-option="{initial}"]')).to_be_focused()
   expect(lst.locator(f'[data-language-option="{initial}"]')).to_have_attribute('aria-selected','true')
   assert lst.locator('[data-language-option=ar] .language-mark').get_attribute('data-region')=='neutral'
   assert lst.locator('[data-language-option=en] .language-mark').get_attribute('data-region')=='neutral'
   assert lst.locator('[data-language-option=ja] .language-mark').get_attribute('data-region')=='JP'
   assert lst.locator('[data-language-option=ko] .language-mark').get_attribute('data-region')=='KR'
   pg.wait_for_function("Array.from(document.querySelectorAll('.language-mark img')).every(i=>i.complete&&i.naturalWidth>0)")
   # The list itself scrolls; the heading/back affordance stays on screen.
   pg.screenshot(path=str(a.out/f'{initial}-{w}-ui-picker.png'))
   lst.locator('[aria-selected=true]').press('End')
   last=lst.locator('[data-language-option]').last;expect(last).to_be_focused();expect(lst.locator('[aria-selected=true]')).to_have_attribute('data-language-option',initial)
   expect(dlg.locator('.pane-heading h3')).to_be_visible()
   assert last.evaluate("e=>{const l=e.closest('.language-list').getBoundingClientRect(),r=e.getBoundingClientRect();return r.top>=l.top-1&&r.bottom<=l.bottom+1}")
   pg.screenshot(path=str(a.out/f'{initial}-{w}-ui-picker-end.png'))
   if w==1080:
    pg.set_viewport_size(dict(width=360,height=400))
    expect(dlg.locator('.pane-heading h3')).to_be_visible()
    expect(last).to_be_focused()
    assert pg.evaluate("document.documentElement.scrollWidth===innerWidth")
    pg.set_viewport_size(dict(width=w,height=h))
   # Activate only one row; selecting a different locale leaves selected check,
   # current lyric target and original translation unchanged.
   target_ui='fil' if not a.early else 'ja'
   lst.locator(f'[data-language-option="{target_ui}"]').click()
   expect(pg.locator('html')).to_have_attribute('lang',target_ui);expect(lst.locator('[aria-selected=true]')).to_have_attribute('data-language-option',target_ui)
   pg.screenshot(path=str(a.out/f'{initial}-{w}-selected-sea.png'))
   assert pg.evaluate("localStorage.getItem('floatlyric-ui-locale-v1')")==target_ui
   assert pg.evaluate("JSON.parse(localStorage.getItem('floatlyric-mock-v2')).settings.targetLang")=='ar'
   back=dlg.get_by_role('button',name=dictionaries[target_ui]['返回显示与动效'],exact=True);expect(back).to_be_visible();back.click();expect(entry).to_be_focused()
   # Compact return-to-index, then target list with regional dialect distinctions.
   if w==360:dlg.get_by_role('button',name=dictionaries[target_ui]['返回设置分类'],exact=True).click()
   dlg.get_by_role('button',name=dictionaries[target_ui]['歌词'],exact=True).click();target_entry=dlg.locator('#target-lang');target_entry.click();lst=dlg.get_by_role('listbox')
   expect(lst.get_by_role('option')).to_have_count(34)
   assert lst.locator('[data-language-option=ar] .language-mark').get_attribute('data-region')=='neutral'
   for code,region in [('ar-EG','EG'),('ar-LB','LB'),('ar-SA','SA'),('ar-MA','MA'),('pt-BR','BR'),('pt-PT','PT'),('es-ES','ES')]:
    assert lst.locator(f'[data-language-option="{code}"] .language-mark').get_attribute('data-region')==region
   assert lst.locator('[data-language-option=es-419] .language-mark').get_attribute('data-region')=='neutral'
   lst.locator('[data-language-option=ar-EG]').click();expect(lst.locator('[aria-selected=true]')).to_have_attribute('data-language-option','ar-EG')
   pg.screenshot(path=str(a.out/f'{initial}-{w}-target-dialects.png'))
   pg.wait_for_function("JSON.parse(localStorage.getItem('floatlyric-mock-v2')).settings.targetLang==='ar-EG'")
   assert pg.evaluate("localStorage.getItem('floatlyric-ui-locale-v1')")==target_ui
   pg.keyboard.press('Escape');expect(target_entry).to_be_focused()
   target_entry.click();lst=dlg.get_by_role('listbox');lst.locator('[data-language-option="__custom__"]').click()
   field=dlg.locator('.custom-language');expect(field).to_be_focused();field.fill('Wolof');field.press('Enter')
   pg.wait_for_function("JSON.parse(localStorage.getItem('floatlyric-mock-v2')).settings.targetLang==='Wolof'")
   dlg.get_by_role('button',name=dictionaries[target_ui]['关闭设置'],exact=True).click()
   expect(pg.locator('.folio-orig').first).to_have_text('Das Fenster ist offen.')
   expect(pg.locator('.folio-tr').first).to_have_text('النافذة مفتوحة.')
   pg.reload();expect(pg.locator('html')).to_have_attribute('lang',target_ui)
   assert pg.evaluate("document.documentElement.scrollWidth===innerWidth")
   if initial=='zh-Hans' and w==1080:
    pg.get_by_role('button',name=dictionaries[target_ui]['设置'],exact=True).click()
    dlg.get_by_role('button',name=dictionaries[target_ui]['显示与动效'],exact=True).click()
    dlg.locator('#ui-locale').click();dlg.locator('[data-language-option=zh-Hans]').click()
    dlg.get_by_role('button',name='歌词',exact=True).click();dlg.locator('#target-lang').click()
    dlg.locator('[data-language-option=ar-EG]').click()
    pg.screenshot(path=str(a.out/'zh-Hans-1080-target-regions.png'))
   checks.append(f'{initial} {w}x{h}: nested picker, neutral/region marks, keyboard, focus return, target independence, locale persistence')
   ctx.close()
  b.close()
 srv.shutdown();(a.out/'results.json').write_text(json.dumps({'checks':checks,'external':external,'errors':errors},ensure_ascii=False,indent=2));print(checks);assert not external and not errors,(external,errors)
if __name__=='__main__':main()
