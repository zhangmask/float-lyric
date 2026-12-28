import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from './Icon';

export interface LanguageChoice {
  id:string; label:string; lang?:string; region?:string;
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

export function LanguagePicker({label,choices,selected,onSelect}:{
  label:string;choices:readonly LanguageChoice[];selected:string;onSelect:(id:string)=>void;
}) {
  // Selection remains deliberate: arrow keys explore without changing the
  // interface language under the keyboard; Enter / Space activates a row.
  const initial=choices.some(x=>x.id===selected)?selected:choices[0]?.id;
  const [focused,setFocused]=useState(initial);
  const elements=useRef(new Map<string,HTMLButtonElement>());
  const list=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const row=initial?elements.current.get(initial):undefined;
    row?.focus({preventScroll:true});row?.scrollIntoView({block:'nearest'});
  },[]);
  const key=(e:KeyboardEvent<HTMLButtonElement>,id:string)=>{
    const current=choices.findIndex(choice=>choice.id===id);
    let i=current;
    if(e.key==='ArrowDown')i=Math.min(choices.length-1,current+1);
    else if(e.key==='ArrowUp')i=Math.max(0,current-1);
    else if(e.key==='Home')i=0;
    else if(e.key==='End')i=choices.length-1;
    else return;
    e.preventDefault();e.stopPropagation();
    const next=choices[i]?.id;
    if(next){setFocused(next);const row=elements.current.get(next);row?.focus({preventScroll:true});row?.scrollIntoView({block:'nearest'});}
  };
  return <div ref={list} className="language-list" role="listbox" aria-label={label}>
    {choices.map(choice=><button key={choice.id} type="button" className="language-option" role="option"
      aria-selected={choice.id===selected} tabIndex={choice.id===focused?0:-1}
      data-language-option={choice.id} data-selected={choice.id===selected}
      ref={node=>{if(node)elements.current.set(choice.id,node);else elements.current.delete(choice.id)}}
      onFocus={()=>setFocused(choice.id)} onKeyDown={e=>key(e,choice.id)}
      onClick={()=>{setFocused(choice.id);onSelect(choice.id)}}>
      <RegionMark region={choice.region} symbol={choice.id==='system'?'gear':choice.id==='__custom__'?'plus':undefined}/>
      <span className="language-native"><bdi lang={choice.lang}>{choice.label}</bdi></span>
      <span className="language-selection" aria-hidden="true">{choice.id===selected&&<Icon name="check" size={18}/>}</span>
    </button>)}
  </div>;
}
