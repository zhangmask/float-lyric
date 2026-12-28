import { t } from "../lib/i18n";
import {useEffect,useRef,useState,type CSSProperties,type PointerEvent as ReactPointerEvent,type ChangeEvent} from 'react';
import {fmtTime} from '../lib/format';
import {Icon} from './Icon';

interface Props {
  trackId:string; currentMs:number; durationMs:number; playing:boolean; canSwitch:boolean;
  speed:number; volume:number; onSeek:(ms:number)=>void;
  onSkip:(ms:number)=>void; onPrev:()=>void; onNext:()=>void;
  onTogglePlay:()=>void; onCycleSpeed:()=>void; onVolume:(value:number)=>void;
}
export function MusicTransport(props:Props) {
  const {trackId,currentMs,durationMs,playing,canSwitch,speed,volume}=props;
  const [scrub,setScrub]=useState<{trackId:string;value:number}|null>(null);
  const drag=useRef<{pointerId:number;trackId:string}|null>(null);
  const clearScrub=()=>{drag.current=null;setScrub(null);};
  useEffect(()=>{
    const release=(e:PointerEvent)=>{if(drag.current?.pointerId===e.pointerId)clearScrub();};
    const blur=()=>clearScrub();
    // Native range keeps handling its drag. Observe global release/cancel
    // only; no manual capture and no deferred seek on pointerup.
    document.addEventListener('pointerup',release,true);
    document.addEventListener('pointercancel',release,true);
    document.addEventListener('lostpointercapture',release,true);
    window.addEventListener('blur',blur);
    return()=>{
      document.removeEventListener('pointerup',release,true);
      document.removeEventListener('pointercancel',release,true);
      document.removeEventListener('lostpointercapture',release,true);
      window.removeEventListener('blur',blur);
    };
  },[]);
  useEffect(()=>{clearScrub();},[trackId]);
  const onScrubStart=(e:ReactPointerEvent<HTMLInputElement>)=>{
    if(e.button!==0||!e.isPrimary||durationMs<=0)return;
    drag.current={pointerId:e.pointerId,trackId};
    setScrub({trackId,value:Number(e.currentTarget.value)});
  };
  const onScrubChange=(e:ChangeEvent<HTMLInputElement>)=>{
    const value=Number(e.currentTarget.value);
    if(drag.current?.trackId===trackId)setScrub({trackId,value});
    props.onSeek(value); // original synchronous audio seek and lyric clock path
  };
  const scrubbing=scrub?.trackId===trackId;
  const displayMs=Math.min(Math.max(0,scrubbing?scrub.value:currentMs),Math.max(1,durationMs));
  const pct=durationMs>0?Math.min(100,Math.max(0,displayMs/durationMs*100)):0;
  const speedText=`${speed}×`;
  const [volumeOpen,setVolumeOpen]=useState(false);
  const volumeControl=useRef<HTMLDivElement>(null);
  const volumeButton=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!volumeOpen)return;
    volumeControl.current?.querySelector('input')?.focus();
    const outside=(e:PointerEvent)=>{if(!volumeControl.current?.contains(e.target as Node))setVolumeOpen(false);};
    document.addEventListener('pointerdown',outside);
    return()=>document.removeEventListener('pointerdown',outside);
  },[volumeOpen]);
  return <footer className="folio-deck" aria-label={t("播放控制")}>
    <div className="folio-deck-inner">
      <div className="folio-seek-row" aria-label={t("播放时间")}>
        <span className="folio-clock-now">{fmtTime(displayMs)}</span>
        <input className="folio-range" type="range" min={0} max={Math.max(1,durationMs)} step={100} value={displayMs} data-scrubbing={scrubbing||undefined}
         style={{'--p':`${pct}%`} as CSSProperties} onPointerDown={onScrubStart} onChange={onScrubChange} title={t("播放进度")} aria-label={t("播放进度")}/>
        <span className="folio-clock-end">{fmtTime(durationMs)}</span>
      </div>
      <div className="folio-control-row">
        <div className="folio-transport" role="group" aria-label={t("运输控制")}>
          <button className="folio-step cue-skip" onClick={()=>props.onSkip(-10000)} title={t("后退 10 秒（←）")} aria-label={t("后退 10 秒")}><Icon name="back10"/></button>
          <button className="folio-step track-skip" onClick={props.onPrev} disabled={!canSwitch} title={t("上一首")} aria-label={t("上一首")}><Icon name="skipBack"/></button>
          <button className="folio-play" onClick={props.onTogglePlay} title={playing?t("暂停（空格）"):t("播放（空格）")} aria-label={playing?t("暂停"):t("播放")}><span className="play-ico" key={playing?'pause':'play'}><Icon name={playing?'pause':'play'}/></span></button>
          <button className="folio-step track-skip" onClick={props.onNext} disabled={!canSwitch} title={t("下一首")} aria-label={t("下一首")}><Icon name="skipFwd"/></button>
          <button className="folio-step cue-skip" onClick={()=>props.onSkip(10000)} title={t("前进 10 秒（→）")} aria-label={t("前进 10 秒")}><Icon name="fwd10"/></button>
        </div>
        <div className="folio-aux">
          <button className="folio-speed" aria-label={t("切换播放速度，当前 {0}", speedText)} onClick={props.onCycleSpeed} title={t("播放速度（0.75× / 1× / 1.25× / 1.5×）")}>{speedText}</button>
          <div className="folio-volume" ref={volumeControl} onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget as Node))setVolumeOpen(false);}} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setVolumeOpen(false);volumeButton.current?.focus();}}}>
            <button ref={volumeButton} className="folio-volume-button" onClick={()=>setVolumeOpen(v=>!v)} aria-label={t("音量")} title={t("音量 {0}%", Math.round(volume*100))} aria-expanded={volumeOpen}><Icon name={volume===0?'volumeOff':'volume'}/></button>
            {volumeOpen&&<div className="volume-popover" role="dialog" aria-label={t("音量")}>
              <input type="range" min={0} max={1} step={.01} value={volume} style={{'--p':`${volume*100}%`} as CSSProperties} onChange={e=>props.onVolume(Number(e.target.value))} aria-label={t("调整音量")} title={`${Math.round(volume*100)}%`}/>
              <output>{Math.round(volume*100)}%</output>
            </div>}
          </div>
        </div>
      </div>
    </div>
  </footer>;
}
