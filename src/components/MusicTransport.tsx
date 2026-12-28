import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {fmtTime} from '../lib/format';
import {Icon} from './Icon';

interface Props {
  currentMs:number; durationMs:number; playing:boolean; canSwitch:boolean;
  speed:number; volume:number; onSeek:(ms:number)=>void;
  onSkip:(ms:number)=>void; onPrev:()=>void; onNext:()=>void;
  onTogglePlay:()=>void; onCycleSpeed:()=>void; onVolume:(value:number)=>void;
}
export function MusicTransport(props:Props) {
  const {currentMs,durationMs,playing,canSwitch,speed,volume}=props;
  const pct=durationMs>0?Math.min(100,Math.max(0,currentMs/durationMs*100)):0;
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
  return <footer className="folio-deck" aria-label="播放控制">
    <div className="folio-deck-inner">
      <div className="folio-seek-row" aria-label="播放时间">
        <span className="folio-clock-now">{fmtTime(currentMs)}</span>
        <input className="folio-range" type="range" min={0} max={Math.max(1,durationMs)} step={100} value={Math.min(currentMs,Math.max(1,durationMs))}
         style={{'--p':`${pct}%`} as CSSProperties} onChange={e=>props.onSeek(Number(e.target.value))} title="播放进度" aria-label="播放进度"/>
        <span className="folio-clock-end">{fmtTime(durationMs)}</span>
      </div>
      <div className="folio-control-row">
        <div className="folio-transport" role="group" aria-label="运输控制">
          <button className="folio-step cue-skip" onClick={()=>props.onSkip(-10000)} title="后退 10 秒（←）" aria-label="后退 10 秒"><Icon name="back10"/></button>
          <button className="folio-step track-skip" onClick={props.onPrev} disabled={!canSwitch} title="上一首" aria-label="上一首"><Icon name="skipBack"/></button>
          <button className="folio-play" onClick={props.onTogglePlay} title={playing?'暂停（空格）':'播放（空格）'} aria-label={playing?'暂停':'播放'}><span className="play-ico" key={playing?'pause':'play'}><Icon name={playing?'pause':'play'}/></span></button>
          <button className="folio-step track-skip" onClick={props.onNext} disabled={!canSwitch} title="下一首" aria-label="下一首"><Icon name="skipFwd"/></button>
          <button className="folio-step cue-skip" onClick={()=>props.onSkip(10000)} title="前进 10 秒（→）" aria-label="前进 10 秒"><Icon name="fwd10"/></button>
        </div>
        <div className="folio-aux">
          <button className="folio-speed" aria-label={`切换播放速度，当前 ${speedText}`} onClick={props.onCycleSpeed} title="播放速度（0.75× / 1× / 1.25× / 1.5×）">{speedText}</button>
          <div className="folio-volume" ref={volumeControl} onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget as Node))setVolumeOpen(false);}} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setVolumeOpen(false);volumeButton.current?.focus();}}}>
            <button ref={volumeButton} className="folio-volume-button" onClick={()=>setVolumeOpen(v=>!v)} aria-label="音量" title={`音量 ${Math.round(volume*100)}%`} aria-expanded={volumeOpen}><Icon name={volume===0?'volumeOff':'volume'}/></button>
            {volumeOpen&&<div className="volume-popover" role="dialog" aria-label="音量">
              <input type="range" min={0} max={1} step={.01} value={volume} style={{'--p':`${volume*100}%`} as CSSProperties} onChange={e=>props.onVolume(Number(e.target.value))} aria-label="调整音量" title={`${Math.round(volume*100)}%`}/>
              <output>{Math.round(volume*100)}%</output>
            </div>}
          </div>
        </div>
      </div>
    </div>
  </footer>;
}
