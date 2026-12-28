import { DEFAULT_TARGET_LANGUAGE, TARGET_LANGUAGES } from './languages';

export interface Song {
  id: string;
  path: string;
  fileName: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  addedAt: number;
}

export interface SongView extends Song {
  hasSubtitle: boolean;
  lineCount: number;
  hasTranslation: boolean;
  source: string;
}

export interface Line {
  t: number;
  end: number;
  text: string;
  translation: string;
}

export interface SubtitleDoc {
  version: number;
  hash: string;
  title: string;
  artist: string;
  /** lrclib | asr:<provider> | import:lrc | import:srt | manual */
  source: string;
  sourceLang: string;
  targetLang: string;
  translator: string;
  offsetMs: number;
  lines: Line[];
}

export interface OverlaySettings {
  /** s | m | l | xl */
  fontSize: string;
  /** logical pixels, independent of text size */
  width: number;
  /** center | start (RTL follows each lyric line) */
  alignment: string;
  /** 0.3 .. 1.0 — background opacity for card / glass */
  opacity: number;
  /** bilingual | original | translation */
  show: string;
  /** card | glass | text */
  background: string;
  locked: boolean;
  x: number | null;
  y: number | null;
}

export type LyricFontSize = 's' | 'm' | 'l' | 'xl';
export type LyricShow = 'bilingual' | 'original' | 'translation';
export type LyricAlignment = 'start' | 'center';
export type EndAction = 'next' | 'stop';
export interface PlaybackState { trackId: string | null; positionMs: number }

export interface Settings {
  resumePlayback: boolean;
  playbackVolume: number;
  playbackRate: number;
  endAction: EndAction;
  lyricFontSize: LyricFontSize;
  lyricShow: LyricShow;
  lyricAlignment: LyricAlignment;
  offlineMode: boolean;
  asrProvider: string;
  asrModel: string;
  asrBaseUrl: string;
  /** ISO-639-1 language hint for recognition; '' = auto detect */
  asrLanguage: string;
  translateProvider: string;
  translateModel: string;
  translateBaseUrl: string;
  targetLang: string;
  useLrclib: boolean;
  autoTranslate: boolean;
  /** system | on | off — UI motion; "system" honours the OS reduce-motion setting */
  motion: string;
  overlay: OverlaySettings;
}

export interface KeyStatus {
  hasKey: boolean;
  masked: string;
}

export interface PipelineResult {
  subtitle: SubtitleDoc;
  warning: string | null;
}

export interface JobProgress {
  id: string;
  stage: string;
  percent: number;
  message: string;
}

export interface LinePayload {
  text: string;
  translation: string;
  hasLine: boolean;
  playing: boolean;
  index: number;
  /** 0..1 playback progress, drawn as the thin red rule under the overlay card */
  progress?: number;
}

export type ToastKind = 'info' | 'error';

export interface ToastMessage {
  id: number;
  text: string;
  kind: ToastKind;
}

export const DEFAULT_OVERLAY: OverlaySettings = {
  fontSize: 'm',
  width: 560,
  alignment: 'center',
  opacity: 0.94,
  show: 'bilingual',
  background: 'card',
  locked: false,
  x: null,
  y: null,
};

export const DEFAULT_SETTINGS: Settings = {
  resumePlayback: true,
  playbackVolume: 1,
  playbackRate: 1,
  endAction: 'next',
  lyricFontSize: 'm',
  lyricShow: 'bilingual',
  lyricAlignment: 'start',
  offlineMode: false,
  asrProvider: 'elevenlabs',
  asrModel: 'scribe_v2',
  asrBaseUrl: '',
  asrLanguage: '',
  translateProvider: 'glm',
  translateModel: 'glm-5.3-flash',
  translateBaseUrl: '',
  targetLang: DEFAULT_TARGET_LANGUAGE,
  useLrclib: true,
  autoTranslate: true,
  motion: 'system',
  overlay: { ...DEFAULT_OVERLAY },
};

/** Canonical target IDs; use TARGET_LANGUAGES labels for visual pickers. */
export const TARGET_LANGS = TARGET_LANGUAGES.map(language=>language.id);
