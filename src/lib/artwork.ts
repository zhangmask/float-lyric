/** Ephemeral, offline presentation state. Persist neither source data nor colors. */
export interface CoverArtwork { src: string | null; accent: string | null }
export const EMPTY_COVER: CoverArtwork = Object.freeze({ src: null, accent: null });

const MAX_INPUT = 4 * 1024 * 1024;
const MAX_URI = 32 + 4 * Math.ceil(MAX_INPUT / 3);
// Muted ink swatches, not arbitrary tag-supplied CSS. Keep text on semantic
// theme colors; only use the accent for decoration/progress on light surfaces.
const SWATCHES = [[109, 78, 45], [121, 68, 56], [117, 68, 94],
  [82, 72, 119], [56, 84, 112], [39, 91, 86], [74, 87, 49]];

function swatch(ctx: CanvasRenderingContext2D): string | null {
  const pixels = ctx.getImageData(0, 0, 12, 12).data;
  const votes = SWATCHES.map(() => 0);
  for (let i = 0; i < pixels.length; i += 4) {
    const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const max = Math.max(...rgb), min = Math.min(...rgb), range = max - min;
    if (range < 18 || max < 38 || min > 224 || pixels[i + 3] < 150) continue;
    const normalized = rgb.map(v => (v - min) / range);
    const distance = SWATCHES.map(s => {
      const lo = Math.min(...s), delta = Math.max(...s) - lo;
      return s.reduce((n, v, k) => n + (normalized[k] - (v - lo) / delta) ** 2, 0);
    });
    votes[distance.indexOf(Math.min(...distance))] += range;
  }
  const weight = Math.max(...votes);
  if (!weight) return null; // No distinguishable hue: use the player's normal accent.
  return '#' + SWATCHES[votes.indexOf(weight)].map(c => c.toString(16).padStart(2, '0')).join('');
}

export async function prepareArtwork(raw: unknown): Promise<CoverArtwork> {
  // Never fetch image URLs, file paths, SVG or MIME/charset values from tags.
  if (typeof raw !== 'string' || raw.length > MAX_URI ||
      !(raw.startsWith('data:image/png;base64,') || raw.startsWith('data:image/jpeg;base64,'))) return EMPTY_COVER;
  const img = new Image();
  img.src = raw;
  try {
    await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h || w > 4096 || h > 4096 || w * h > 12_000_000) return EMPTY_COVER;
    const preview = document.createElement('canvas');
    const scale = Math.min(1, 720 / Math.max(w, h));
    preview.width = Math.max(1, Math.round(w * scale));
    preview.height = Math.max(1, Math.round(h * scale));
    const ctx = preview.getContext('2d');
    if (!ctx) return EMPTY_COVER;
    ctx.fillStyle = '#ede9de'; // A neutral paper matte for transparent pixels.
    ctx.fillRect(0, 0, preview.width, preview.height);
    ctx.drawImage(img, 0, 0, preview.width, preview.height);
    const thumb = document.createElement('canvas');
    thumb.width = thumb.height = 12;
    const sample = thumb.getContext('2d', { willReadFrequently: true });
    if (sample) sample.drawImage(img, 0, 0, 12, 12);
    const src = preview.toDataURL('image/jpeg', 0.88);
    if (!src.startsWith('data:image/jpeg;base64,') || src.length > 1024 * 1024) return EMPTY_COVER;
    return { src, accent: sample ? swatch(sample) : null };
  } catch {
    return EMPTY_COVER;
  } finally {
    img.removeAttribute('src');
  }
}

export function createCoverLoader(
  load: (id: string) => Promise<string | null>,
  prepare: (raw: unknown) => Promise<CoverArtwork> = prepareArtwork,
) {
  const cache = new Map<string, CoverArtwork>(); // 4 previews, ≤1 MiB URL apiece.
  let tail = Promise.resolve();
  return (id: string, active: () => boolean): Promise<CoverArtwork> => {
    const task = tail.then(async () => {
      if (!active()) return EMPTY_COVER;
      const hit = cache.get(id);
      if (hit) { cache.delete(id); cache.set(id, hit); return hit; }
      const raw = await load(id);
      if (!active()) return EMPTY_COVER;
      const cover = await prepare(raw);
      if (active() && cover.src) {
        cache.set(id, cover);
        if (cache.size > 4) cache.delete(cache.keys().next().value!);
      }
      return cover;
    }).catch(() => EMPTY_COVER);
    // No concurrent reads/decodes on rapid track switches. Obsolete queued
    // selections don't touch disk. Failures are deliberately not cached.
    tail = task.then(() => {});
    return task;
  };
}
