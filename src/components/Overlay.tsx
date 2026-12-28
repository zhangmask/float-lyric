import { t, nativeMessage } from "../lib/i18n";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { LinePayload, OverlaySettings } from '../lib/types';
import { DEFAULT_OVERLAY } from '../lib/types';
import {
  broadcast,
  getSettings,
  inTauri,
  listenWindowMoved,
  onEvent,
  overlayFitHeight,
  overlayHide,
  overlaySavePosition,
  overlayUpdate,
} from '../lib/api';
import { Icon, type IconName } from './Icon';
import { applyMotion } from '../lib/motion';

const SIZES = ['s', 'm', 'l', 'xl'];
const WIDTHS = [380,560,760];
const SHOWS = ['bilingual', 'original', 'translation'];
const BACKGROUNDS = ['card', 'glass', 'text'];
const SHOW_LABEL: Record<string, string> = { bilingual: '双语', original: '原文', translation: '译文' };
const BG_LABEL: Record<string, string> = { card: '卡片', glass: '半透明', text: '仅文字' };
const BG_ICON: Record<string, IconName> = { card: 'card', glass: 'glass', text: 'textOnly' };

const EMPTY_LINE: LinePayload = { text: '', translation: '', hasLine: false, playing: false, index: -1 };
// Only used for the browser preview (?overlay=1), never in the real app window.
const MOCK_LINE: LinePayload = {
  text: 'Das Fenster ist offen.',
  translation: 'النافذة مفتوحة.',
  hasLine: true,
  playing: true,
  index: 1,
  progress: 0.42,
};

