/** A local-only search index; display/representative flags never change the
 * language ID or the meaning of a translation target. */
export interface SearchableLanguage {
  id:string;label:string;nativeName?:string;englishName?:string;aliases?:readonly string[];searchRegion?:string;
}
export function normalizeLanguageSearch(raw:string):string {
  return raw.normalize('NFKD').toLowerCase()
    // Fold accents on Latin/Arabic letters without erasing essential marks
    // in Thai, Indic, Khmer and other scripts.
    .replace(/([\p{Script=Latin}\p{Script=Arabic}])\p{M}+/gu,'$1')
    .replace(/\u0640/g,'').replace(/đ/g,'d').replace(/ł/g,'l').replace(/ß/g,'ss')
    .replace(/[-_\p{P}\p{Z}]+/gu,' ').trim();
}
const displayNames=new Map<string,Intl.DisplayNames>();
function display(locale:string,type:'language'|'region',code:string):string {
  try{
    const key=locale+':'+type;
    let names=displayNames.get(key);
    if(!names){names=new Intl.DisplayNames([locale],{type,fallback:'none'});displayNames.set(key,names);}
    return names.of(code)??'';
  }catch{return ''}
}
export function languageSearchTerms(choice:SearchableLanguage,locale:string):string {
  const {id,label,nativeName,englishName,aliases=[],searchRegion}=choice;
  if(id==='system'||id==='__custom__')return normalizeLanguageSearch([label,id,id==='system'?'system default automatic':'custom other language'].join(' '));
  const primary=id.split('-')[0];
  const localizations=[locale,'en','zh-Hans','zh-Hant',primary];
  const labels=localizations.flatMap(lang=>[
    display(lang,'language',id),display(lang,'language',primary),
    ...(searchRegion?[display(lang,'region',searchRegion)]:[]),
  ]);
  return normalizeLanguageSearch([id,label,nativeName,englishName,...aliases,...labels].filter(Boolean).join(' '));
}
export function filterLanguageChoices<T extends SearchableLanguage>(choices:readonly T[],query:string,locale:string):T[] {
  const q=normalizeLanguageSearch(query);
  if(!q)return [...choices];
  // Whole language codes are unambiguous. Base codes also match their own
  // regional/script variants, without matching incidental word fragments.
  const code=query.trim().replaceAll('_','-').toLowerCase();
  const codeMatches=choices.filter(c=>c.id.toLowerCase()===code||c.id.toLowerCase().startsWith(code+'-'));
  if(codeMatches.length&&/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(code))return codeMatches;
  const tokens=q.split(/\s+/);
  return choices.filter(choice=>{
    const terms=languageSearchTerms(choice,locale);
    return tokens.every(token=>terms.includes(token));
  });
}
