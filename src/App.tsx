import { t, nativeMessage, getUiLocalePreference, setUiLocalePreference, useUiLocale } from "./lib/i18n";
import { targetLanguageName } from "./lib/languages";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  JobProgress,
  LinePayload,
  OverlaySettings,
  PlaybackState,
  Settings as AppSettings,
  SongView,
  SubtitleDoc,
  ToastKind,
  ToastMessage,
} from './lib/types';
import { DEFAULT_OVERLAY, DEFAULT_SETTINGS } from './lib/types';
import { EMPTY_PLAYBACK, PLAYBACK_RATES, normalizePosition, normalizeSettings, validPlayback, offlineRoute, OFFLINE_MESSAGE } from './lib/playbackPreferences';
import { PlaybackMemory } from './lib/playbackMemory';
import { findAsr, findTr } from './lib/providers';
import { applyMotion } from './lib/motion';
import { songDisplayTitle } from './lib/format';
import { boundedCueSource, cueSelection, watchSrtClock } from './lib/subtitleTiming';
import {
  broadcast,
  convertSrc,
  deleteSubtitle,
  discoverSubtitle,
  exportSubtitle,
  getSettings,
  getPlaybackState,
  savePlaybackState,
  listenMainCloseRequested,
  getSubtitle,
  importSongs,
  importSubtitle,
  inTauri,
  listSongs,
  listenFileDrop,
  onEvent,
  overlayHide,
  overlayOpen,
  overlayResetPosition,
  overlayUpdate,
  pickAudioFiles,
  pickExportPath,
  pickSubtitleFile,
  removeSong,
  runJob,
  saveSettings,
  saveSubtitle,
  translateSubtitle,
  windowLabel,
} from './lib/api';
import { Player } from './components/Player';
import { Settings, type SettingsPage } from './components/Settings';
import { Overlay } from './components/Overlay';
import { Toast } from './components/Toast';
import { Icon } from './components/Icon';
import { FolioBrand, RecordArt } from './components/FolioArt';
import { Confirm } from './components/Confirm';

const SPEEDS: readonly number[] = PLAYBACK_RATES;
const AUDIO_RE = /\.(mp3|flac|wav|m4a|ogg|aac|opus|wma|aiff|aif)$/i;

type ReadState = 'loading' | 'ready' | 'error';

function EmptyState({
  status, onRetry, onImport,
  onOpenSettings,
}: {
  status: ReadState;
  onRetry: () => void;
  onImport: () => void;
  onOpenSettings: () => void;
}) {
  return (
    <section className="folio folio-standby">
      <header className="folio-head folio-toolbar standby-toolbar">
        <FolioBrand />
        <div className="toolbar-title-space" data-tauri-drag-region />
        <button className="folio-tool toolbar-settings" disabled={status !== 'ready'} onClick={onOpenSettings} title={t("设置")} aria-label={t("设置")}><Icon name="gear" size={18}/></button>
      </header>
      <div className="folio-welcome">
        <div className="folio-welcome-art"><div className="sleeve-object"><i className="sleeve-vinyl" aria-hidden="true"/><RecordArt src={null} /></div></div>
        <div className="folio-welcome-copy">
          {status === 'ready' ? <>
          <h1>{t("从一首歌开始。")}</h1>
          <p>{t("拖入歌曲，或从本机导入。")}</p>
          <button className="btn primary" onClick={onImport} title={t("导入本地歌曲（可多选：MP3、FLAC、WAV、M4A、OGG 等）")}><Icon name="plus" size={17} />{t("导入歌曲")}</button>
          </> : status === 'loading' ? <div role="status" aria-busy="true"><h1>{t("正在打开曲库…")}</h1><p>{t("读取本机的歌曲与设置。")}</p></div>
          : <div role="alert"><h1>{t("曲库暂未打开。")}</h1><p>{t("读取失败，没有更改已有歌曲。")}</p><button className="btn" onClick={onRetry}>{t("重新读取曲库")}</button></div>}
        </div>
      </div>

    </section>
  );
}

type ServiceApproval = { id: string; generation: number; settings: AppSettings; action: 'asr' | 'translate'; replace: boolean; durationMs?: number; skipTranslate?:boolean };
function destination(raw: string, fallback: string) {
  try { return new URL(raw.trim() || fallback).host || t("自定义接口"); } catch { return t("未配置的接口"); }
}
function consentCopy(req: ServiceApproval) {
  const s = req.settings, tr = findTr(s.translateProvider), asr = findAsr(s.asrProvider);
  const textRoute = `${t(tr.name)} (${destination(s.translateBaseUrl, tr.baseUrl)})`;
  if(s.offlineMode){
    if(req.action==='translate')return t("将原文、歌名与歌手交给已配置的本机翻译端点 {0}。不发送音频或调用外部服务。{1}", textRoute, req.replace?t("成功后替换现有译文，时间轴不变。"):'');
    return t("仅向已配置的本机识别端点 {0}（{1}）提交这首音频。{2}", t(asr.name), destination(s.asrBaseUrl,asr.baseUrl), req.skipTranslate?t("离线模式不调用外部翻译服务；原文识别后保存，稍后可配置本机翻译。"):s.autoTranslate?t("随后使用本机翻译端点 {0}。", textRoute):t("不自动翻译。"));
  }
  if (req.action === 'translate') return t("只将歌词原文、歌名与歌手发送给 {0}，翻译为 {1}。不发送音频。可能按服务商标准计费。{2}", textRoute, targetLanguageName(s.targetLang), req.replace ? t("成功后替换现有译文，原文和时间轴不变。") : '');
  return t("{0}继续会将此音频发送给 {1}（{2}）进行识别。{3}服务可能计费；请仅提交你获准处理的内容。{4}", req.replace ? t("将重新识别，并覆盖这首歌的现有字幕。") : t("本机未找到可用的同步歌词。"), t(asr.name), destination(s.asrBaseUrl, asr.baseUrl), s.autoTranslate ? t("随后把歌词文本发送给 {0}，翻译为 {1}。", textRoute, targetLanguageName(s.targetLang)) : t("不会自动翻译。"), s.asrProvider==='audioshake' ? t("AudioShake 每开始一分钟约 1 credit{0}，以服务商结算和账号余额为准。", req.durationMs ? t("，本曲预计 {0} credit", Math.ceil(req.durationMs/60000)) : '') : '');
}