export function Overlay() {
  const [ov, setOv] = useState<OverlaySettings>({ ...DEFAULT_OVERLAY });
  const [line, setLine] = useState<LinePayload>(() =>
    inTauri() ? { ...EMPTY_LINE } : { ...MOCK_LINE },
  );
  const ovRef = useRef(ov);
  ovRef.current = ov;
  const [error, setError] = useState('');
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const pending=useRef(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const showMotion=useRef<Animation|null>(null);
  const moveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    document.documentElement.classList.add('overlay-window');
    const mq=matchMedia('(prefers-reduced-motion: reduce)');
    const change=()=>{if(mq.matches&&document.documentElement.dataset.motion!=='on')showMotion.current?.cancel();};
    mq.addEventListener('change',change);
    return () => {
      mq.removeEventListener('change',change);
      document.documentElement.classList.remove('overlay-window');
    };
  }, []);

  // Keep the overlay window exactly as tall as the rendered card.
  const fitHeight = useCallback(() => {
    const el = rootRef.current;
    if (!el || !inTauri()) return;
    const h = Math.ceil(el.getBoundingClientRect().height);
    const cur = window.innerHeight;
    if (h <= 0 || Math.abs(cur - h) <= 1) return;
    overlayFitHeight(h, cur).catch(() => {});
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (fitTimer.current) clearTimeout(fitTimer.current);
      fitTimer.current = setTimeout(fitHeight, 40);
    });
    ro.observe(el);
    fitHeight();
    const t = setTimeout(fitHeight, 180);
    return () => {
      ro.disconnect();
      if (fitTimer.current) clearTimeout(fitTimer.current);
      clearTimeout(t);
    };
  }, [fitHeight]);

  useEffect(() => {
    const unsubs: Array<() => void> = [];
    let disposed = false;
    (async () => {
      const u1 = await onEvent<OverlaySettings>('overlay:settings', (s) => {
        if(pending.current>0) return;
        setOv((prev) => ({ ...DEFAULT_OVERLAY, ...prev, ...s }));
      });
      if (disposed) {
        u1();
        return;
      }
      unsubs.push(u1);

      const u2 = await onEvent<LinePayload>('subtitle:line', (p) => setLine(p));
      if (disposed) {
        u2();
        return;
      }
      unsubs.push(u2);

      const u4 = await onEvent<string>('motion:changed', (pref) => { applyMotion(pref);showMotion.current?.cancel(); });
      if (disposed) {
        u4();
        return;
      }
      unsubs.push(u4);

      // The actual native window has already been shown. Only fade current
      // painted content, not the HWND or its measured height; hide is immediate.
      const u5=await onEvent<void>('overlay:shown',()=>{
        showMotion.current?.cancel();
        const motion=document.documentElement.dataset.motion;
        if(motion==='off'||(motion!=='on'&&matchMedia('(prefers-reduced-motion: reduce)').matches))return;
        const card=rootRef.current?.querySelector<HTMLElement>('.overlay-card');
        if(card)showMotion.current=card.animate([{opacity:.76},{opacity:1}],{duration:180,easing:'ease-out'});
      });
      if(disposed){u5();return;}unsubs.push(u5);
      const u6=await onEvent<void>('overlay:hidden',()=>showMotion.current?.cancel());
      if(disposed){u6();return;}unsubs.push(u6);

      try {
        const s = await getSettings();
        if (!disposed) {
          setOv({ ...DEFAULT_OVERLAY, ...s.overlay });
          applyMotion(s.motion);
        }
      } catch {
        /* ignore */
      }

      const u3 = await listenWindowMoved((x, y) => {
        if (moveTimer.current) clearTimeout(moveTimer.current);
        moveTimer.current = setTimeout(() => {
          overlaySavePosition(x, y).catch(() => {});
        }, 400);
      });
      if (disposed) {
        u3();
        return;
      }
      unsubs.push(u3);

      // Ask the main window to push the current lyric line
      await broadcast('overlay:ready');
    })();
    return () => {
      disposed = true;
      showMotion.current?.cancel();
      unsubs.forEach((u) => u());
      if (moveTimer.current) clearTimeout(moveTimer.current);
    };
  }, []);

  const update = async (patch: Partial<OverlaySettings>) => {
    const next = { ...ovRef.current, ...patch };
    ovRef.current = next;
    setOv(next);
    setError('');
    pending.current++;
    const write = writes.current.catch(()=>undefined).then(()=>overlayUpdate(patch));
    writes.current = write;
    try {
      const saved = await write;
      // A quick sequence of clicks must not roll back newer optimistic controls.
      if (writes.current===write) setOv((p)=>({...DEFAULT_OVERLAY,...p,...saved}));
    } catch(e) {
      setError(nativeMessage(e));
      if(writes.current===write) {
        try { const s=await getSettings(); setOv({...DEFAULT_OVERLAY,...s.overlay}); } catch { /* preserve current view */ }
      }
    } finally {pending.current--;}
  };

  const cycleSize = () => {
    const cur = ovRef.current.fontSize;
    const i = SIZES.indexOf(cur);
    void update({ fontSize: SIZES[(i + 1) % SIZES.length] });
  };
  const cycleWidth = () => {
    const next=WIDTHS.find(w=>w>ovRef.current.width+10)??WIDTHS[0];
    void update({width:next});
  };
  const cycleShow = () => {
    const cur = ovRef.current.show;
    const i = SHOWS.indexOf(cur);
    void update({ show: SHOWS[(i + 1) % SHOWS.length] });
  };
  const cycleBackground = () => {
    const cur = ovRef.current;
    const bg = BACKGROUNDS.includes(cur.background) ? cur.background : 'card';
    const next = BACKGROUNDS[(BACKGROUNDS.indexOf(bg) + 1) % BACKGROUNDS.length];
    const patch: Partial<OverlaySettings> = { background: next };
    // Sensible defaults when entering a background mode
    if (next === 'glass' && cur.opacity > 0.72) patch.opacity = 0.66;
    if (next === 'card' && cur.opacity < 0.7) patch.opacity = 0.94;
    void update(patch);
  };
  const lock = () => {void update({locked:true});};
  const close = () => {
    overlayHide().catch(e=>setError(nativeMessage(e)));
  };

  const bg = BACKGROUNDS.includes(ov.background) ? ov.background : 'card';
  return (
    <div className="overlay-root" ref={rootRef} data-width={ov.width} data-locked={ov.locked} data-align={ov.alignment}
      onKeyDown={e=>{if(e.key==='Escape'&&!ov.locked){e.preventDefault();close();}}}>
      <div className="ov-rail" aria-hidden={ov.locked}>
        {!ov.locked&&<div className="ov-controls" role="group" aria-label={t("悬浮字幕控制")}>
          <div className="ov-grip" data-tauri-drag-region title={t("拖动悬浮字幕")}><Icon name="grip" size={15}/></div>
          <button onClick={cycleBackground} title={t("背景：{0}", t(BG_LABEL[bg]))} aria-label={t("切换悬浮窗背景")}><Icon name={BG_ICON[bg]} size={16}/></button>
          <button onClick={cycleShow} title={t("显示：{0}", t(SHOW_LABEL[ov.show] ?? "双语"))} aria-label={t("切换显示内容")}><Icon name={ov.show==='original'?'a':ov.show==='translation'?'globe':'both'} size={16}/></button>
          <button className="ov-aa" onClick={cycleSize} title={t("字号：{0}", ov.fontSize.toUpperCase())} aria-label={t("切换字号")}>Aa</button>
          <button onClick={cycleWidth} title={t("宽度：{0}px", ov.width)} aria-label={t("切换悬浮窗宽度")}><Icon name="width" size={17}/></button>
          <span className="ov-separator" aria-hidden="true"/>
          <button onClick={lock} title={t("锁定并鼠标穿透，可在主窗口解锁")} aria-label={t("锁定悬浮窗")}><Icon name="lock" size={16}/></button>
          <button onClick={close} title={t("关闭悬浮字幕")} aria-label={t("关闭悬浮字幕")}><Icon name="x" size={16}/></button>
        </div>}
      </div>
      <OverlayLyricSurface settings={ov} line={line} draggable={!ov.locked}/>
      {error&&<div className="ov-error" role="alert">{error}</div>}
    </div>
  );
}

