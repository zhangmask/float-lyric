import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { JobProgress, KeyStatus, OverlaySettings, Settings, SongView, SubtitleDoc } from '../lib/types';
import { fmtOffset, fmtTime, songDisplayTitle, sourceShort } from '../lib/format';
import { apiKeyStatus } from '../lib/api';
import { Editor } from './Editor';
import { JobInline, JobStage } from './JobCard';
import { Icon } from './Icon';
import { Confirm } from './Confirm';
import { FolioBrand, RecordArt } from './FolioArt';
import { useCoverArtwork } from '../hooks/useCoverArtwork';

interface Props {
  song: SongView;
  doc: SubtitleDoc | null;
  readState: 'loading' | 'ready' | 'error';
  onRetryRead: () => void;
  settings: Settings;
  job: JobProgress | null;
  pipelineBusy: boolean;
  playing: boolean;
  currentMs: number;
  durationMs: number;
  activeIndex: number;
  focusIndex: number;
  overlayOpen: boolean;
  speed: number;
  libraryCount: number;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onOpenLibrary: () => void;
  onSeek: (ms: number) => void;
  onSkip: (deltaMs: number) => void;
  onCycleSpeed: () => void;
  onRunJob: (opts?: { forceAsr?: boolean }) => void;
  onTranslate: () => void;
  onImportSubtitle: () => void;
  onSaveDoc: (doc: SubtitleDoc) => Promise<boolean>;
  onExport: (format: 'lrc' | 'srt' | 'txt') => void;
  onChangeOffset: (ms: number) => void;
  onOpenOverlay: () => void;
  onHideOverlay: () => void;
  onUpdateOverlay: (patch: Partial<OverlaySettings>) => void;
  onOpenSettings: () => void;
  onDeleteSubtitle: () => void;
}

