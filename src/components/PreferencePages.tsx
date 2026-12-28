import { t } from "../lib/i18n";
import { useState, type CSSProperties, type ReactNode } from 'react';
import type { Settings } from '../lib/types';
import { Icon } from './Icon';

type Update = (patch: Partial<Settings>) => void;
type Choice<T extends string | number> = readonly [T,string];

export function PrefGroup({ label, children }: { label?:string; children:ReactNode }) {
  return <section className="settings-section hub-section">
    {label&&<h4 className="pref-group-label">{label}</h4>}
    {children}
  </section>;
}

export function PrefSwitch({ label, value, onChange, title }: {
  label:string;value:boolean;onChange:(value:boolean)=>void;title?:string;
}) {
  return <div className="row hub-row">
    <span className="row-label">{label}</span>
    <button role="switch" aria-label={label} aria-checked={value} className={`switch ${value?'on':''}`}
      title={title} onClick={()=>onChange(!value)}/>
  </div>;
}

export function PrefChoices<T extends string | number>({label,value,options,onChange}:{
  label:string;value:T;options:readonly Choice<T>[];onChange:(value:T)=>void;
}) {
  return <div className="row hub-row"><span className="row-label">{label}</span>
    <div className="seg" role="group" aria-label={label} dir={typeof options[0]?.[0]==='number'?'ltr':undefined}>
      {options.map(([id,text])=><button key={id} type="button" className={value===id?'active':''}
        aria-pressed={value===id} onClick={()=>onChange(id)}>{text}</button>)}
    </div>
  </div>;
}

export function PrefRange({label,value,min,max,step=1,onChange,suffix=''}:{
  label:string;value:number;min:number;max:number;step?:number;onChange:(value:number)=>void;suffix?:string;
}) {
  return <div className="row hub-row"><span className="row-label">{label}</span>
    <div className="range-ctl">
      <input type="range" className="progress setting-range" aria-label={label} min={min} max={max} step={step}
        value={value} style={{'--p':`${(value-min)/(max-min)*100}%`} as CSSProperties}
        onChange={e=>onChange(Number(e.target.value))}/>
      <span className="pct">{value}{suffix}</span>
    </div>
  </div>;
}

export function PlaybackPreferences({settings,onChange}:{settings:Settings;onChange:Update}) {
  return <>
    <PrefGroup label={t("播放行为")}>
      <PrefSwitch label={t("恢复上次播放位置")} value={settings.resumePlayback??true}
        title={t("启动时恢复上次曲目和时间，保持暂停")} onChange={resumePlayback=>onChange({resumePlayback})}/>
      <PrefChoices label={t("歌曲结束后")} value={settings.endAction??'next'} options={ [['next',t("下一首")],['stop',t("停止")]] as const}
        onChange={endAction=>onChange({endAction})}/>
    </PrefGroup>
    <PrefGroup label={t("播放控制")}>
      <PrefRange label={t("音量")} value={Math.round((settings.playbackVolume??1)*100)} min={0} max={100} suffix="%" onChange={v=>onChange({playbackVolume:v/100})}/>
      <PrefChoices label={t("播放速度")} value={settings.playbackRate??1}
        options={[[.75,'0.75×'],[1,'1×'],[1.25,'1.25×'],[1.5,'1.5×']] as const}
        onChange={playbackRate=>onChange({playbackRate})}/>
    </PrefGroup>
    <PrefGroup label={t("快捷键")}>
      <div className="row hub-row"><span className="row-label">{t("播放 / 暂停")}</span><kbd>{t("空格")}</kbd></div>
      <div className="row hub-row"><span className="row-label">{t("后退 10 秒")}</span><kbd>←</kbd></div>
      <div className="row hub-row"><span className="row-label">{t("前进 10 秒")}</span><kbd>→</kbd></div>
    </PrefGroup>
  </>;
}

function LyricPreview({settings}:{settings:Settings}) {
  const show=settings.lyricShow??'bilingual';
  const size=settings.lyricFontSize??'m';
  const alignment=settings.lyricAlignment??'start';
  return <div className="hub-lyrics-preview" data-size={size} data-align={alignment} aria-label={t("歌词显示预览")}>
    {show!=='translation'&&<div className="hub-preview-original" dir="auto">Das Fenster ist offen.</div>}
    {show!=='original'&&<div className="hub-preview-translation" dir="auto">النافذة مفتوحة.</div>}
  </div>;
}

export function LyricDisplayPreferences({settings,onChange}:{settings:Settings;onChange:Update}) {
  return <PrefGroup label={t("阅读")}>
    <LyricPreview settings={settings}/>
    <PrefChoices label={t("显示内容")} value={settings.lyricShow??'bilingual'}
      options={ [['bilingual',t("双语")],['original',t("原文")],['translation',t("译文")]] as const }
      onChange={lyricShow=>onChange({lyricShow})}/>
    <PrefChoices label={t("字号")} value={settings.lyricFontSize??'m'}
      options={ [['s',t("小")],['m',t("中")],['l',t("大")],['xl',t("特大")]] as const }
      onChange={lyricFontSize=>onChange({lyricFontSize})}/>
    <PrefChoices label={t("对齐")} value={settings.lyricAlignment??'start'}
      options={ [['start',t("随版面")],['center',t("居中")]] as const }
      onChange={lyricAlignment=>onChange({lyricAlignment})}/>
  </PrefGroup>;
}

export function MotionPreview({motion}:{motion:string}) {
  const [index,setIndex]=useState(0);
  const examples=[['Das Fenster ist offen.',t("窗户开着。")],['Die Lampe leuchtet.',t("灯亮着。")]];
  return <div className="hub-motion-preview">
    <div className="hub-motion-text" key={index} data-motion-choice={motion}>
      <span>{examples[index][0]}</span><small>{examples[index][1]}</small>
    </div>
    <button className="hub-icon-action" type="button" aria-label={t("预览动效")} title={t("预览歌词切换动效")} onClick={()=>setIndex(i=>1-i)}>
      <Icon name="play" size={18}/>
    </button>
  </div>;
}
