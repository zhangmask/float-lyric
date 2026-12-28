import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { JobProgress, OverlaySettings, Settings, SongView, SubtitleDoc } from '../lib/types';
import { songDisplayTitle, sourceShort } from '../lib/format';
import { TARGET_LANGS } from '../lib/types';
import { LyricTools } from './LyricTools';
import type { SettingsPage } from './Settings';
import { Editor } from './Editor';
import { JobInline, JobStage } from './JobCard';
import { Icon } from './Icon';
import { Confirm } from './Confirm';
import { FolioBrand, RecordArt } from './FolioArt';
import { useCoverArtwork } from '../hooks/useCoverArtwork';
import { MusicTransport } from './MusicTransport';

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
  volume: number;
  onVolume: (value:number) => void;
  libraryCount: number;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onOpenLibrary: () => void;
  onSeek: (ms: number) => void;
  onSkip: (deltaMs: number) => void;
  onCycleSpeed: () => void;
  onRunJob: (opts?: { forceAsr?: boolean }) => void;
  onTranslate: (replace?: boolean) => void;
  onImportSubtitle: () => void;
  onSaveDoc: (doc: SubtitleDoc) => Promise<boolean>;
  onExport: (format: 'lrc' | 'srt' | 'txt') => void;
  onChangeOffset: (ms: number) => void;
  onOpenOverlay: () => void;
  onHideOverlay: () => void;
  onUpdateOverlay: (patch: Partial<OverlaySettings>) => void;
  onOpenSettings: (page?: SettingsPage) => void;
  onTargetLanguage: (value: string) => void;
  onDeleteSubtitle: () => void;
}

