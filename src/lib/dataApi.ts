import { t } from "./i18n";
// Local data management: native commands in production; synthetic-only fixtures in web QA.
import { invoke, isTauri } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
export interface DataUsage { directory:string;libraryBytes:number;settingsBytes:number;subtitleBytes:number;temporaryBytes:number;trackCount:number;subtitleCount:number; }
export interface BackupCounts { tracks:number;subtitles:number; }
export interface BackupPreview extends BackupCounts { newTracks:number;newSubtitles:number;conflictingTracks:number;conflictingSubtitles:number;includesPaths:boolean;settingsIncluded:boolean;confirmationToken:string; }
export interface RestoreResult extends BackupPreview { skipped:number; }
export interface CacheResult { removedBytes:number;removedFiles:number; }
export interface AppInfo {version:string;platform:string;architecture:string;releaseUrl:string;feedbackUrl:string;helpUrl:string;}
export type OfficialLink='release'|'feedback'|'help';
const root='https://github.com/zhangmask/float-lyric';
const info:AppInfo={version:'0.1.3',platform:'demo',architecture:'—',releaseUrl:root+'/releases',feedbackUrl:root+'/issues',helpUrl:root+'#readme'};
const usage:DataUsage={directory:'C:\\Users\\demo\\AppData\\Roaming\\com.floatlyric.app',libraryBytes:2304,settingsBytes:768,subtitleBytes:18432,temporaryBytes:0,trackCount:3,subtitleCount:2};
const demoPreview:BackupPreview={tracks:3,subtitles:2,newTracks:0,newSubtitles:0,conflictingTracks:3,conflictingSubtitles:2,includesPaths:false,settingsIncluded:true,confirmationToken:'fixture-only'};
function native(){try{return isTauri();}catch{return false;}}
export const dataUsage=():Promise<DataUsage>=>native()?invoke('data_usage'):Promise.resolve({...usage,directory:usage.directory+" ("+t("浏览器演示")+")"});
export const openDataDirectory=():Promise<void>=>native()?invoke('open_data_directory'):Promise.resolve();
export const exportDataBackup=(path:string,includePaths:boolean):Promise<BackupCounts>=>native()?invoke('export_data_backup',{path,includePaths}):Promise.resolve({tracks:usage.trackCount,subtitles:usage.subtitleCount});
export const previewDataBackup=(path:string):Promise<BackupPreview>=>native()?invoke('preview_data_backup',{path}):Promise.resolve({...demoPreview});
export const restoreDataBackup=(path:string,confirmationToken:string,restoreSettings:boolean):Promise<RestoreResult>=>native()?invoke('restore_data_backup',{path,confirmationToken,restoreSettings}):confirmationToken===demoPreview.confirmationToken?Promise.resolve({...demoPreview,skipped:5}):Promise.reject(new Error(t("演示预览已失效")));
export const clearTemporaryCache=():Promise<CacheResult>=>native()?invoke('clear_temporary_cache'):Promise.resolve({removedBytes:0,removedFiles:0});
export const appInfo=():Promise<AppInfo>=>native()?invoke('app_info'):Promise.resolve({...info,platform:t("演示环境"),version:info.version+" ("+t("浏览器演示")+")"});
export const diagnosticInfo=():Promise<string>=>native()?invoke('diagnostic_info'):Promise.resolve('FloatLyric 0.1.3\n浏览器演示环境（非真实设备信息）\n不包含个人数据、路径、歌词或密钥。');
export const saveDiagnostic=(path:string):Promise<void>=>native()?invoke('save_diagnostic',{path}):Promise.resolve();
export const openOfficialLink=(kind:OfficialLink):Promise<void>=>native()?invoke('open_official_link',{kind}):Promise.resolve();
export async function pickBackupExportPath():Promise<string|null>{
  if(!native())return 'fixture.floatlyric-backup.json';
  return save({title:t("导出 FloatLyric 备份"),defaultPath:'FloatLyric-'+new Date().toISOString().slice(0,10)+'.floatlyric-backup.json',filters:[{name:t("FloatLyric 备份"),extensions:['json']}]});
}
export async function pickBackupRestorePath():Promise<string|null>{
  if(!native())return 'fixture.floatlyric-backup.json';
  const chosen=await open({title:t("选择 FloatLyric 备份"),multiple:false,directory:false,filters:[{name:t("FloatLyric 备份"),extensions:['json']}]});
  return typeof chosen==='string'?chosen:null;
}
export async function pickDiagnosticExportPath():Promise<string|null>{
  if(!native())return 'fixture-diagnostic.txt';
  return save({title:t("保存脱敏诊断"),defaultPath:'FloatLyric-diagnostic.txt',filters:[{name:t("文本文件"),extensions:['txt']}]});
}

export interface FolderScan {paths:string[];skipped:number;}
export interface BatchExport {exported:number;skipped:number;failed:number;}
export type SubtitleExportFormat='lrc'|'srt'|'txt';
export async function pickAudioFolder():Promise<string|null>{
  if(!native())return 'fixture-audio-folder';
  const path=await open({title:t("选择音频文件夹"),multiple:false,directory:true});return typeof path==='string'?path:null;
}
export const scanAudioFolder=(path:string):Promise<FolderScan>=>native()?invoke('scan_audio_folder',{path}):Promise.resolve({paths:[],skipped:0});
export async function pickSubtitleExportFolder():Promise<string|null>{
  if(!native())return 'fixture-subtitle-export';
  const path=await open({title:t("选择字幕导出文件夹"),multiple:false,directory:true});return typeof path==='string'?path:null;
}
export const batchExportSubtitles=(path:string,format:SubtitleExportFormat):Promise<BatchExport>=>native()?invoke('batch_export_subtitles',{path,format}):Promise.resolve({exported:2,skipped:0,failed:0});
