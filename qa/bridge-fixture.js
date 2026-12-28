// TEST ONLY. Installed before the real production bundle by qa/folio_smoke.py.
// The desktop bridge and storage delays are synthetic. Never enabled in the app.
(() => {
  const key = 'floatlyric-mock-v2';
  const state = () => JSON.parse(localStorage.getItem(key));
  const set = v => localStorage.setItem(key, JSON.stringify(v));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let eventId = 1;
  window.isTauri = true;
  window.qaWriteLog = [];
  window.qaOverlayLines = [];
  // This is a UI/IPC check, not an audio check: never create an audio source.
  Object.defineProperty(HTMLMediaElement.prototype, 'src', { configurable: true, get() { return ''; }, set() {} });
  HTMLMediaElement.prototype.load = function () {};
  HTMLMediaElement.prototype.play = function () { return Promise.reject(new Error('Audio intentionally disabled in fixture')); };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
    transformCallback() { return eventId++; }, unregisterCallback() {}, convertFileSrc() { return ''; },
    async invoke(cmd,args) {
      if (cmd==='plugin:event|emit' && args.event==='subtitle:line') window.qaOverlayLines.push(args.payload);
      if (cmd.startsWith('plugin:event|')) return eventId++;
      if (cmd === 'get_settings') return state().settings;
      if(cmd==='get_playback_state')return state().playback??{trackId:null,positionMs:0};
      if(cmd==='save_playback_state'){const st=state();st.playback=structuredClone(args.state);set(st);(window.qaPlaybackWrites??=[]).push(st.playback);return st.playback;}
      if (cmd === 'save_settings') {const st=state();st.settings=structuredClone(args.settings);set(st);return st.settings;}
      if (cmd === 'list_songs') {if(window.qaBootGate) await window.qaBootGate; return state().songs;}
      if (cmd === 'get_subtitle') {
        if(window.qaReadGate) await window.qaReadGate;
        if(window.qaFailNextRead) {window.qaFailNextRead=false;throw new Error('测试：字幕暂时无法读取');}
        return state().subs[args.id] || null;
      }
      if (cmd === 'api_key_status') return { hasKey:false, masked:'' };
      if (cmd === 'get_song_artwork') {
        await wait(100);
        if (window.qaUseDefaultArt || args.id !== 'folio-1') return null;
        const c = document.createElement('canvas'); c.width = c.height = 4;
        const ctx = c.getContext('2d'); ctx.fillStyle = '#26727a'; ctx.fillRect(0,0,4,4);
        return c.toDataURL('image/png');
      }
      if (cmd === 'discover_subtitle') {
        (window.qaDiscoverIds ??= []).push(args.id);
        if (window.qaDiscoveryError) throw Error('测试：本地字幕未读取完成');
        if (!window.qaSidecar) return null;
        const st=state(), d={...window.qaSidecar,hash:args.id};st.subs[args.id]=d;set(st);return d;
      }
      if (cmd === 'run_job' || cmd === 'translate_subtitle') {
        (window.qaServiceCalls ??= []).push({cmd,args});
        throw Error('测试：外部服务未调用');
      }
      if (cmd === 'delete_subtitle') {
        window.qaDeletingId = args.id;
        if(window.qaDeleteGate) await window.qaDeleteGate;
        window.qaDeletingId=null;
        if(window.qaFailNextDelete) {window.qaFailNextDelete=false;throw new Error('测试：字幕删除失败');}
        if(window.qaKeepAfterDelete) {window.qaKeepAfterDelete=false;return;}
        const st=state(); delete st.subs[args.id];set(st);
        return;
      }
      if (cmd === 'save_subtitle') {
        const d = structuredClone(args.doc); window.qaWriteLog.push({ op:'received', id:d.hash, offset:d.offsetMs });
        await wait(120);
        if (window.qaFailNextSave) {window.qaFailNextSave=false; throw new Error('测试：字幕写入失败');}
        const st=state(); st.subs[d.hash]=d;set(st);
        window.qaWriteLog.push({ op:'saved',id:d.hash,offset:d.offsetMs });return d;
      }
      if (cmd === 'overlay_update') {const st=state();st.settings.overlay={...st.settings.overlay,...args.overlay};set(st);return st.settings.overlay;}
      if (cmd === 'overlay_open' || cmd === 'overlay_hide') return;
      throw new Error('未配置的合成测试命令：'+cmd);
    }
  };
})();
