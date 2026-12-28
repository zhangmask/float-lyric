import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { SubtitleDoc } from '../lib/types';
import type { MotionPref } from '../lib/motion';
import { boundedCueSource } from '../lib/subtitleTiming';

type Frame = { pane: HTMLDivElement; song: string; doc: SubtitleDoc; active: number; focus: number; seek: number; width: number; height: number; offsets: Map<number, {top:number;height:number}>; };
const FLOW_MS = 390;
const HOLD_MS = 4500;
const CURVE = 'cubic-bezier(.22,.74,.24,1)';

function rowAt(pane: HTMLElement, index: number) {
  const row=index>=0?pane.children[index+1]:null;
  return row instanceof HTMLElement&&row.dataset.idx===String(index)?row:null;
}
function offsets(pane: HTMLElement, focus: number) {
  const map = new Map<number, {top:number;height:number}>();
  for (let i=Math.max(0,focus-12); i<=focus+12; i++) {
    const row=rowAt(pane,i);
    if (row) map.set(i,{top:row.offsetTop,height:row.offsetHeight});
  }
  return map;
}
function reduced(pref: MotionPref | string | undefined) {
  return pref==='off' || (pref!=='on' && matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/** Layout is committed immediately, as is aria-current. Only nearby painted
 * pairs move. No queued transitions: seek, a very short cue or resize cancels
 * the current effect and uses the exact new time selection. */
export function useLyricFollow(ref:RefObject<HTMLDivElement|null>, opts:{song:string;doc:SubtitleDoc|null;active:number;focus:number;seek:number;playing:boolean;speed:number;motion:string;layoutKey?:string;compact:boolean;coverHidden:boolean;ready:boolean}) {
  const {song,doc,active,focus,seek,playing,speed,motion,layoutKey,compact,coverHidden,ready}=opts;
  const previous=useRef<Frame|null>(null);
  const frame=useRef<number|null>(null);
  const animations=useRef<Animation[]>([]);
  const holdUntil=useRef(0);
  const lastFlow=useRef(-Infinity);
  const pointer=useRef<{id:number;y:number}|null>(null);
  const latest=useRef(opts);latest.current=opts;
  const stop=()=>{
    if(frame.current!==null)cancelAnimationFrame(frame.current);
    frame.current=null;
    animations.current.forEach(a=>a.cancel());animations.current=[];
  };
  const target=(pane:HTMLDivElement,row:HTMLElement,first:boolean,narrow:boolean)=>{
    const fraction=first&&narrow?.18:.5;
    const inset=Math.max(8,(pane.clientHeight-row.offsetHeight)*fraction);
    return Math.max(0,Math.min(pane.scrollHeight-pane.clientHeight,row.offsetTop-inset));
  };
  useLayoutEffect(()=>{
    const pane=ref.current;
    if(!pane||!ready)return;
    const manual=()=>{holdUntil.current=performance.now()+HOLD_MS;stop();};
    const down=(e:PointerEvent)=>{
      if(e.pointerType==='touch'||e.pointerType==='pen')pointer.current={id:e.pointerId,y:e.clientY};
      else if(e.target===pane)manual();
    };
    const move=(e:PointerEvent)=>{if(pointer.current?.id===e.pointerId&&Math.abs(e.clientY-pointer.current.y)>6)manual();};
    const up=(e:PointerEvent)=>{if(pointer.current?.id===e.pointerId)pointer.current=null;};
    const touch=()=>manual();
    const key=(e:KeyboardEvent)=>{if(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End'].includes(e.key))manual();};
    pane.addEventListener('wheel',manual,{passive:true});
    pane.addEventListener('pointerdown',down,{passive:true});
    pane.addEventListener('pointermove',move,{passive:true});
    pane.addEventListener('pointerup',up,{passive:true});
    pane.addEventListener('pointercancel',up,{passive:true});
    pane.addEventListener('touchmove',touch,{passive:true});
    pane.addEventListener('keydown',key);
    const mq=matchMedia('(prefers-reduced-motion: reduce)');
    const changed=()=>{if(reduced(latest.current.motion)){
      stop();const o=latest.current;const row=rowAt(pane,o.focus);
      if(row&&performance.now()>=holdUntil.current)pane.scrollTop=target(pane,row,o.focus===0,o.compact||o.coverHidden);
    }};
    mq.addEventListener('change',changed);
    let w=pane.clientWidth,h=pane.clientHeight;
    const ro=new ResizeObserver(()=>{
      if(w===pane.clientWidth&&h===pane.clientHeight)return;
      w=pane.clientWidth;h=pane.clientHeight;stop();
      const o=latest.current,row=rowAt(pane,o.focus);
      if(row&&performance.now()>=holdUntil.current)pane.scrollTop=target(pane,row,o.focus===0,o.compact||o.coverHidden);
      if(previous.current?.pane===pane)previous.current={...previous.current,width:w,height:h,offsets:offsets(pane,o.focus)};
    });ro.observe(pane);
    return()=>{
      stop();ro.disconnect();mq.removeEventListener('change',changed);
      pane.removeEventListener('wheel',manual);pane.removeEventListener('pointerdown',down);pane.removeEventListener('pointermove',move);
      pane.removeEventListener('pointerup',up);pane.removeEventListener('pointercancel',up);pane.removeEventListener('touchmove',touch);pane.removeEventListener('keydown',key);
      pointer.current=null;
    };
  },[song,ready,Boolean(doc?.lines.length)]);

  useLayoutEffect(()=>{
    const pane=ref.current;
    if(!pane||!doc||!ready){stop();previous.current=null;return;}
    const row=rowAt(pane,focus);
    if(!row){stop();previous.current=null;return;}
    const now=performance.now(), old=previous.current;
    const same=old?.pane===pane&&old.song===song&&old.doc===doc;
    const sought=old?.seek!==seek;
    const changed=old?.active!==active||old?.focus!==focus;
    const sizeChanged=old?.width!==pane.clientWidth||old?.height!==pane.clientHeight;
    const next:Frame={pane,song,doc,active,focus,seek,width:pane.clientWidth,height:pane.clientHeight,offsets:offsets(pane,focus)};
    previous.current=next;
    if(!same||sought)holdUntil.current=0;
    stop();
    if(now<holdUntil.current)return;
    const end=target(pane,row,focus===0,compact||coverHidden);
    const adjacent=!!same&&!!old&&focus>=old.focus&&focus-old.focus<=1;
    const cue=active>=0?doc.lines[active]:null;
    // Bound animation against the actual next cue (or explicit cue end) at
    // this playback rate. Subsecond sequences never accumulate animations.
    const following=active>=0?doc.lines[active+1]:undefined;
    const stopAt=cue?Math.min(boundedCueSource(doc.source)&&cue.end>cue.t?cue.end:Infinity,following?.t??Infinity):Infinity;
    const available=cue?(stopAt-cue.t)/Math.max(.25,speed):0;
    const flow=adjacent&&changed&&!sought&&!sizeChanged&&playing&&!reduced(motion)&&now-lastFlow.current>=FLOW_MS*.85&&available>=FLOW_MS+80;
    if(!flow||!old){pane.scrollTop=end;return;}
    lastFlow.current=now;
    const start=pane.scrollTop;
    // FLIP modest row reflow changes caused by the active typography. No font
    // size interpolation or layout-heavy padding animation, and only nearby rows.
    // Preserve the final wrapped row geometry even at the start of FLIP.
    // Adjacent boxes may not intersect when an incoming lyric is much taller
    // than its old inactive form. All offsets share one interpolation curve.
    let bottom=-Infinity;
    const moves:Array<{el:HTMLElement;dy:number}>=[];
    next.offsets.forEach(({top,height},i)=>{
      const before=old.offsets.get(i),el=rowAt(pane,i);
      if(!el)return;
      const visualTop=Math.max(before?.top??top,bottom);
      bottom=visualTop+height;
      moves.push({el,dy:visualTop-top});
    });
    if(moves.every(({dy})=>Math.abs(dy)<pane.clientHeight*.8))for(const {el,dy} of moves){
      if(Math.abs(dy)>1)animations.current.push(el.animate([
        {transform:`translateY(${dy}px)`},{transform:'translateY(0)'}
      ],{duration:FLOW_MS,easing:CURVE}));
    }
    const incoming=rowAt(pane,active)?.querySelector<HTMLElement>('.folio-pair');
    const outgoing=old.active!==active?rowAt(pane,old.active)?.querySelector<HTMLElement>('.folio-pair'):null;
    if(incoming&&old.active!==active)animations.current.push(incoming.animate([
      {opacity:.71,transform:'translateY(7px) scale(.92)'},{opacity:1,transform:'translateY(0) scale(1)'}
    ],{duration:FLOW_MS,easing:CURVE}));
    if(outgoing)animations.current.push(outgoing.animate([
      {opacity:.82,transform:outgoing.parentElement?.hasAttribute('data-dense')?'translateY(-2px) scale(1.02)':'translateY(-3px) scale(1.06)'},{opacity:1,transform:'translateY(0) scale(1)'}
    ],{duration:FLOW_MS,easing:CURVE}));
    const run=(time:number)=>{
      const t=Math.min(1,Math.max(0,(time-now)/FLOW_MS));
      pane.scrollTop=start+(end-start)*(1-Math.pow(1-t,3));
      if(t<1)frame.current=requestAnimationFrame(run);else{pane.scrollTop=end;frame.current=null;}
    };
    if(Math.abs(end-start)>1)frame.current=requestAnimationFrame(run);
  },[song,doc,active,focus,seek,ready,compact,coverHidden,motion,layoutKey]);
}
