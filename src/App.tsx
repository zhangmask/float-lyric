import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  JobProgress,
  LinePayload,
  OverlaySettings,
  Settings as AppSettings,
  SongView,
  SubtitleDoc,
  ToastKind,
  ToastMessage,
} from './lib/types';
import { DEFAULT_OVERLAY, DEFAULT_SETTINGS } from './lib/types';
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

const SPEEDS = [1, 1.25, 1.5, 0.75];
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
        <button className="folio-tool toolbar-settings" disabled={status !== 'ready'} onClick={onOpenSettings} title="设置" aria-label="设置"><Icon name="gear" size={18}/></button>
      </header>
      <div className="folio-welcome">
        <div className="folio-welcome-art"><div className="sleeve-object"><i className="sleeve-vinyl" aria-hidden="true"/><RecordArt src={null} /></div></div>
        <div className="folio-welcome-copy">
          {status === 'ready' ? <>
          <h1>从一首歌开始。</h1>
          <p>拖入歌曲，或从本机导入。</p>
          <button className="btn primary" onClick={onImport} title="导入本地歌曲（可多选：MP3、FLAC、WAV、M4A、OGG 等）"><Icon name="plus" size={17} />导入歌曲</button>
          </> : status === 'loading' ? <div role="status" aria-busy="true"><h1>正在打开曲库…</h1><p>读取本机的歌曲与设置。</p></div>
          : <div role="alert"><h1>曲库暂未打开。</h1><p>读取失败，没有更改已有歌曲。</p><button className="btn" onClick={onRetry}>重新读取曲库</button></div>}
        </div>
      </div>

    </section>
  );
}

