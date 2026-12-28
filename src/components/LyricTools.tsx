import { t } from "../lib/i18n";
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fmtOffset } from '../lib/format';
import { Icon } from './Icon';

interface Props {
  busy: boolean;
  pipelineBusy: boolean;
  offset: number;
  onOffset: (value: number) => void;
  onEdit: () => void;
  onExport: (format: 'lrc' | 'srt' | 'txt') => void;
  translateLabel: string | null;
  onTranslate: () => void;
  onRecognize: () => void;
  onDelete: () => void;
}

/** Track-level tools stay with the lyrics, not in global preferences or transport. */
export function LyricTools({busy,pipelineBusy,offset,onOffset,onEdit,onExport,translateLabel,onTranslate,onRecognize,onDelete}: Props) {
  const [view,setView] = useState<'actions'|'export'|'timing'|null>(null);
  const root = useRef<HTMLDivElement>(null);
  const origin = useRef<HTMLButtonElement>(null);
  const backTo = useRef<'export'|'timing'|null>(null);
  const close = (restore = true) => { setView(null); if (restore) origin.current?.focus(); };
  const action = (fn: () => void) => { close(); fn(); };
  useEffect(() => {
    if (!view) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) close(false); };
    document.addEventListener('pointerdown',outside);
    return () => document.removeEventListener('pointerdown',outside);
  },[view]);
  useEffect(() => { if (busy) setView(null); },[busy]);
  useLayoutEffect(() => {
    if (!view) return;
    const target = view==='actions' && backTo.current ? `[data-view="${backTo.current}"]` : 'button:not(:disabled)';
    root.current?.querySelector<HTMLButtonElement>(`.tools-sheet ${target}`)?.focus();
    backTo.current=null;
  },[view]);
  const back = () => {backTo.current=view === 'export' || view === 'timing' ? view : null; setView('actions');};
  return <div ref={root} className="lyric-tools" onBlur={e=>{if(e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setView(null);}}>
    <button ref={origin} className="folio-tool folio-tool-icon" type="button" aria-label={t("更多字幕操作")} title={t("歌词工具")} disabled={busy} aria-haspopup="menu" aria-expanded={!!view} onClick={()=>view?close():setView('actions')}><Icon name="more" size={18}/></button>
    {view && <div className="tools-sheet" role={view==='timing'?'dialog':'menu'} aria-label={view==='timing'?t("歌词校时"):view==='export'?t("导出字幕"):t("歌词工具")} onKeyDown={e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation(); if(view==='actions')close();else back();return;}
      if(e.key==='Tab'){close();return;}
      const buttons=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      const index=buttons.indexOf(document.activeElement as HTMLButtonElement);
      if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const n=e.key==='Home'?0:e.key==='End'?buttons.length-1:(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;buttons[n]?.focus();}
    }}>
    {view==='actions'?<>
      <button role="menuitem" onClick={()=>action(onEdit)}><Icon name="pencil"/>{t("编辑字幕")}</button>
      <button role="menuitem" data-view="timing" onClick={()=>setView('timing')}><Icon name="sliders"/>{t("歌词校时")}<Icon name="chevronRight" className="end"/></button>
      <button role="menuitem" data-view="export" onClick={()=>setView('export')}><Icon name="download"/>{t("导出字幕")}<Icon name="chevronRight" className="end"/></button>
      <hr/>
      {translateLabel && <button role="menuitem" disabled={pipelineBusy} onClick={()=>action(onTranslate)}><Icon name="globe"/>{translateLabel}</button>}
      <button role="menuitem" disabled={pipelineBusy} onClick={()=>action(onRecognize)}><Icon name="mic"/>{t("重新识别")}</button>
      <hr/><button role="menuitem" className="danger" onClick={()=>action(onDelete)}><Icon name="trash"/>{t("删除字幕")}</button>
    </>:<>
      <button role={view==='export'?'menuitem':undefined} aria-label={t("返回歌词工具")} className="tools-back" onClick={back}><Icon name="chevronLeft"/>{view==='export'?t("导出字幕"):t("歌词校时")}</button>
      {view==='export'?(['lrc','srt','txt'] as const).map((f,i)=><button key={f} role="menuitem" onClick={()=>action(()=>onExport(f))}>{t("导出") + " " + f.toUpperCase()}<small>{[t("同步歌词"),t("视频字幕"),t("纯文本")][i]}</small></button>):<>
        <p>{t("每次调整 0.2 秒，只影响这首歌。")}</p>
        <div className="folio-offset">
          <button aria-label={t("歌词提前 0.2 秒")} onClick={()=>onOffset(offset-200)}><Icon name="minus"/></button>
          <button aria-label={t("歌词偏移归零")} title={t("点击归零")} className="folio-offset-value" onClick={()=>onOffset(0)}>{fmtOffset(offset)}</button>
          <button aria-label={t("歌词延后 0.2 秒")} onClick={()=>onOffset(offset+200)}><Icon name="plus"/></button>
        </div>
      </>}
    </>}
    </div>}
  </div>;
}
