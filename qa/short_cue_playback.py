"""Offline real Chromium media clock; no music, account, or external requests.
After npm run build: python qa/short_cue_playback.py [--chromium PATH]
The silent PCM fixture is generated in memory and served only over loopback.
"""
import argparse, functools, http.server, io, json, shutil, threading, wave
from urllib.parse import urlsplit
from subtitle_timing import ROOT, KEY, ID, Handler, seed, sync_playwright, expect

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--chromium', default=shutil.which('chromium'))
    args = parser.parse_args()
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as w:
        w.setparams((1, 2, 8000, 0, 'NONE', 'not compressed'))
        w.writeframes(bytes(6 * 8000 * 2))
    class Local(Handler):
        def do_GET(self):
            if self.path != '/fixture.wav': return super().do_GET()
            self.send_response(200); self.send_header('Content-Type', 'audio/wav')
            self.send_header('Content-Length', str(len(buf.getvalue())))
            self.end_headers(); self.wfile.write(buf.getvalue())
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Local,directory=str(ROOT/'dist')))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_port}'
    lines = [(200,900), *[(1040+i*440,1152+i*440) for i in range(7)], (4380,5080)]
    state = seed('import:srt'); doc = state['subs'][ID]; doc['lines'] = [
        dict(t=a,end=b,text=f'Cue {i}',translation='') for i,(a,b) in enumerate(lines)]
    state['songs'][0].update(path='/fixture.wav',durationMs=6000,lineCount=len(lines))
    bridge = (ROOT/'qa/bridge-fixture.js').read_text()
    bridge = '\n'.join(l for l in bridge.splitlines() if 'HTMLMediaElement.prototype' not in l)
    bridge = bridge.replace("convertFileSrc() { return ''; }","convertFileSrc() { return location.origin+'/fixture.wav'; }")
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=args.chromium,args=['--mute-audio','--disable-dev-shm-usage'])
        page=b.new_page(); errors=[]; external=[]
        page.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(origin).netloc else (external.append(r.request.url),r.abort()))
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.add_init_script(f'localStorage.setItem({json.dumps(KEY)}, {json.dumps(json.dumps(state))});'+bridge)
        page.goto(origin);expect(page.locator('.folio-line')).to_have_count(9)
        page.locator('audio').evaluate('(a)=>{a.muted=true;return a.play()}')
        page.wait_for_function('document.querySelector("audio").currentTime>5.25',timeout=10000)
        page.locator('audio').evaluate('(a)=>a.pause()')
        payloads=page.evaluate('window.qaOverlayLines')
        hits=[m['index'] for m in payloads if m['index']>=0]
        assert set(hits)==set(range(9)), hits
        compact=[]
        for m in payloads:
            if not compact or compact[-1]!=m['index']:compact.append(m['index'])
        assert compact==[-1]+[v for i in range(9) for v in (i,-1)],compact
        assert len(payloads)<70,len(payloads)
        assert not errors and not external,(errors,external)
        print(json.dumps({'seconds':5.25,'indices':compact,'ipc':len(payloads),'network':'loopback only'}))
        b.close()
    server.shutdown()
if __name__=='__main__':main()
