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
  overlaySetLocked,
  overlayUpdate,
} from '../lib/api';
import { Icon, type IconName } from './Icon';
import { applyMotion } from '../lib/motion';

const SIZES = ['s', 'm', 'l', 'xl'];
const SHOWS = ['bilingual', 'original', 'translation'];
const BACKGROUNDS = ['card', 'glass', 'text'];
const SHOW_LABEL: Record<string, string> = { bilingual: '双语', original: '原文', translation: '译文' };
const BG_LABEL: Record<string, string> = { card: '卡片', glass: '半透明', text: '仅文字' };
const BG_ICON: Record<string, IconName> = { card: 'card', glass: 'glass', text: 'textOnly' };

const EMPTY_LINE: LinePayload = { text: '', translation: '', hasLine: false, playing: false, index: -1 };
// Only used for the browser preview (?overlay=1), never in the real app window.
const MOCK_LINE: LinePayload = {
  text: 'A paper boat drifts through the rain',
  translation: '一只纸船漂过雨里',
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
  const rootRef = useRef<HTMLDivElement | null>(null);
  const moveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    document.documentElement.classList.add('overlay-window');
    return () => {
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
      const u1 = await onEvent<OverlaySettings>('overlay:settings', (s) =>
        setOv((prev) => ({ ...DEFAULT_OVERLAY, ...prev, ...s })),
      );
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

      const u4 = await onEvent<string>('motion:changed', (pref) => applyMotion(pref));
      if (disposed) {
        u4();
        return;
      }
      unsubs.push(u4);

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
      unsubs.forEach((u) => u());
      if (moveTimer.current) clearTimeout(moveTimer.current);
    };
  }, []);

  const update = async (patch: Partial<OverlaySettings>) => {
    const next = { ...ovRef.current, ...patch };
    ovRef.current = next;
    setOv(next);
    try {
      const saved = await overlayUpdate(next);
      setOv((p) => ({ ...DEFAULT_OVERLAY, ...p, ...saved }));
    } catch {
      /* ignore */
    }
  };

  const cycleSize = () => {
    const cur = ovRef.current.fontSize;
    const i = SIZES.indexOf(cur);
    void update({ fontSize: SIZES[(i + 1) % SIZES.length] });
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
    if (next === 'glass' && cur.opacity > 0.72) patch.opacity = 0.58;
    if (next === 'card' && cur.opacity < 0.7) patch.opacity = 0.94;
    void update(patch);
  };
  const lock = async () => {
    try {
      const s = await overlaySetLocked(true);
      setOv((p) => ({ ...p, ...s }));
    } catch {
      /* ignore */
    }
  };
  const close = () => {
    overlayHide()
      .then(() => broadcast('overlay:hidden'))
      .catch(() => {});
  };

  const bg = BACKGROUNDS.includes(ov.background) ? ov.background : 'card';
  const showOrig = ov.show !== 'translation';
  const showTr = ov.show !== 'original';
  const hasText = !!line.text.trim();
  const hasTr = !!line.translation.trim();
  const progressPct = Math.round(Math.max(0, Math.min(1, line.progress ?? 0)) * 100);

  return (
    <div className="overlay-root" ref={rootRef}>
      <div
        className={`overlay-card size-${ov.fontSize} bg-${bg}`}
        style={{ '--ov-alpha': ov.opacity } as CSSProperties}
        data-tauri-drag-region
      >
        <div className="ov-body" key={line.index} data-tauri-drag-region>
          {line.hasLine ? (
            <>
              {showOrig && hasText && (
                <div className="ov-orig" data-tauri-drag-region>
                  {line.text}
                </div>
              )}
              {showTr && hasTr && (
                <div className="ov-tr" data-tauri-drag-region>
                  {line.translation}
                </div>
              )}
              {showTr && !hasTr && !showOrig && (
                <div className="ov-empty" data-tauri-drag-region>
                  ♪
                </div>
              )}
            </>
          ) : line.playing ? (
            <div className="ov-empty" data-tauri-drag-region>
              ♪
            </div>
          ) : (
            <div className="ov-empty" data-tauri-drag-region>
              播放歌曲后，这里会显示歌词
            </div>
          )}
        </div>

        {line.hasLine && (
          <div className="ov-progress" aria-hidden="true">
            <i style={{ width: `${progressPct}%` }} />
          </div>
        )}

        {!ov.locked && (
          <div className="ov-controls">
            <button
              onClick={cycleBackground}
              title={`背景：${BG_LABEL[bg]}（点击切换 卡片 / 半透明 / 仅文字）`}
              aria-label="切换悬浮窗背景"
            >
              <Icon name={BG_ICON[bg]} size={13} />
            </button>
            <button
              onClick={cycleShow}
              title={`显示内容：${SHOW_LABEL[ov.show] ?? '双语'}（点击切换 双语 / 原文 / 译文）`}
              aria-label="切换显示内容"
            >
              <Icon
                name={ov.show === 'original' ? 'a' : ov.show === 'translation' ? 'globe' : 'both'}
                size={13}
              />
            </button>
            <button
              className="ov-aa"
              onClick={cycleSize}
              title={`字号：${ov.fontSize.toUpperCase()}（点击切换 S / M / L / XL）`}
              aria-label="切换字号"
            >
              Aa
            </button>
            <button
              onClick={lock}
              title="锁定（鼠标穿透，不挡其他应用；可在主窗口解锁）"
              aria-label="锁定悬浮窗"
            >
              <Icon name="lock" size={13} />
            </button>
            <button onClick={close} title="关闭悬浮字幕" aria-label="关闭悬浮字幕">
              <Icon name="x" size={13} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}