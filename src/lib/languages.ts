import manifest from './languageTargets.json';

/** A translation target is not an interface locale or ASR language hint. Known
 * values are BCP47 identifiers, with explicit regional/style choices; legacy
 * free-text targets remain labels rather than guessed regional identifiers. */
export interface TargetLanguage {
  id:string; nativeName:string; label:string; englishName:string;
  direction:'ltr'|'rtl'; aliases:readonly string[]; prompt:string;
  /** BCP47 region subtag only for explicitly regional target choices. */
  region?:string;
}
export const TARGET_LANGUAGES:readonly TargetLanguage[]=manifest as TargetLanguage[];
export const DEFAULT_TARGET_LANGUAGE='zh-Hans';
const byName=new Map<string,TargetLanguage>();
for(const entry of TARGET_LANGUAGES){
  for(const name of [entry.id,entry.label,entry.englishName,...entry.aliases])byName.set(name.trim().toLowerCase(),entry);
}
export function isValidCustomTarget(raw:unknown):raw is string {
  if(typeof raw!=='string')return false;
  const s=raw.trim();return [...s].length<=64&&/\p{XID_Start}/u.test(s)&&/^[\p{XID_Continue} .()'’_-]+$/u.test(s);
}
export function targetLanguage(raw:unknown):TargetLanguage|undefined {
  return typeof raw==='string'?byName.get(raw.trim().toLowerCase()):undefined;
}
export function canonicalTargetLanguage(raw:unknown):string {
  return targetLanguage(raw)?.id??(isValidCustomTarget(raw)?raw.trim():'');
}
export function normalizeTargetLanguage(raw:unknown):string {return canonicalTargetLanguage(raw)||DEFAULT_TARGET_LANGUAGE;}
export function isKnownTargetLanguage(raw:unknown):boolean {return !!targetLanguage(raw);}
export function targetLanguageName(raw:unknown):string {return targetLanguage(raw)?.label??canonicalTargetLanguage(raw);}
export function sameTargetLanguage(a:unknown,b:unknown):boolean {
  const left=canonicalTargetLanguage(a),right=canonicalTargetLanguage(b);
  return !!left&&!!right&&(left===right||(!isKnownTargetLanguage(left)&&!isKnownTargetLanguage(right)&&left.toLowerCase()===right.toLowerCase()));
}

/** A language is not a country. Only explicit two-letter country regions
 * have a flag; generic languages, script variants and macroregions do not. */
export function targetLanguageFlag(raw:unknown):string|undefined {
  const region=targetLanguage(raw)?.region;
  return region&&/^[A-Z]{2}$/.test(region)?String.fromCodePoint(...[...region].map(c=>0x1f1e6+c.charCodeAt(0)-65)):undefined;
}
