"""Production language search at normal and minimum dimensions, local fixtures only."""
import argparse,functools,json,pathlib,threading
from urllib.parse import urlsplit
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
from folio_smoke import ROOT,Handler,fixture

def main():
 ap=argparse.ArgumentParser();ap.add_argument('out',type=pathlib.Path);ap.add_argument('--chromium',required=True);a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
 srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')));threading.Thread(target=srv.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{srv.server_port}'
 dictionaries={f.stem:json.loads(f.read_text()) for f in (ROOT/'src/lib/locales').glob('*.json')};dictionaries['zh-Hans']={}
 targets=json.loads((ROOT/'src/lib/languageTargets.json').read_text());byid={v['id']:v for v in targets}
 state=fixture('normal');state['settings']['targetLang']='ar';state['subs']['folio-1']['lines'][0].update(text='Das Fenster ist offen.',translation='النافذة مفتوحة.')
 ui_order=['system','zh-Hans','zh-Hant','en','fil','fr','de','id','it','ja','ko','ms','pl','pt','ru','es','th','vi','ar']
 target_order=['my','zh-Hans','zh-Hant','en','fil','fr','de','hi','id','it','ja','km','ko','lo','ms','fa','pl','pt','pt-BR','pt-PT','ru','es','es-419','es-ES','sw','th','tr','vi','ar','ar-EG','ar-LB','ar-MA','ar-SA','__custom__']
 dialects=['ar','ar-EG','ar-LB','ar-MA','ar-SA']
 checks=[];errors=[];external=[];count=0
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=a.chromium,headless=True,args=['--mute-audio'])
  for w,h,initial in [(1080,720,'zh-Hans'),(360,400,'zh-Hans'),(1080,720,'ar'),(360,400,'ar')]:
   ctx=b.new_context(viewport=dict(width=w,height=h),locale='zh-CN',has_touch=w==360,reduced_motion='reduce')
   ctx.add_init_script("if(!localStorage.getItem('qa-search')){localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(state))+");localStorage.setItem('floatlyric-ui-locale-v1',"+json.dumps(initial)+");localStorage.setItem('qa-search','1');}")
   def route(r):
    if urlsplit(r.request.url).netloc==urlsplit(origin).netloc or r.request.url.startswith(('data:','blob:')):r.continue_()
    else:external.append(r.request.url);r.abort()
   ctx.route('**/*',route);pg=ctx.new_page();pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(origin)
   ov=ctx.new_page();ov.on('pageerror',lambda e:errors.append(str(e)));ov.goto(origin+'/?overlay=1')
   pg.bring_to_front()
   t=lambda k,lang=initial:dictionaries[lang].get(k,k)
   pg.get_by_role('button',name=t('设置'),exact=True).click();dlg=pg.locator('.settings-hub');dlg.get_by_role('button',name=t('显示与动效'),exact=True).click()
   entry=dlg.locator('#ui-locale');entry.click();lst=dlg.get_by_role('listbox');field=dlg.get_by_role('searchbox',name=t('搜索语言'))
   expect(field).to_have_attribute('placeholder',t('搜索语言'))
   def ids():return lst.get_by_role('option').evaluate_all('els=>els.map(e=>e.dataset.languageOption)')
   def query(q,wanted=None,must=None):
    nonlocal count
    field.fill(q);actual=ids();count+=1
    if wanted is not None:assert actual==wanted,(q,actual,wanted)
    if must:assert must in actual,(q,actual,must)
    return actual
   def clear(order):
    dlg.locator('.language-search-clear').click();expect(field).to_be_focused();expect(field).to_have_value('');assert ids()==order
   def geometry():
    assert pg.evaluate("""()=>{const f=document.querySelector('.language-search'),l=document.querySelector('.language-list'),r=f.getBoundingClientRect(),s=l.getBoundingClientRect();const before=r.top;l.scrollTop=l.scrollHeight;return r.bottom<=s.top+1&&s.height>=48&&f.getBoundingClientRect().top===before&&document.documentElement.scrollWidth===innerWidth&&l.scrollWidth<=l.clientWidth+1}""")
   assert ids()==ui_order
   pg.screenshot(path=str(a.out/f'{initial}-{w}-empty-search.png'));geometry()
   if initial=='zh-Hans' and w==1080:
    for id in ui_order[1:]:
     for q in [id,byid[id]['nativeName'],byid[id]['englishName']]:query(q,must=id)
   query('中文',['zh-Hans','zh-Hant']);query('TIENG VIET',['vi'])
   if initial=='zh-Hans' and w==360:pg.screenshot(path=str(a.out/'compact-vietnamese-filter.png'))
   query('xxxxzzz',[]);expect(dlg.locator('.language-no-results')).to_have_text(t('未找到匹配的语言'))
   if initial=='zh-Hans' and w==1080:pg.screenshot(path=str(a.out/'no-results.png'))
   field.press('Escape');expect(field).to_have_value('');expect(field).to_be_focused();assert ids()==ui_order
   query('Chinese',['zh-Hans','zh-Hant']);field.press('Home');assert field.evaluate('e=>e.selectionStart')==0;field.press('End');assert field.evaluate('e=>e.selectionStart')==7
   expect(field).to_be_focused();field.press('ArrowDown');expect(lst.locator('[data-language-option=zh-Hans]')).to_be_focused()
   pg.keyboard.press('End');expect(lst.locator('[data-language-option=zh-Hant]')).to_be_focused()
   pg.keyboard.press('Escape');expect(field).to_be_focused();assert ids()==ui_order
   # Switch by a localized name, retain the selected check and query, and keep
   # the actual detached overlay and target setting independent.
   query('德语',['de']) if initial=='zh-Hans' else query('الألمانية',['de'])
   lst.locator('[data-language-option=de]').click();expect(pg.locator('html')).to_have_attribute('lang','de');expect(ov.locator('html')).to_have_attribute('lang','de')
   expect(lst.locator('[aria-selected=true]')).to_have_attribute('data-language-option','de')
   field=dlg.get_by_role('searchbox',name=dictionaries['de']['搜索语言'])
   clear(ui_order)
   assert pg.evaluate("JSON.parse(localStorage.getItem('floatlyric-mock-v2')).settings.targetLang")=='ar'
   query(initial,must=initial);lst.locator(f'[data-language-option="{initial}"]').click();expect(pg.locator('html')).to_have_attribute('lang',initial);expect(ov.locator('html')).to_have_attribute('lang',initial)
   field=dlg.get_by_role('searchbox',name=t('搜索语言'));clear(ui_order)
   field.press('Escape');expect(entry).to_be_focused()
   if w==360:dlg.get_by_role('button',name=t('返回设置分类'),exact=True).click()
   dlg.get_by_role('button',name=t('歌词'),exact=True).click();target_entry=dlg.locator('#target-lang');target_entry.click();lst=dlg.get_by_role('listbox');field=dlg.get_by_role('searchbox',name=t('搜索语言'))
   assert ids()==target_order;geometry()
   if initial=='zh-Hans' and w==1080:
    for row in targets:
     for q in [row['id'],row['nativeName'],row['englishName']]:query(q,must=row['id'])
   query('Arabic',dialects);query('العَرَبِيَّة',dialects);query('阿拉伯语',dialects)
   if initial=='zh-Hans' and w==1080:pg.screenshot(path=str(a.out/'target-arabic-filter.png'))
   if initial=='ar':
    query('العربية',dialects);pg.screenshot(path=str(a.out/f'ar-{w}-target-filter.png'))
   expect(lst.locator('[aria-selected=true]')).to_have_attribute('data-language-option','ar')
   query('Egypt',['ar-EG']);query('ar_EG',['ar-EG']);query('مصري',['ar-EG']);query('Darija',['ar-MA'])
   query('zh-Hans',['zh-Hans']);query('thai',['th']);query('TIENG VIET',['vi']);query('custom',['__custom__'])
   query('xxxnotfound',[]);expect(dlg.locator('.language-no-results')).to_have_text(t('未找到匹配的语言'));clear(target_order)
   query('Arabic',dialects);field.press('ArrowDown');expect(lst.locator('[data-language-option=ar]')).to_be_focused()
   lst.locator('[data-language-option=ar-EG]').click();expect(lst.locator('[aria-selected=true]')).to_have_attribute('data-language-option','ar-EG')
   pg.wait_for_function("JSON.parse(localStorage.getItem('floatlyric-mock-v2')).settings.targetLang==='ar-EG'")
   assert pg.evaluate("localStorage.getItem('floatlyric-ui-locale-v1')")==initial
   pg.keyboard.press('Escape');expect(field).to_have_value('');assert ids()==target_order
   pg.keyboard.press('Escape');expect(target_entry).to_be_focused()
   dlg.get_by_role('button',name=t('关闭设置'),exact=True).click();pg.reload();expect(pg.locator('html')).to_have_attribute('lang',initial)
   assert pg.evaluate("JSON.parse(localStorage.getItem('floatlyric-mock-v2')).settings.targetLang")=='ar-EG'
   expect(pg.locator('.folio-orig').first).to_have_text('Das Fenster ist offen.')
   expect(pg.locator('.folio-tr').first).to_have_text('النافذة مفتوحة.')
   checks.append(f'{initial} {w}x{h}: filtering, sticky search, labels, keyboard, clear, selection and persistence, unchanged lyrics/overlay')
   ctx.close()
  b.close()
 srv.shutdown();result={'checks':checks,'queries':count,'external':external,'errors':errors};(a.out/'results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2));print(result);assert not external and not errors
if __name__=='__main__':main()
