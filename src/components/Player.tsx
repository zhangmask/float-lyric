import { t } from "../lib/i18n";
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { JobProgress, OverlaySettings, Settings, SongView, SubtitleDoc } from '../lib/types';
import { songDisplayTitle, sourceShort } from '../lib/format';
import { TARGET_LANGUAGES, isKnownTargetLanguage, sameTargetLanguage, targetLanguageName } from '../lib/languages';
import { LyricTools } from './LyricTools';
import type { SettingsPage } from './Settings';
import { Editor } from './Editor';
import { JobInline, JobStage } from './JobCard';
import { Icon } from './Icon';
import { Confirm } from './Confirm';
import { RecordArt } from './FolioArt';
import { useCoverArtwork } from '../hooks/useCoverArtwork';
import { MusicTransport } from './MusicTransport';
import { useLyricFollow } from '../hooks/useLyricFollow';
import { useTrackArrival, type TrackDirection } from '../hooks/useTrackArrival';
import { inTauri } from '../lib/api';
import '../styles/lyric-preferences.css';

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
  seekVersion: number;
  trackDirection: TrackDirection;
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
  const rootRef=useRef<HTMLElement|null>(null);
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


  useLyricFollow(listRef,{song:song.id,doc,active:activeIndex,focus:focusIndex,seek:props.seekVersion,
    playing,speed:props.speed,motion:settings.motion,layoutKey:`${settings.lyricFontSize}/${settings.lyricShow}/${settings.lyricAlignment}`,compact:compactWidth,coverHidden,ready:props.readState==='ready'});
  useTrackArrival(rootRef,song.id,props.trackDirection,props.readState==='ready',settings.motion);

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
  const unlinked=inTauri()&&!song.path.trim();
  const subState = unlinked?t("未链接音频 · 重新导入"):props.readState === 'loading' ? t("读取字幕中") : props.readState === 'error' ? t("读取失败") : job ? t("字幕处理中") : !hasDoc ? t("等待字幕") : !hasTr ? t("仅原文") : missingTr ? t("部分译文") : t("双语字幕 · 已就绪");
  const metaTitle = doc
    ? t("{0}{1} · {2} 行{3}", song.artist ? song.artist + ' · ' : '', t(sourceShort(doc.source)), doc.lines.length, doc.translator ? t("· 译文 {0}", doc.translator) : '')
    : [song.artist, song.album].filter(Boolean).join(' · ');

  const differentLanguage = hasTr && !sameTargetLanguage(doc?.targetLang,settings.targetLang);
  const stageDesc=t("先查本机歌词，不上传音频。");

  const lyricActions=(
    <div className="lyric-heading-actions toolbar-lyrics" role="group" aria-label={t("歌词语言与操作")}>
            <label className="language-link" title={t("译文目标语言：{0}（更改后不会自动发送请求）", targetLanguageName(settings.targetLang))}>
              <Icon name="globe" size={14}/><span className="target-caption">{differentLanguage?t("目标"):""}</span><bdi>{targetLanguageName(settings.targetLang)}</bdi><Icon name="chevronDown" size={12}/>
              <select aria-label={t("译文语言")} aria-describedby={differentLanguage?"current-translation-language":undefined} disabled={props.pipelineBusy} value={settings.targetLang} onChange={e=>{
                if(e.target.value==='__custom__')props.onOpenSettings('custom-language');
                else props.onTargetLanguage(e.target.value);
              }}>
                {!isKnownTargetLanguage(settings.targetLang) && <option value={settings.targetLang} dir="auto">{targetLanguageName(settings.targetLang)}</option>}
                {TARGET_LANGUAGES.map(lang=><option key={lang.id} value={lang.id} lang={lang.id} dir={lang.direction}>{lang.label}</option>)}
                <option value="__custom__">{t("其他语言…")}</option>
              </select>
            </label>
            {hasDoc && <LyricTools key={song.id} busy={!!job} pipelineBusy={props.pipelineBusy} offset={offset}
              onOffset={props.onChangeOffset} onEdit={()=>setEditing(true)} onExport={props.onExport}
              translateLabel={(missingTr||hasTr)?(differentLanguage||!missingTr?t("重新翻译原文"):t("补全译文")):null}
              onTranslate={()=>props.onTranslate(differentLanguage||!missingTr)} onRecognize={()=>props.onRunJob({forceAsr:true})}
              onDelete={()=>setConfirmKind('delete')}/>}
          </div>
  );

  return (
    <section ref={rootRef} className="folio folio-player" data-lyric-size={settings.lyricFontSize} data-lyric-show={settings.lyricShow} data-lyric-align={settings.lyricAlignment} data-cover={coverHidden?"hidden":"shown"} style={{ '--art-tint': artwork.accent || undefined } as CSSProperties}>
      <header className="folio-head folio-toolbar">
        <nav className="toolbar-leading" aria-label={t("曲库与视图")}>
          <button className="folio-tool folio-library" onClick={props.onOpenLibrary}
            title={t("曲目列表（切换歌曲、导入、移除）")} aria-label={t("曲目列表")}>
            <Icon name="musicList" size={18}/><span className="toolbar-library-label">{t("曲库")}</span>
          </button>
          <button className="folio-tool pane-toggle" aria-controls="record-pane" aria-expanded={!coverHidden}
            aria-label={coverHidden?t("显示封面"):t("收起封面")} title={coverHidden?t("显示封面"):t("收起封面，专注歌词")} onClick={toggleCover}>
            <Icon name="pane" size={18}/>
          </button>
        </nav>
        <div className="toolbar-title-space" data-tauri-drag-region>
          {coverHidden&&<div className="compact-song" data-tauri-drag-region>
            <h1 dir="auto" data-tauri-drag-region title={[songDisplayTitle(song,t("未命名歌曲")),song.artist].filter(Boolean).join(' · ')}>{songDisplayTitle(song,t("未命名歌曲"))}</h1>
          </div>}
        </div>
        <div className="toolbar-trailing">
          {lyricActions}
          <nav className="folio-tools" aria-label={t("播放器工具")}>
            <div className="toolbar-floating" data-open={overlayOpen} role="group" aria-label={t("悬浮字幕控制")}>
              <button className={`folio-tool folio-switch ${overlayOpen?'active':''}`} onClick={overlayOpen?props.onHideOverlay:props.onOpenOverlay}
                title={overlayOpen?t("关闭桌面悬浮字幕"):t("在桌面最上层显示悬浮字幕")} aria-pressed={overlayOpen} aria-label={t("悬浮字幕")}>
                <Icon name="pip" size={18}/>
              </button>
              {overlayOpen&&<button className={`folio-tool folio-lock ${settings.overlay.locked?'active':''}`}
                onClick={()=>props.onUpdateOverlay({locked:!settings.overlay.locked})}
                title={settings.overlay.locked?t("已锁定：鼠标穿透悬浮窗，点击解锁"):t("锁定悬浮窗（鼠标穿透，不挡其他应用）")}
                aria-label={settings.overlay.locked?t("解锁悬浮窗"):t("锁定悬浮窗")} aria-pressed={settings.overlay.locked}>
                <Icon name={settings.overlay.locked?'lock':'unlock'} size={18}/>
              </button>}
            </div>
            <button className="folio-tool toolbar-settings" onClick={()=>props.onOpenSettings('playback')}
              title={t("设置（识别、翻译、悬浮字幕）")} aria-label={t("设置")}>
              <Icon name="gear" size={18}/>
            </button>
          </nav>
        </div>
      </header>

      <div className="folio-body">
        <aside id="record-pane" className="folio-record" aria-label={t("当前曲目")} hidden={coverHidden}>
          <RecordArt key={song.id} src={artwork.src} />
          <div className="folio-record-type">
            <h1 aria-hidden={coverHidden||undefined} dir="auto" data-long={songDisplayTitle(song,t("未命名歌曲")).length > 48 || undefined} title={songDisplayTitle(song,t("未命名歌曲"))}>{songDisplayTitle(song,t("未命名歌曲"))}</h1>
            <p className="folio-artist" dir="auto" title={song.artist || t("未知歌手")}>{song.artist || t("未知歌手")}</p>
          </div>
          {subState!==t("双语字幕 · 已就绪")&&<div className="folio-imprint" title={metaTitle}>
            <i className="status-dot" aria-hidden="true"/><span>{subState}</span>
          </div>}
        </aside>
        <div className="folio-page">
        <h2 className="visually-hidden">{t("同步歌词")}</h2>
        {coverHidden && !hasTr && hasDoc && <small className="compact-substate">{t("仅原文")}</small>}
        {hasDoc && !job && (differentLanguage||missingTr)&&<div className="translation-options">
          {differentLanguage&&<small id="current-translation-language">{t("当前译文：")}<bdi>{targetLanguageName(doc?.targetLang)||t("未知语言")}</bdi></small>}
          <button className="translation-action" disabled={props.pipelineBusy} onClick={()=>differentLanguage?props.onTranslate(true):props.onTranslate()}>
            <Icon name="globe" size={14}/>{differentLanguage?t("重新翻译为"):t("翻译为")} <bdi>{targetLanguageName(settings.targetLang)}</bdi> →
          </button>
        </div>}
      {props.readState !== 'ready' ? (
        <div className="stage">
          <div className="stage-inner" role={props.readState === 'error' ? 'alert' : 'status'} aria-busy={props.readState === 'loading'}>
            <h2 className="stage-title">{props.readState === 'error' ? t("字幕暂未打开") : t("正在读取字幕…")}</h2>
            <p className="stage-desc">{props.readState === 'error' ? t("原文件未改动，可以重新读取。") : t("正在查看这首歌在本机保存的字幕。")}</p>
            {props.readState === 'error' && <button className="btn" onClick={props.onRetryRead}>{t("重新读取字幕")}</button>}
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
          <div className="folio-scroll" key={song.id} ref={listRef} aria-label={t("同步歌词")}>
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
                    title={t("点击跳到这一行")}
                  >
                    <span className="folio-pair">
                      {settings.lyricShow!=='translation'&&<span className="folio-orig" dir="auto">{l.text || '…'}</span>}
                      {settings.lyricShow!=='original'&&(l.translation.trim()||settings.lyricShow==='translation')&&<span className="folio-tr" dir="auto" data-missing={!l.translation.trim()||undefined}>{l.translation.trim()?l.translation:t("暂缺译文")}</span>}
                    </span>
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
            <h2 className="stage-title">{t("还没有歌词")}</h2>
            <p className="stage-desc">{stageDesc}</p>
            <div className="stage-actions">
              <button
                className="btn primary"
                disabled={props.pipelineBusy}
                onClick={() => props.onRunJob()}
                title={props.pipelineBusy ? t("请等待另一首曲目的任务完成") : t("只查本机，不发送音频")}
              >
                <Icon name="lyrics" size={15} />
                {t("查找歌词")}</button>
              <button
                className="btn"
                onClick={props.onImportSubtitle}
                title={t("导入字幕文件（LRC / SRT）")}
              >
                <Icon name="upload" size={15} />
                {t("导入字幕")}</button>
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
          title={t("删除字幕？")}
          message={t("将删除这首歌在本机保存的字幕和译文缓存，之后可以重新识别或导入。")}
          confirmLabel={t("删除字幕")}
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
