export function fmtTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const s = total % 60;
  const m = Math.floor(total / 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** mm:ss.xx */
export function fmtLrcStamp(ms: number): string {
  const v = Math.max(0, Math.round(ms));
  const cs = Math.floor(v / 10) % 100;
  const totalS = Math.floor(v / 1000);
  const s = totalS % 60;
  const m = Math.floor(totalS / 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

/** Accepts "mm:ss", "mm:ss.xx", "hh:mm:ss.xx" -> ms. Returns null if invalid. */
export function parseStamp(input: string): number | null {
  const t = input.trim();
  if (!/^\d{1,3}(:\d{1,2}){1,2}(\.\d{1,3})?$/.test(t)) return null;
  const parts = t.split(':');
  let h = 0;
  let m = 0;
  let secPart = '';
  if (parts.length === 3) {
    h = Number(parts[0]);
    m = Number(parts[1]);
    secPart = parts[2];
  } else {
    m = Number(parts[0]);
    secPart = parts[1];
  }
  if (m >= 60 && parts.length === 3) return null;
  const [secStr, frac = ''] = secPart.split('.');
  const sec = Number(secStr);
  if (sec >= 60) return null;
  const ms = Number((frac + '000').slice(0, 3));
  return ((h * 60 + m) * 60 + sec) * 1000 + ms;
}

export function fmtOffset(ms: number): string {
  if (!ms) return '0.0s';
  const v = ms / 1000;
  const sign = v > 0 ? '+' : '−';
  return `${sign}${Math.abs(v).toFixed(1)}s`;
}

export type SourceKind = 'lrclib' | 'asr' | 'import' | 'manual' | 'other';

export function sourceKind(src: string): SourceKind {
  if (src === 'lrclib') return 'lrclib';
  if (src.startsWith('asr:')) return 'asr';
  if (src.startsWith('import:')) return 'import';
  if (src === 'manual') return 'manual';
  return 'other';
}

export function sourceShort(src: string): string {
  if (!src) return '未知来源';
  if (src === 'lrclib') return 'LRCLIB';
  if (src === 'asr:audioshake') return '歌词识别';
  if (src.startsWith('asr:')) return '语音识别';
  if (src.startsWith('import:')) return '导入字幕';
  if (src === 'manual') return '手动整理';
  return src;
}

export function sourceLabel(src: string): string {
  if (!src) return '未知来源';
  if (src === 'lrclib') return 'LRCLIB 歌词库';
  if (src === 'asr:audioshake') return '歌词识别 · AudioShake';
  if (src.startsWith('asr:')) return `语音识别 · ${src.slice(4)}`;
  if (src.startsWith('import:')) return `导入 · ${src.slice(7).toUpperCase()}`;
  if (src === 'manual') return '手动整理';
  return src;
}

export function songDisplayTitle(s: { title?: string; fileName?: string }, fallback='未命名歌曲'): string {
  return (s.title && s.title.trim()) || (s.fileName && s.fileName.trim()) || fallback;
}