"""Production browser bundle + masked demo keys, no actual network or real secrets."""
import argparse,functools,json,threading
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
from folio_smoke import ROOT,Handler,fixture
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--chromium',required=True);a=ap.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')))
    threading.Thread(target=server.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{server.server_port}'
    state=fixture('normal');state['keys']={}
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=a.chromium,headless=True,args=['--no-sandbox','--mute-audio'])
        c=b.new_context(viewport={'width':1080,'height':720},locale='zh-CN',reduced_motion='reduce')
        external=[];errors=[]
        c.add_init_script("localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(state))+");")
        def route(r):
            if r.request.url.startswith(origin) or r.request.url.startswith(('data:','blob:')):r.continue_()
            else:external.append(r.request.url);r.abort()
        c.route('**/*',route);pg=c.new_page();pg.on('pageerror',lambda e:errors.append(str(e)))
        pg.goto(origin);pg.get_by_role('button',name='设置',exact=True).click();pg.get_by_role('button',name='服务连接',exact=True).click()
        pg.locator('[data-service=asr]').click();pg.locator('#asr-provider').select_option('audioshake')
        expect(pg.get_by_text('歌曲歌词专用：',exact=False)).to_be_visible()
        expect(pg.get_by_text('密钥按接口地址独立保存',exact=False)).to_be_visible()
        pg.get_by_role('textbox',name='API Key',exact=True).fill('demo-sentinel-key')
        pg.get_by_role('button',name='保存',exact=True).click()
        expect(pg.locator('.key-saved')).to_be_visible()
        expect(pg.get_by_role('button',name='测试连接',exact=True)).to_be_enabled()
        pg.locator('.advanced summary').click()
        expect(pg.locator('#asr-model')).to_have_value('alignment')
        expect(pg.get_by_text('AudioShake 原生歌词 Alignment Tasks',exact=True)).to_be_visible()
        pg.locator('#asr-base').fill('https://example.test/v1');pg.locator('#asr-base').press('Tab')
        expect(pg.get_by_role('textbox',name='API Key',exact=True)).to_be_visible()
        expect(pg.get_by_role('button',name='测试连接',exact=True)).to_be_disabled()
        pg.locator('#asr-base').fill('');pg.locator('#asr-base').press('Tab')
        expect(pg.locator('.key-saved')).to_be_visible()
        pg.locator('#asr-provider').select_option('openai')
        pg.wait_for_timeout(100)
        if not pg.locator('#asr-model').is_visible():pg.locator('.advanced summary').click()
        expect(pg.locator('#asr-model')).to_have_value('whisper-1')
        pg.get_by_role('button',name='关闭设置').click()
        assert not external and not errors,(external,errors)
        b.close()
    server.shutdown();print('PASS: AudioShake selector, endpoint-bound preview key, no credential transfer on base change, legacy timestamp model default, no network.')
if __name__=='__main__':main()
