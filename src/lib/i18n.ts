import { useSyncExternalStore } from 'react';

/**
 * UI localization is separate from lyric language and never changes song
 * metadata, subtitle text, API endpoints or user-defined provider values.
 * Source keys are the original zh-Hans UI copy. All selectable dictionaries
 * have the same keys and interpolation parameters (verified by QA).
 */
export const UI_LANGUAGE_KEY = 'floatlyric-ui-locale-v1';
const catalog = [
  ['en','English'], ['zh-Hans','简体中文'], ['zh-Hant','繁體中文'],
  ['ja','日本語'], ['ko','한국어'], ['id','Bahasa Indonesia'], ['vi','Tiếng Việt'],
  ['th','ไทย'], ['ms','Bahasa Melayu'], ['fil','Filipino'],
  ['ar','العربية'], ['es','Español'], ['pt','Português'], ['de','Deutsch'],
  ['fr','Français'], ['it','Italiano'], ['pl','Polski'], ['ru','Русский'],
] as const;
export type UiLocale = typeof catalog[number][0];
export type UiLocalePreference = UiLocale | 'system';
type Dictionary = Record<string,string>;
const files = import.meta.glob<Dictionary>('./locales/*.json', {eager:true,import:'default'});
const dictionaries: Partial<Record<UiLocale,Dictionary>> = {};
const reference = files['./locales/en.json'] ?? {};
for(const [id] of catalog) {
  const d=files[`./locales/${id}.json`];
  if(d && Object.keys(reference).every(k=>typeof d[k]==='string'&&d[k].length>0)) dictionaries[id]=d;
}
export const UI_LOCALES = catalog.filter(([id])=>id==='zh-Hans'||!!dictionaries[id]);
const supported=(id:unknown):id is UiLocale=>UI_LOCALES.some(([key])=>key===id);
function browserPreference():UiLocalePreference {
  try {
    const v=localStorage.getItem(UI_LANGUAGE_KEY);
    // An existing test/user preference may temporarily name a locale not in
    // this particular build; never expose an incomplete language.
    return supported(v)?v:'system';
  }catch{return 'system'}
}
export function resolveUiLocale(value: UiLocalePreference, languages?:readonly string[]): UiLocale {
  if(value!=='system'&&supported(value))return value;
  const langs=languages ?? (typeof navigator==='undefined'?[]:(navigator.languages?.length?navigator.languages:[navigator.language]));
  for(const raw of langs) {
    if(!raw)continue;
    const lang=raw.toLowerCase().replaceAll('_','-');
    const primary=lang.split('-')[0];
    const id=lang.startsWith('zh')?(/(?:hant|tw|hk|mo)/.test(lang)?'zh-Hant':'zh-Hans'):primary==='tl'?'fil':primary;
    if(supported(id))return id;
  }
  return supported('en')?'en':'zh-Hans';
}
let preference=browserPreference();
let locale=resolveUiLocale(preference);
const subscribers=new Set<()=>void>();
function applyDocument() {
  if(typeof document==='undefined')return;
  document.documentElement.lang=locale;
  document.documentElement.dir=locale==='ar'?'rtl':'ltr';
  document.documentElement.dataset.uiLocale=locale;
}
applyDocument();
export function getUiLocalePreference(){return preference}
export function getUiLocale(){return locale}
export function setUiLocalePreference(value:unknown, {persist=true}:{persist?:boolean}={}) {
  const next:UiLocalePreference=supported(value)?value:'system';
  const resolved=resolveUiLocale(next);
  const changed=next!==preference||resolved!==locale;
  preference=next;locale=resolved;
  if(persist)try{localStorage.setItem(UI_LANGUAGE_KEY,next)}catch{/* no storage available */}
  applyDocument();if(changed)subscribers.forEach(fn=>fn());
}
if(typeof window!=='undefined') {
  window.addEventListener('storage', e=>{if(e.key===UI_LANGUAGE_KEY)setUiLocalePreference(e.newValue,{persist:false})});
  window.addEventListener('languagechange',()=>{if(preference==='system')setUiLocalePreference('system',{persist:false})});
}
export function useUiLocale(){
  return useSyncExternalStore(fn=>{subscribers.add(fn);return()=>{subscribers.delete(fn)}},
    ()=>`${preference}:${locale}`,()=>`system:en`);
}
export function t(key:string,...values:unknown[]):string {
  const text=locale==='zh-Hans'?key:dictionaries[locale]?.[key]??dictionaries.en?.[key]??key;
  return values.length?text.replace(/\{(\d+)\}/g, (part,n)=>Number(n)<values.length?String(values[Number(n)]??''):part):text;
}
export function nativeMessage(raw:unknown, kind:'error'|'status'|'warning'='error'):string {
  const text=String(raw??'').trim();
  if(!text)return kind==='status'?t('处理中…'):t('操作失败，请重试。');
  // Backend errors may include diagnostic paths, provider payloads or raw
  // technical details. Match known application messages without exposing the
  // provider response or inventing an authorization result.
  const indexed=/^第\s*(\d+)\s*行时间格式不对/.exec(text);
  if(indexed)return t('第 {0} 行时间格式不对，应像 01:23.45', indexed[1]);
  if(Object.prototype.hasOwnProperty.call(reference,text))return t(text);
  if(locale==='zh-Hans')return text;
  if(/服务设置已改变.*没有上传音频/.test(text))return t('服务设置已改变，请重新确认；没有上传音频');
  if(/已保留识别原文，未发送译文请求/.test(text))return t('已保留识别原文，未发送译文请求');
  if(/未翻译：/.test(text))return t('未翻译，保存的原文不受影响。检查翻译服务设置后重试。');
  if(/翻译失败.*已保留原文/.test(text))return t('翻译失败，已保留原文，可稍后重试。');
  if(/离线模式|仅使用本机/.test(text))return t('离线模式已开启，不能使用外部服务。可在服务设置选择自定义本机回环地址，或关闭离线模式后重新确认。');
  if(/备份.*(变化|失效|确认)/.test(text))return t('备份预览已变化，请重新选择文件');
  if(/请先重新导入|没有.*原始音频|没有已链接/.test(text))return t('该曲目没有已链接的本机音频。请重新导入原音频文件后播放。');
  if(/API Key|API key|密钥/.test(text)&&/填写|缺失|没有|未配置|未设置/.test(text))return t('还没有填写这个服务商的 API Key');
  if(/[\p{Script=Han}]/u.test(text)) {
    if(kind==='status')return t('处理中…');
    if(/服务|请求|HTTP|模型|接口/.test(text))return t('服务拒绝请求，请检查地址、模型及密钥。');
    if(/读取|文件|目录|路径/.test(text))return t('本机文件或数据无法读取');
    return t('操作失败，请重试。');
  }
  // Technical provider codes and genuine non-Chinese error details stay
  // intact rather than being automatically translated or guessed.
  return text;
}