export function Player(props: Props) {
  const { song, doc, settings, job, playing, currentMs, durationMs, activeIndex, focusIndex, overlayOpen } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmKind, setConfirmKind] = useState<'reasr' | 'delete' | null>(null);
  const [asrKey, setAsrKey] = useState<KeyStatus | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  // Check whether the ASR key is configured (only matters when there is no subtitle yet)
  useEffect(() => {
    if (doc || props.readState !== 'ready') return;
    let alive = true;
    apiKeyStatus(`asr:${settings.asrProvider}`)
      .then((s) => {
        if (alive) setAsrKey(s);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [doc, settings.asrProvider, props.readState]);

  // The lyric viewport owns scrolling. Never move the page, toolbar, or transport.
  // On first paint/song change and resize, centre instantly; follow time gently.
  const followRef = useRef<{ id: string; index: number } | null>(null);
  useLayoutEffect(() => {
    const pane = listRef.current;
    const row = pane?.querySelector<HTMLElement>(`[data-idx="${focusIndex}"]`);
    if (!pane || !row) return;
    const last = followRef.current;
    const reduced = document.documentElement.dataset.motion === 'off' ||
      (document.documentElement.dataset.motion !== 'on' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const center = (smooth: boolean) => {
      const top = pane.scrollTop + row.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      // Anchor tall multiline cues at their start rather than clipping the first word.
      const inset = Math.max(8, (pane.clientHeight - row.offsetHeight) / 2);
      pane.scrollTo({ top: Math.max(0, top - inset), behavior: smooth ? 'smooth' : 'instant' });
    };
    center(Boolean(last && last.id === song.id && last.index + 1 === focusIndex && !reduced));
    followRef.current = { id: song.id, index: focusIndex };
    let width = pane.clientWidth, height = pane.clientHeight;
    const observer = new ResizeObserver(() => {
      if (pane.clientWidth !== width || pane.clientHeight !== height) {
        width = pane.clientWidth; height = pane.clientHeight; center(false);
      }
    });
    observer.observe(pane);
    return () => observer.disconnect();
  }, [activeIndex, focusIndex, doc, song.id]);

  useEffect(() => {
    setMenuOpen(false); setExportOpen(false); setEditing(false); setConfirmKind(null);
  }, [song.id]);

  // Close editor if subtitle disappears
  useEffect(() => {
    if (!doc) setEditing(false);
  }, [doc]);

  useEffect(() => {
    if (!menuOpen && !exportOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setExportOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen, exportOpen]);

  const hasDoc = !!doc && doc.lines.length > 0;
  const missingTr = doc ? doc.lines.some((l) => l.text.trim() && !l.translation.trim()) : false;
  const hasTr = doc ? doc.lines.some((l) => l.translation.trim()) : false;
  const offset = doc?.offsetMs ?? 0;
  const pct = durationMs > 0 ? Math.min(100, (currentMs / durationMs) * 100) : 0;
  const speedText = `${props.speed}×`;
  const canSwitch = props.libraryCount > 1;

  const artwork = useCoverArtwork(song.id);
  const subState = props.readState === 'loading' ? '读取字幕中' : props.readState === 'error' ? '读取失败' : job ? '字幕处理中' : !hasDoc ? '等待字幕' : !hasTr ? '仅原文' : missingTr ? '部分译文' : '双语字幕 · 已就绪';
  const metaTitle = doc
    ? `${song.artist ? song.artist + ' · ' : ''}${sourceShort(doc.source)} · ${doc.lines.length} 行${
        doc.translator ? ` · 译文 ${doc.translator}` : ''
      }`
    : [song.artist, song.album].filter(Boolean).join(' · ');

  const stageDesc = settings.useLrclib
    ? `优先查 LRCLIB 歌词库，未命中时用识别服务，并翻译成${settings.targetLang}`
    : `用识别服务听写原文，并翻译成${settings.targetLang}`;

  return (
    <section className="folio" style={{ '--art-tint': artwork.accent || undefined } as CSSProperties}>
      <header className="folio-head">
        <FolioBrand />
        <nav className="folio-tools" aria-label="播放器工具">
          <button
            className="folio-tool folio-library"
            onClick={props.onOpenLibrary}
            title="曲目列表（切换歌曲、导入、移除）"
            aria-label="曲目列表"
          >
            <Icon name="list" size={15} />
            <span>曲目</span>
          </button>
            <button
              className={`folio-tool folio-switch ${overlayOpen ? 'active' : ''}`}
              onClick={overlayOpen ? props.onHideOverlay : props.onOpenOverlay}
              title={overlayOpen ? '关闭桌面悬浮字幕' : '在桌面最上层显示悬浮字幕'}
              aria-pressed={overlayOpen}
            >
              <span>悬浮字幕</span><i className="folio-switch-track" aria-hidden="true" />
            </button>

            {overlayOpen && (
              <button
                className={`folio-tool folio-tool-icon ${settings.overlay.locked ? 'active' : ''}`}
                onClick={() => props.onUpdateOverlay({ locked: !settings.overlay.locked })}
                title={
                  settings.overlay.locked
                    ? '已锁定：鼠标穿透悬浮窗，点击解锁'
                    : '锁定悬浮窗（鼠标穿透，不挡其他应用）'
                }
                aria-label={settings.overlay.locked ? '解锁悬浮窗' : '锁定悬浮窗'}
                aria-pressed={settings.overlay.locked}
              >
                <Icon name={settings.overlay.locked ? 'lock' : 'unlock'} size={15} />
              </button>
            )}

            <span className="folio-tool-divider" aria-hidden="true" />
            {hasDoc && (
              <button
                className="folio-tool folio-tool-icon" aria-label="编辑字幕"
                disabled={!!job}
                onClick={() => setEditing(true)}
                title="逐行编辑时间戳、原文与译文"
              >
                <Icon name="pencil" size={15} />
              </button>
            )}

            {hasDoc && (
              <div className="menu-anchor">
                <button
                  aria-label="导出字幕" className={`folio-tool folio-tool-icon ${exportOpen ? 'active' : ''}`}
                  onClick={() => {
                    setExportOpen((v) => !v);
                    setMenuOpen(false);
                  }}
                  title="导出字幕文件"
                  aria-haspopup="menu"
                  aria-expanded={exportOpen}
                >
                  <Icon name="download" size={15} />
                </button>
                {exportOpen && (
                  <>
                    <div
                      className="menu-backdrop"
                      onClick={() => setExportOpen(false)}
                    />
                    <div className="menu" role="menu">
                      <button
                        role="menuitem"
                        title="双语 LRC：带时间戳的原文 + 译文，通用歌词格式"
                        onClick={() => {
                          setExportOpen(false);
                          props.onExport('lrc');
                        }}
                      >
                        <Icon name="download" size={15} />
                        <span>导出 LRC</span>
                        <span className="menu-note">双语歌词</span>
                      </button>
                      <button
                        role="menuitem"
                        title="SRT 字幕：可拖进剪映、Premiere 等剪辑软件"
                        onClick={() => {
                          setExportOpen(false);
                          props.onExport('srt');
                        }}
                      >
                        <Icon name="download" size={15} />
                        <span>导出 SRT</span>
                        <span className="menu-note">视频字幕</span>
                      </button>
                      <button
                        role="menuitem"
                        title="纯文本 TXT：只要原文和译文，方便复制分享"
                        onClick={() => {
                          setExportOpen(false);
                          props.onExport('txt');
                        }}
                      >
                        <Icon name="download" size={15} />
                        <span>导出 TXT</span>
                        <span className="menu-note">纯文本</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {hasDoc && (
              <div className="menu-anchor">
                <button
                  disabled={!!job}
                  className={`folio-tool folio-tool-icon ${menuOpen ? 'active' : ''}`}
                  onClick={() => {
                    setMenuOpen((v) => !v);
                    setExportOpen(false);
                  }}
                  title="更多字幕操作"
                  aria-label="更多字幕操作"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                >
                  <Icon name="more" size={18} />
                </button>
                {menuOpen && (
                  <>
                    <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
                    <div className="menu" role="menu">
                      {missingTr && (
                        <button
                          role="menuitem"
                          disabled={props.pipelineBusy}
                          title={props.pipelineBusy ? '另一首曲目正在处理字幕' : `把还没有译文的行翻译成${settings.targetLang}`}
                          onClick={() => {
                            setMenuOpen(false);
                            props.onTranslate();
                          }}
                        >
                          <Icon name="globe" size={15} />
                          <span>补全译文</span>
                        </button>
                      )}
                      <button
                        role="menuitem"
                        disabled={props.pipelineBusy}
                        title={props.pipelineBusy ? '另一首曲目正在处理字幕' : '忽略现有字幕，重新查歌词库 / 识别（会覆盖当前字幕）'}
                        onClick={() => {
                          setMenuOpen(false);
                          setConfirmKind('reasr');
                        }}
                      >
                        <Icon name="refresh" size={15} />
                        <span>重新识别</span>
                      </button>
                      <div className="menu-sep" />
                      <button
                        role="menuitem"
                        className="danger"
                        title="删除这首歌的字幕缓存"
                        onClick={() => {
                          setMenuOpen(false);
                          setConfirmKind('delete');
                        }}
                      >
                        <Icon name="trash" size={15} />
                        <span>删除字幕</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            <button
              className="folio-tool folio-tool-icon"
              onClick={props.onOpenSettings}
              title="设置（识别、翻译、悬浮字幕）"
              aria-label="设置"
            >
              <Icon name="sliders" size={15} />
            </button>
        </nav>
      </header>

      <div className="folio-body">
        <aside className="folio-record" aria-label="当前曲目">
          <RecordArt key={song.id} src={artwork.src} />
          <div className="folio-record-type">
            <h1 dir="auto" data-long={songDisplayTitle(song).length > 48 || undefined} title={songDisplayTitle(song)}>{songDisplayTitle(song)}</h1>
            <p className="folio-artist" dir="auto" title={song.artist || '未知歌手'}>{song.artist || '未知歌手'}</p>
          </div>
          <div className="folio-imprint" title={metaTitle}>
            <span>{subState}</span><span className="folio-record-time">{fmtTime(currentMs)}</span>
          </div>
        </aside>
        <div className="folio-page">
      {props.readState !== 'ready' ? (
        <div className="stage">
          <div className="stage-inner" role={props.readState === 'error' ? 'alert' : 'status'} aria-busy={props.readState === 'loading'}>
            <h2 className="stage-title">{props.readState === 'error' ? '字幕暂未打开' : '正在读取字幕…'}</h2>
            <p className="stage-desc">{props.readState === 'error' ? '原文件未改动，可以重新读取。' : '正在查看这首歌在本机保存的字幕。'}</p>
            {props.readState === 'error' && <button className="btn" onClick={props.onRetryRead}>重新读取字幕</button>}
          </div>
        </div>
      ) : hasDoc && doc ? (
        <>
          {job && (
            <div className="job-banner">
              <div className="container">
                <JobInline job={job} />
              </div>
            </div>
          )}
          <div className="folio-scroll" key={song.id} ref={listRef} aria-label="同步歌词">
                <div className="folio-spacer" aria-hidden="true" />
                {doc.lines.map((l, i) => (
                  <button
                    key={i}
                    data-idx={i}
                    type="button"
                    className={`folio-line ${i === activeIndex ? 'is-current' : ''}`}
                    aria-current={i === activeIndex ? 'true' : undefined}
                    data-dense={l.text.length > 86 || l.translation.length > 60 || undefined}
                    onClick={() => props.onSeek(l.t + doc.offsetMs)}
                    title="点击跳到这一行"
                  >
                    <span className="folio-orig" dir="auto">{l.text || '…'}</span>
                    {l.translation && <span className="folio-tr" dir="auto">{l.translation}</span>}
                  </button>
                ))}
                <div className="folio-spacer" aria-hidden="true" />
          </div>
        </>
      ) : job ? (
        <div className="stage">
          <JobStage job={job} />
        </div>
      ) : (
        <div className="stage">
          <div className="stage-inner">
            <div className="stage-icon">
              <Icon name="lyrics" size={26} />
            </div>
            <h2 className="stage-title">还没有歌词</h2>
            <p className="stage-desc">{stageDesc}</p>
            <div className="stage-actions">
              <button
                className="btn primary"
                disabled={props.pipelineBusy}
                onClick={() => props.onRunJob()}
                title={props.pipelineBusy ? '请等待另一首曲目的任务完成' : '生成带时间戳的原文并翻译'}
              >
                <Icon name="mic" size={15} />
                识别并翻译
              </button>
              <button
                className="btn"
                onClick={props.onImportSubtitle}
                title="导入字幕文件（LRC / SRT）"
              >
                <Icon name="upload" size={15} />
                导入字幕
              </button>
            </div>
            {asrKey && !asrKey.hasKey && settings.asrProvider !== 'custom' && (
              <div className="notice">
                <Icon name="key" size={13} />
                <span>未配置识别 Key</span>
                <button className="link-btn" onClick={props.onOpenSettings} title="打开设置填写 API Key">
                  去设置 →
                </button>
              </div>
            )}
            {asrKey && !asrKey.hasKey && settings.asrProvider === 'custom' && !settings.asrBaseUrl.trim() && (
              <div className="notice">
                <Icon name="key" size={13} />
                <span>未填写识别接口地址</span>
                <button className="link-btn" onClick={props.onOpenSettings} title="打开设置填写本地或自建识别服务地址">
                  去设置 →
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      </div>

      </div>
      <footer className="folio-deck" aria-label="播放控制">
        <div className="folio-deck-inner">
          <div className="folio-transport">
            <button
              className="folio-step"
              onClick={props.onPrev}
              disabled={!canSwitch}
              title="上一首"
              aria-label="上一首"
            >
              <Icon name="skipBack" size={15} />
            </button>
            <button
              className="folio-step"
              onClick={() => props.onSkip(-10000)}
              title="后退 10 秒（←）"
              aria-label="后退 10 秒"
            >
              <Icon name="back10" size={18} />
            </button>
            <button
              className="folio-play"
              onClick={props.onTogglePlay}
              title={playing ? '暂停（空格）' : '播放（空格）'}
              aria-label={playing ? '暂停' : '播放'}
            >
              <span className="play-ico" key={playing ? 'pause' : 'play'}>
                <Icon name={playing ? 'pause' : 'play'} size={19} />
              </span>
            </button>
            <button
              className="folio-step"
              onClick={() => props.onSkip(10000)}
              title="前进 10 秒（→）"
              aria-label="前进 10 秒"
            >
              <Icon name="fwd10" size={18} />
            </button>
            <button
              className="folio-step"
              onClick={props.onNext}
              disabled={!canSwitch}
              title="下一首"
              aria-label="下一首"
            >
              <Icon name="skipFwd" size={15} />
            </button>
          </div>

          <div className="folio-clock" aria-label="播放时间">
            <span className="folio-clock-now">{fmtTime(currentMs)}</span>
            <span>/</span>
            <span>{fmtTime(durationMs)}</span>
          </div>

          <input
            className="folio-range"
            type="range"
            min={0}
            max={Math.max(1, durationMs)}
            step={100}
            value={Math.min(currentMs, Math.max(1, durationMs))}
            style={{ '--p': `${pct}%` } as CSSProperties}
            onChange={(e) => props.onSeek(Number(e.target.value))}
            title="播放进度"
            aria-label="播放进度"
          />

          <button
            className="folio-speed" aria-label={`切换播放速度，当前 ${speedText}`}
            onClick={props.onCycleSpeed}
            title="播放速度（0.75× / 1× / 1.25× / 1.5×）"
          >
            {speedText}
          </button>

          <div className="folio-offset" title="歌词偏移：− / + 0.2 秒，点中间数字归零">
            <span className="folio-offset-label">偏移</span>
            <button
              className="folio-offset-btn"
              onClick={() => props.onChangeOffset(offset - 200)}
              disabled={!doc || !!job}
              title="歌词提前 0.2 秒"
              aria-label="歌词提前 0.2 秒"
            >
              <Icon name="minus" size={13} />
            </button>
            <button className="folio-offset-value" disabled={!doc || !!job} aria-label="歌词偏移归零" onClick={() => props.onChangeOffset(0)} title="点击归零">
              {fmtOffset(offset)}
            </button>
            <button
              className="folio-offset-btn"
              onClick={() => props.onChangeOffset(offset + 200)}
              disabled={!doc || !!job}
              title="歌词延后 0.2 秒"
              aria-label="歌词延后 0.2 秒"
            >
              <Icon name="plus" size={13} />
            </button>
          </div>
        </div>
      </footer>

      {editing && doc && <Editor doc={doc} onClose={() => setEditing(false)} onSave={props.onSaveDoc} />}

      {confirmKind === 'reasr' && (
        <Confirm
          title="重新识别这首歌？"
          message="会重新查歌词库或调用识别服务，并覆盖当前字幕（包括你手动修改过的内容）。"
          confirmLabel="重新识别"
          danger
          onCancel={() => setConfirmKind(null)}
          onConfirm={() => {
            setConfirmKind(null);
            props.onRunJob({ forceAsr: true });
          }}
        />
      )}
      {confirmKind === 'delete' && (
        <Confirm
          title="删除字幕？"
          message="将删除这首歌在本机保存的字幕和译文缓存，之后可以重新识别或导入。"
          confirmLabel="删除字幕"
          danger
          onCancel={() => setConfirmKind(null)}
          onConfirm={() => {
            setConfirmKind(null);
            props.onDeleteSubtitle();
          }}
        />
      )}
    </section>
  );
}
