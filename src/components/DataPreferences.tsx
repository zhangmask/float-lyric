import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Settings } from '../lib/types';
import {
  appInfo, clearTemporaryCache, dataUsage, exportDataBackup, openDataDirectory,
  openOfficialLink, pickBackupExportPath, pickBackupRestorePath, pickDiagnosticExportPath,
  previewDataBackup, restoreDataBackup, saveDiagnostic, pickAudioFolder, scanAudioFolder,
  pickSubtitleExportFolder, batchExportSubtitles, type SubtitleExportFormat,
} from '../lib/dataApi';
import { importSongs } from '../lib/api';
import { BrandMark } from './Brand';
import { Icon } from './Icon';
import { PrefGroup, PrefSwitch } from './PreferencePages';

type Notify=(text:string,kind?:'info'|'error')=>void;
type Usage=Awaited<ReturnType<typeof dataUsage>>;
type BackupPreview=Awaited<ReturnType<typeof previewDataBackup>>;
type Prompt={kind:'export'}|{kind:'restore';path:string;preview:BackupPreview}|{kind:'clear'}|{kind:'folder';paths:string[];skipped:number}|{kind:'batch'};

function bytes(value:number) {
  if(!Number.isFinite(value)||value<=0)return '0 B';
  const units=['B','KB','MB','GB'];const i=Math.min(3,Math.floor(Math.log(value)/Math.log(1024)));
  return `${i===0?Math.round(value):Number((value/1024**i).toFixed(1))} ${units[i]}`;
}

function ActionRow({label,hint,action,onClick,disabled=false,danger=false}:{
  label:string;hint?:string;action:string;onClick:()=>void;disabled?:boolean;danger?:boolean
}) {
  return <div className="row hub-row hub-action-row">
    <div className="hub-row-copy"><span className="row-label">{label}</span>{hint&&<small>{hint}</small>}</div>
    <button type="button" className={`btn sm hub-action ${danger?'danger-outline':''}`} disabled={disabled} onClick={onClick}>{action}</button>
  </div>;
}

function DataPrompt({title,message,children,confirmLabel,busy,error,onCancel,onConfirm,danger=false}:{
  title:string;message:string;children?:ReactNode;confirmLabel:string;busy:boolean;error:string;
  onCancel:()=>void;onConfirm:()=>void;danger?:boolean
}) {
  const root=useRef<HTMLDivElement>(null);
  const cancel=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const opener=document.activeElement as HTMLElement|null;
    cancel.current?.focus();
    return()=>{if(opener?.isConnected)opener.focus()};
  },[]);
  return <div className="confirm-backdrop hub-confirm-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)onCancel()}}>
    <div ref={root} role="alertdialog" aria-modal="true" aria-label={title} className="confirm hub-data-confirm"
      onKeyDown={e=>{
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(!busy)onCancel()}
        if(e.key==='Tab'){
          const nodes=Array.from(root.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled)')??[]);
          const first=nodes[0],last=nodes.at(-1);
          if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}
          else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}
        }
      }}>
      <h3 className="confirm-title">{title}</h3>
      <p className="confirm-msg">{message}</p>
      {children}
      {error&&<div role="alert" className="hub-error">{error}</div>}
      <div className="confirm-actions">
        <button ref={cancel} className="btn sm" disabled={busy} onClick={onCancel}>取消</button>
        <button className={`btn sm ${danger?'danger':'primary'}`} disabled={busy} onClick={onConfirm}>{busy?'处理中…':confirmLabel}</button>
      </div>
    </div>
  </div>;
}

