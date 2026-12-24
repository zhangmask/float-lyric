import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { JobProgress, KeyStatus, OverlaySettings, Settings, SongView, SubtitleDoc } from '../lib/types';
import { fmtOffset, fmtTime, songDisplayTitle, sourceShort } from '../lib/format';
import { apiKeyStatus } from '../lib/api';
import { Editor } from './Editor';
import { JobInline, JobStage } from './JobCard';
import { Icon } from './Icon';
import { Confirm } from './Confirm';
import { BrandMark } from './Brand';

interface Props {
  song: SongView;
  doc: SubtitleDoc | null;
  settings: Settings;
  job: JobProgress | null;
  playing: boolean;
  currentMs: number;
  durationMs: number;
  activeIndex: number;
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
  const { song, doc, settings, job, playing, currentMs, durationMs, activeIndex, overlayOpen } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmKind, setConfirmKind] = useState<'reasr' | 'delete' | null>(null);
  const [asrKey, setAsrKey] = useState<KeyStatus | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  // Check whether the ASR key is configured (only matters when there is no subtitle yet)
  useEffect(() => {
    if (doc) return;
    let alive = true;
    apiKeyStatus(`asr:${settings.asrProvider}`)
      .then((s) => {
        if (alive) setAsrKey(s);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [doc, settings.asrProvider]);

  // Auto-scroll active lyric to the center (also re-center after the subtitle is edited/saved)
  useEffect(() => {
    if (activeIndex < 0) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${activeIndex}"]`);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeIndex, doc]);

  // Reset scroll & popovers when switching songs
  useEffect(() => {
    setMenuOpen(false);
    setExportOpen(false);
    setEditing(false);
    setConfirmKind(null);
    listRef.current?.scrollTo({ top: 0 });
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

  const metaBits: string[] = [];
  if (song.artist) metaBits.push(song.artist);
  if (doc && hasDoc) {
    metaBits.push(sourceShort(doc.source));
  }
  const metaTitle = doc
    ? `${song.artist ? song.artist + ' · ' : ''}${sourceShort(doc.source)} · ${doc.lines.length} 行${
        doc.translator ? ` · 译文 ${doc.translator}` : ''
      }`
    : [song.artist, song.album].filter(Boolean).join(' · ');

  const stageDesc = settings.useLrclib
    ? `优先查 LRCLIB 歌词库，未命中时用识别服务，并翻译成${settings.targetLang}`
    : `用识别服务听写原文，并翻译成${settings.targetLang}`;

  return (
    <section className="player">
      <header className="player-header">
        <div className="container player-header-inner">
          <div className="brand mini" title="浮词 FloatLyric">
            <BrandMark size={26} />
            <span className="brand-name">浮词</span>
          </div>
          <button
            className="lib-btn"
            onClick={props.onOpenLibrary}
            title="曲目列表（切换歌曲、导入、移除）"
            aria-label="曲目列表"
          >
            <Icon name="list" size={15} />
            <span>曲目</span>
            <span className="lib-count">{props.libraryCount}</span>
          </button>
          <div className="ph-title">
            <h1 title={songDisplayTitle(song)}>{songDisplayTitle(song)}</h1>
            <div className="ph-meta" title={metaTitle}>
              {metaBits.map((b, i) => (
                <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {i > 0 && <span className="sep">·</span>}
                  <span>{b}</span>
                </span>
              ))}
              {hasDoc && hasTr && (
                <>
                  {metaBits.length > 0 && <span className="sep">·</span>}
                  <span className="meta-state">
                    <i className="meta-dot" />
                    已翻译
                  </span>
                </>
              )}
              {hasDoc && !hasTr && (
                <>
                  {metaBits.length > 0 && <span className="sep">·</span>}
                  <span className="meta-state none">
                    <i className="meta-dot" />
                    未翻译
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="toolbar">
            {hasDoc && (
              <button
                className="tb-btn"
                onClick={() => setEditing(true)}
                title="逐行编辑时间戳、原文与译文"
              >
                <Icon name="pencil" size={15} />
                <span className="lbl">编辑</span>
              </button>
            )}

            {hasDoc && (
              <div className="menu-anchor">
                <button
                  className={`tb-btn ${exportOpen ? 'active' : ''}`}
                  onClick={() => {
                    setExportOpen((v) => !v);
                    setMenuOpen(false);
                  }}
                  title="导出字幕文件"
                  aria-haspopup="menu"
                  aria-expanded={exportOpen}
                >
                  <Icon name="download" size={15} />
                  <span className="lbl">导出</span>
                  <Icon name="chevronDown" size={12} />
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

            <button
              className={`tb-btn ${overlayOpen ? 'active' : ''}`}
              onClick={overlayOpen ? props.onHideOverlay : props.onOpenOverlay}
              title={overlayOpen ? '关闭桌面悬浮字幕' : '在桌面最上层显示悬浮字幕'}
              aria-pressed={overlayOpen}
            >
              <Icon name="pip" size={15} />
              <span className="lbl">悬浮字幕</span>
            </button>

            {overlayOpen && (
              <button
                className={`tb-btn icon ${settings.overlay.locked ? 'active' : ''}`}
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

            {hasDoc && (
              <div className="menu-anchor">
                <button
                  className={`tb-btn icon ${menuOpen ? 'active' : ''}`}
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
                          title={`把还没有译文的行翻译成${settings.targetLang}`}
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
                        title="忽略现有字幕，重新查歌词库 / 识别（会覆盖当前字幕）"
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
              className="tb-btn icon"
              onClick={props.onOpenSettings}
              title="设置（识别、翻译、悬浮字幕）"
              aria-label="设置"
            >
              <Icon name="sliders" size={15} />
            </button>
          </div>
        </div>
      </header>

      <div className="screen">
      {hasDoc && doc ? (
        <>
          {job && (
            <div className="job-banner">
              <div className="container">
                <JobInline job={job} />
              </div>
            </div>
          )}
          <div className="lyrics-wrap" key={song.id} ref={listRef}>
            <div className="container">
              <div className="lyrics-inner">
                <div className="lyrics-spacer" />
                {doc.lines.map((l, i) => (
                  <button
                    key={i}
                    data-idx={i}
                    type="button"
                    className={`lyric-line ${i === activeIndex ? 'active' : ''}`}
                    onClick={() => props.onSeek(l.t + doc.offsetMs)}
                    title="点击跳到这一行"
                  >
                    <span className="lyric-rule" aria-hidden="true" />
                    <span className="lyric-orig">{l.text || '…'}</span>
                    {l.translation && <span className="lyric-tr">{l.translation}</span>}
                  </button>
                ))}
                <div className="lyrics-spacer" />
              </div>
            </div>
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
                onClick={() => props.onRunJob()}
                title="生成带时间戳的原文并翻译"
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

      <footer className="transport">
        <div className="container transport-inner">
          <div className="ctrl-group">
            <button
              className="icon-btn"
              onClick={props.onPrev}
              disabled={!canSwitch}
              title="上一首"
              aria-label="上一首"
            >
              <Icon name="skipBack" size={15} />
            </button>
            <button
              className="icon-btn"
              onClick={() => props.onSkip(-10000)}
              title="后退 10 秒（←）"
              aria-label="后退 10 秒"
            >
              <Icon name="back10" size={18} />
            </button>
            <button
              className="play-btn"
              onClick={props.onTogglePlay}
              title={playing ? '暂停（空格）' : '播放（空格）'}
              aria-label={playing ? '暂停' : '播放'}
            >
              <span className="play-ico" key={playing ? 'pause' : 'play'}>
                <Icon name={playing ? 'pause' : 'play'} size={19} />
              </span>
            </button>
            <button
              className="icon-btn"
              onClick={() => props.onSkip(10000)}
              title="前进 10 秒（→）"
              aria-label="前进 10 秒"
            >
              <Icon name="fwd10" size={18} />
            </button>
            <button
              className="icon-btn"
              onClick={props.onNext}
              disabled={!canSwitch}
              title="下一首"
              aria-label="下一首"
            >
              <Icon name="skipFwd" size={15} />
            </button>
          </div>

          <div className="time" aria-label="播放时间">
            <span className="time-cur">{fmtTime(currentMs)}</span>
            <span>/</span>
            <span>{fmtTime(durationMs)}</span>
          </div>

          <input
            className="progress"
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
            className="speed-btn"
            onClick={props.onCycleSpeed}
            title="播放速度（0.75× / 1× / 1.25× / 1.5×）"
          >
            {speedText}
          </button>

          <div className="offset" title="歌词偏移：− / + 0.2 秒，点中间数字归零">
            <span className="offset-label">偏移</span>
            <button
              className="offset-btn"
              onClick={() => props.onChangeOffset(offset - 200)}
              disabled={!doc}
              title="歌词提前 0.2 秒"
              aria-label="歌词提前 0.2 秒"
            >
              <Icon name="minus" size={13} />
            </button>
            <button className="offset-value" onClick={() => props.onChangeOffset(0)} title="点击归零">
              {fmtOffset(offset)}
            </button>
            <button
              className="offset-btn"
              onClick={() => props.onChangeOffset(offset + 200)}
              disabled={!doc}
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