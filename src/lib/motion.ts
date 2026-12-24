export type MotionPref = 'system' | 'on' | 'off';

/**
 * Apply the motion preference to <html>.
 *
 * The stylesheet only collapses animations/transitions when the OS asks for
 * reduced motion *and* the user has not forced motion on (`data-motion="on"`),
 * or when the user explicitly turned motion off (`data-motion="off"`).
 */
export function applyMotion(pref: string | undefined | null): void {
  const el = document.documentElement;
  if (pref === 'on' || pref === 'off') el.setAttribute('data-motion', pref);
  else el.removeAttribute('data-motion');
}