function MainApp() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [songs, setSongs] = useState<SongView[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [storedDoc, setDoc] = useState<SubtitleDoc | null>(null);
  const [boot, setBoot] = useState<ReadState>('loading');
  const [bootAttempt, retryBoot] = useState(0);
  const [read, setRead] = useState<{id: string; status: ReadState} | null>(null);
  const [readAttempt, retryRead] = useState(0);
  const readState: ReadState = selectedId && read?.id === selectedId ? read.status : 'loading';
  // One source of truth prevents stale cues reaching the page, overlay or editor.
  const doc = readState === 'ready' && selectedId && storedDoc?.hash === selectedId ? storedDoc : null;
  const [settingsPage, setSettingsPage] = useState<SettingsPage | null>(null);
  const settingsOpen = settingsPage !== null;
  const setSettingsOpen = (open: boolean) => setSettingsPage(open ? 'playback' : null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [job, setJob] = useState<JobProgress | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [overlayOpenState, setOverlayOpenState] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [seekVersion, setSeekVersion] = useState(0);
  const [trackArrival,setTrackArrival]=useState<{id:string;direction:-1|0|1}|null>(null);
  const [durationMs, setDurationMs] = useState(0);
  const speed=settings.playbackRate;
  const volume=settings.playbackVolume;
  const [confirmRemove, setConfirmRemove] = useState<SongView | null>(null);
  const [approval, setApproval] = useState<ServiceApproval | null>(null);
  const [dropActive, setDropActive] = useState(false);

  const libraryRef = useRef<HTMLElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const autoplayRef = useRef(false);
  const initialResume=useRef<PlaybackState|null>(null);
  const pendingResume=useRef<(PlaybackState&{attempts:number})|null>(null);
  const clockRef=useRef<PlaybackState>({...EMPTY_PLAYBACK});
  const durationRef=useRef(0);
  const mediaSource=useRef('');
  const volumeWriteTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const jobIdRef = useRef<string | null>(null);
  const payloadRef = useRef<LinePayload>({
    text: '',
    translation: '',
    hasLine: false,
    playing: false,
    index: -1,
  });
  // Offset buttons are discrete edits (not a drag stream). Queue per song so an
  // old, delayed document can never overwrite fresh editor text or exports.
  const offsetWrites = useRef(new Map<string, Promise<SubtitleDoc>>());
  const pendingDeletes = useRef(new Map<string, Promise<void>>());
  const selectionGeneration = useRef(0);
  const selectedIdRef = useRef<string | null>(null);
  const settingsRef = useRef(settings);
  // The native pipeline reads its preferences from disk. Wait for the latest
  // write before a paid request so a quick language switch cannot use the old one.
  const settingsWrite = useRef<Promise<unknown>>(Promise.resolve());
  const overlayWrite=useRef<Promise<unknown>>(Promise.resolve());
  const overlayPending=useRef(0);
  const songsRef = useRef(songs);
  const docRef = useRef<SubtitleDoc | null>(null);
  if (selectedIdRef.current !== selectedId) selectionGeneration.current += 1;
  selectedIdRef.current = selectedId;
  settingsRef.current = settings;
  songsRef.current = songs;
  docRef.current = doc;

  const notify = useCallback(
    (text: string, kind: ToastKind = 'info') => setToast({ id: Date.now() + Math.random(), text, kind }),
    [],
  );
  const dismissToast = useCallback(() => setToast(null), []);
  const memory=useRef<PlaybackMemory|null>(null);
  if(!memory.current)memory.current=new PlaybackMemory(savePlaybackState,()=>notify(t("未能保存本机播放位置；可继续播放，稍后重试。"),'error'));
  const recordClock=useCallback((ms:number,id:string|null,urgency:'tick'|'seek'|'now'='tick')=>{
    if(id!==selectedIdRef.current||clockRef.current.trackId!==id||!Number.isFinite(ms))return;
    const positionMs=Math.max(0,durationRef.current>0?Math.min(ms,durationRef.current):ms);
    clockRef.current={trackId:id,positionMs};setCurrentMs(positionMs);
    memory.current?.record({trackId:id,positionMs:normalizePosition(positionMs,durationRef.current)},urgency);
  },[]);
  const sampleAudio=useCallback((urgency:'tick'|'seek'|'now'='tick')=>{
    const a=audioRef.current,id=selectedIdRef.current;
    if(!inTauri()||!a||!id||pendingResume.current?.trackId===id||a.readyState<1||a.currentSrc!==mediaSource.current)return;
    recordClock(a.currentTime*1000,id,urgency);
  },[recordClock]);
  const flushPlayback=useCallback(async()=>{sampleAudio('now');await memory.current?.flush();},[sampleAudio]);
  const applyPendingResume=useCallback(()=>{
    const a=audioRef.current,restore=pendingResume.current;
    if(!a||!restore||restore.trackId!==selectedIdRef.current||a.currentSrc!==mediaSource.current||a.readyState<1||restore.attempts>0||a.seeking)return;
    const ms=normalizePosition(restore.positionMs,durationRef.current);restore.positionMs=ms;
    const reachable=Array.from({length:a.seekable.length},(_,i)=>a.seekable.start(i)<=ms/1000+.02&&a.seekable.end(i)>=ms/1000-.02).some(Boolean);
    if(!reachable&&a.readyState<3)return; // local metadata can precede a seekable range
    if(Math.abs(a.currentTime*1000-ms)<1){pendingResume.current=null;recordClock(a.currentTime*1000,restore.trackId,'now');return;}
    restore.attempts++;
    try{a.currentTime=ms/1000;}catch{pendingResume.current=null;recordClock(a.currentTime*1000,restore.trackId,'now');notify(t("无法定位到上次播放位置，已保留实际可播放位置。"),'error');}
  },[notify,recordClock]);
  const completePendingResume=useCallback(()=>{
    const a=audioRef.current,restore=pendingResume.current;
    if(!a||!restore||restore.trackId!==selectedIdRef.current||a.currentSrc!==mediaSource.current)return;
    if(Math.abs(a.currentTime*1000-restore.positionMs)>45&&restore.attempts===0){applyPendingResume();return;}
    pendingResume.current=null;recordClock(a.currentTime*1000,restore.trackId,'now');
    if(Math.abs(a.currentTime*1000-restore.positionMs)>45)notify(t("无法定位到上次播放位置，已保留实际可播放位置。"),'error');
  },[notify,recordClock,applyPendingResume]);



  const song = useMemo(() => songs.find((s) => s.id === selectedId) ?? null, [songs, selectedId]);

  const refreshSongs = useCallback(async (): Promise<SongView[]> => {
    try {
      const list = await listSongs();
      songsRef.current = list;
      setSongs(list);
      return list;
    } catch {
      return [];
    }
  }, []);

  const restoringSettings=useRef<Promise<void>|null>(null);
  const reloadRestoredSettings=useCallback(()=>{
    if(restoringSettings.current)return restoringSettings.current;
    const task=(async()=>{
      if(volumeWriteTimer.current!==null){clearTimeout(volumeWriteTimer.current);volumeWriteTimer.current=null;}
      await settingsWrite.current.catch(()=>undefined);
      const next=normalizeSettings(await getSettings());
      settingsRef.current=next;setSettings(next);memory.current?.configure(next.resumePlayback);setApproval(null);
      const list=await refreshSongs(),id=selectedIdRef.current;
      if(!id||!list.some(s=>s.id===id)){autoplayRef.current=false;setTrackArrival(null);setSelectedId(list[0]?.id??null);}
      else {setRead(null);retryRead(n=>n+1);}
    })();
    restoringSettings.current=task;
    const done=()=>{if(restoringSettings.current===task)restoringSettings.current=null;};
    void task.then(done,done);
    return task;
  },[refreshSongs]);

  // ---- Initial load ----
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [s, list, rawPlayback] = await Promise.all([getSettings(), listSongs(),getPlaybackState().catch(()=>null)]);
        if (!alive) return;
        const normalized=normalizeSettings(s);
        const saved=validPlayback(rawPlayback,list);
        memory.current?.seed(saved,normalized.resumePlayback);
        if(!selectedIdRef.current&&normalized.resumePlayback&&saved.trackId)initialResume.current=saved;
        autoplayRef.current=false;
        settingsRef.current = normalized;
        songsRef.current = list;
        setSettings(normalized);
        setSongs(list);
        setBoot('ready');
        if(list.length>0)setSelectedId(cur=>cur??initialResume.current?.trackId??list[0].id);
        else memory.current?.record({...EMPTY_PLAYBACK},'now');
      } catch (e) {
        if (alive) { setBoot('error'); notify(nativeMessage(e), 'error'); }
      }
    })();
    return () => {
      alive = false;
    };
  }, [notify, bootAttempt]);

  // ---- Motion preference (also pushed to the floating subtitle window) ----
  useEffect(() => {
    applyMotion(settings.motion);
    void broadcast('motion:changed', settings.motion);
  }, [settings.motion]);

  // ---- Backend events ----
  useEffect(() => {
    let disposed = false;
    const unsubs: Array<() => void> = [];
    (async () => {
      const u1 = await onEvent<JobProgress>('job:progress', (p) => {
        if (jobIdRef.current === p.id) setJob(p);
      });
      if (disposed) {
        u1();
        return;
      }
      unsubs.push(u1);

      const u2 = await onEvent<void>('library:updated', () => {
        void refreshSongs();
      });
      if (disposed) {
        u2();
        return;
      }
      unsubs.push(u2);
      const restored=await onEvent<void>('settings:restored',()=>{void reloadRestoredSettings().catch(e=>notify(nativeMessage(e),'error'));});
      if(disposed){restored();return;}unsubs.push(restored);

      const u3 = await onEvent<OverlaySettings>('overlay:settings', (ov) => {
        if(overlayPending.current>0) return;
        setSettings((s) => ({
          ...s,
          overlay: { ...DEFAULT_OVERLAY, ...s.overlay, ...ov },
        }));
      });
      if (disposed) {
        u3();
        return;
      }
      unsubs.push(u3);

      const u4 = await onEvent<void>('overlay:ready', () => {
        void broadcast('subtitle:line', payloadRef.current);
        void broadcast('ui:locale',getUiLocalePreference());
      });
      if (disposed) {
        u4();
        return;
      }
      unsubs.push(u4);

      const u5 = await onEvent<void>('overlay:hidden', () => {
        setOverlayOpenState(false);
      });
      if (disposed) {
        u5();
        return;
      }
      unsubs.push(u5);
    })();
    return () => {
      disposed = true;
      unsubs.forEach((u) => u());
    };
  }, [refreshSongs,notify,reloadRestoredSettings]);

  // ---- Load subtitle when selection changes ----
  useEffect(() => {
    if (!selectedId) {
      setDoc(null); setRead(null);
      return;
    }
    setRead({ id: selectedId, status: 'loading' });
    let cancelled = false;
    (async () => {
      try {
        await offsetWrites.current.get(selectedId);
        // Returning to a track during its deletion must not read obsolete cues.
        // A failed delete is reported by its caller; read the actual stored state.
        await pendingDeletes.current.get(selectedId)?.catch(() => undefined);
        const d = await getSubtitle(selectedId);
        if (!cancelled) {
          if (d && d.hash !== selectedId) throw new Error(t("字幕与当前曲目不匹配"));
          setDoc(d); setRead({ id: selectedId, status: 'ready' });
        }
      } catch (e) {
        if (!cancelled) {
          setDoc(null); setRead({ id: selectedId, status: 'error' });
          notify(nativeMessage(e), 'error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId, notify, readAttempt]);

  // ---- Audio element source ----
  useEffect(() => {
    const a = audioRef.current;
    setPlaying(false);
    const current = songsRef.current.find(s=>s.id===selectedId);
    const restore=initialResume.current?.trackId===selectedId?initialResume.current:(selectedId&&clockRef.current.trackId===selectedId?clockRef.current:null);
    initialResume.current=null;
    const position=restore?normalizePosition(restore.positionMs,current?.durationMs):0;
    durationRef.current=current?.durationMs??0;setDurationMs(durationRef.current);
    clockRef.current={trackId:selectedId,positionMs:position};setCurrentMs(position);
    pendingResume.current=restore&&position>0&&inTauri()&&selectedId&&current?.path.trim()?{trackId:selectedId,positionMs:position,attempts:0}:null;
    if(boot==='ready')memory.current?.record({trackId:selectedId,positionMs:position},'now');
    const shouldPlay=autoplayRef.current&&!restore;autoplayRef.current=false;
    if(!a)return;
    if(inTauri()&&current?.path.trim()){
      a.src=convertSrc(current.path);mediaSource.current=a.src;a.load();
      if(shouldPlay)a.play().catch(()=>{});
    }else{
      mediaSource.current='';a.removeAttribute('src');a.load();
      if(shouldPlay)setPlaying(true);
    }
  },[selectedId,song?.path]);

  useEffect(()=>{const a=audioRef.current;if(a)a.playbackRate=speed;},[speed,selectedId]);
  useEffect(()=>{const a=audioRef.current;if(a)a.volume=volume;},[volume,selectedId]);

  // ---- Mock playback timer (browser preview only) ----
  useEffect(()=>{
    if(inTauri()||!playing)return;
    const id=selectedId;let last=performance.now();
    const iv=setInterval(()=>{const now=performance.now(),dt=now-last;last=now;
      recordClock(clockRef.current.positionMs+dt*speed,id);
    },200);
    return()=>clearInterval(iv);
  },[playing,speed,selectedId,recordClock]);

  // Keep the existing progress cadence; additionally sample at SRT cue edges.
  useEffect(() => {
    const media = audioRef.current;
    if (!inTauri() || !playing || !media || !doc || !boundedCueSource(doc.source)) return;
    return watchSrtClock(media,doc,ms=>{if(!pendingResume.current)recordClock(ms,selectedId);});
  }, [playing, doc, selectedId,recordClock]);

  // ---- Active lyric line ----
  const { activeIndex, highlightIndex, focusIndex } = useMemo(
    () => cueSelection(doc, currentMs), [doc, currentMs],
  );

  // ---- Push current line to overlay window ----
  useEffect(() => {
    const line = doc && activeIndex >= 0 ? doc.lines[activeIndex] : null;
    const payload: LinePayload = {
      text: line?.text ?? '',
      translation: line?.translation ?? '',
      hasLine: !!line,
      playing,
      index: activeIndex,
      progress: durationMs > 0 ? Math.max(0, Math.min(1, currentMs / durationMs)) : 0,
    };
    payloadRef.current = payload;
    void broadcast('subtitle:line', payload);
  }, [activeIndex, playing, doc, currentMs, durationMs]);

  // ---- Playback controls ----
  const togglePlay = useCallback(() => {
    if (!inTauri()) {
      if(playing){setPlaying(false);void memory.current?.flush();}
      else{if(durationRef.current>0&&clockRef.current.positionMs>=durationRef.current)recordClock(0,selectedIdRef.current,'now');setPlaying(true);}
      return;
    }
    const a = audioRef.current;
    if (!a || !a.src) {
      notify(t("该曲目没有已链接的本机音频。请重新导入原音频文件后播放。"), 'error');
      return;
    }
    if (a.paused) {
      a.play().catch((e) => notify(t("播放失败：") + nativeMessage(e), 'error'));
    } else {
      a.pause();
    }
  }, [notify,playing,recordClock]);

  const seek = useCallback(
    (ms: number) => {
      let target=Number.isFinite(ms)?Math.max(0,ms):0;
      if(durationMs>0)target=Math.min(target,durationMs);
      const id=selectedIdRef.current;
      if(pendingResume.current?.trackId===id){pendingResume.current={trackId:id,positionMs:target,attempts:0};applyPendingResume();}
      else if(inTauri()){
        const a=audioRef.current;if(a){try{a.currentTime=target/1000;}catch{/* metadata may be pending */}}
      }
      setSeekVersion(v=>v+1);recordClock(target,id,'seek');
    },
    [durationMs,recordClock,applyPendingResume],
  );

  const skipBy = useCallback((deltaMs: number) => seek(currentMs + deltaMs), [seek, currentMs]);

  // Pick a song; keeps playing when the caller was playing (drawer, prev/next, auto-advance).
  const selectSong = useCallback((id: string, autoplay: boolean, direction:-1|0|1=0) => {
    if (id === selectedIdRef.current) return;
    autoplayRef.current = autoplay;
    setTrackArrival({id,direction});
    setSelectedId(id);
  }, []);

  const finishTrack=useCallback(()=>{
    const id=selectedIdRef.current;
    if(!id)return;
    setPlaying(false);recordClock(durationRef.current||clockRef.current.positionMs,id,'now');
    if(settingsRef.current.endAction==='next'){
      const list=songsRef.current,idx=list.findIndex(s=>s.id===id);
      if(idx>=0&&idx+1<list.length)selectSong(list[idx+1].id,true,1);
    }
  },[recordClock,selectSong]);
  useEffect(()=>{if(!inTauri()&&playing&&durationMs>0&&currentMs>=durationMs)finishTrack();},[playing,currentMs,durationMs,finishTrack]);

  const stepSong = useCallback(
    (dir: 1 | -1) => {
      const list = songsRef.current;
      if (list.length < 2) return;
      let idx = list.findIndex((s) => s.id === selectedIdRef.current);
      if (idx < 0) idx = dir > 0 ? -1 : 0;
      const next = list[(idx + dir + list.length) % list.length];
      selectSong(next.id, playing,dir);
    },
    [selectSong, playing],
  );

  useEffect(() => {
    const panel = libraryRef.current;
    if (!libraryOpen || !panel) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    (panel.querySelector<HTMLElement>('[aria-current="true"]') || panel.querySelector<HTMLElement>('button'))?.focus();
    const onKey = (e: KeyboardEvent) => {
      // A confirmation above the drawer owns Escape/Tab until dismissed.
      if (document.querySelector('.confirm-backdrop')) return;
      if (e.key === 'Escape') { e.preventDefault(); setLibraryOpen(false); }
      if (e.key === 'Tab') {
        const items = Array.from(panel.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
        const first = items[0], last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
        if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); if (opener?.isConnected) opener.focus(); };
  }, [libraryOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (settingsOpen || libraryOpen || !selectedIdRef.current || document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      // Native controls keep their own keyboard activation and range arrow keys.
      if (e.code === 'Space' && t?.closest('button, a[href]')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        skipBy(-10000);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        skipBy(10000);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, skipBy, settingsOpen, libraryOpen]);

  // ---- Library actions ----
  const importPaths = useCallback(
    async (paths: string[], fromDrop = false) => {
      const audio = paths.filter((p) => AUDIO_RE.test(p));
      if (fromDrop && audio.length === 0) {
        notify(t("没有可导入的音频文件（支持 MP3、FLAC、WAV、M4A 等）"), 'error');
        return;
      }
      if (audio.length === 0) return;
      try {
        const prevIds = new Set(songsRef.current.map((s) => s.id));
        const list = await importSongs(audio);
        songsRef.current = list;
        setSongs(list);
        const added = list.find((s) => !prevIds.has(s.id));
        if (added) {
          setTrackArrival(null);
          setSelectedId(added.id);
          setSettingsOpen(false);
          setLibraryOpen(false);
        }
        if (list.length > prevIds.size) notify(added ? t("已导入「{0}」", songDisplayTitle(added,t("未命名歌曲"))) : t("已导入到媒体库"));
        else notify(t("这些歌曲已经在媒体库中了"));
      } catch (e) {
        notify(nativeMessage(e), 'error');
      }
    },
    [notify],
  );

  const importAudio = useCallback(async () => {
    const paths = await pickAudioFiles();
    if (!paths.length) return;
    await importPaths(paths);
  }, [importPaths]);

  // ---- Drag & drop audio files onto the window ----
  useEffect(() => {
    let alive = true;
    let unlisten: (() => void) | null = null;
    listenFileDrop((type, paths) => {
      if (type === 'enter' || type === 'over' || type === 'drop') {
        if (paths.some((p) => AUDIO_RE.test(p)) || type !== 'enter') setDropActive(true);
      }
      if (type === 'leave') setDropActive(false);
      if (type === 'drop') {
        setDropActive(false);
        void importPaths(paths, true);
      }
    }).then((u) => {
      if (alive) unlisten = u;
      else u();
    });
    return () => {
      alive = false;
      unlisten?.();
    };
  }, [importPaths]);

  const removeSongAction = useCallback(
    async (id: string) => {
      if (jobIdRef.current === id) return;
      try {
        const oldList = songsRef.current;
        const oldIdx = oldList.findIndex((s) => s.id === id);
        await offsetWrites.current.get(id);
        const list = await removeSong(id);
        songsRef.current = list;
        setSongs(list);
        if (selectedIdRef.current === id) {
          const neighbor = list[Math.min(Math.max(oldIdx, 0), Math.max(list.length - 1, 0))] ?? null;
          setTrackArrival(null);
          setSelectedId(neighbor?.id ?? null);
        }
        notify(t("已从媒体库移除（原文件未删除）"));
      } catch (e) {
        notify(nativeMessage(e), 'error');
      }
    },
    [notify],
  );

  const importSubtitleAction = useCallback(async () => {
    const id = selectedIdRef.current;
    if (!id) return;
    const path = await pickSubtitleFile();
    if (!path || jobIdRef.current === id) return;
    try {
      await offsetWrites.current.get(id);
      const d = await importSubtitle(id, path);
      if (selectedIdRef.current === id) setDoc(d);
      notify(t("已导入字幕 · {0} 行", d.lines.length));
      void refreshSongs();
    } catch (e) {
      notify(nativeMessage(e), 'error');
    }
  }, [notify, refreshSongs]);

  // ---- Pipeline actions ----
  const runJobAction = useCallback(
    async (opts: { forceAsr?: boolean; skipTranslate?: boolean; approved: AppSettings }) => {
      const id = selectedIdRef.current;
      if (!id || jobIdRef.current) return;
      jobIdRef.current = id;
      setJob({ id, stage: 'start', percent: 0, message: t("准备中…") });
      try {
        await offsetWrites.current.get(id);
        await settingsWrite.current;
        const live=offlineRoute({...opts.approved,offlineMode:settingsRef.current.offlineMode},'asr');
        if(live.blocked||(live.skipTranslate&&!opts.skipTranslate))throw OFFLINE_MESSAGE;
        const res = await runJob(id, opts, (p) => {
          if (jobIdRef.current === id) setJob(p);
        });
        jobIdRef.current = null;
        if (selectedIdRef.current === id) setDoc(res.subtitle);
        setJob(null);
        if (res.warning) notify(nativeMessage(res.warning,'warning'), 'error');
        else notify(t("字幕已生成并缓存"));
        void refreshSongs();
      } catch (e) {
        jobIdRef.current = null;
        setJob(null);
        notify(nativeMessage(e), 'error');
        void refreshSongs();
      }
    },
    [notify, refreshSongs],
  );

  const translateAction = useCallback(async (replace: boolean, approved: AppSettings) => {
    const id = selectedIdRef.current;
    if (!id || jobIdRef.current) return;
    jobIdRef.current = id;
    setJob({ id, stage: 'translate', percent: 30, message: t("正在翻译歌词…") });
    try {
      await offsetWrites.current.get(id);
      await settingsWrite.current;
      await offsetWrites.current.get(id);
      if(offlineRoute({...approved,offlineMode:settingsRef.current.offlineMode},'translate').blocked)throw OFFLINE_MESSAGE;
      const res = await translateSubtitle(id, replace, approved);
      jobIdRef.current = null;
      if (selectedIdRef.current === id) setDoc(res.subtitle);
      setJob(null);
      if (res.warning) notify(nativeMessage(res.warning,'warning'), 'error');
      else notify(t("翻译完成"));
      void refreshSongs();
    } catch (e) {
      jobIdRef.current = null;
      setJob(null);
      notify(nativeMessage(e), 'error');
      void refreshSongs();
    }
  }, [notify, refreshSongs]);

  const requestService = useCallback((action: ServiceApproval['action'], replace: boolean) => {
    const id=selectedIdRef.current;if(!id||jobIdRef.current)return;
    const route=offlineRoute(settingsRef.current,action);
    if(route.blocked){notify(t(OFFLINE_MESSAGE),'error');return;}
    setApproval({id,generation:selectionGeneration.current,settings:settingsRef.current,action,replace,skipTranslate:route.skipTranslate,durationMs:songsRef.current.find(s=>s.id===id)?.durationMs});
  },[notify]);

  const lookupAction = useCallback(async () => {
    const id = selectedIdRef.current, generation = selectionGeneration.current;
    if (!id || jobIdRef.current) return;
    jobIdRef.current = id;
    setJob({ id, stage: 'lookup', percent: 5, message: t("正在查找本机同步歌词…") });
    try {
      const found = await discoverSubtitle(id);
      if (id !== selectedIdRef.current || generation !== selectionGeneration.current) return;
      if (found) { setDoc(found); notify(t("已载入本机字幕，没有发送音频")); void refreshSongs(); }
      else {const route=offlineRoute(settingsRef.current,'asr');if(route.blocked)notify(t("本机没有同步歌词。")+" "+t(OFFLINE_MESSAGE),'error');else setApproval({id,generation,settings:settingsRef.current,action:'asr',replace:false,skipTranslate:route.skipTranslate,durationMs:songsRef.current.find(s=>s.id===id)?.durationMs});}
    } catch(e) { notify(nativeMessage(e), 'error'); }
    finally { jobIdRef.current = null; setJob(null); }
  }, [notify, refreshSongs]);

  const saveDocAction = useCallback(
    async (next: SubtitleDoc): Promise<boolean> => {
      if (jobIdRef.current === next.hash) { notify(t("字幕任务尚未完成，请稍后保存")); return false; }
      try {
        await offsetWrites.current.get(next.hash);
        const saved = await saveSubtitle(next);
        if (selectedIdRef.current === saved.hash) {
          docRef.current = saved;
          setDoc(saved);
        }
        notify(t("已保存"));
        void refreshSongs();
        return true;
      } catch (e) {
        notify(nativeMessage(e), 'error');
        return false;
      }
    },
    [notify, refreshSongs],
  );

  const changeOffset = useCallback(
    (ms: number) => {
      const prev = docRef.current;
      if (!prev || jobIdRef.current === prev.hash) return;
      const next = { ...prev, offsetMs: ms };
      docRef.current = next;
      setDoc(next);
      const prior = offsetWrites.current.get(next.hash);
      const saved = prior ? prior.catch(() => undefined).then(() => saveSubtitle(next)) : saveSubtitle(next);
      offsetWrites.current.set(next.hash, saved);
      const forget = () => {
        if (offsetWrites.current.get(next.hash) === saved) offsetWrites.current.delete(next.hash);
      };
      void saved.then(forget, (error) => { forget(); notify(nativeMessage(error), 'error'); });
    },
    [notify],
  );

  const deleteSubtitleAction = useCallback(async () => {
    const id = selectedIdRef.current;
    if (!id || jobIdRef.current === id || pendingDeletes.current.has(id)) return;
    const generation = selectionGeneration.current;
    const sameSelection = () => selectedIdRef.current === id && selectionGeneration.current === generation;
    const deleting = (async () => {
      await offsetWrites.current.get(id);
      await deleteSubtitle(id);
      // The legacy storage command can acknowledge a failed remove. Confirm
      // actual absence before claiming success or offering paid recognition.
      if (await getSubtitle(id)) throw new Error(t("字幕仍在本机，未确认删除成功"));
    })();
    pendingDeletes.current.set(id, deleting);
    // Keep writes and paid recognition unavailable for this song during deletion.
    // Leave storedDoc intact so a rejected request doesn't erase known cues.
    setRead({ id, status: 'loading' });
    try {
      await deleting;
      if (sameSelection()) {
        docRef.current = null;
        setDoc(null);
        setRead({ id, status: 'ready' });
      }
      notify(t("已删除字幕缓存"));
      void refreshSongs();
    } catch (e) {
      if (sameSelection()) setRead({ id, status: 'ready' });
      notify(nativeMessage(e), 'error');
    } finally {
      pendingDeletes.current.delete(id);
    }
  }, [notify, refreshSongs]);

  const exportAction = useCallback(
    async (format: 'lrc' | 'srt' | 'txt') => {
      const d = docRef.current;
      const s = songsRef.current.find((x) => x.id === selectedIdRef.current);
      if (!d || !s) return;
      const clean = (v: string) => v.replace(/[\\/:*?"<>|]/g, '_').trim();
      const base = `${clean(d.title || s.title || 'lyrics')} - ${clean(d.artist || s.artist || 'FloatLyric')}`;
      const path = await pickExportPath(`${base}.${format}`, format);
      if (!path) return;
      try {
        await offsetWrites.current.get(s.id);
        await exportSubtitle(s.id, format, path);
        notify(t("已导出：{0}", path));
      } catch (e) {
        notify(nativeMessage(e), 'error');
      }
    },
    [notify],
  );

  // ---- Settings & overlay ----
  const flushSettings=useCallback(async()=>{
    if(volumeWriteTimer.current!==null){clearTimeout(volumeWriteTimer.current);volumeWriteTimer.current=null;}
    const snapshot=settingsRef.current;
    const write=settingsWrite.current.catch(()=>undefined).then(()=>saveSettings(snapshot));
    settingsWrite.current=write;
    try{await write;}catch(e){notify(nativeMessage(e),'error');}
  },[notify]);
  const updateSettings=useCallback(async(patch:Partial<AppSettings>)=>{
    const prev=settingsRef.current,next=normalizeSettings({...prev,...patch});
    if(Object.keys(patch).every(key=>prev[key as keyof AppSettings]===next[key as keyof AppSettings]))return;
    settingsRef.current=next;setSettings(next);
    if(prev.resumePlayback!==next.resumePlayback)memory.current?.configure(next.resumePlayback);
    if(!prev.offlineMode&&next.offlineMode)setApproval(null);
    if(Object.keys(patch).length===1&&'playbackVolume' in patch){
      if(volumeWriteTimer.current!==null)clearTimeout(volumeWriteTimer.current);
      volumeWriteTimer.current=setTimeout(()=>{volumeWriteTimer.current=null;void flushSettings();},250);return;
    }
    await flushSettings();
  },[flushSettings]);
  const beforeRestore=useCallback(async()=>{
    await Promise.all([flushPlayback(),volumeWriteTimer.current!==null?flushSettings():settingsWrite.current]);
    await settingsWrite.current;
  },[flushPlayback,flushSettings]);
  useEffect(()=>{
    let disposed=false,unlisten:(()=>void)|null=null;
    void listenMainCloseRequested(async()=>{
      const a=audioRef.current;if(a&&!a.paused)a.pause();
      await Promise.all([flushPlayback(),volumeWriteTimer.current!==null?flushSettings():settingsWrite.current.catch(()=>undefined)]);
    }).then(fn=>{if(disposed)fn();else unlisten=fn;});
    const checkpoint=()=>{void flushPlayback();if(volumeWriteTimer.current!==null)void flushSettings();};
    const hidden=()=>{if(document.hidden)checkpoint();};
    window.addEventListener('pagehide',checkpoint);document.addEventListener('visibilitychange',hidden);
    return()=>{disposed=true;unlisten?.();window.removeEventListener('pagehide',checkpoint);document.removeEventListener('visibilitychange',hidden);memory.current?.stop();};
  },[flushPlayback,flushSettings]);

  const updateOverlay = useCallback(
    async (patch: Partial<OverlaySettings>) => {
      const prev = settingsRef.current;
      const nextOverlay: OverlaySettings = { ...DEFAULT_OVERLAY, ...prev.overlay, ...patch };
      const changed = {...patch};
      if (patch.background && patch.opacity === undefined) {
        if (patch.background === 'glass' && nextOverlay.opacity > 0.72) changed.opacity = nextOverlay.opacity = 0.66;
        if (patch.background === 'card' && nextOverlay.opacity < 0.7) changed.opacity = nextOverlay.opacity = 0.94;
      }
      const optimistic = { ...prev, overlay: nextOverlay };
      settingsRef.current = optimistic;
      setSettings(optimistic);
      overlayPending.current++;
      const write=overlayWrite.current.catch(()=>undefined).then(()=>overlayUpdate(changed));
      overlayWrite.current=write;
      try {
        const saved = await write;
        if(overlayWrite.current!==write) return;
        const merged = {
          ...settingsRef.current,
          overlay: { ...DEFAULT_OVERLAY, ...settingsRef.current.overlay, ...saved },
        };
        settingsRef.current = merged;
        setSettings(merged);
      } catch (e) {
        notify(nativeMessage(e), 'error');
        if(overlayWrite.current===write) {
          try {const saved=await getSettings();setSettings(s=>({...s,overlay:{...DEFAULT_OVERLAY,...saved.overlay}}));} catch {/* retain latest UI */ }
        }
      } finally {overlayPending.current--;}
    },
    [notify],
  );

  const resetOverlayPosition = useCallback(async () => {
    try {
      await overlayWrite.current.catch(()=>undefined);
      const saved = await overlayResetPosition();
      setSettings(s=>({...s, overlay:{...s.overlay,...saved}}));
    } catch(e) { notify(nativeMessage(e), 'error'); }
  }, [notify]);

  const openOverlay = useCallback(async () => {
    try {
      await overlayOpen();
      setOverlayOpenState(true);
      void broadcast('subtitle:line', payloadRef.current).then(()=>broadcast('overlay:shown'));
    } catch (e) {
      notify(nativeMessage(e), 'error');
    }
  }, [notify]);

  const hideOverlay = useCallback(async () => {
    try {
      await overlayHide();
      setOverlayOpenState(false);
    } catch (e) {
      notify(nativeMessage(e), 'error');
    }
  }, [notify]);

  return (
    <div className="app">
      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={()=>sampleAudio()}
        onLoadedMetadata={()=>{
          const a=audioRef.current,id=selectedIdRef.current;if(!a||!id||a.currentSrc!==mediaSource.current)return;
          if(Number.isFinite(a.duration)&&a.duration>0){durationRef.current=a.duration*1000;setDurationMs(durationRef.current);}
          a.playbackRate=settingsRef.current.playbackRate;a.volume=settingsRef.current.playbackVolume;
          applyPendingResume();
        }}
        onCanPlay={applyPendingResume}
        onProgress={applyPendingResume}
        onSeeked={completePendingResume}
        onDurationChange={()=>{const a=audioRef.current;if(a&&a.currentSrc===mediaSource.current&&Number.isFinite(a.duration)&&a.duration>0){durationRef.current=a.duration*1000;setDurationMs(durationRef.current);}}}
        onPlay={()=>setPlaying(true)}
        onPause={()=>{setPlaying(false);sampleAudio('now');}}
        onEnded={()=>{const a=audioRef.current;if(a?.ended&&a.currentSrc===mediaSource.current)finishTrack();}}
        onError={() => {
          if (inTauri() && selectedIdRef.current) {
            notify(t("音频加载失败：请确认原文件还在原位置，或重新导入"), 'error');
          }
        }}
      />

      <main className="main">
        {song ? (
          <Player
            song={song}
            doc={doc}
            readState={readState}
            onRetryRead={() => { setRead(null); retryRead(n => n + 1); }}
            settings={settings}
            job={job && job.id === song.id ? job : null}
            pipelineBusy={!!job}
            playing={playing}
            currentMs={currentMs}
            seekVersion={seekVersion}
            trackDirection={trackArrival?.id===song.id?trackArrival.direction:0}
            durationMs={durationMs}
            activeIndex={highlightIndex}
            focusIndex={focusIndex}
            overlayOpen={overlayOpenState}
            speed={speed}
            volume={volume}
            onVolume={v=>{void updateSettings({playbackVolume:v});}}
            libraryCount={songs.length}
            onTogglePlay={togglePlay}
            onPrev={() => stepSong(-1)}
            onNext={() => stepSong(1)}
            onOpenLibrary={() => setLibraryOpen(true)}
            onSeek={seek}
            onSkip={skipBy}
            onCycleSpeed={() =>
              void updateSettings({playbackRate:SPEEDS[(SPEEDS.indexOf(settingsRef.current.playbackRate)+1)%SPEEDS.length]})
            }
            onRunJob={(opts) => opts?.forceAsr ? requestService('asr', true) : void lookupAction()}
            onTranslate={(replace) => requestService('translate', !!replace)}
            onImportSubtitle={importSubtitleAction}
            onSaveDoc={saveDocAction}
            onExport={exportAction}
            onChangeOffset={changeOffset}
            onOpenOverlay={openOverlay}
            onHideOverlay={hideOverlay}
            onUpdateOverlay={updateOverlay}
            onOpenSettings={(page) => setSettingsPage(page ?? 'playback')}
            onTargetLanguage={targetLang => { void updateSettings({targetLang}); }}
            onDeleteSubtitle={deleteSubtitleAction}
          />
        ) : (
          <EmptyState status={boot} onRetry={() => { setBoot('loading'); retryBoot(n => n + 1); }} onImport={importAudio} onOpenSettings={() => setSettingsOpen(true)} />
        )}
      </main>

      {libraryOpen && (
        <>
          <div className="drawer-backdrop" onClick={() => setLibraryOpen(false)} />
          <aside ref={libraryRef} className="library-drawer" role="dialog" aria-modal="true" aria-label={t("曲目列表")}>
            <div className="lib-head">
              <span className="lib-title">{t("曲目 ·")} {songs.length}</span>
              <div className="lib-head-actions">
                <button className="lib-act" onClick={importAudio} title={t("导入本地歌曲（可多选：MP3、FLAC、WAV、M4A、OGG 等）")}>
                  <Icon name="plus" size={13} />
                  {t("导入")}</button>
                <button
                  className="lib-close"
                  onClick={() => setLibraryOpen(false)}
                  title={t("关闭")}
                  aria-label={t("关闭")}
                >
                  <Icon name="x" size={14} />
                </button>
              </div>
            </div>
            <ul className="song-list">
              {songs.map((s) => {
                const state = !s.hasSubtitle ? 'none' : s.hasTranslation ? 'bilingual' : 'plain';
                const stateText = !s.hasSubtitle ? t("未识别") : s.hasTranslation ? t("已翻译") : t("仅原文");
                return (
                  <li
                    key={s.id}
                    className={`song-item ${s.id === selectedId ? 'active' : ''}`}
                  >
                    <button
                      type="button"
                      className="song-text folio-library-song"
                      aria-current={s.id === selectedId ? 'true' : undefined}
                      onClick={() => {
                        selectSong(s.id, playing);
                        setLibraryOpen(false);
                        setSettingsOpen(false);
                      }}
                      title={`${songDisplayTitle(s,t("未命名歌曲"))}${s.artist ? ' — ' + s.artist : ''} · ${stateText}`}
                    >
                      <span className="song-title">{songDisplayTitle(s,t("未命名歌曲"))}</span>
                      <span className="song-artist">{s.artist || t("未知歌手")}</span>
                    </button>
                    <i className={`song-state ${state}`} title={stateText} />
                    <button
                      className="song-remove"
                      disabled={job?.id === s.id}
                      title={t("从媒体库移除（不删除文件）")}
                      aria-label={t("从媒体库移除")}
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmRemove(s);
                      }}
                    >
                      <Icon name="x" size={13} />
                    </button>
                  </li>
                );
              })}
              {songs.length === 0 && <li className="side-empty">{t("还没有曲目")}</li>}
            </ul>
          </aside>
        </>
      )}

      {settingsOpen && (
        <Settings
          initialPage={settingsPage ?? 'playback'}
          settings={settings}
          onChange={updateSettings}
          onUpdateOverlay={updateOverlay}
          onResetOverlayPosition={resetOverlayPosition}
          overlayOpen={overlayOpenState}
          onToggleOverlay={overlayOpenState?hideOverlay:openOverlay}
          onBeforeRestore={beforeRestore}
          onAfterRestore={reloadRestoredSettings}
          onClose={() => setSettingsOpen(false)}
          notify={notify}
        />
      )}

      {approval && approval.id === selectedId && approval.generation === selectionGeneration.current && <Confirm
        title={approval.action === 'asr' ? t("使用歌词识别服务？") : approval.replace ? t("替换现有译文？") : t("使用歌词翻译服务？")}
        message={consentCopy(approval)} confirmLabel={approval.action === 'asr' ? t("发送并识别") : approval.replace ? t("重新翻译") : t("发送并翻译")}
        secondaryLabel={t("服务设置")} onSecondary={() => { const dest = approval.action; setApproval(null); setSettingsPage(dest); }}
        onCancel={() => setApproval(null)}
        onConfirm={() => {
          const req = approval; setApproval(null);
          if (req.id !== selectedIdRef.current || req.generation !== selectionGeneration.current || jobIdRef.current) return;
          if (req.action === 'asr') void runJobAction({forceAsr:req.replace,skipTranslate:req.skipTranslate,approved:req.settings});
          else void translateAction(req.replace, req.settings);
        }}
      />}
      {confirmRemove && (
        <Confirm
          title={t("从媒体库移除？")}
          message={t("「{0}」会从曲目列表移除，原音频文件不会被删除。", songDisplayTitle(confirmRemove,t("未命名歌曲")))}
          confirmLabel={t("移除")}
          danger
          onCancel={() => setConfirmRemove(null)}
          onConfirm={() => {
            const id = confirmRemove.id;
            setConfirmRemove(null);
            void removeSongAction(id);
          }}
        />
      )}

      {dropActive && <div className="drop-overlay">{t("松开即可导入歌曲")}</div>}

      <Toast toast={toast} onDone={dismissToast} />
    </div>
  );
}

export default function App() {
  const label = useMemo(() => windowLabel(), []);
  const localeState=useUiLocale();
  useEffect(()=>{
    if(label!=='overlay') {void broadcast('ui:locale',getUiLocalePreference());return;}
  },[localeState,label]);
  useEffect(()=>{
    if(label!=='overlay')return;
    let disposed=false,off:(()=>void)|undefined;
    void onEvent<string>('ui:locale',value=>setUiLocalePreference(value,{persist:true})).then(fn=>{if(disposed)fn();else off=fn});
    return()=>{disposed=true;off?.()};
  },[label]);
  if (label === 'overlay') return <Overlay />;
  return <MainApp />;
}