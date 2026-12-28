import { t } from "./i18n";
import { convertFileSrc, invoke, isTauri } from '@tauri-apps/api/core';
import { emit, listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog';
import * as mock from './mock';
import type {
  JobProgress,
  KeyStatus,
  OverlaySettings,
  PipelineResult,
  PlaybackState,
  Settings,
  SongView,
  SubtitleDoc,
} from './types';

export function inTauri(): boolean {
  try {
    return isTauri();
  } catch {
    return false;
  }
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (inTauri()) return invoke<T>(cmd, args);
  return mock.invoke(cmd, args) as Promise<T>;
}

export const getSettings = () => call<Settings>('get_settings');
export const saveSettings = (settings: Settings) => call<Settings>('save_settings', { settings });
export const getPlaybackState = () => call<PlaybackState>('get_playback_state');
export const savePlaybackState = (state: PlaybackState) => call<PlaybackState>('save_playback_state', { state });
export const listSongs = () => call<SongView[]>('list_songs');
export const importSongs = (paths: string[]) => call<SongView[]>('import_songs', { paths });
export const removeSong = (id: string) => call<SongView[]>('remove_song', { id });
export const getSongArtwork = (id: string) => call<string | null>('get_song_artwork', { id });
export const getSubtitle = (id: string) => call<SubtitleDoc | null>('get_subtitle', { id });
export const importSubtitle = (id: string, path: string) => call<SubtitleDoc>('import_subtitle', { id, path });
export const saveSubtitle = (doc: SubtitleDoc) => call<SubtitleDoc>('save_subtitle', { doc });
export const deleteSubtitle = (id: string) => call<void>('delete_subtitle', { id });
export const exportSubtitle = (id: string, format: string, path: string) =>
  call<string>('export_subtitle', { id, format, path });
export const discoverSubtitle = (id: string) => call<SubtitleDoc | null>('discover_subtitle', { id });
export const translateSubtitle = (id: string, replace: boolean, approved: Settings) => call<PipelineResult>('translate_subtitle', { id, replace, textConfirmed: true, approved });

export const apiKeyStatus = (keyRef: string, baseUrl = '') => call<KeyStatus>('api_key_status', { keyRef, baseUrl });
export const apiKeySet = (keyRef: string, key: string, baseUrl = '') => call<KeyStatus>('api_key_set', { keyRef, key, baseUrl });
export const apiKeyDelete = (keyRef: string, baseUrl = '') => call<KeyStatus>('api_key_delete', { keyRef, baseUrl });
export const testConnection = (
  kind: 'asr' | 'translate',
  provider: string,
  baseUrl: string,
  model: string,
  keyRef: string,
) => call<string>('test_connection', { kind, provider, baseUrl, model, keyRef });

export const overlayOpen = () => call<void>('overlay_open');
export const overlayHide = () => call<void>('overlay_hide');
export const overlaySetLocked = (locked: boolean) => call<OverlaySettings>('overlay_set_locked', { locked });
export const overlayUpdate = (overlay: Partial<OverlaySettings>) => call<OverlaySettings>('overlay_update', { overlay });
export const overlayFitHeight = (cssHeight: number, currentCssHeight: number) =>
  call<void>('overlay_fit_height', { cssHeight, currentCssHeight });
export const overlaySavePosition = (x: number, y: number) => call<void>('overlay_save_position', { x, y });
export const overlayResetPosition = () => call<OverlaySettings>('overlay_reset_position');

export async function runJob(
  id: string,
  opts: { forceAsr?: boolean; skipTranslate?: boolean; approved: Settings },
  onProgress?: (p: JobProgress) => void,
): Promise<PipelineResult> {
  if (inTauri()) {
    return invoke<PipelineResult>('run_job', {
      id,
      forceAsr: opts.forceAsr ?? false,
      audioConfirmed: true, approved: opts.approved,
      skipTranslate: opts.skipTranslate ?? false,
    });
  }
  return mock.runJob(id, opts, onProgress);
}

// ---------------------------------------------------------------------------
// Events (global broadcast between main window and overlay window)
// ---------------------------------------------------------------------------

export async function onEvent<T>(name: string, cb: (payload: T) => void): Promise<UnlistenFn> {
  if (!inTauri()) return () => {};
  try {
    return await listen<T>(name, (e) => cb(e.payload));
  } catch {
    return () => {};
  }
}

export async function broadcast(name: string, payload?: unknown): Promise<void> {
  if (!inTauri()) return;
  try {
    await emit(name, payload);
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// Window helpers
// ---------------------------------------------------------------------------

export function windowLabel(): string {
  try {
    if (inTauri()) return getCurrentWindow().label;
  } catch {
    /* ignore */
  }
  if (typeof location !== 'undefined') {
    const q = new URLSearchParams(location.search);
    if (q.get('overlay') === '1') return 'overlay';
  }
  return 'main';
}

/** Tauri's onCloseRequested awaits this callback before its main-window
 * destroy. Bound the caller's flush; never trap a user in a closing window. */
export async function listenMainCloseRequested(flush:()=>Promise<void>):Promise<UnlistenFn> {
  if(!inTauri()||windowLabel()!=='main')return ()=>{};
  try{
    let closing=false;
    return await getCurrentWindow().onCloseRequested(async event=>{
      if(closing){event.preventDefault();return;}
      closing=true;
      await Promise.race([flush().catch(()=>undefined),new Promise<void>(resolve=>setTimeout(resolve,1700))]);
    });
  }catch{return ()=>{};}
}

export function convertSrc(path: string): string {
  if (!inTauri()) return '';
  try {
    return convertFileSrc(path);
  } catch {
    return '';
  }
}

export async function listenWindowMoved(cb: (x: number, y: number) => void): Promise<UnlistenFn> {
  if (!inTauri()) return () => {};
  try {
    const win = getCurrentWindow();
    return await win.onMoved(({ payload }) => cb(payload.x, payload.y));
  } catch {
    return () => {};
  }
}

export function listenFileDrop(
  cb: (type: 'enter' | 'over' | 'drop' | 'leave', paths: string[]) => void,
): Promise<UnlistenFn> {
  if (!inTauri()) return Promise.resolve(() => {});
  return import('@tauri-apps/api/webview')
    .then(({ getCurrentWebview }) =>
      getCurrentWebview().onDragDropEvent((event) => {
        const p = event.payload;
        if (p.type === 'enter') cb('enter', p.paths);
        else if (p.type === 'over') cb('over', []);
        else if (p.type === 'drop') cb('drop', p.paths);
        else cb('leave', []);
      }),
    )
    .catch(() => () => {});
}

// ---------------------------------------------------------------------------
// Dialogs
// ---------------------------------------------------------------------------

const AUDIO_EXTS = ['mp3', 'flac', 'wav', 'm4a', 'ogg', 'aac', 'opus', 'wma', 'aiff', 'aif'];

export async function pickAudioFiles(): Promise<string[]> {
  if (!inTauri()) {
    const stamp = Date.now().toString(36).slice(-3);
    return [`C:\\Users\\demo\\Music\\City Lights - Paper Moon ${stamp}.flac`];
  }
  try {
    const res = await openDialog({
      multiple: true,
      title: t("选择音频文件"),
      filters: [{ name: t("音频文件"), extensions: AUDIO_EXTS }],
    });
    if (!res) return [];
    return Array.isArray(res) ? res : [res];
  } catch {
    return [];
  }
}

export async function pickSubtitleFile(): Promise<string | null> {
  if (!inTauri()) return 'C:\\Users\\demo\\Music\\lyrics.lrc';
  try {
    const res = await openDialog({
      multiple: false,
      title: t("选择字幕文件（LRC / SRT）"),
      filters: [{ name: t("字幕文件"), extensions: ['lrc', 'srt'] }],
    });
    if (!res) return null;
    return Array.isArray(res) ? (res[0] ?? null) : res;
  } catch {
    return null;
  }
}

export async function pickExportPath(defaultName: string, format: string): Promise<string | null> {
  const ext = format.toLowerCase();
  if (!inTauri()) return `C:\\Users\\demo\\Music\\${defaultName}`;
  try {
    const res = await saveDialog({
      title: t("导出字幕"),
      defaultPath: defaultName,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    return res ?? null;
  } catch {
    return null;
  }
}