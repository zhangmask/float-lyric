import { useLayoutEffect, useRef, type RefObject } from 'react';

export type TrackDirection = -1 | 0 | 1;
const DURATION=260;
const EASE='cubic-bezier(.22,.76,.24,1)';
const reduced=(motion:string)=>motion==='off'||(motion!=='on'&&matchMedia('(prefers-reduced-motion: reduce)').matches);

/** Animate only arriving content. The selected track, media source, real
 * cover and lyric data remain authoritative; no outgoing track is retained. */
export function useTrackArrival(ref:RefObject<HTMLElement|null>,song:string,direction:TrackDirection,ready:boolean,motion:string) {
  const previous=useRef<string|null>(null);
  const pending=useRef<{song:string;direction:TrackDirection}|null>(null);
  const running=useRef<Animation[]>([]);
  const stop=()=>{running.current.forEach(a=>a.cancel());running.current=[];};
  const draw=(node:Element|null,delta:number,alpha:number)=>{
    if(!node||!(node instanceof HTMLElement)||node.getClientRects().length===0)return;
    running.current.push(node.animate([
      {opacity:alpha,transform:`translateX(${delta}px)`},
      {opacity:1,transform:'translateX(0)'}
    ],{duration:DURATION,easing:EASE}));
  };
  useLayoutEffect(()=>{
    const root=ref.current;if(!root)return;
    const changed=previous.current!==null&&previous.current!==song;
    previous.current=song;
    if(changed){
      stop();pending.current={song,direction};
      if(!reduced(motion)){
        // Next arrives from the right, previous from the left; library
        // selection/first load has no implied direction. Static hit areas.
        draw(root.querySelector('.folio-sleeve'),direction*12,.76);
        draw(root.querySelector('.folio-record-type'),direction*9,.74);
        draw(root.querySelector('.compact-song'),direction*7,.76);
      }
    }
    if(reduced(motion)){stop();if(ready)pending.current=null;return;}
    if(ready&&pending.current?.song===song){
      const arrival=pending.current;pending.current=null;
      // When local subtitle read is slow, the honest loading/empty state
      // appears first. Animate only the first actual new lyric viewport.
      draw(root.querySelector('.folio-scroll'),arrival.direction*8,.76);
    }
  },[song,direction,ready,motion]);
  useLayoutEffect(()=>{
    const mq=matchMedia('(prefers-reduced-motion: reduce)');
    const change=()=>{if(reduced(motion))stop();};mq.addEventListener('change',change);
    return()=>{mq.removeEventListener('change',change);stop();};
  },[motion]);
}
