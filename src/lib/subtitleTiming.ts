import type { Line, SubtitleDoc } from './types';
import { fmtLrcStamp, parseStamp } from './format';

/** Only sources with genuinely explicit end times use bounded playback. */
export const boundedCueSource = (source: string | undefined) => source === 'import:srt' || source === 'asr:audioshake';

/** Keep the original timing attached to a row across insertions and deletions. */
export interface EditableCue {
  t: string;
  text: string;
  translation: string;
  original?: { t: number; end: number };
}

function editorStamp(ms: number): string {
  const value = Math.max(0, Math.round(ms));
  const seconds = Math.floor(value / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = seconds >= 60000
    ? pad(Math.floor(seconds / 3600)) + ':' + pad(Math.floor(seconds / 60) % 60) + ':' + pad(seconds % 60) + '.' + pad(Math.floor(value / 10) % 100)
    : fmtLrcStamp(value);
  // LRC export usually has centiseconds, but SRT can carry full milliseconds.
  return value % 10 ? stamp + value % 10 : stamp;
}

export function editorRows(lines: Line[]): EditableCue[] {
  return lines.map(l => ({
    t: editorStamp(l.t), text: l.text, translation: l.translation,
    original: { t: l.t, end: l.end },
  }));
}

function movedEnd(row: EditableCue, t: number): number {
  const old = row.original;
  if (!old || !Number.isSafeInteger(old.t) || !Number.isSafeInteger(old.end) || old.end <= old.t) return 0;
  const end = t + (old.end - old.t);
  return Number.isSafeInteger(end) && end > t ? end : 0;
}

/** Mirrors native finalize_lines' end-time rule; native remains authoritative.
 * Inputs are already sorted and contain only nonempty rows. */
function cueEnd(lines: readonly Line[], i: number): number {
  const { t, end } = lines[i];
  const next = lines[i + 1]?.t;
  const hasNext = next !== undefined && next > t;
  const candidate = Number.isSafeInteger(end) && end > t ? end : hasNext ? next : t + 4000;
  return hasNext ? Math.min(candidate, next) : candidate;
}

export function appendEditorRow(rows: EditableCue[], source: string): EditableCue[] {
  // Preserve the existing add-row default for all start-only sources.
  const last = rows.length ? (parseStamp(rows[rows.length - 1].t) ?? 0) : 0;
  let next = last + 4000;
  if (boundedCueSource(source)) {
    for (const row of rows) {
      const t = parseStamp(row.t);
      if (t !== null) next = Math.max(next, t + 4000, movedEnd(row, t));
    }
  }
  return [...rows, { t: editorStamp(next), text: '', translation: '' }];
}

export function editedCueLines(doc: SubtitleDoc, rows: EditableCue[]): { lines: Line[]; error?: never } | { lines?: never; error: string } {
  const parsed: Array<{ row: EditableCue; t: number; text: string; translation: string }> = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    // Preserve the exact original start even for older documents whose
    // displayed timestamp is outside parseStamp's usual entry range.
    const t = row.original && row.t === editorStamp(row.original.t)
      ? row.original.t : parseStamp(row.t);
    if (t === null) return { error: '第 ' + (i + 1) + ' 行时间格式不对，应像 01:23.45' };
    const text = row.text.trim(), translation = row.translation.trim();
    if (text || translation) parsed.push({ row, t, text, translation });
  }
  if (!parsed.length) return { error: '至少要保留一行字幕' };

  const structureChanged = parsed.length !== doc.lines.length ||
    parsed.some(({ row, t }) => !row.original || row.original.t !== t);
  const recalculate = !boundedCueSource(doc.source) && structureChanged;
  // Text-only edits keep the original valid intervals. Moving an explicit cue
  // moves its end by the same delta. For LRC and other start-only structure
  // changes, keep the legacy next-start inference; LRC tags have no explicit end.
  const lines: Line[] = parsed.map(({ row, t, text, translation }) => ({
    t, end: recalculate ? 0 : movedEnd(row, t), text, translation,
  })).sort((a, b) => a.t - b.t);
  if (boundedCueSource(doc.source) && structureChanged &&
      lines.some((line, i) => i > 0 && line.t === lines[i - 1].t)) {
    return { error: '同步字幕起点不能重复，请调整时间戳' };
  }
  return { lines: lines.map((line, i) => ({ ...line, end: cueEnd(lines, i) })) };
}

/** SRT and AudioShake explicitly bounded cue is active on [start,end). For LRC, LRCLIB
 * and other legacy sources, keep the established start-only playback behavior. */
export function cueSelection(doc: SubtitleDoc | null, currentMs: number): {
  activeIndex: number;
  highlightIndex: number;
  focusIndex: number;
} {
  if (!doc?.lines.length) return { activeIndex: -1, highlightIndex: -1, focusIndex: -1 };
  let started = -1;
  for (let i = 0; i < doc.lines.length; i++) {
    if (doc.lines[i].t + doc.offsetMs <= currentMs) started = i;
    else break;
  }
  const focusIndex = started >= 0 ? started : 0;
  if (!boundedCueSource(doc.source)) {
    return { activeIndex: started, highlightIndex: focusIndex, focusIndex };
  }
  const activeIndex = started >= 0 && currentMs < cueEnd(doc.lines, started) + doc.offsetMs ? started : -1;
  return { activeIndex, highlightIndex: activeIndex, focusIndex };
}

/** timeupdate is deliberately coarse (often ~250 ms). Wake at the next
 * explicit edge, but select only from the real media clock, never wall time.
 * A hidden main window can still drive a visible desktop overlay. */
export function watchSrtClock(media: HTMLMediaElement, doc: SubtitleDoc, sample: (ms: number) => void) {
  const edges = [...new Set(doc.lines.flatMap((l, i) =>
    [l.t + doc.offsetMs, cueEnd(doc.lines, i) + doc.offsetMs]))].sort((a, b) => a - b);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let lastSegment = -1;
  const cancel = () => { clearTimeout(timer); timer = undefined; };
  const sync = () => {
    cancel();
    if (stopped || media.seeking || media.readyState < 2 || !Number.isFinite(media.currentTime)) return;
    const now = media.currentTime * 1000;
    let lo = 0, hi = edges.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (edges[mid] <= now) lo = mid + 1; else hi = mid;
    }
    if (lo !== lastSegment) { lastSegment = lo; sample(now); }
    if (media.paused || media.ended || !(media.playbackRate > 0)) return;
    if (lo < edges.length) timer = setTimeout(sync,
      Math.max(8, Math.min(2147483647, Math.ceil((edges[lo] - now) / media.playbackRate))));
  };
  const restart = ['playing', 'seeked', 'ratechange'];
  const suspend = ['pause', 'ended', 'seeking', 'waiting', 'emptied', 'error'];
  restart.forEach(e => media.addEventListener(e, sync));
  suspend.forEach(e => media.addEventListener(e, cancel));
  document.addEventListener('visibilitychange', sync);
  sync();
  return () => {
    stopped = true;
    cancel();
    restart.forEach(e => media.removeEventListener(e, sync));
    suspend.forEach(e => media.removeEventListener(e, cancel));
    document.removeEventListener('visibilitychange', sync);
  };
}
