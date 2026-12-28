"""Real production frontend, original fixtures and loopback silent PCM. The
Tauri bridge records IPC and simulates the window-close event, not real HWND."""
import argparse,functools,json,pathlib,threading,io,wave
from http.server import ThreadingHTTPServer
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
from folio_smoke import ROOT,Handler
from track_motion import tracks
from overlay_review import DEFAULT

def main():
    ap=argparse.ArgumentParser();ap.add_argument('out',type=pathlib.Path);ap.add_argument('--chromium',required=True);a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    def silent(sec):
        f=io.BytesIO()
        with wave.open(f,'wb') as w:w.setparams((1,2,8000,0,'NONE','not compressed'));w.writeframes(bytes(sec*8000*2))
        return f.getvalue()
    data={'/fixture.wav':silent(18),'/short.wav':silent(2)}
    class Local(Handler):
        def do_GET(self):
            if self.path not in data:return super().do_GET()
            f=data[self.path];r=self.headers.get('Range');first,last=0,len(f)-1
            if r and r.startswith('bytes='):
                lo,hi=r[6:].split('-',1);first=int(lo or 0);last=min(last,int(hi)) if hi else last;self.send_response(206);self.send_header('Content-Range',f'bytes {first}-{last}/{len(f)}')
            else:self.send_response(200)
            self.send_header('Accept-Ranges','bytes');self.send_header('Content-Type','audio/wav');self.send_header('Content-Length',str(last-first+1));self.end_headers();self.wfile.write(f[first:last+1])
    srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Local,directory=str(ROOT/'dist')));threading.Thread(target=srv.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{srv.server_port}'
    checks={};errors=[];external=[];measure={}
    def yes(n,c=True):assert c,n;checks[n]=True;print('PASS',n,flush=True)
    def state(**prefs):
        st=tracks('off');st['settings'].update(overlay=DEFAULT,**prefs);return st
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=a.chromium,headless=True,args=['--no-sandbox','--mute-audio'])
        def page(st,w=1080,h=720,native=False,audio='/fixture.wav'):
            c=b.new_context(viewport={'width':w,'height':h},locale='zh-CN',reduced_motion='reduce');js="if(!sessionStorage.qaSeeded){localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(st,ensure_ascii=False))+");sessionStorage.qaSeeded='1';}"
            if native:
                bridge=(ROOT/'qa/bridge-fixture.js').read_text();bridge='\n'.join(l for l in bridge.splitlines() if 'HTMLMediaElement.prototype' not in l).replace("convertFileSrc() { return ''; }","convertFileSrc() { return location.origin+"+json.dumps(audio)+"; }")
                js+=bridge+'''\n(()=>{const ipc=window.__TAURI_INTERNALS__, prior=ipc.invoke.bind(ipc), callbacks=new Map(), listeners=new Map();let n=3000;ipc.transformCallback=(f)=>{callbacks.set(++n,f);return n};ipc.unregisterCallback=i=>callbacks.delete(i);ipc.invoke=async(cmd,args={})=>{if(cmd==='plugin:event|listen'){listeners.set(args.event,args.handler);return ++n;}if(cmd==='plugin:window|destroy'){window.qaDestroyed=true;return;}if(cmd==='save_settings'){(window.qaSettingsWrites??=[]).push(structuredClone(args.settings));}if(cmd==='run_job'){window.qaJobArgs=args;return {subtitle:JSON.parse(localStorage.getItem('floatlyric-mock-v2')).subs['folio-1'],warning:null}}if(cmd==='translate_subtitle'){window.qaTrArgs=args;throw Error('fixture only')}return prior(cmd,args)};window.qaFire=(e,payload)=>callbacks.get(listeners.get(e))?.({event:e,id:1,payload});window.qaHas=e=>listeners.has(e)})();'''
            c.add_init_script(js)
            def route(r):
                if urlsplit(r.request.url).netloc==urlsplit(origin).netloc or r.request.url.startswith(('data:','blob:')):r.continue_()
                else:external.append(r.request.url);r.abort()
            c.route('**/*',route);pg=c.new_page();pg.set_default_timeout(7000);pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(origin);expect(pg.locator('.folio-player')).to_be_visible();return c,pg
        def title(pg,t):expect(pg.locator('.folio-record h1:visible,.compact-song h1:visible')).to_have_text(t)
        def media(pg):return pg.locator('audio').evaluate('a=>({ms:a.currentTime*1000,paused:a.paused,volume:a.volume,rate:a.playbackRate})')
        st=state(playbackVolume=.43,playbackRate=1.25);st['playback']={'trackId':'folio-2','positionMs':5137};c,pg=page(st,native=True);title(pg,'Paper Garden');pg.wait_for_function("Math.abs(document.querySelector('audio').currentTime-5.137)<.005");m=media(pg);measure['native_restore']=m;yes('native-media reopen exact 5137ms and paused',m['paused'] and abs(m['ms']-5137)<5);yes('native volume and rate restored',m['volume']==.43 and m['rate']==1.25);expect(pg.locator('.is-current .folio-orig')).to_have_text('Paper Garden · 4');yes('resumed cue matches actual clock')
        pg.get_by_role('button',name='音量',exact=True).click();vol=pg.get_by_role('slider',name='调整音量');vol.press('Home');vol.press('ArrowRight');vol.press('ArrowRight');vol.press('ArrowRight');pg.wait_for_function("document.querySelector('audio').volume===.03");pg.get_by_role('button',name='切换播放速度，当前 1.25×').click();pg.wait_for_function("document.querySelector('audio').playbackRate===1.5");pg.wait_for_timeout(350);prefs=pg.evaluate("JSON.parse(localStorage.getItem('floatlyric-mock-v2')).settings");yes('deck changes actual media and persisted prefs',prefs['playbackVolume']==.03 and prefs['playbackRate']==1.5)
        # Ask actual native media element for a fractional-ms position; invoke
        # the real JS normal-close listener and observe awaited save before destroy.
        pg.locator('audio').evaluate('a=>a.currentTime=6.731');pg.wait_for_function("Math.abs(document.querySelector('audio').currentTime-6.731)<.005");pg.wait_for_function("window.qaHas('tauri://close-requested')");pg.evaluate("window.qaFire('tauri://close-requested');void 0");pg.wait_for_function('window.qaDestroyed===true');saved=pg.evaluate("JSON.parse(localStorage.getItem('floatlyric-mock-v2')).playback");yes('normal-close event awaited exact playback write',saved=={'trackId':'folio-2','positionMs':6731});pg.reload();title(pg,'Paper Garden');pg.wait_for_function("Math.abs(document.querySelector('audio').currentTime-6.731)<.005");yes('second reopening paused at exact saved position',media(pg)['paused']);c.close()
        st=state(resumePlayback=False);st['playback']={'trackId':'folio-3','positionMs':8000};c,pg=page(st);title(pg,'Quiet Platform');pg.wait_for_function("JSON.parse(localStorage.getItem('floatlyric-mock-v2')).playback.trackId===null");yes('disabled resume starts first paused and erases saved position',pg.locator('.folio-range').input_value()=='0' and pg.locator('.folio-play').get_attribute('aria-label')=='播放');c.close()
        for raw in [{'trackId':'removed','positionMs':9000},{'trackId':'folio-2','positionMs':'corrupt'}]:
            st=state();st['playback']=raw;c,pg=page(st);title(pg,'Quiet Platform' if raw['trackId']=='removed' else 'Paper Garden');yes('stale/corrupt resume safely falls back '+raw['trackId'],pg.locator('.folio-range').input_value()=='0');c.close()
        for action in ['stop','next']:
            st=state(endAction=action);c,pg=page(st,native=True,audio='/short.wav');pg.locator('audio').evaluate('a=>{a.muted=true;return a.play()}');pg.wait_for_timeout(2200);title(pg,'Quiet Platform' if action=='stop' else 'Paper Garden');yes('actual ended media obeys '+action,media(pg)['paused']==(action=='stop'));c.close()
        for show,align,size in [('bilingual','start','m'),('original','center','s'),('translation','center','xl')]:
            st=state(lyricShow=show,lyricAlignment=align,lyricFontSize=size);doc=st['subs']['folio-1'];doc['lines'][0].update(text='The station is still.',translation='النافذة مفتوحة.');doc['lines'][1]['translation']='';st['playback']={'trackId':'folio-1','positionMs':0};c,pg=page(st,390,700);row=pg.locator('.is-current');expect(row).to_be_visible();yes(show+' actual display span visibility',row.locator('.folio-orig').count()==(show!='translation') and row.locator('.folio-tr').count()==(show!='original'));span=row.locator('.folio-tr' if show=='translation' else '.folio-orig');style=span.evaluate('e=>({font:getComputedStyle(e).fontSize,align:getComputedStyle(e).textAlign,dir:getComputedStyle(e).direction})');measure[show]=style;yes(show+' actual text alignment',style['align']==('left' if align=='start' else align));yes(show+' compact layout contained',pg.locator('.folio-player').evaluate('e=>e.scrollWidth<=e.clientWidth+1'))
            if show=='bilingual':yes('RTL translation reading edge retained',row.locator('.folio-tr').evaluate('e=>getComputedStyle(e).direction')=='rtl')
            if show=='translation':yes('missing translation honestly marked',pg.locator('.folio-line[data-idx="1"] .folio-tr').inner_text()=='暂缺译文');yes('original subtitle source remains unchanged',pg.evaluate("JSON.parse(localStorage.getItem('floatlyric-mock-v2')).subs['folio-1'].lines[0].text==='The station is still.'"))
            pg.screenshot(path=str(a.out/f'lyrics-{show}.png'));c.close()
        # Frontend offline gate with actual native IPC recording. No endpoint is contacted.
        st=state(offlineMode=True);st['subs'].pop('folio-1');c,pg=page(st,native=True);pg.get_by_role('button',name='查找歌词',exact=True).click();expect(pg.get_by_text('离线模式已开启',exact=False)).to_be_visible();yes('offline remote recognition blocks approval and outbound IPC',pg.locator('[role="alertdialog"]').count()==0 and not pg.evaluate('Boolean(window.qaJobArgs)'));c.close()
        st=state(offlineMode=True,asrProvider='custom',asrBaseUrl='http://127.0.0.1:8000/v1',asrModel='fixture',autoTranslate=True);st['subs'].pop('folio-1');c,pg=page(st,native=True);pg.get_by_role('button',name='查找歌词',exact=True).click();expect(pg.get_by_text('离线模式不调用外部翻译服务',exact=False)).to_be_visible();pg.get_by_role('button',name='发送并识别',exact=True).click();pg.wait_for_function('Boolean(window.qaJobArgs)');yes('local-only recognition explicit consent with remote translation skipped',pg.evaluate('window.qaJobArgs.skipTranslate===true&&window.qaJobArgs.approved.offlineMode===true'));c.close()
        yes('no external network/browser exceptions',not errors and not external);b.close()
    srv.shutdown();(a.out/'playback-preferences.json').write_text(json.dumps({'checks':checks,'measurements':measure},ensure_ascii=False,indent=2));print(json.dumps({'checks':checks,'measurements':measure},ensure_ascii=False,indent=2))
if __name__=='__main__':main()
