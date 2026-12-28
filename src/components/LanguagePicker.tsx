import { useEffect, useLayoutEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from './Icon';
import { t } from '../lib/i18n';
import { filterLanguageChoices, type SearchableLanguage } from '../lib/languageSearch';

export interface LanguageChoice extends SearchableLanguage {
  lang?:string; region?:string;
}
const flags=import.meta.glob<string>('../assets/flags/*.svg',{eager:true,import:'default',query:'?url'});

/** Flags are presentation cues only. Regional languages use several real
 * flags, rather than falsely choosing one dialect country as the standard. */
const regionalFlags:Record<string,readonly string[]>={ARAB:['EG','SA','LB','MA'],LATAM:['MX','CO','AR','CL']};
export function RegionMark({region,symbol}:{region?:string;symbol?:"gear"|"plus"}) {
  const countries=region?regionalFlags[region]:undefined;
  if(countries)return <span className="language-mark multi-region" data-region={region} aria-hidden="true">
    {countries.map(country=><img key={country} src={flags[`../assets/flags/${country.toLowerCase()}.svg`]} alt="" draggable={false}/>)}
  </span>;
  const src=region&&flags[`../assets/flags/${region.toLowerCase()}.svg`];
  return src?<span className="language-mark" data-region={region}><img src={src} alt="" aria-hidden="true" draggable={false}/></span>:
    <span className="language-mark neutral" data-region="neutral" aria-hidden="true"><Icon name={symbol??"globe"} size={18}/></span>;
}

export function LanguageEntry({id,label,value,onOpen,title}:{
  id:string;label:string;value:string;onOpen:()=>void;title?:string;
}) {
  return <button type="button" id={id} className="language-entry" data-language-entry={id} aria-label={label}
    aria-describedby={id+'-value'} title={title} onClick={onOpen}>
    <span className="language-entry-label">{label}</span>
    <span className="language-entry-value"><bdi id={id+'-value'}>{value}</bdi><Icon name="chevronRight" size={15}/></span>
  </button>;
}

export function LanguagePicker({label,locale,choices,selected,onSelect}:{
  label:string;locale:string;choices:readonly LanguageChoice[];selected:string;onSelect:(id:string)=>void;
}) {
  // Arrow keys explore without changing the interface language under the
  // keyboard; Enter / Space deliberately activates a focused result.
  const initial=choices.some(x=>x.id===selected)?selected:choices[0]?.id;
  const [focused,setFocused]=useState(initial);
  const [query,setQuery]=useState('');
  // If a localized query is used to switch interface language, keep the
  // results stable until the user edits or clears that query.
  const [searchLocale,setSearchLocale]=useState(locale);
  const filtered=filterLanguageChoices(choices,query,searchLocale);
  const active=filtered.some(x=>x.id===focused)?focused:filtered.find(x=>x.id===selected)?.id??filtered[0]?.id;
  const elements=useRef(new Map<string,HTMLButtonElement>());
  const list=useRef<HTMLDivElement>(null);
  const search=useRef<HTMLInputElement>(null);
  const listId=useId();
  useEffect(()=>{
    const row=initial?elements.current.get(initial):undefined;
    row?.focus({preventScroll:true});row?.scrollIntoView({block:'nearest'});
  },[]);
  useLayoutEffect(()=>{if(list.current)list.current.scrollTop=0;},[query]);
  const focusRow=(id:string|undefined)=>{
    if(!id)return;
    setFocused(id);const row=elements.current.get(id);
    row?.focus({preventScroll:true});row?.scrollIntoView({block:'nearest'});
  };
  const clear=()=>{setQuery('');search.current?.focus({preventScroll:true});};
  const key=(e:KeyboardEvent<HTMLButtonElement>,id:string)=>{
    const current=filtered.findIndex(choice=>choice.id===id);
    let i=current;
    if(e.key==='ArrowDown')i=Math.min(filtered.length-1,current+1);
    else if(e.key==='ArrowUp')i=Math.max(0,current-1);
    else if(e.key==='Home')i=0;
    else if(e.key==='End')i=filtered.length-1;
    else return;
    e.preventDefault();e.stopPropagation();
    focusRow(filtered[i]?.id);
  };
  return <div className="language-picker" onKeyDown={e=>{
    if(e.key==='Escape'&&query&&!e.nativeEvent.isComposing){e.preventDefault();e.stopPropagation();clear();}
  }}>
    <div className="language-search">
      <Icon name="search" size={18}/>
      <input ref={search} type="search" dir="auto" value={query}
        aria-label={t("搜索语言")} aria-controls={listId} placeholder={t("搜索语言")}
        autoComplete="off" autoCorrect="off" spellCheck={false}
        onChange={e=>{setSearchLocale(locale);setQuery(e.currentTarget.value);}}
        onKeyDown={e=>{if(e.key==='ArrowDown'&&!e.nativeEvent.isComposing&&filtered.length){
          e.preventDefault();e.stopPropagation();focusRow(filtered[0]?.id);
        }}}/>
      {query&&<button className="language-search-clear" type="button" onClick={clear} title={t("清除搜索")} aria-label={t("清除搜索")}><Icon name="x" size={15}/></button>}
    </div>
    {!filtered.length&&<p className="language-no-results" role="status">{t("未找到匹配的语言")}</p>}
    <div ref={list} id={listId} className="language-list" role="listbox" aria-label={label}>
      {filtered.map(choice=><button key={choice.id} type="button" className="language-option" role="option"
        aria-selected={choice.id===selected} tabIndex={choice.id===active?0:-1}
        data-language-option={choice.id} data-selected={choice.id===selected}
        ref={node=>{if(node)elements.current.set(choice.id,node);else elements.current.delete(choice.id)}}
        onFocus={()=>setFocused(choice.id)} onKeyDown={e=>key(e,choice.id)}
        onClick={()=>{setFocused(choice.id);onSelect(choice.id)}}>
        <RegionMark region={choice.region} symbol={choice.id==='system'?'gear':choice.id==='__custom__'?'plus':undefined}/>
        <span className="language-native"><bdi lang={choice.lang}>{choice.label}</bdi></span>
        <span className="language-selection" aria-hidden="true">{choice.id===selected&&<Icon name="check" size={18}/>}</span>
      </button>)}
    </div>
  </div>;
}