export function Player(props: Props) {
  const { song, doc, settings, job, playing, currentMs, durationMs, activeIndex, focusIndex, overlayOpen } = props;
  const [editing, setEditing] = useState(false);
  const [confirmKind, setConfirmKind] = useState<'delete' | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [compactWidth,setCompactWidth]=useState(()=>window.matchMedia('(max-width: 740px)').matches);
  const [wideHidden,setWideHidden]=useState(false);
  const [narrowReveal,setNarrowReveal]=useState(false);
  const coverHidden=compactWidth?!narrowReveal:wideHidden;
  useEffect(()=>{
    const m=window.matchMedia('(max-width: 740px)');
    const update=()=>{setCompactWidth(m.matches);setNarrowReveal(false);};
    m.addEventListener('change',update);
    return()=>m.removeEventListener('change',update);
  },[]);
  const toggleCover=()=>compactWidth?setNarrowReveal(v=>!v):setWideHidden(v=>!v);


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
      const fraction=focusIndex===0&&(coverHidden||compactWidth)?.18:.5;
      const inset=Math.max(8,(pane.clientHeight-row.offsetHeight)*fraction);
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
  }, [activeIndex, focusIndex, doc, song.id, coverHidden, compactWidth]);

  useEffect(() => {
    setEditing(false); setConfirmKind(null);
  }, [song.id]);

  // Close editor if subtitle disappears
  useEffect(() => {
    if (!doc) setEditing(false);
  }, [doc]);

  const hasDoc = !!doc && doc.lines.length > 0;
  const missingTr = doc ? doc.lines.some((l) => l.text.trim() && !l.translation.trim()) : false;
  const hasTr = doc ? doc.lines.some((l) => l.translation.trim()) : false;
  const offset = doc?.offsetMs ?? 0;
  const canSwitch = props.libraryCount > 1;

  const artwork = useCoverArtwork(song.id);
  const subState = props.readState === 'loading' ? '读取字幕中' : props.readState === 'error' ? '读取失败' : job ? '字幕处理中' : !hasDoc ? '等待字幕' : !hasTr ? '仅原文' : missingTr ? '部分译文' : '双语字幕 · 已就绪';
  const metaTitle = doc
    ? `${song.artist ? song.artist + ' · ' : ''}${sourceShort(doc.source)} · ${doc.lines.length} 行${
        doc.translator ? ` · 译文 ${doc.translator}` : ''
      }`
    : [song.artist, song.album].filter(Boolean).join(' · ');

  const differentLanguage = hasTr && doc?.targetLang !== settings.targetLang;
  const stageDesc='先查本机歌词，不上传音频。';

  const lyricActions=(
    <div className="lyric-heading-actions">
            <label className="language-link" title={`译文目标语言：${settings.targetLang}（更改后不会自动发送请求）`}>
              <Icon name="globe" size={14}/><span className="target-caption">{differentLanguage?"目标":""}</span><bdi>{settings.targetLang}</bdi><Icon name="chevronDown" size={12}/>
              <select aria-label="译文语言" aria-describedby={differentLanguage?"current-translation-language":undefined} disabled={props.pipelineBusy} value={settings.targetLang} onChange={e=>{
                if(e.target.value==='__custom__')props.onOpenSettings('custom-language');
                else props.onTargetLanguage(e.target.value);
              }}>
                {!TARGET_LANGS.includes(settings.targetLang) && <option value={settings.targetLang} dir="auto">{settings.targetLang}</option>}
                {TARGET_LANGS.map(lang=><option key={lang} value={lang} dir="auto">{lang}</option>)}
                <option value="__custom__">其他语言…</option>
              </select>
            </label>
            {hasDoc && <LyricTools key={song.id} busy={!!job} pipelineBusy={props.pipelineBusy} offset={offset}
              onOffset={props.onChangeOffset} onEdit={()=>setEditing(true)} onExport={props.onExport}
              translateLabel={(missingTr||hasTr)?(differentLanguage||!missingTr?'重新翻译原文':'补全译文'):null}
              onTranslate={()=>props.onTranslate(differentLanguage||!missingTr)} onRecognize={()=>props.onRunJob({forceAsr:true})}
              onDelete={()=>setConfirmKind('delete')}/>}
          </div>
  );

  return (
    <section className="folio folio-player" data-cover={coverHidden?"hidden":"shown"} style={{ '--art-tint': artwork.accent || undefined } as CSSProperties}>
      <header className="folio-head">
        <div className="folio-identity">
          <button className="folio-tool pane-toggle" aria-controls="record-pane" aria-expanded={!coverHidden} aria-label={coverHidden?'显示封面':'收起封面'} title={coverHidden?'显示封面':'收起封面，专注歌词'} onClick={toggleCover}>
            <Icon name="pane" size={19}/>
          </button>
          {coverHidden?<div className="compact-song"><h1 dir="auto" title={[songDisplayTitle(song),song.artist].filter(Boolean).join(' · ')}>{songDisplayTitle(song)}</h1></div>:<FolioBrand/>}
        </div>
        {coverHidden && lyricActions}
        <nav className="folio-tools" aria-label="播放器工具">
          <button
            className="folio-tool folio-library"
            onClick={props.onOpenLibrary}
            title="曲目列表（切换歌曲、导入、移除）"
            aria-label="曲目列表"
          >
            <Icon name="list" size={15} />
          </button>
            <button
              className={`folio-tool folio-switch ${overlayOpen ? 'active' : ''}`}
              onClick={overlayOpen ? props.onHideOverlay : props.onOpenOverlay}
              title={overlayOpen ? '关闭桌面悬浮字幕' : '在桌面最上层显示悬浮字幕'}
              aria-pressed={overlayOpen} aria-label="悬浮字幕"
            >
              <Icon name="pip" size={17}/>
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

            <button
              className="folio-tool folio-tool-icon"
              onClick={() => props.onOpenSettings('listening')}
              title="设置（识别、翻译、悬浮字幕）"
              aria-label="设置"
            >
              <Icon name="sliders" size={15} />
            </button>
        </nav>
      </header>

      <div className="folio-body">
        <aside id="record-pane" className="folio-record" aria-label="当前曲目" hidden={coverHidden}>
          <RecordArt key={song.id} src={artwork.src} />
          <div className="folio-record-type">
            <h1 aria-hidden={coverHidden||undefined} dir="auto" data-long={songDisplayTitle(song).length > 48 || undefined} title={songDisplayTitle(song)}>{songDisplayTitle(song)}</h1>
            <p className="folio-artist" dir="auto" title={song.artist || '未知歌手'}>{song.artist || '未知歌手'}</p>
          </div>
          {subState!=='双语字幕 · 已就绪'&&<div className="folio-imprint" title={metaTitle}>
            <i className="status-dot" aria-hidden="true"/><span>{subState}</span>
          </div>}
        </aside>
        <div className="folio-page">
        <h2 className="visually-hidden">同步歌词</h2>
        {!coverHidden && <div className="lyric-heading">{lyricActions}</div>}
        {coverHidden && !hasTr && hasDoc && <small className="compact-substate">仅原文</small>}
        {hasDoc && !job && (differentLanguage||missingTr)&&<div className="translation-options">
          {differentLanguage&&<small id="current-translation-language">当前译文：<bdi>{doc?.targetLang||'未知语言'}</bdi></small>}
          <button className="translation-action" disabled={props.pipelineBusy} onClick={()=>differentLanguage?props.onTranslate(true):props.onTranslate()}>
            <Icon name="globe" size={14}/>{differentLanguage?'重新翻译为':'翻译为'} <bdi>{settings.targetLang}</bdi> →
          </button>
        </div>}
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
            <h2 className="stage-title">还没有歌词</h2>
            <p className="stage-desc">{stageDesc}</p>
            <div className="stage-actions">
              <button
                className="btn primary"
                disabled={props.pipelineBusy}
                onClick={() => props.onRunJob()}
                title={props.pipelineBusy ? '请等待另一首曲目的任务完成' : '只查本机，不发送音频'}
              >
                <Icon name="lyrics" size={15} />
                查找歌词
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
          </div>
        </div>
      )}
      </div>

      </div>
      <MusicTransport trackId={song.id} currentMs={currentMs} durationMs={durationMs} playing={playing} canSwitch={canSwitch} speed={props.speed} volume={props.volume} onVolume={props.onVolume} onSeek={props.onSeek} onSkip={props.onSkip} onPrev={props.onPrev} onNext={props.onNext} onTogglePlay={props.onTogglePlay} onCycleSpeed={props.onCycleSpeed}/>

      {editing && doc && <Editor doc={doc} onClose={() => setEditing(false)} onSave={props.onSaveDoc} />}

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