export function PrivacyPreferences({settings,onChange,notify,onBeforeRestore,onAfterRestore}:{
  settings:Settings;onChange:(patch:Partial<Settings>)=>void;notify:Notify;onBeforeRestore?:()=>Promise<void>;onAfterRestore?:()=>Promise<void>
}) {
  const [usage,setUsage]=useState<Usage|null>(null);
  const [usageError,setUsageError]=useState('');
  const [prompt,setPrompt]=useState<Prompt|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [includePaths,setIncludePaths]=useState(false);
  const [restoreSettings,setRestoreSettings]=useState(false);
  const [batchFormat,setBatchFormat]=useState<SubtitleExportFormat>('lrc');
  const refresh=async()=>{
    setUsageError('');
    try{setUsage(await dataUsage())}
    catch(e){setUsageError(String(e));}
  };
  useEffect(()=>{void refresh()},[]);
  const report=(e:unknown)=>notify(String(e),'error');
  const begin=(p:Prompt)=>{
    setIncludePaths(false);setRestoreSettings(false);setBatchFormat('lrc');setError('');setPrompt(p);
  };
  const chooseRestore=async()=>{
    setBusy(true);
    try{const path=await pickBackupRestorePath();if(path)begin({kind:'restore',path,preview:await previewDataBackup(path)})}
    catch(e){report(e)}
    finally{setBusy(false)}
  };
  const chooseFolder=async()=>{
    setBusy(true);
    try{
      const folder=await pickAudioFolder();
      if(!folder)return;
      const found=await scanAudioFolder(folder);
      if(!found.paths.length){notify('未找到可导入的音频');return}
      begin({kind:'folder',paths:found.paths,skipped:found.skipped})
    }catch(e){report(e)}
    finally{setBusy(false)}
  };
  const complete=async()=>{
    if(!prompt||busy)return;
    setBusy(true);setError('');
    try{
      if(prompt.kind==='export'){
        const path=await pickBackupExportPath();
        if(!path){setPrompt(null);return}
        const result=await exportDataBackup(path,includePaths);
        notify(`已导出备份 · ${result.tracks} 首曲目、${result.subtitles} 份歌词`);
      }else if(prompt.kind==='restore'){
        await onBeforeRestore?.();
        const result=await restoreDataBackup(prompt.path,prompt.preview.confirmationToken,restoreSettings);
        await onAfterRestore?.();
        notify(`已恢复备份 · 跳过 ${result.skipped} 个已有或不适用的条目`);
      }else if(prompt.kind==='folder'){
        await importSongs(prompt.paths);
        notify('已导入扫描到的音频；重复曲目不会新增');
      }else if(prompt.kind==='batch'){
        const folder=await pickSubtitleExportFolder();
        if(!folder){setPrompt(null);return}
        const result=await batchExportSubtitles(folder,batchFormat);
        notify(`已导出 ${result.exported} 份歌词，跳过 ${result.skipped}，失败 ${result.failed}`);
      }else{
        const result=await clearTemporaryCache();
        notify(`已清理 ${bytes(result.removedBytes)} 临时缓存`);
      }
      setPrompt(null);await refresh();
    }catch(e){setError(String(e))}
    finally{setBusy(false)}
  };
  const exportDiagnostic=async()=>{
    setBusy(true);
    try{const path=await pickDiagnosticExportPath();if(path){await saveDiagnostic(path);notify('诊断信息已导出')}}
    catch(e){report(e)}
    finally{setBusy(false)}
  };
  const total=usage?usage.libraryBytes+usage.settingsBytes+usage.subtitleBytes+usage.temporaryBytes:0;
  return <>
    <PrefGroup label="隐私">
      <PrefSwitch label="仅使用本机" value={settings.offlineMode??false} onChange={offlineMode=>onChange({offlineMode})}
        title="阻止外部识别、翻译和连接测试；可使用本机兼容服务"/>
      <p className="hub-essential-note compact-note">开启后停用外部识别和翻译，本机兼容接口仍需确认。</p>
    </PrefGroup>
    <PrefGroup label="本机数据">
      {usage?<div className="hub-usage">
        <div><span>应用数据</span><strong>{bytes(total)}</strong></div>
        <div><span>曲目</span><strong>{usage.trackCount}</strong></div>
        <div><span>歌词</span><strong>{usage.subtitleCount}</strong></div>
      </div>:usageError?<div className="hub-load-error" role="alert"><span>暂时无法读取本机数据</span><button className="btn sm" onClick={()=>void refresh()}>重试</button></div>:<p className="hub-muted" role="status">正在读取本机数据…</p>}
      <ActionRow label="数据目录" hint={usage?.directory} action="打开" disabled={!usage||busy} onClick={()=>void openDataDirectory().catch(report)}/>
      <div className="row hub-row"><span className="row-label">临时缓存</span><div className="hub-inline-control">
        <span className="hub-value">{usage?bytes(usage.temporaryBytes):'—'}</span>
        {!!usage?.temporaryBytes&&<button className="btn sm danger-outline" disabled={busy} onClick={()=>begin({kind:'clear'})}>清理</button>}
      </div></div>
    </PrefGroup>
    <PrefGroup label="文件管理">
      <ActionRow label="从文件夹导入" action="扫描" disabled={busy} onClick={()=>void chooseFolder()}/>
      <ActionRow label="批量导出歌词" action="导出" disabled={busy} onClick={()=>begin({kind:'batch'})}/>
    </PrefGroup>
    <PrefGroup label="备份与恢复">
      <ActionRow label="导出备份" action="导出" disabled={busy} onClick={()=>begin({kind:'export'})}/>
      <ActionRow label="恢复备份" action="选择文件" disabled={busy} onClick={()=>void chooseRestore()}/>
    </PrefGroup>
    <PrefGroup label="诊断">
      <ActionRow label="脱敏诊断信息" action="导出" disabled={busy} onClick={()=>void exportDiagnostic()}/>
    </PrefGroup>
    {prompt&&<DataPrompt title={prompt.kind==='export'?'导出备份':prompt.kind==='restore'?'恢复备份':prompt.kind==='folder'?'导入音频文件夹':prompt.kind==='batch'?'批量导出歌词':'清理临时缓存'}
      message={prompt.kind==='export'?'备份包含曲库索引、歌词和可移植设置，不包含音频或 API 密钥。':prompt.kind==='restore'?'仅合并新条目，保留已有数据。备份中的文件路径不会被自动打开。':prompt.kind==='folder'?`找到 ${prompt.paths.length} 个音频文件，跳过 ${prompt.skipped} 项。只添加本机曲库索引，不复制或上传音频。`:prompt.kind==='batch'?'选择字幕格式和目标文件夹，已有文件不会被覆盖。':'只删除应用的临时缓存，不删除歌词、歌曲或凭据。'}
      confirmLabel={prompt.kind==='export'?'选择保存位置':prompt.kind==='restore'?'恢复':prompt.kind==='folder'?'导入':prompt.kind==='batch'?'选择文件夹':'清理'} busy={busy} error={error}
      danger={prompt.kind==='clear'} onCancel={()=>setPrompt(null)} onConfirm={()=>void complete()}>
      {prompt.kind==='export'&&<label className="hub-check"><input type="checkbox" checked={includePaths} onChange={e=>setIncludePaths(e.target.checked)}/>包含原音频文件路径</label>}
      {prompt.kind==='batch'&&<div className="seg hub-batch-formats" role="group" aria-label="字幕导出格式">
        {(['lrc','srt','txt'] as const).map(format=><button key={format} className={format===batchFormat?'active':''} aria-pressed={format===batchFormat} onClick={()=>setBatchFormat(format)}>{format.toUpperCase()}</button>)}
      </div>}
      {prompt.kind==='restore'&&<>
        <dl className="hub-backup-counts">
          <div><dt>新曲目</dt><dd>{prompt.preview.newTracks}</dd></div>
          <div><dt>新歌词</dt><dd>{prompt.preview.newSubtitles}</dd></div>
          <div><dt>已有条目（跳过）</dt><dd>{prompt.preview.conflictingTracks+prompt.preview.conflictingSubtitles}</dd></div>
        </dl>
        {prompt.preview.settingsIncluded&&<label className="hub-check"><input type="checkbox" checked={restoreSettings} onChange={e=>setRestoreSettings(e.target.checked)}/>恢复应用设置（不含服务连接）</label>}
      </>}
    </DataPrompt>}
  </>;
}

