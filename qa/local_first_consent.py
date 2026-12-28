"""Real bundle + local synthetic IPC. Proves routing and consent; no external provider or audio."""
import argparse, functools, json, pathlib, threading
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect
from folio_smoke import ROOT, Handler, fixture

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--chromium',required=True);a=ap.parse_args()
    s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')))
    threading.Thread(target=s.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{s.server_port}'
    with sync_playwright() as p:
        browser=p.chromium.launch(headless=True,executable_path=a.chromium)
        for mode in ['hit','miss','error']:
            c=browser.new_context(viewport={'width':1080,'height':720},locale='zh-CN');st=fixture('normal');doc=st['subs']['folio-1'];st['subs']={}
            st['settings'].update(asrProvider='custom',asrBaseUrl='http://127.0.0.1:8123/v1',targetLang='العربية')
            initial="localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(st))+");"
            c.add_init_script(initial+(ROOT/'qa/bridge-fixture.js').read_text()+(';window.qaSidecar='+json.dumps(doc) if mode=='hit' else (';window.qaDiscoveryError=true' if mode=='error' else '')))
            c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
            pg=c.new_page();pg.goto(base);button=lambda name:pg.get_by_role('button',name=name,exact=True)
            button('查找歌词').click();pg.wait_for_function('window.qaDiscoverIds?.length===1')
            assert pg.evaluate('!window.qaServiceCalls?.length')
            if mode=='hit':
                expect(pg.locator('.folio-line').first).to_be_visible()
                assert pg.get_by_role('alertdialog').count()==0
                pg.locator('.translation-action').click();expect(pg.get_by_role('alertdialog')).to_contain_text('不发送音频');button('取消').click()
                assert pg.evaluate('!window.qaServiceCalls?.length')
            elif mode=='error':
                expect(pg.get_by_text('测试：本地字幕未读取完成',exact=False)).to_be_visible()
                assert pg.get_by_role('alertdialog').count()==0 and pg.evaluate('!window.qaServiceCalls?.length')
            else:
                confirm=pg.get_by_role('alertdialog');expect(confirm).to_contain_text('127.0.0.1:8123');expect(confirm).to_contain_text('可能计费')
                button('取消').click();assert pg.evaluate('!window.qaServiceCalls?.length')
                button('查找歌词').click();button('发送并识别').click()
                pg.wait_for_function('window.qaServiceCalls?.length===1')
                call=pg.evaluate('window.qaServiceCalls[0]');assert call['cmd']=='run_job' and call['args']['audioConfirmed'] and call['args']['approved']['targetLang']=='ar'
            c.close()
        browser.close()
    s.shutdown();print('PASS: hit skips audio, lookup errors stop, cancel sends nothing, confirmed request binds one track and route.')
if __name__=='__main__': main()
