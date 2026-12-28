"""Offline Listening Room checks; use against a production build, never a real API."""
import argparse, functools, json, pathlib, threading
from urllib.parse import urlsplit
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect
from folio_smoke import ROOT, Handler, fixture

KEY = 'floatlyric-mock-v2'

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('out', type=pathlib.Path)
    ap.add_argument('--chromium', required=True)
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(ROOT / 'dist')))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}'
    external = []; errors = []
    state = fixture('normal')
    doc = state['subs']['folio-1']
    doc.update(title='Morgenlicht', sourceLang='de', targetLang='English')
    text = [('Das Fenster ist offen.', 'The window is open.'), ('Der Tisch ist leer.', 'The table is empty.'), ('Die Lampe ist aus.', 'The lamp is off.')]
    for line, (de, en) in zip(doc['lines'], text): line.update(text=de, translation=en)
    state['settings']['targetLang'] = 'English'
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=args.chromium, headless=True, args=['--disable-dev-shm-usage', '--mute-audio'])
        ctx = browser.new_context(viewport={'width':1080, 'height':720}, locale='zh-CN', reduced_motion='reduce')
        ctx.add_init_script("if(!sessionStorage.qa){ localStorage.setItem(" + json.dumps(KEY) + "," + json.dumps(json.dumps(state)) + ");sessionStorage.qa='1'}")
        def route(req):
            if urlsplit(req.request.url).netloc == urlsplit(url).netloc: req.continue_()
            else: external.append(req.request.url); req.abort()
        ctx.route('**/*', route)
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e))); pg.goto(url)
        btn = lambda name: pg.get_by_role('button', name=name, exact=True)
        btn('设置').click()
        expect(pg.get_by_role('dialog',name='设置').get_by_role('button',name='播放',exact=True)).to_be_focused(); btn('歌词').click()
        expect(pg.locator('#target-lang')).to_be_visible()
        assert pg.locator('#asr-provider').count() == 0
        pg.screenshot(path=str(args.out/'preferences.png'))
        pg.locator('#target-lang').click();pg.locator('[data-language-option=ar]').click(); btn('关闭设置').click()
        expect(btn('设置')).to_be_focused()
        expect(pg.locator('.folio-tr').first).to_have_text(text[0][1])
        pg.locator('.translation-action').click(); expect(btn('取消')).to_be_focused()
        btn('取消').click(); expect(pg.locator('.folio-tr').first).to_have_text(text[0][1])
        pg.locator('.translation-action').click(); btn('重新翻译').click()
        expect(pg.locator('.folio-tr').first).to_contain_text('العربية')
        expect(pg.locator('.folio-orig').first).to_have_text(text[0][0])
        pg.reload(); expect(pg.locator('.language-link')).to_contain_text('العربية')
        btn('设置').click(); btn('歌词').click(); pg.locator('#target-lang').click();pg.locator('[data-language-option=__custom__]').click()
        field = pg.get_by_role('textbox', name='自定义目标语言')
        field.fill('Wolof'); field.press('Enter'); btn('关闭设置').click()
        pg.reload(); btn('设置').click(); btn('歌词').click(); expect(field).to_have_value('Wolof')
        btn('服务连接').click(); expect(pg.locator('#translate-provider')).to_have_count(0)
        pg.locator('[data-service="translate"]').click(); expect(pg.locator('#translate-provider')).to_be_visible()
        expect(pg.locator('#translate-model')).to_be_hidden()
        expect(pg.locator('#asr-provider')).to_be_hidden()
        expect(pg.get_by_role("textbox", name="API 密钥")).to_be_visible()
        expect(pg.get_by_text("密钥按接口地址独立保存。旧版升级或更换地址后需重新填写一次。", exact=True)).to_be_visible()
        pg.locator('.advanced summary').first.click(); expect(pg.locator('#translate-model')).to_be_visible()
        btn('悬浮窗').click(); expect(pg.get_by_role('button', name='仅文字', exact=True)).to_be_visible()
        assert not external and not errors, (external, errors)
        print('PASS: basic-first settings; Arabic & custom target persistence; original text preserved; cancel and confirm retranslation (mock only); advanced BYOK and appearance reachable; no external requests.')
        browser.close()
    server.shutdown()
if __name__ == '__main__': main()
