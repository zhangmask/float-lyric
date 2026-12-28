"""UI locale switch must not affect playback, target dialect or stored lyric data."""
import argparse, functools, json, pathlib, threading
from urllib.parse import urlsplit
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect
from folio_smoke import ROOT, Handler, fixture

def main():
 ap=argparse.ArgumentParser();ap.add_argument('out',type=pathlib.Path);ap.add_argument('--chromium',required=True);a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
 srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')));threading.Thread(target=srv.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{srv.server_port}'
 dictionaries={f.stem:json.loads(f.read_text()) for f in (ROOT/'src/lib/locales').glob('*.json')};dictionaries['zh-Hans']={}
 state=fixture('normal');state['settings'].update(targetLang='العربية')
 doc=state['subs']['folio-1'];doc.update(sourceLang='de',targetLang='العربية')
 for line,orig,tr in zip(doc['lines'],['Das Fenster ist offen.','Die Lampe leuchtet.','Der Tisch ist leer.'],['النافذة مفتوحة.','المصباح مضيء.','الطاولة فارغة.']):line.update(text=orig,translation=tr)
 checks=[];external=[];errors=[]
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=a.chromium,headless=True,args=['--mute-audio'])
  ctx=browser.new_context(viewport=dict(width=1080,height=720),locale='en-US',reduced_motion='reduce')
  ctx.add_init_script("if(!localStorage.getItem('qa-initialized')){localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(state))+");localStorage.setItem('floatlyric-ui-locale-v1','system');localStorage.setItem('qa-initialized','1')}")
  def route(r):
   if urlsplit(r.request.url).netloc==urlsplit(origin).netloc or r.request.url.startswith(('data:','blob:')):r.continue_()
   else:external.append(r.request.url);r.abort()
  ctx.route('**/*',route);pg=ctx.new_page();pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(origin)
  expect(pg.locator('html')).to_have_attribute('lang','en')
  overlay=ctx.new_page();overlay.goto(origin+'/?overlay=1');expect(overlay.locator('html')).to_have_attribute('lang','en')
  pg.get_by_role('button',name='Settings',exact=True).click();dlg=pg.get_by_role('dialog',name='Settings');dlg.get_by_role('button',name=dictionaries['en']['显示与动效'],exact=True).click()
  locale=pg.locator('#ui-locale');locale.click();lst=pg.get_by_role('listbox');expect(lst.locator('[aria-selected=true]')).to_have_attribute('data-language-option','system')
  expected=['system','zh-Hans','zh-Hant','en','fil','fr','de','id','it','ja','ko','ms','pl','pt','ru','es','th','vi','ar']
  def assert_order():
   assert lst.get_by_role('option').evaluate_all('els=>els.map(e=>e.dataset.languageOption)')==expected
  assert_order()
  # Live switch the actual picker while the app and detached overlay are both open.
  for lang in dictionaries:
   lst.locator(f'[data-language-option="{lang}"]').click();expect(pg.locator('html')).to_have_attribute('lang',lang);expect(overlay.locator('html')).to_have_attribute('lang',lang)
   expect(pg.locator('html')).to_have_attribute('dir','rtl' if lang=='ar' else 'ltr')
   expect(pg.get_by_role('dialog',name=dictionaries[lang].get('设置','设置'))).to_be_visible()
   expect(lst.locator('[aria-selected=true]')).to_have_attribute('data-language-option',lang);assert_order()
   assert pg.evaluate("JSON.parse(localStorage.getItem('floatlyric-mock-v2')).settings.targetLang") in ['ar','العربية']
   checks.append('live switching + open overlay '+lang)
  lst.locator('[data-language-option=ar]').click()
  d=dictionaries['ar'];dlg=pg.get_by_role('dialog',name=d['设置'])
  dlg.get_by_role('button',name=d['歌词'],exact=True).click();target=dlg.locator('#target-lang');target.click();lst=dlg.get_by_role('listbox');expect(lst.locator('[aria-selected=true]')).to_have_attribute('data-language-option','ar')
  values=lst.get_by_role('option').evaluate_all('els=>els.map(e=>e.getAttribute("data-language-option"))')
  assert {'ar','ar-EG','ar-LB','ar-SA','ar-MA','es','es-ES','es-419','pt','pt-BR','pt-PT'}.issubset(set(values))
  lst.locator('[data-language-option=ar-EG]').click()
  pg.wait_for_function("JSON.parse(localStorage.getItem('floatlyric-mock-v2')).settings.targetLang==='ar-EG'")
  dlg.get_by_role('button',name=d['关闭设置'],exact=True).click()
  expect(pg.locator('.folio-orig').first).to_have_text('Das Fenster ist offen.')
  expect(pg.locator('.folio-tr').first).to_have_text('النافذة مفتوحة.')
  expect(pg.locator('select[aria-label="'+d['译文语言']+'"]')).to_have_value('ar-EG')
  pg.locator('.translation-action').click();prompt=pg.get_by_role('alertdialog');expect(prompt).to_be_visible()
  expect(prompt.get_by_role('button',name=d['取消'],exact=True)).to_be_focused()
  pg.screenshot(path=str(a.out/'Arabic-Consent.png'));prompt.get_by_role('button',name=d['取消'],exact=True).click()
  checks.append('Arabic dialect independent of interface and consent')
  # Open localized editor, validate actual error string, and leave source untouched.
  pg.get_by_role('button',name=d['更多字幕操作']).click();pg.get_by_role('menuitem',name=d['编辑字幕']).click()
  editor=pg.get_by_role('dialog',name=d['编辑字幕']);editor.get_by_role('textbox',name=d['时间戳']).first.fill('invalid')
  editor.get_by_title(d['保存修改']).click();expect(editor.get_by_text(d['第 {0} 行时间格式不对，应像 01:23.45'].replace('{0}','1'),exact=True)).to_be_visible()
  pg.screenshot(path=str(a.out/'Arabic-Editor-Error.png'))
  checks.append('RTL editor and localized timestamp validation')
  # Return without changing subtitles; verify locale persistence.
  editor.get_by_role('button',name=d['关闭'],exact=True).click();pg.get_by_role('alertdialog').get_by_role('button',name=d['放弃'],exact=True).click()
  pg.reload();expect(pg.locator('html')).to_have_attribute('lang','ar')
  expect(pg.locator('select[aria-label="'+d['译文语言']+'"]')).to_have_value('ar-EG')
  assert pg.locator('.folio-deck').evaluate('e=>getComputedStyle(e).direction')=='ltr'
  checks.append('reload persisted UI and lyric target; media timeline LTR in RTL UI')
  overlay.close();ctx.close()
  browser.close()
 srv.shutdown();(a.out/'results.json').write_text(json.dumps({'checks':checks,'external':external,'errors':errors},ensure_ascii=False,indent=2));print(checks);assert not external and not errors,(external,errors)
if __name__=='__main__':main()