const SAMPLE_LINE: LinePayload={text:'Das Fenster ist offen.',translation:t("窗户开着。"),playing:true,hasLine:true,index:0};

/** Single actual lyric surface shared by detached window and settings swatch. */
function OverlayLyricSurface({settings:ov,line,draggable=false}:{settings:OverlaySettings;line:LinePayload;draggable?:boolean}) {
    const bg=BACKGROUNDS.includes(ov.background)?ov.background:'card';
    const original=line.hasLine&&ov.show!=='translation'&&!!line.text.trim();
    const translated=line.hasLine&&ov.show!=='original'&&!!line.translation.trim();
    const dense=Math.max(line.text.length,line.translation.length)>150;
    const empty=!original&&!translated;
    const drag=draggable?{'data-tauri-drag-region':true}:{};
    return <div className={`overlay-card size-${ov.fontSize} bg-${bg}`} data-empty={empty} data-dense={dense} data-align={ov.alignment} data-low-opacity={ov.opacity<.7}
        style={{'--ov-alpha':Math.min(1,Math.max(.3,ov.opacity))} as CSSProperties} {...drag}>
      <div key={JSON.stringify([line.index,line.text,line.translation,line.hasLine])} className="ov-body" data-line={!empty} aria-label={t("当前歌词")} {...drag}>
        {original&&<div className="ov-orig" dir="auto" {...drag}>{line.text}</div>}
        {translated&&<div className="ov-tr" dir="auto" {...drag}>{line.translation}</div>}
        {empty&&<div className="ov-empty" title={line.hasLine?t("暂无译文"):t("暂无当前歌词")} aria-label={line.hasLine?t("暂无译文"):t("暂无当前歌词")} {...drag}>♪</div>}
      </div>
    </div>;
}

export function OverlayPreview({settings}:{settings:OverlaySettings}) {
    const pct=Math.max(46,Math.min(95,settings.width/9));
    return <div className="overlay-preview" aria-label={t("悬浮窗外观示例")}>
      <div className="overlay-preview-width" style={{width:`${pct}%`}}>
        <OverlayLyricSurface settings={settings} line={SAMPLE_LINE}/>
      </div>
    </div>;
}
