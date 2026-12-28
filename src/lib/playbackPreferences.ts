import { normalizeTargetLanguage } from './languages';
import { DEFAULT_SETTINGS, DEFAULT_OVERLAY, type Settings, type PlaybackState, type Song } from './types';

export const PLAYBACK_RATES = [1, 1.25, 1.5, .75] as const;
export const EMPTY_PLAYBACK: PlaybackState = {trackId:null, positionMs:0};
const oneOf = <T extends string>(value:unknown, allowed:readonly T[], fallback:T):T => allowed.includes(value as T)?value as T:fallback;
export const normalizeVolume=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?Math.max(0,Math.min(1,v)):1;
export const normalizeRate=(v:unknown)=>PLAYBACK_RATES.includes(v as typeof PLAYBACK_RATES[number])?v as number:1;
export function normalizeSettings(s:Partial<Settings>|null|undefined):Settings {
  return {...DEFAULT_SETTINGS,...s,
    targetLang:normalizeTargetLanguage(s?.targetLang),
    resumePlayback:typeof s?.resumePlayback==='boolean'?s.resumePlayback:true,
    playbackVolume:normalizeVolume(s?.playbackVolume),playbackRate:normalizeRate(s?.playbackRate),
    endAction:oneOf(s?.endAction,['next','stop'],'next'), lyricFontSize:oneOf(s?.lyricFontSize,['s','m','l','xl'],'m'),
    lyricShow:oneOf(s?.lyricShow,['bilingual','original','translation'],'bilingual'),
    lyricAlignment:oneOf(s?.lyricAlignment,['start','center'],'start'),offlineMode:s?.offlineMode===true,
    overlay:{...DEFAULT_OVERLAY,...s?.overlay}};
}
export function normalizePosition(v:unknown,durationMs?:number):number {
  const position=typeof v==='number'&&Number.isFinite(v)?Math.max(0,Math.min(Number.MAX_SAFE_INTEGER,Math.round(v))):0;
  return typeof durationMs==='number'&&Number.isFinite(durationMs)&&durationMs>0?Math.min(position,Math.round(durationMs)):position;
}
export function validPlayback(raw:unknown,songs:readonly Pick<Song,'id'|'durationMs'>[]):PlaybackState {
  if(!raw||typeof raw!=='object')return {...EMPTY_PLAYBACK};
  const {trackId,positionMs}=raw as Partial<PlaybackState>;
  const song=typeof trackId==='string'?songs.find(s=>s.id===trackId):undefined;
  return song?{trackId:song.id,positionMs:normalizePosition(positionMs,song.durationMs)}:{...EMPTY_PLAYBACK};
}
/** Only the generic custom adapter, using an explicit loopback URL. The
 * native layer independently checks the actual endpoint and forbids redirects
 * and network proxies for local traffic. Never resolve arbitrary hostnames. */
export function isLocalService(provider:string,baseUrl:string):boolean {
  if(provider!=='custom')return false;
  try {const u=new URL(baseUrl.trim());return ['http:','https:'].includes(u.protocol)&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)&&!u.username&&!u.password&&!u.search&&!u.hash;} catch{return false;}
}
export function offlineRoute(s:Settings,action:'asr'|'translate') {
  if(!s.offlineMode)return {blocked:false,skipTranslate:false};
  const tr=isLocalService(s.translateProvider,s.translateBaseUrl);
  return action==='translate'?{blocked:!tr,skipTranslate:false}:{blocked:!isLocalService(s.asrProvider,s.asrBaseUrl),skipTranslate:s.autoTranslate&&!tr};
}
export const OFFLINE_MESSAGE='离线模式已开启，不能使用外部服务。可在服务设置选择自定义本机回环地址，或关闭离线模式后重新确认。';
