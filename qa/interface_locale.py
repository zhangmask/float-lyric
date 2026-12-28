"""Actual production UI locale/RTL/compact geometry checks (synthetic data only)."""
import argparse, functools, json, pathlib, threading, re
from urllib.parse import urlsplit
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect
from folio_smoke import ROOT, Handler, fixture

CATS=['播放','歌词','悬浮窗','显示与动效','服务连接','数据与隐私','关于']
MEASURE="""()=>{
 const root=document.querySelector('.settings-hub')||document.querySelector('.folio');
 const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none';
 const nodes=[...root.querySelectorAll('.pref-nav button,.pref-nav span,.language-option,.language-entry,.seg button,.row-label,.field-label,.service-link strong,.service-link small,.service-link em,.btn,.hub-link-row,.hub-about-identity,.pane-heading h3')].filter(visible);
 const over=nodes.filter(e=>e.clientWidth>0&&(e.scrollWidth>e.clientWidth+2||(e.matches('button')&&e.scrollHeight>e.clientHeight+2))).map(e=>({text:e.textContent.trim(),className:String(e.className),w:e.clientWidth,scroll:e.scrollWidth,h:e.clientHeight,scrollH:e.scrollHeight}));
 return {documentOverflow:document.documentElement.scrollWidth-innerWidth,contentOverflow:Math.max(...[...root.querySelectorAll('.pref-content,.pref-nav,.language-list,.folio-page,.folio-player,.folio-body')].filter(visible).map(e=>e.scrollWidth-e.clientWidth),0),over};
}"""
def main():
 ap=argparse.ArgumentParser();ap.add_argument('out',type=pathlib.Path);ap.add_argument('--chromium',required=True);ap.add_argument('--locales',nargs='*');ap.add_argument('--assert-clean',action='store_true');a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
 langs=a.locales or ['en','zh-Hans','zh-Hant','ar','es','pt','de','pl','ru','it','fr','ja','ko','id','vi','th','ms','fil']
 server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')));threading.Thread(target=server.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{server.server_port}'
 issues=[];checks=[];external=[];errors=[]
 state=fixture('normal');state['settings'].update(targetLang='العربية')
 doc=state['subs']['folio-1'];doc.update(sourceLang='de',targetLang='العربية')
 for line,orig,tr in zip(doc['lines'],['Das Fenster ist offen.','Die Lampe leuchtet.','Der Tisch ist leer.'],['النافذة مفتوحة.','المصباح مضيء.','الطاولة فارغة.']):line.update(text=orig,translation=tr)
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=a.chromium,headless=True,args=['--mute-audio'])
  for lang in langs:
   dictionary={} if lang=='zh-Hans' else json.loads((ROOT/'src/lib/locales'/f'{lang}.json').read_text())
   t=lambda key:dictionary.get(key,key)
   for w,h in [(1080,720),(360,400)]:
    ctx=browser.new_context(viewport=dict(width=w,height=h),locale=lang if lang not in ['zh-Hans','zh-Hant'] else ('zh-CN' if lang=='zh-Hans' else 'zh-TW'),reduced_motion='reduce',has_touch=lang=='ar' and w==360)
    ctx.add_init_script("if(!sessionStorage.qa){localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(state))+");localStorage.setItem('floatlyric-ui-locale-v1','system');sessionStorage.qa='1'}")
    def route(r):
     if urlsplit(r.request.url).netloc==urlsplit(origin).netloc or r.request.url.startswith(('data:','blob:')): r.continue_()
     else:external.append(r.request.url);r.abort()
    ctx.route('**/*',route);pg=ctx.new_page();pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(origin)
    expect(pg.locator('html')).to_have_attribute('lang',lang)
    expect(pg.locator('html')).to_have_attribute('dir','rtl' if lang=='ar' else 'ltr')
    btn=lambda key,scope=pg:scope.get_by_role('button',name=t(key),exact=True)
    def check(label,shot=False):
     metric=pg.evaluate(MEASURE)
     if lang not in ['zh-Hans','zh-Hant','ja','ko']:
      leak=pg.evaluate(r"""()=>{const r=document.querySelector('.settings-hub')||document.querySelector('.folio-toolbar');return [...r.querySelectorAll('*')].filter(e=>e.getClientRects().length&&!e.closest('select,option')&&e.children.length===0).map(e=>e.innerText||'').filter(s=>/\p{Script=Han}/u.test(s))}""")
      # Native target language names are intentionally in their own script.
      leak=[x for x in leak if x not in ['简体中文','繁體中文','日本語']]
      if leak:metric['unlocalized']=leak
     if lang in ['ja','th'] and w==1080 and label in [str(i) for i in range(7)]:
      nav=pg.locator('.pref-nav button span').filter(has_text=t('数据与隐私'))
      assert nav.evaluate("e=>{const s=getComputedStyle(e);return e.getBoundingClientRect().height<=parseFloat(s.lineHeight)+1}"),'Localized privacy label orphan'
     if metric['documentOverflow']>0 or metric['contentOverflow']>1 or metric['over'] or metric.get('unlocalized'):issues.append({'locale':lang,'width':w,'page':label,**metric})
     if shot:
      pg.mouse.move(0,0);pg.screenshot(path=str(a.out/f'{lang}-{w}-{label}.png'))
    check('player',True)
    btn('设置').click();dlg=pg.get_by_role('dialog',name=t('设置'))
    def open_page(key):
     back=btn('返回设置分类',dlg)
     if back.is_visible():back.click()
     btn(key,dlg).click();expect(dlg.get_by_role('heading',name=t(key),exact=True)).to_be_visible()
    if w==360:check('index',True)
    for i,key in enumerate(CATS):
     open_page(key);check(str(i),lang in ['en','ar','de','pl'] or (w==1080 and i==0))
     if key=='歌词':
      dlg.locator('#target-lang').click();check('target-picker',lang in ['ar','th','vi'] and w==1080)
      expect(dlg.get_by_role('listbox').get_by_role('option')).to_have_count(34)
      pg.keyboard.press('Escape');expect(dlg.locator('#target-lang')).to_be_focused()
     if key=='服务连接':
      for service in ['asr','translate']:
       dlg.locator(f'[data-service={service}]').click();check(service,lang in ['en','ar'] and w==1080)
       dlg.locator('.advanced summary').click();check(service+'-advanced',False)
       btn('服务连接',dlg).first.click()
     if key=='数据与隐私':
      row=dlg.locator('.hub-action-row').filter(has_text=t('导出备份'));row.get_by_role('button').click()
      prompt=pg.get_by_role('alertdialog',name=t('导出备份'));expect(btn('取消',prompt)).to_be_focused();btn('取消',prompt).click()
    open_page('显示与动效');loc=dlg.locator('#ui-locale');loc.click();lst=dlg.get_by_role('listbox')
    expect(lst.locator('[aria-selected=true]')).to_have_attribute('data-language-option','system')
    check('ui-picker',lang in ['en','ar','id','vi','th','ms','fil'])
    lst.locator(f'[data-language-option="{lang}"]').click();expect(lst.locator('[aria-selected=true]')).to_have_attribute('data-language-option',lang)
    assert pg.evaluate("localStorage.getItem('floatlyric-ui-locale-v1')")==lang
    btn('关闭设置',dlg).click();expect(btn('设置')).to_be_focused()
    if w==1080:
     pg.get_by_role('combobox',name=t('译文语言')).select_option('de')
     pg.locator('.translation-action').click();prompt=pg.get_by_role('alertdialog')
     expect(prompt.get_by_role('button',name=t('取消'),exact=True)).to_be_focused()
     expect(prompt.get_by_text(t('替换现有译文？'),exact=True)).to_be_visible()
     prompt.get_by_role('button',name=t('取消'),exact=True).click()
     pg.get_by_role('button',name=t('更多字幕操作')).click();pg.get_by_role('menuitem',name=t('编辑字幕')).click()
     editor=pg.get_by_role('dialog',name=t('编辑字幕'))
     editor.get_by_role('textbox',name=t('时间戳')).first.fill('invalid')
     editor.get_by_title(t('保存修改')).click()
     expect(editor.get_by_role('alert')).to_have_text(t('第 {0} 行时间格式不对，应像 01:23.45').replace('{0}','1'))
     editor.get_by_role('button',name=t('关闭'),exact=True).click()
     pg.get_by_role('alertdialog').get_by_role('button',name=t('放弃'),exact=True).click()
    pg.reload();expect(pg.locator('html')).to_have_attribute('lang',lang);expect(btn('设置')).to_be_visible()
    # UI locale must not modify lyric content or target setting.
    expect(pg.locator('.folio-orig').first).to_have_text('Das Fenster ist offen.')
    expect(pg.locator('.folio-tr').first).to_have_text('النافذة مفتوحة.')
    # Actual detached overlay view inherits the selected locale via persistence.
    overlay=ctx.new_page();overlay.goto(origin+'/?overlay=1');expect(overlay.locator('html')).to_have_attribute('lang',lang)
    expect(overlay.get_by_role('group',name=t('悬浮字幕控制'))).to_have_count(1)
    overlay.close()
    checks.append(f'{lang} {w}x{h}: all categories, provider details, backup prompt, language persistence, RTL and overlay')
    ctx.close()
  browser.close()
 server.shutdown();(a.out/'results.json').write_text(json.dumps({'checks':checks,'issues':issues,'external':external,'errors':errors},ensure_ascii=False,indent=2))
 print(json.dumps(issues,ensure_ascii=False,indent=2));assert not external and not errors,(external,errors)
 if a.assert_clean:assert not issues,issues
if __name__=='__main__':main()
