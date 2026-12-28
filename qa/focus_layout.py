"""Exercise the actual browser bundle, populated only by a local synthetic IPC fixture.
No personal audio, credentials, network provider or external text is used."""
import argparse, functools, json, pathlib, threading
from urllib.parse import urlsplit
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect
from folio_smoke import ROOT, Handler, fixture
from tool_actions import choose_tool, timing

def main():
    ap=argparse.ArgumentParser();ap.add_argument('out',type=pathlib.Path);ap.add_argument('--chromium',required=True);a=ap.parse_args()
    a.out.mkdir(parents=True,exist_ok=True); checks=[];metrics=[]
    srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')))
    origin=f'http://127.0.0.1:{srv.server_port}';threading.Thread(target=srv.serve_forever,daemon=True).start()
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=a.chromium,headless=True)
        for w,h in [(1080,720),(720,500),(390,700)]:
            ctx=browser.new_context(viewport=dict(width=w,height=h),locale='zh-CN',reduced_motion='reduce')
            external=[];errors=[];state=fixture('normal');state['settings'].update(targetLang='العربية')
            doc=state['subs']['folio-1'];doc.update(sourceLang='de',targetLang='العربية')
            for line,de,ar in zip(doc['lines'],['Das Fenster ist offen.','Die Lampe leuchtet.','Der Tisch ist leer.'],['النافذة مفتوحة.','المصباح مضيء.','الطاولة فارغة.']):
                line.update(text=de,translation=ar)
            ctx.add_init_script("window.qaUseDefaultArt=true;localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(state))+");"+(ROOT/'qa/bridge-fixture.js').read_text())
            def route(r):
                if urlsplit(r.request.url).netloc==urlsplit(origin).netloc or r.request.url.startswith(('data:','blob:')):r.continue_()
                else:external.append(r.request.url);r.abort()
            ctx.route('**/*',route);pg=ctx.new_page();pg.set_default_timeout(4000);pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(origin)
            btn=lambda name:pg.get_by_role('button',name=name,exact=True)
            expect(pg.locator('.folio-orig').first).to_be_visible()
            # Toolbar: library/view leading; lyrics context and floating/preferences trailing.
            assert pg.locator('.toolbar-leading button').count()==2 and pg.locator('.folio-tools button').count()==2 and not pg.locator('.folio-offset').count()
            expect(pg.locator('.folio-tr').first).to_have_attribute('dir','auto')
            assert pg.locator('.folio-tr').first.evaluate('e=>getComputedStyle(e).direction')=='rtl'
            pg.screenshot(path=str(a.out/f'player-{w}.png'))
            pg.get_by_role('combobox',name='译文语言').select_option('en')
            expect(pg.get_by_role('dialog')).to_have_count(0);expect(pg.locator('.translation-action')).to_contain_text('English')
            assert pg.evaluate('!window.qaServiceCalls?.length');expect(pg.locator('.folio-tr').first).to_have_text('النافذة مفتوحة.')
            btn('更多字幕操作').focus();pg.keyboard.press('Enter');expect(pg.get_by_role('menuitem',name='编辑字幕')).to_be_focused()
            pg.keyboard.press('ArrowDown');pg.keyboard.press('Enter');expect(pg.get_by_role('dialog',name='歌词校时')).to_be_visible()
            pg.keyboard.press('Escape');expect(pg.get_by_role('menuitem',name='歌词校时')).to_be_focused()
            pg.keyboard.press('Escape');expect(btn('更多字幕操作')).to_be_focused()
            pg.get_by_role('combobox',name='译文语言').select_option('__custom__')
            expect(pg.get_by_role('textbox',name='自定义目标语言')).to_be_focused()
            pg.get_by_role('textbox',name='自定义目标语言').fill('Wolof');pg.get_by_role('textbox',name='自定义目标语言').press('Enter')
            btn('关闭设置').click();expect(pg.locator('.language-link bdi')).to_have_text('Wolof')
            btn('设置').click();expect(pg.get_by_role('dialog',name='设置').get_by_role('button',name='播放',exact=True)).to_be_focused();btn('歌词').click();pg.locator('#target-lang').click();pg.locator('[data-language-option=ar]').click();pg.keyboard.press('Escape')
            def go_page(name):
                if w<=620 and btn('返回设置分类').is_visible(): btn('返回设置分类').click()
                btn(name).click()
            def layout(where):
                geom=pg.locator('.pref-content').evaluate("""e=>({client:e.clientWidth,scroll:e.scrollWidth,left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right,doc:document.documentElement.scrollWidth,outer:innerWidth})""")
                assert geom['scroll']<=geom['client']+1 and geom['doc']==w,(where,geom);metrics.append([w,h,where,geom['client'],geom['scroll']])
            layout('translation');expect(pg.get_by_text('未配置的合成测试命令',exact=False)).to_have_count(0);pg.screenshot(path=str(a.out/f'preferences-{w}.png'))
            go_page('服务连接');layout('connections');assert not pg.locator('input[type=password]').count()
            pg.screenshot(path=str(a.out/f'services-{w}.png'))
            pg.locator('[data-service=asr]').click();expect(pg.locator('#asr-provider')).to_be_visible()
            assert not pg.locator('#translate-provider').count();layout('recognition')
            pg.locator('.advanced summary').click();expect(pg.locator('#asr-base')).to_be_visible();layout('advanced endpoint')
            btn('服务连接').first.click();go_page('悬浮窗');btn('仅文字').click();expect(btn('仅文字')).to_have_attribute('aria-pressed','true')
            expect(pg.get_by_role('slider',name='悬浮字幕背景不透明度')).to_have_count(0)
            btn('半透明').click();expect(pg.get_by_role('slider',name='悬浮字幕背景不透明度')).to_be_visible();layout('appearance')
            pg.screenshot(path=str(a.out/f'appearance-{w}.png'))
            pg.keyboard.press('Escape');expect(btn('设置')).to_be_focused()
            # Direct service setup is optional and cannot implicitly authorize a transfer.
            pg.get_by_role('combobox',name='译文语言').select_option('en');pg.locator('.translation-action').click()
            expect(btn('取消')).to_be_focused();btn('服务设置').click();expect(pg.locator('#translate-provider')).to_be_focused()
            expect(pg.get_by_role('alertdialog')).to_have_count(0);btn('关闭设置').click()
            assert pg.evaluate('!window.qaServiceCalls?.length') and not external and not errors,(external,errors)
            checks.append(f'{w}x{h}: focal hierarchy, RTL, quick language, nested keyboard menus, BYOK detail, appearance, consent preserved')
            ctx.close()
        browser.close()
    srv.shutdown();(a.out/'focus-results.json').write_text(json.dumps({'checks':checks,'overflow_checks':metrics},ensure_ascii=False,indent=2));print('\n'.join(checks))
if __name__=='__main__':main()
