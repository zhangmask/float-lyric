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
import { applyMotion } from './lib/motion';
import { songDisplayTitle } from './lib/format';
import {
  broadcast,
  convertSrc,
  deleteSubtitle,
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
import { Settings } from './components/Settings';
import { Overlay } from './components/Overlay';
import { Toast } from './components/Toast';
import { Icon } from './components/Icon';
import { BrandMark } from './components/Brand';
import { Confirm } from './components/Confirm';

const SPEEDS = [1, 1.25, 1.5, 0.75];
const AUDIO_RE = /\.(mp3|flac|wav|m4a|ogg|aac|opus|wma|aiff|aif)$/i;

function EmptyState({
  onImport,
  onOpenSettings,
}: {
  onImport: () => void;
  onOpenSettings: () => void;
}) {
  return (
    <section className="player">
      <header className="player-header">
        <div className="container player-header-inner">
          <div className="brand mini" title="浮词 FloatLyric">
            <BrandMark size={26} />
            <span className="brand-name">浮词</span>
          </div>
          <div className="ph-title" />
          <div className="toolbar">
            <button
              className="tb-btn icon"
              onClick={onOpenSettings}
              title="设置（识别、翻译、悬浮字幕）"
              aria-label="设置"
            >
              <Icon name="sliders" size={15} />
            </button>
          </div>
        </div>
      </header>
      <div className="screen standby-screen">
        <div className="empty">
          <h1 className="empty-title">导入一首歌开始</h1>
          <p className="empty-desc">把歌曲拖进窗口，或点击下方按钮导入</p>
          <button className="btn primary" onClick={onImport} title="导入本地歌曲（可多选）">
            <Icon name="plus" size={16} />
            导入歌曲
          </button>
          <div className="empty-formats">支持 MP3 · FLAC · WAV · M4A · OGG · AIFF</div>
        </div>
      </div>
    </section>
  );
}

function MainApp() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [songs, setSongs] = useState<SongView[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [doc, setDoc] = useState<SubtitleDoc | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [job, setJob] = useState<JobProgress | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [overlayOpenState, setOverlayOpenState] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [confirmRemove, setConfirmRemove] = useState<SongView | null>(null);
  const [dropActive, setDropActive] = useState(false);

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
  const offsetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const settingsRef = useRef(settings);
  const songsRef = useRef(songs);
  const docRef = useRef<SubtitleDoc | null>(null);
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
        if (list.length > 0) setSelectedId((cur) => cur ?? list[0].id);
      } catch (e) {
        if (alive) notify(String(e), 'error');
      }
    })();
    return () => {
      alive = false;
    };
  }, [notify]);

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
      setDoc(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const d = await getSubtitle(selectedId);
        if (!cancelled) setDoc(d);
      } catch (e) {
        if (!cancelled) {
          setDoc(null);
          notify(String(e), 'error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId, notify]);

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

  // ---- Active lyric line ----
  const activeIndex = useMemo(() => {
    if (!doc || doc.lines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < doc.lines.length; i++) {
      if (doc.lines[i].t + doc.offsetMs <= currentMs) idx = i;
      else break;
    }
    return idx;
  }, [doc, currentMs]);

  // Before playback starts (or before the first line), spotlight the first line
  const focusIndex = activeIndex >= 0 ? activeIndex : doc && doc.lines.length > 0 ? 0 : -1;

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
      setCurrentMs(target);
    },
    [durationMs],
  );

  const skipBy = useCallback((deltaMs: number) => seek(currentMs + deltaMs), [seek, currentMs]);

  // Pick a song; keeps playing when the caller was playing (drawer, prev/next, auto-advance).
  const selectSong = useCallback((id: string, autoplay: boolean) => {
    if (id === selectedIdRef.current) return;
    autoplayRef.current = autoplay;
    setSelectedId(id);
  }, []);

  const stepSong = useCallback(
    (dir: 1 | -1) => {
      const list = songsRef.current;
      if (list.length < 2) return;
      let idx = list.findIndex((s) => s.id === selectedIdRef.current);
      if (idx < 0) idx = dir > 0 ? -1 : 0;
      const next = list[(idx + dir + list.length) % list.length];
      selectSong(next.id, playing);
    },
    [selectSong, playing],
  );

  useEffect(() => {
    if (!libraryOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLibraryOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [libraryOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (settingsOpen || libraryOpen || !selectedIdRef.current) return;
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
      try {
        const oldList = songsRef.current;
        const oldIdx = oldList.findIndex((s) => s.id === id);
        const list = await removeSong(id);
        songsRef.current = list;
        setSongs(list);
        if (selectedIdRef.current === id) {
          const neighbor = list[Math.min(Math.max(oldIdx, 0), Math.max(list.length - 1, 0))] ?? null;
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
    if (!path) return;
    try {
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
    async (opts: { forceAsr?: boolean; skipTranslate?: boolean } = {}) => {
      const id = selectedIdRef.current;
      if (!id) return;
      jobIdRef.current = id;
      setJob({ id, stage: 'start', percent: 0, message: '准备中…' });
      try {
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

  const translateAction = useCallback(async () => {
    const id = selectedIdRef.current;
    if (!id) return;
    jobIdRef.current = id;
    setJob({ id, stage: 'translate', percent: 30, message: '正在翻译歌词…' });
    try {
      const res = await translateSubtitle(id);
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

  const saveDocAction = useCallback(
    async (next: SubtitleDoc): Promise<boolean> => {
      try {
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
      if (!prev) return;
      const next = { ...prev, offsetMs: ms };
      docRef.current = next;
      setDoc(next);
      if (offsetTimer.current) clearTimeout(offsetTimer.current);
      offsetTimer.current = setTimeout(() => {
        saveSubtitle(next).catch((e) => notify(String(e), 'error'));
      }, 500);
    },
    [notify],
  );

  const deleteSubtitleAction = useCallback(async () => {
    const id = selectedIdRef.current;
    if (!id) return;
    try {
      await deleteSubtitle(id);
      docRef.current = null;
      setDoc(null);
      notify('已删除字幕缓存');
      void refreshSongs();
    } catch (e) {
      notify(String(e), 'error');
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
      try {
        await saveSettings(next);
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
      if (patch.background && patch.opacity === undefined) {
        if (patch.background === 'glass' && nextOverlay.opacity > 0.72) nextOverlay.opacity = 0.58;
        if (patch.background === 'card' && nextOverlay.opacity < 0.7) nextOverlay.opacity = 0.94;
      }
      const optimistic = { ...prev, overlay: nextOverlay };
      settingsRef.current = optimistic;
      setSettings(optimistic);
      try {
        const saved = await overlayUpdate(nextOverlay);
        const merged = {
          ...settingsRef.current,
          overlay: { ...DEFAULT_OVERLAY, ...saved },
        };
        settingsRef.current = merged;
        setSettings(merged);
      } catch (e) {
        notify(String(e), 'error');
      }
    },
    [notify],
  );

  const openOverlay = useCallback(async () => {
    try {
      await overlayOpen();
      setOverlayOpenState(true);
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
            autoplayRef.current = true;
            setSelectedId(list[idx + 1].id);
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
            settings={settings}
            job={job && job.id === song.id ? job : null}
            playing={playing}
            currentMs={currentMs}
            durationMs={durationMs}
            activeIndex={focusIndex}
            overlayOpen={overlayOpenState}
            speed={speed}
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
            onRunJob={runJobAction}
            onTranslate={translateAction}
            onImportSubtitle={importSubtitleAction}
            onSaveDoc={saveDocAction}
            onExport={exportAction}
            onChangeOffset={changeOffset}
            onOpenOverlay={openOverlay}
            onHideOverlay={hideOverlay}
            onUpdateOverlay={updateOverlay}
            onOpenSettings={() => setSettingsOpen(true)}
            onDeleteSubtitle={deleteSubtitleAction}
          />
        ) : (
          <EmptyState onImport={importAudio} onOpenSettings={() => setSettingsOpen(true)} />
        )}
      </main>

      {libraryOpen && (
        <>
          <div className="drawer-backdrop" onClick={() => setLibraryOpen(false)} />
          <aside className="library-drawer" role="dialog" aria-label="曲目列表">
            <div className="lib-head">
              <span className="lib-title">曲目 · {songs.length}</span>
              <div className="lib-head-actions">
                <button className="lib-act" onClick={importAudio} title="导入本地歌曲（可多选）">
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
                    onClick={() => {
                      selectSong(s.id, playing);
                      setLibraryOpen(false);
                      setSettingsOpen(false);
                    }}
                  >
                    <div
                      className="song-text"
                      title={`${songDisplayTitle(s)}${s.artist ? ' — ' + s.artist : ''} · ${stateText}`}
                    >
                      <div className="song-title">{songDisplayTitle(s)}</div>
                      <div className="song-artist">{s.artist || '未知歌手'}</div>
                    </div>
                    <i className={`song-state ${state}`} title={stateText} />
                    <button
                      className="song-remove"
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
          settings={settings}
          onChange={updateSettings}
          onUpdateOverlay={updateOverlay}
          onClose={() => setSettingsOpen(false)}
          notify={notify}
        />
      )}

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