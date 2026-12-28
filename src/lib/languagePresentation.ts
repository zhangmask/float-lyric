/**
 * Picker-only presentation metadata. Country cues help users scan; they do
 * not alter BCP 47 language IDs, assert nationality, or change translation
 * prompts. Generic language choices remain generic.
 */
interface Presentation { group:string; variant?:string; flag:string; }
const presentation:Record<string,Presentation>={
  my:{group:'Burmese',flag:'MM'},
  'zh-Hans':{group:'Chinese',variant:'Simplified',flag:'CN'},
  'zh-Hant':{group:'Chinese',variant:'Traditional',flag:'TW'},
  en:{group:'English',flag:'GB'},
  fil:{group:'Filipino',flag:'PH'},
  fr:{group:'French',flag:'FR'},
  de:{group:'German',flag:'DE'},
  hi:{group:'Hindi',flag:'IN'},
  id:{group:'Indonesian',flag:'ID'},
  it:{group:'Italian',flag:'IT'},
  ja:{group:'Japanese',flag:'JP'},
  km:{group:'Khmer',flag:'KH'},
  ko:{group:'Korean',flag:'KR'},
  lo:{group:'Lao',flag:'LA'},
  ms:{group:'Malay',flag:'MY'},
  fa:{group:'Persian',flag:'IR'},
  pl:{group:'Polish',flag:'PL'},
  pt:{group:'Portuguese',flag:'PT'},
  'pt-BR':{group:'Portuguese',variant:'Brazil',flag:'BR'},
  'pt-PT':{group:'Portuguese',variant:'Portugal',flag:'PT'},
  ru:{group:'Russian',flag:'RU'},
  es:{group:'Spanish',flag:'ES'},
  'es-419':{group:'Spanish',variant:'Latin America',flag:'LATAM'},
  'es-ES':{group:'Spanish',variant:'Spain',flag:'ES'},
  sw:{group:'Swahili',flag:'TZ'},
  th:{group:'Thai',flag:'TH'},
  tr:{group:'Turkish',flag:'TR'},
  vi:{group:'Vietnamese',flag:'VN'},
  ar:{group:'Arabic',flag:'ARAB'},
  'ar-EG':{group:'Arabic',variant:'Egypt',flag:'EG'},
  'ar-LB':{group:'Arabic',variant:'Lebanon',flag:'LB'},
  'ar-MA':{group:'Arabic',variant:'Morocco',flag:'MA'},
  'ar-SA':{group:'Arabic',variant:'Saudi Arabia',flag:'SA'},
};
export function languageFlag(id:string,explicitRegion?:string):string|undefined {
  // Explicit single-country variants override representative cues.
  return explicitRegion&&/^[A-Z]{2}$/.test(explicitRegion)?explicitRegion:presentation[id]?.flag;
}
function sortKey(id:string,englishName?:string):string {
  const info=presentation[id];
  const group=info?.group??englishName??id;
  // Arabic and all its dialects are one group at the end, as requested.
  return (group==='Arabic'?'1:':'0:')+group.toLowerCase()+':'+(info?.variant??'').toLowerCase()+':'+id;
}
export function sortLanguages<T extends {id:string;englishName?:string}>(items:readonly T[]):T[] {
  return [...items].sort((a,b)=>{
    const x=sortKey(a.id,a.englishName),y=sortKey(b.id,b.englishName);
    return x<y?-1:x>y?1:0;
  });
}