export function AboutPreferences({notify}:{notify:Notify}) {
  const [info,setInfo]=useState<Awaited<ReturnType<typeof appInfo>>|null>(null);
  const [infoFailed,setInfoFailed]=useState(false);
  useEffect(()=>{let active=true;appInfo().then(v=>{if(active)setInfo(v)}).catch(()=>{if(active)setInfoFailed(true)});return()=>{active=false}},[]);
  const link=(kind:'release'|'feedback'|'help')=>void openOfficialLink(kind).catch(e=>notify(String(e),'error'));
  return <>
    <div className="hub-about-identity">
      <BrandMark size={49}/>
      <div><strong>FloatLyric <span>浮词</span></strong><small>{info?`版本 ${info.version} · ${info.platform}`:infoFailed?'版本暂不可读':'读取版本…'}</small></div>
    </div>
    <PrefGroup>
      {([['help','使用帮助'],['release','查看版本发布'],['feedback','反馈问题']] as const).map(([kind,label])=>
        <button className="hub-link-row" key={kind} onClick={()=>link(kind)}><span>{label}</span><Icon name="external" size={15}/></button>)}

      <div className="row hub-row"><span className="row-label">开源许可证</span><span className="hub-value">MIT</span></div>
    </PrefGroup>
  </>;
}
