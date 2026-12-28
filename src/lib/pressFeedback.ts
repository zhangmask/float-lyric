/**
 * Visual-only press feedback for the desktop WebView. Native controls still
 * own activation, pointer capture, focus, scrolling and range values. No
 * synthetic clicks, delayed actions, vibration or preventDefault.
 */
const HIT = 'button:not(:disabled),summary,input[type="range"]:not(:disabled),.language-link:has(select:not(:disabled)),.ov-grip';

export function installPressFeedback(doc: Document = document): () => void {
  const win = doc.defaultView;
  if (!win) return () => {};
  type Press = { el: HTMLElement; since: number };
  const pointers = new Map<number, Press>();
  const keys = new Map<string, Press>();
  const tails = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
  const find = (target: EventTarget | null): HTMLElement | null =>
    target instanceof Element ? target.closest<HTMLElement>(HIT) : null;
  const keyTarget = (target: EventTarget | null): HTMLElement | null =>
    target instanceof Element ? target.closest<HTMLElement>('button:not(:disabled),summary') : null;
  const stillHeld = (el: HTMLElement) =>
    [...pointers.values(), ...keys.values()].some(p => p.el === el);
  const cancelTail = (el: HTMLElement) => {
    const tail = tails.get(el);
    if (tail !== undefined) clearTimeout(tail);
    tails.delete(el);
  };
  const begin = (el: HTMLElement) => {
    cancelTail(el);
    el.dataset.pressed = 'true';
    return { el, since: win.performance.now() };
  };
  const release = (press: Press | undefined, completed: boolean) => {
    if (!press || stillHeld(press.el)) return;
    const el = press.el;
    cancelTail(el);
    // A very fast tap can otherwise release before the first paint. Retain
    // just the visual state for a frame or two. Actual click is never delayed.
    const remain = completed && el.isConnected
      ? Math.max(0, 55 - (win.performance.now() - press.since)) : 0;
    const clear = () => {
      tails.delete(el);
      if (!stillHeld(el)) delete el.dataset.pressed;
    };
    if (remain) tails.set(el, setTimeout(clear, remain));
    else clear();
  };
  const input = (e: PointerEvent) => {
    const value = e.pointerType === 'touch' || e.pointerType === 'pen' ? 'touch' : 'mouse';
    if (doc.documentElement.dataset.pointer !== value) doc.documentElement.dataset.pointer = value;
  };
  const down = (e: PointerEvent) => {
    input(e);
    if (e.button !== 0 || !e.isPrimary) return;
    const target = find(e.target);
    if (!target) return;
    const prior = pointers.get(e.pointerId);
    if (prior) { pointers.delete(e.pointerId); release(prior, false); }
    pointers.set(e.pointerId, begin(target));
  };
  const up = (e: PointerEvent) => {
    const press = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    // Release outside/cancel must not appear as a successful tap.
    const hit = doc.elementFromPoint(e.clientX, e.clientY);
    release(press, !!press && !!hit && press.el.contains(hit));
  };
  const cancel = (e: PointerEvent) => {
    const press = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    release(press, false);
  };
  const keydown = (e: KeyboardEvent) => {
    if (e.repeat || (e.key !== ' ' && e.key !== 'Enter') || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = keyTarget(e.target);
    if (!el) return;
    const code = e.code || e.key;
    if (!keys.has(code)) keys.set(code, begin(el));
  };
  const keyup = (e: KeyboardEvent) => {
    const code = e.code || e.key;
    const press = keys.get(code);
    keys.delete(code);
    release(press, true);
  };
  const clearAll = () => {
    for (const p of [...pointers.values(), ...keys.values()]) delete p.el.dataset.pressed;
    pointers.clear();
    keys.clear();
    for (const [el,timer] of tails) {
      clearTimeout(timer);
      delete el.dataset.pressed;
    }
    tails.clear();
  };
  const visibility = () => { if (doc.hidden) clearAll(); };

  doc.addEventListener('pointerdown', down, true);
  doc.addEventListener('pointermove', input, { passive: true, capture: true });
  doc.addEventListener('pointerup', up, true);
  doc.addEventListener('pointercancel', cancel, true);
  doc.addEventListener('lostpointercapture', cancel, true);
  doc.addEventListener('keydown', keydown, true);
  doc.addEventListener('keyup', keyup, true);
  win.addEventListener('blur', clearAll);
  doc.addEventListener('visibilitychange', visibility);
  return () => {
    doc.removeEventListener('pointerdown', down, true);
    doc.removeEventListener('pointermove', input, true);
    doc.removeEventListener('pointerup', up, true);
    doc.removeEventListener('pointercancel', cancel, true);
    doc.removeEventListener('lostpointercapture', cancel, true);
    doc.removeEventListener('keydown', keydown, true);
    doc.removeEventListener('keyup', keyup, true);
    win.removeEventListener('blur', clearAll);
    doc.removeEventListener('visibilitychange', visibility);
    clearAll();
  };
}
