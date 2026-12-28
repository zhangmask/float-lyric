"""Actual production UI locale/RTL/compact geometry checks (synthetic data only)."""
import argparse, functools, json, pathlib, threading
from urllib.parse import urlsplit
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect
from folio_smoke import ROOT, Handler, fixture

CATS=['播放','歌词','悬浮窗','显示与动效','服务连接','数据与隐私','关于']
MEASURE="""()=>{
 const root=document.querySelector('.settings-hub')||document.querySelector('.folio');
 const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none';
 const nodes=[...root.querySelectorAll('.pref-nav button,.pref-nav span,.seg button,.row-label,.field-label,.service-link strong,.service-link small,.service-link em,.btn,.hub-link-row,.hub-about-identity,.pane-heading h3')].filter(visible);
 const over=nodes.filter(e=>e.clientWidth>0&&e.scrollWidth>e.clientWidth+2).map(e=>({text:e.textContent.trim(),className:String(e.className),w:e.clientWidth,scroll:e.scrollWidth}));
 return {documentOverflow:document.documentElement.scrollWidth-innerWidth,contentOverflow:Math.max(...[...root.querySelectorAll('.pref-content,.pref-nav,.folio-page,.folio-player,.folio-body')].filter(visible).map(e=>e.scrollWidth-e.clientWidth),0),over};
}"""
def main():
 ap=argparse.ArgumentParser();ap.add_argument('out',type=pathlib.Path);ap.add_argument('--chromium',required=True);ap.add_argument('--locales',nargs='*');ap.add_argument('--assert-clean',action='store_true');a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
 langs=a.locales or ['en','zh-Hans','zh-Hant','ar','es','pt','de','pl','ru','it','fr']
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
     if metric['documentOverflow']>0 or metric['contentOverflow']>1 or metric['over']:issues.append({'locale':lang,'width':w,'page':label,**metric})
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
     if key=='服务连接':
      for service in ['asr','translate']:
       dlg.locator(f'[data-service={service}]').click();check(service,lang in ['en','ar'] and w==1080)
       dlg.locator('.advanced summary').click();check(service+'-advanced',False)
       btn('服务连接',dlg).first.click()
     if key=='数据与隐私':
      row=dlg.locator('.hub-action-row').filter(has_text=t('导出备份'));row.get_by_role('button').click()
      prompt=pg.get_by_role('alertdialog',name=t('导出备份'));expect(btn('取消',prompt)).to_be_focused();btn('取消',prompt).click()
    open_page('显示与动效');loc=dlg.locator('#ui-locale');expect(loc).to_have_value('system');loc.select_option(lang);expect(loc).to_have_value(lang)
    assert pg.evaluate("localStorage.getItem('floatlyric-ui-locale-v1')")==lang
    btn('关闭设置',dlg).click();expect(btn('设置')).to_be_focused()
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