type ServiceApproval = { id: string; generation: number; settings: AppSettings; action: 'asr' | 'translate'; replace: boolean; durationMs?: number };
function destination(raw: string, fallback: string) {
  try { return new URL(raw.trim() || fallback).host || '自定义接口'; } catch { return '未配置的接口'; }
}
function consentCopy(req: ServiceApproval) {
  const s = req.settings, tr = findTr(s.translateProvider), asr = findAsr(s.asrProvider);
  const textRoute = `${tr.name}（${destination(s.translateBaseUrl, tr.baseUrl)}）`;
  if (req.action === 'translate') return `只将歌词原文、歌名与歌手发送给 ${textRoute}，翻译为 ${s.targetLang}。不发送音频。可能按服务商标准计费。${req.replace ? '成功后替换现有译文，原文和时间轴不变。' : ''}`;
  return `${req.replace ? '将重新识别，并覆盖这首歌的现有字幕。' : '本机未找到可用的同步歌词。'}继续会将此音频发送给 ${asr.name}（${destination(s.asrBaseUrl, asr.baseUrl)}）进行识别。${s.autoTranslate ? `随后把歌词文本发送给 ${textRoute}，翻译为 ${s.targetLang}。` : '不会自动翻译。'}服务可能计费；请仅提交你获准处理的内容。${s.asrProvider==='audioshake' ? `AudioShake 每开始一分钟约 1 credit${req.durationMs ? `，本曲预计 ${Math.ceil(req.durationMs/60000)} credit` : ''}，以服务商结算和账号余额为准。` : ''}`;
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
  const setSettingsOpen = (open: boolean) => setSettingsPage(open ? 'listening' : null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [job, setJob] = useState<JobProgress | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [overlayOpenState, setOverlayOpenState] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [seekVersion, setSeekVersion] = useState(0);
  const [trackArrival,setTrackArrival]=useState<{id:string;direction:-1|0|1}|null>(null);
  const [durationMs, setDurationMs] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [volume,setVolume]=useState(1);
  const [confirmRemove, setConfirmRemove] = useState<SongView | null>(null);
  const [approval, setApproval] = useState<ServiceApproval | null>(null);
  const [dropActive, setDropActive] = useState(false);

  const libraryRef = useRef<HTMLElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const autoplayRef = useRef(false);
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

  // ---- Initial load ----
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [s, list] = await Promise.all([getSettings(), listSongs()]);
        if (!alive) return;
        const normalized: AppSettings = {
          ...DEFAULT_SETTINGS,
          ...s,
          overlay: { ...DEFAULT_OVERLAY, ...(s.overlay ?? {}) },
        };
        settingsRef.current = normalized;
        songsRef.current = list;
        setSettings(normalized);
        setSongs(list);
        setBoot('ready');
        if (list.length > 0) setSelectedId((cur) => cur ?? list[0].id);
      } catch (e) {
        if (alive) { setBoot('error'); notify(String(e), 'error'); }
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
  }, [refreshSongs]);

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
          if (d && d.hash !== selectedId) throw new Error('字幕与当前曲目不匹配');
          setDoc(d); setRead({ id: selectedId, status: 'ready' });
        }
      } catch (e) {
        if (!cancelled) {
          setDoc(null); setRead({ id: selectedId, status: 'error' });
          notify(String(e), 'error');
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
    setCurrentMs(0);
    const current = songsRef.current.find((s) => s.id === selectedId);
    setDurationMs(current?.durationMs ?? 0);
    // Auto-advance / prev / next while playing should keep playing.
    const shouldPlay = autoplayRef.current;
    autoplayRef.current = false;
    if (!a) return;
    if (inTauri() && current) {
      a.src = convertSrc(current.path);
      a.load();
      if (shouldPlay) a.play().catch(() => {});
    } else {
      a.removeAttribute('src');
      a.load();
      if (shouldPlay) setPlaying(true);
    }
  }, [selectedId]);

  // ---- Playback rate ----
  useEffect(() => {
    const a = audioRef.current;
    if (a) a.playbackRate = speed;
  }, [speed, selectedId]);
  useEffect(()=>{if(audioRef.current)audioRef.current.volume=volume;},[volume,selectedId]);

  // ---- Mock playback timer (browser preview only) ----
  useEffect(() => {
    if (inTauri() || !playing) return;
    let last = performance.now();
    const iv = setInterval(() => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      setCurrentMs((ms) => ms + dt * speed);
    }, 200);
    return () => clearInterval(iv);
  }, [playing, speed]);

  useEffect(() => {
    if (!inTauri() && playing && durationMs > 0 && currentMs >= durationMs) {
      setPlaying(false);
      setCurrentMs(durationMs);
    }
  }, [currentMs, playing, durationMs]);

  // Keep the existing progress cadence; additionally sample at SRT cue edges.
  useEffect(() => {
    const media = audioRef.current;
    if (!inTauri() || !playing || !media || !doc || !boundedCueSource(doc.source)) return;
    return watchSrtClock(media, doc, setCurrentMs);
  }, [playing, doc, selectedId]);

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
      setPlaying((p) => !p);
      return;
    }
    const a = audioRef.current;
    if (!a || !a.src) {
      notify('还没有可播放的音频', 'error');
      return;
    }
    if (a.paused) {
      a.play().catch((e) => notify('播放失败：' + String(e), 'error'));
    } else {
      a.pause();
    }
  }, [notify]);

  const seek = useCallback(
    (ms: number) => {
      let target = Math.max(0, ms);
      if (durationMs > 0) target = Math.min(target, durationMs);
      if (inTauri()) {
        const a = audioRef.current;
        if (a) {
          try {
            a.currentTime = target / 1000;
          } catch {
            /* ignore */
          }
        }
      }
      setSeekVersion(v=>v+1);
      setCurrentMs(target);
    },
    [durationMs],
  );

  const skipBy = useCallback((deltaMs: number) => seek(currentMs + deltaMs), [seek, currentMs]);

  // Pick a song; keeps playing when the caller was playing (drawer, prev/next, auto-advance).
  const selectSong = useCallback((id: string, autoplay: boolean, direction:-1|0|1=0) => {
    if (id === selectedIdRef.current) return;
    autoplayRef.current = autoplay;
    setTrackArrival({id,direction});
    setSelectedId(id);
  }, []);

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
        notify('没有可导入的音频文件（支持 MP3、FLAC、WAV、M4A 等）', 'error');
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
        if (list.length > prevIds.size) notify(added ? `已导入「${songDisplayTitle(added)}」` : '已导入到媒体库');
        else notify('这些歌曲已经在媒体库中了');
      } catch (e) {
        notify(String(e), 'error');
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
        notify('已从媒体库移除（原文件未删除）');
      } catch (e) {
        notify(String(e), 'error');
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
      notify(`已导入字幕 · ${d.lines.length} 行`);
      void refreshSongs();
    } catch (e) {
      notify(String(e), 'error');
    }
  }, [notify, refreshSongs]);

  // ---- Pipeline actions ----
  const runJobAction = useCallback(
    async (opts: { forceAsr?: boolean; skipTranslate?: boolean; approved: AppSettings }) => {
      const id = selectedIdRef.current;
      if (!id || jobIdRef.current) return;
      jobIdRef.current = id;
      setJob({ id, stage: 'start', percent: 0, message: '准备中…' });
      try {
        await offsetWrites.current.get(id);
        await settingsWrite.current;
        const res = await runJob(id, opts, (p) => {
          if (jobIdRef.current === id) setJob(p);
        });
        jobIdRef.current = null;
        if (selectedIdRef.current === id) setDoc(res.subtitle);
        setJob(null);
        if (res.warning) notify(res.warning, 'error');
        else notify('字幕已生成并缓存');
        void refreshSongs();
      } catch (e) {
        jobIdRef.current = null;
        setJob(null);
        notify(String(e), 'error');
        void refreshSongs();
      }
    },
    [notify, refreshSongs],
  );

  const translateAction = useCallback(async (replace: boolean, approved: AppSettings) => {
    const id = selectedIdRef.current;
    if (!id || jobIdRef.current) return;
    jobIdRef.current = id;
    setJob({ id, stage: 'translate', percent: 30, message: '正在翻译歌词…' });
    try {
      await offsetWrites.current.get(id);
      await settingsWrite.current;
      await offsetWrites.current.get(id);
      const res = await translateSubtitle(id, replace, approved);
      jobIdRef.current = null;
      if (selectedIdRef.current === id) setDoc(res.subtitle);
      setJob(null);
      if (res.warning) notify(res.warning, 'error');
      else notify('翻译完成');
      void refreshSongs();
    } catch (e) {
      jobIdRef.current = null;
      setJob(null);
      notify(String(e), 'error');
      void refreshSongs();
    }
  }, [notify, refreshSongs]);

  const requestService = useCallback((action: ServiceApproval['action'], replace: boolean) => {
    const id = selectedIdRef.current;
    if (!id || jobIdRef.current) return;
    setApproval({ id, generation: selectionGeneration.current, settings: settingsRef.current, action, replace, durationMs: songsRef.current.find(s=>s.id===id)?.durationMs });
  }, []);

  const lookupAction = useCallback(async () => {
    const id = selectedIdRef.current, generation = selectionGeneration.current;
    if (!id || jobIdRef.current) return;
    jobIdRef.current = id;
    setJob({ id, stage: 'lookup', percent: 5, message: '正在查找本机同步歌词…' });
    try {
      const found = await discoverSubtitle(id);
      if (id !== selectedIdRef.current || generation !== selectionGeneration.current) return;
      if (found) { setDoc(found); notify('已载入本机字幕，没有发送音频'); void refreshSongs(); }
      else setApproval({ id, generation, settings: settingsRef.current, action:'asr', replace:false, durationMs: songsRef.current.find(s=>s.id===id)?.durationMs });
    } catch(e) { notify(String(e), 'error'); }
    finally { jobIdRef.current = null; setJob(null); }
  }, [notify, refreshSongs]);

  const saveDocAction = useCallback(
    async (next: SubtitleDoc): Promise<boolean> => {
      if (jobIdRef.current === next.hash) { notify('字幕任务尚未完成，请稍后保存'); return false; }
      try {
        await offsetWrites.current.get(next.hash);
        const saved = await saveSubtitle(next);
        if (selectedIdRef.current === saved.hash) {
          docRef.current = saved;
          setDoc(saved);
        }
        notify('已保存');
        void refreshSongs();
        return true;
      } catch (e) {
        notify(String(e), 'error');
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
      void saved.then(forget, (error) => { forget(); notify(String(error), 'error'); });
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
      if (await getSubtitle(id)) throw new Error('字幕仍在本机，未确认删除成功');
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
      notify('已删除字幕缓存');
      void refreshSongs();
    } catch (e) {
      if (sameSelection()) setRead({ id, status: 'ready' });
      notify(String(e), 'error');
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
        notify(`已导出：${path}`);
      } catch (e) {
        notify(String(e), 'error');
      }
    },
    [notify],
  );

  // ---- Settings & overlay ----
  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const next = { ...settingsRef.current, ...patch };
      settingsRef.current = next;
      setSettings(next);
      const write = settingsWrite.current.catch(() => undefined).then(() => saveSettings(next));
      settingsWrite.current = write;
      try {
        await write;
      } catch (e) {
        notify(String(e), 'error');
      }
    },
    [notify],
  );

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
        notify(String(e), 'error');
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
    } catch(e) { notify(String(e), 'error'); }
  }, [notify]);

  const openOverlay = useCallback(async () => {
    try {
      await overlayOpen();
      setOverlayOpenState(true);
      void broadcast('subtitle:line', payloadRef.current).then(()=>broadcast('overlay:shown'));
    } catch (e) {
      notify(String(e), 'error');
    }
  }, [notify]);

  const hideOverlay = useCallback(async () => {
    try {
      await overlayHide();
      setOverlayOpenState(false);
    } catch (e) {
      notify(String(e), 'error');
    }
  }, [notify]);

  return (
    <div className="app">
      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={() => {
          const a = audioRef.current;
          if (a) setCurrentMs(a.currentTime * 1000);
        }}
        onLoadedMetadata={() => {
          const a = audioRef.current;
          if (a && isFinite(a.duration) && a.duration > 0) setDurationMs(a.duration * 1000);
          if (a) a.playbackRate = speed;
        }}
        onDurationChange={() => {
          const a = audioRef.current;
          if (a && isFinite(a.duration) && a.duration > 0) setDurationMs(a.duration * 1000);
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          // Finished a track: roll on to the next one if there is one.
          const list = songsRef.current;
          const idx = list.findIndex((s) => s.id === selectedIdRef.current);
          if (idx >= 0 && idx + 1 < list.length) {
            selectSong(list[idx+1].id,true,1);
          }
        }}
        onError={() => {
          if (inTauri() && selectedIdRef.current) {
            notify('音频加载失败：请确认原文件还在原位置，或重新导入', 'error');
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
            onVolume={setVolume}
            libraryCount={songs.length}
            onTogglePlay={togglePlay}
            onPrev={() => stepSong(-1)}
            onNext={() => stepSong(1)}
            onOpenLibrary={() => setLibraryOpen(true)}
            onSeek={seek}
            onSkip={skipBy}
            onCycleSpeed={() =>
              setSpeed((s) => SPEEDS[(SPEEDS.indexOf(s) + 1) % SPEEDS.length])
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
            onOpenSettings={(page) => setSettingsPage(page ?? 'listening')}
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
          <aside ref={libraryRef} className="library-drawer" role="dialog" aria-modal="true" aria-label="曲目列表">
            <div className="lib-head">
              <span className="lib-title">曲目 · {songs.length}</span>
              <div className="lib-head-actions">
                <button className="lib-act" onClick={importAudio} title="导入本地歌曲（可多选：MP3、FLAC、WAV、M4A、OGG 等）">
                  <Icon name="plus" size={13} />
                  导入
                </button>
                <button
                  className="lib-close"
                  onClick={() => setLibraryOpen(false)}
                  title="关闭"
                  aria-label="关闭"
                >
                  <Icon name="x" size={14} />
                </button>
              </div>
            </div>
            <ul className="song-list">
              {songs.map((s) => {
                const state = !s.hasSubtitle ? 'none' : s.hasTranslation ? 'bilingual' : 'plain';
                const stateText = !s.hasSubtitle ? '未识别' : s.hasTranslation ? '已翻译' : '仅原文';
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
                      title={`${songDisplayTitle(s)}${s.artist ? ' — ' + s.artist : ''} · ${stateText}`}
                    >
                      <span className="song-title">{songDisplayTitle(s)}</span>
                      <span className="song-artist">{s.artist || '未知歌手'}</span>
                    </button>
                    <i className={`song-state ${state}`} title={stateText} />
                    <button
                      className="song-remove"
                      disabled={job?.id === s.id}
                      title="从媒体库移除（不删除文件）"
                      aria-label="从媒体库移除"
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
              {songs.length === 0 && <li className="side-empty">还没有曲目</li>}
            </ul>
          </aside>
        </>
      )}

      {settingsOpen && (
        <Settings
          initialPage={settingsPage ?? 'listening'}
          settings={settings}
          onChange={updateSettings}
          onUpdateOverlay={updateOverlay}
          onResetOverlayPosition={resetOverlayPosition}
          overlayOpen={overlayOpenState}
          onToggleOverlay={overlayOpenState?hideOverlay:openOverlay}
          onClose={() => setSettingsOpen(false)}
          notify={notify}
        />
      )}

      {approval && approval.id === selectedId && approval.generation === selectionGeneration.current && <Confirm
        title={approval.action === 'asr' ? '使用歌词识别服务？' : approval.replace ? '替换现有译文？' : '使用歌词翻译服务？'}
        message={consentCopy(approval)} confirmLabel={approval.action === 'asr' ? '发送并识别' : approval.replace ? '重新翻译' : '发送并翻译'}
        secondaryLabel="服务设置" onSecondary={() => { const dest = approval.action; setApproval(null); setSettingsPage(dest); }}
        onCancel={() => setApproval(null)}
        onConfirm={() => {
          const req = approval; setApproval(null);
          if (req.id !== selectedIdRef.current || req.generation !== selectionGeneration.current || jobIdRef.current) return;
          if (req.action === 'asr') void runJobAction({forceAsr:req.replace, approved:req.settings});
          else void translateAction(req.replace, req.settings);
        }}
      />}
      {confirmRemove && (
        <Confirm
          title="从媒体库移除？"
          message={`「${songDisplayTitle(confirmRemove)}」会从曲目列表移除，原音频文件不会被删除。`}
          confirmLabel="移除"
          danger
          onCancel={() => setConfirmRemove(null)}
          onConfirm={() => {
            const id = confirmRemove.id;
            setConfirmRemove(null);
            void removeSongAction(id);
          }}
        />
      )}

      {dropActive && <div className="drop-overlay">松开即可导入歌曲</div>}

      <Toast toast={toast} onDone={dismissToast} />
    </div>
  );
}

export default function App() {
  const label = useMemo(() => windowLabel(), []);
  if (label === 'overlay') return <Overlay />;
  return <MainApp />;
}