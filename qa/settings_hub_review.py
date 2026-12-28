"""Integrated settings UX regression using actual production frontend and synthetic web data only."""
import argparse, functools, json, pathlib, threading
from urllib.parse import urlsplit
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect
from folio_smoke import ROOT, Handler, fixture

CATS=['播放','歌词','悬浮窗','显示与动效','服务连接','数据与隐私','关于']

def main():
    ap=argparse.ArgumentParser();ap.add_argument('out',type=pathlib.Path);ap.add_argument('--chromium',required=True);a=ap.parse_args()
    a.out.mkdir(parents=True,exist_ok=True)
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}'
    external=[];errors=[];checks=[]
    state=fixture('normal');state['settings'].update(targetLang='العربية')
    doc=state['subs']['folio-1'];doc.update(sourceLang='de',targetLang='العربية')
    for line,orig,tr in zip(doc['lines'],['Das Fenster ist offen.','Die Lampe leuchtet.','Der Tisch ist leer.'],['النافذة مفتوحة.','المصباح مضيء.','الطاولة فارغة.']):
        line.update(text=orig,translation=tr)
    def yes(label,condition=True):
        assert condition,label;checks.append(label)
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=a.chromium,headless=True,args=['--mute-audio'])
        ctx=browser.new_context(viewport=dict(width=1080,height=720),locale='zh-CN',reduced_motion='reduce')
        ctx.add_init_script("if(!sessionStorage.qa){localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(state))+");sessionStorage.qa='1'}")
        def route(r):
            if urlsplit(r.request.url).netloc==urlsplit(url).netloc or r.request.url.startswith(('data:','blob:')):r.continue_()
            else:external.append(r.request.url);r.abort()
        ctx.route('**/*',route);pg=ctx.new_page();pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(url)
        btn=lambda name:pg.get_by_role('button',name=name,exact=True)
        dlg=pg.get_by_role('dialog',name='设置')
        pg.get_by_role('button',name='设置',exact=True).click()
        expect(dlg.get_by_role('button',name='播放',exact=True)).to_be_focused()
        yes('six ordered categories and separate About footer',dlg.locator('.pref-nav button span').all_text_contents()==CATS and dlg.locator('.hub-nav-footer button').inner_text()=='关于')
        box=dlg.bounding_box()
        def page(name,filename=None):
            if btn('返回设置分类').is_visible():btn('返回设置分类').click()
            dlg.get_by_role('button',name=name,exact=True).click()
            expect(dlg.get_by_role('heading',name=name,exact=True)).to_be_visible()
            g=dlg.locator('.pref-content').evaluate('e=>[e.clientWidth,e.scrollWidth,e.scrollHeight,e.clientHeight]')
            yes('no horizontal overflow: '+name,g[1]<=g[0]+1 and pg.evaluate('document.documentElement.scrollWidth===innerWidth'))
            if pg.viewport_size['width']>620:
                now=dlg.bounding_box()
                yes('stable panel geometry: '+name,abs(now['width']-box['width'])<2 and abs(now['height']-box['height'])<2)
            if filename:pg.screenshot(path=str(a.out/filename))
        def setting(key,value):
            pg.wait_for_function("([k,v])=>JSON.parse(localStorage.getItem('floatlyric-mock-v2')).settings[k]===v",arg=[key,value])
        page('播放','01-playback.png')
        sw=dlg.get_by_role('switch',name='恢复上次播放位置');sw.click();expect(sw).to_have_attribute('aria-checked','false');setting('resumePlayback',False)
        dlg.get_by_role('button',name='停止',exact=True).click();setting('endAction','stop')
        volume=dlg.get_by_role('slider',name='音量');volume.fill('43');setting('playbackVolume',.43)
        dlg.get_by_role('button',name='1.25×',exact=True).click();setting('playbackRate',1.25)
        yes('actual audio volume and playback rate',pg.locator('audio').evaluate('e=>Math.abs(e.volume-.43)<.001&&e.playbackRate===1.25'))
        page('歌词','02-lyrics.png')
        dlg.get_by_role('group',name='显示内容').get_by_role('button',name='译文').click();setting('lyricShow','translation')
        expect(dlg.locator('.hub-preview-original')).to_have_count(0)
        dlg.get_by_role('group',name='字号').get_by_role('button',name='特大').click();setting('lyricFontSize','xl')
        dlg.get_by_role('button',name='居中',exact=True).click();setting('lyricAlignment','center')
        expect(pg.locator('.folio-player')).to_have_attribute('data-lyric-show','translation')
        expect(pg.locator('.folio-player')).to_have_attribute('data-lyric-size','xl')
        expect(pg.locator('.folio-player')).to_have_attribute('data-lyric-align','center')
        dlg.get_by_role('group',name='显示内容').get_by_role('button',name='双语').click();dlg.get_by_role('group',name='字号').get_by_role('button',name='中').click();dlg.get_by_role('button',name='随版面',exact=True).click()
        page('悬浮窗','03-overlay.png')
        expect(dlg.get_by_role('switch',name='显示悬浮窗')).to_be_visible()
        page('显示与动效','04-motion.png')
        old=dlg.locator('.hub-motion-text').inner_text();dlg.get_by_role('button',name='预览动效').click();yes('interactive motion preview',dlg.locator('.hub-motion-text').inner_text()!=old)
        page('服务连接','05-services.png')
        dlg.locator('[data-service=asr]').click();expect(dlg.get_by_role('heading',name='歌词识别')).to_be_visible();pg.screenshot(path=str(a.out/'06-recognition.png'))
        dlg.get_by_role('button',name='服务连接',exact=True).first.click()
        dlg.locator('[data-service=translate]').click();expect(dlg.get_by_role('heading',name='歌词翻译')).to_be_visible();pg.screenshot(path=str(a.out/'07-translation.png'))
        page('数据与隐私','08-privacy.png')
        expect(dlg.locator('.hub-usage')).to_be_visible();expect(dlg.get_by_role('button',name='清理',exact=True)).to_have_count(0)
        dlg.get_by_role('switch',name='仅使用本机').click();setting('offlineMode',True)
        def action(label):return dlg.locator('.hub-action-row').filter(has_text=label).get_by_role('button')
        action('导出备份').click();prompt=pg.get_by_role('alertdialog',name='导出备份');expect(prompt.get_by_role('button',name='取消')).to_be_focused();expect(prompt.get_by_role('checkbox')).not_to_be_checked();pg.screenshot(path=str(a.out/'09-backup.png'));prompt.get_by_role('button',name='取消').click()
        action('恢复备份').click();prompt=pg.get_by_role('alertdialog',name='恢复备份');expect(prompt.get_by_role('checkbox')).not_to_be_checked();expect(prompt.get_by_text('已有条目（跳过）')).to_be_visible();prompt.get_by_role('button',name='取消').click()
        action('批量导出歌词').click();prompt=pg.get_by_role('alertdialog',name='批量导出歌词');prompt.get_by_role('button',name='SRT',exact=True).click();expect(prompt.get_by_role('button',name='SRT',exact=True)).to_have_attribute('aria-pressed','true');prompt.get_by_role('button',name='取消').click()
        yes('safe data prompts: optional paths/settings unchecked and Cancel focused')
        page('服务连接');dlg.locator('[data-service=asr]').click();expect(dlg.get_by_role('button',name='测试连接',exact=True)).to_be_disabled()
        page('关于','10-about.png');expect(dlg.get_by_text('MIT',exact=True)).to_be_visible()
        btn('关闭设置').click();expect(btn('设置')).to_be_focused();pg.reload();btn('设置').click();expect(dlg.get_by_role('switch',name='恢复上次播放位置')).to_have_attribute('aria-checked','false')
        pg.set_viewport_size(dict(width=360,height=400));expect(dlg.locator('.pref-nav')).to_be_visible();pg.screenshot(path=str(a.out/'11-narrow-index.png'))
        for name,filename in [('播放','12-narrow-playback.png'),('歌词','13-narrow-lyrics.png'),('悬浮窗','14-narrow-overlay.png'),('显示与动效',None),('服务连接','15-narrow-services.png'),('数据与隐私','16-narrow-privacy.png'),('关于',None)]:
            page(name,filename)
        btn('返回设置分类').click();expect(dlg.get_by_role('button',name='关于',exact=True)).to_be_focused()
        pg.set_viewport_size(dict(width=1080,height=720));expect(dlg.get_by_role('heading',name='关于',exact=True)).to_be_visible()
        pg.keyboard.press('Escape');expect(btn('设置')).to_be_focused()
        yes('dynamic compact master/detail, keyboard return/close focus and persistence')
        yes('zero external requests or browser errors',not external and not errors)
        browser.close()
    server.shutdown();(a.out/'results.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2));print('\n'.join(checks))
if __name__=='__main__':main()
