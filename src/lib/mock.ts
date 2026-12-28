import { sameTargetLanguage,targetLanguageName } from './languages';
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
import { DEFAULT_OVERLAY, DEFAULT_SETTINGS } from './types';
import { findAsr, findTr } from './providers';
import { boundedCueSource } from './subtitleTiming';
import { EMPTY_PLAYBACK,normalizeSettings,validPlayback,offlineRoute,isLocalService,OFFLINE_MESSAGE } from './playbackPreferences';

const LS_KEY = 'floatlyric-mock-v2';
function mockCredentialRef(ref: string, raw: string) {
  // A masked demo key only; mimic native endpoint separation for route UI tests.
  if (!raw?.trim()) return ref;
  try {
    const [kind, id] = ref.split(':');
    const fallback=(kind==='asr'?findAsr(id):findTr(id)).baseUrl;
    const effective=new URL(raw.trim()).href.replace(/\/$/,'');
    if (fallback && effective===new URL(fallback).href.replace(/\/$/,'')) return ref;
    return ref+":"+effective;
  } catch { return ref+":"+raw.trim(); }
}

interface MockState {
  songs: SongView[];
  subs: Record<string, SubtitleDoc>;
  settings: Settings;
  keys: Record<string, KeyStatus>;
  playback?: PlaybackState;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Pair = [number, string, string];

function mkLines(pairs: Pair[]): SubtitleDoc['lines'] {
  return pairs.map(([t, text, translation], i) => {
    const next = pairs[i + 1];
    return { t, end: next ? next[0] : t + 4500, text, translation };
  });
}

function enDoc(): SubtitleDoc {
  const lines = mkLines([
    [8000, 'The city folds its lights away', '城市把灯火一一收起'],
    [15000, 'A paper boat drifts through the rain', '一只纸船漂过雨里'],
    [23000, "I wrote your name on the river's face", '我把你的名字写在河面上'],
    [31000, 'And watched it sail beyond the frame', '看着它驶出画框之外'],
    [40000, 'Midnight, keep this quiet hour', '午夜啊，留住这段安静'],
    [48000, 'The streets are soft, the windows low', '街道柔软，窗子低垂'],
    [56000, 'Every word I never said', '那些我从没说出口的话'],
    [64000, 'Is floating somewhere down below', '正漂在某个下游的地方'],
    [74000, 'Carry me, carry me slow', '载着我，慢慢地载着我'],
    [82000, 'Past the bridges I used to know', '穿过我熟悉的那些桥'],
    [91000, 'If the morning finds me cold', '若清晨找到我时我已冷却'],
    [99000, 'Let the paper keep the gold', '就让纸船留住那点金色'],
    [108000, 'Oh, drifting light', '哦，漂流的微光'],
    [116000, 'Hold the dark and hold it tight', '抱住黑夜，抱紧一点'],
    [125000, 'Nothing lost, nothing told', '没有失去，也无需诉说'],
    [133000, 'Just a boat made out of gold', '只有一只金色的纸船'],
    [145000, 'The city folds its lights away', '城市把灯火一一收起'],
    [153000, 'A paper boat drifts through the rain', '一只纸船漂过雨里'],
  ]);
  return {
    version: 1,
    hash: 'demo-song-1',
    title: 'Midnight Paper Boat',
    artist: 'Studio Float',
    source: 'lrclib',
    sourceLang: 'en',
    targetLang: '简体中文',
    translator: 'glm-5.3-flash',
    offsetMs: 0,
    lines,
  };
}

function jaDoc(songId: string, title: string, artist: string, source: string): SubtitleDoc {
  const lines = mkLines([
    [9000, '夜の底で舟を漕ぐ', '在夜色深处划着小船'],
    [16000, '紙の風船、月を追う', '纸气球追着月亮走'],
    [24000, '名前を書いた波の上', '把名字写在浪尖上'],
    [32000, '消えないように祈ってた', '祈祷它不要消失'],
    [41000, '静かな街の灯りだけ', '只有安静的街灯'],
    [49000, '窓の向こうで揺れている', '在窗外轻轻摇晃'],
    [58000, '言えなかった言葉たち', '那些没能说出口的话'],
    [66000, '今は風になってゆく', '如今都化成了风'],
    [76000, '遠くへ、遠くへ', '去往远方，去往远方'],
    [84000, '夜明けが来るまで', '直到黎明来临'],
    [94000, 'この歌をのせて', '载着这首歌'],
    [102000, '月と紙風船', '月亮与纸气球'],
    [112000, '帰り道は静かだった', '回去的路很安静'],
    [120000, '足音だけが響いてた', '只有脚步声在回响'],
    [130000, 'もう一度、あの夜に', '再一次，回到那个夜晚'],
    [138000, '会えるなら', '若能重逢'],
  ]);
  return {
    version: 1,
    hash: songId,
    title,
    artist,
    source,
    sourceLang: 'ja',
    targetLang: '简体中文',
    translator: 'glm-5.3-flash',
    offsetMs: 0,
    lines,
  };
}

function seed(): MockState {
  const now = Math.floor(Date.now() / 1000);
  const songs: SongView[] = [
    {
      id: 'demo-song-1',
      path: 'C:\\Users\\demo\\Music\\Midnight Paper Boat.flac',
      fileName: 'Midnight Paper Boat.flac',
      title: 'Midnight Paper Boat',
      artist: 'Studio Float',
      album: 'Paper Skies',
      durationMs: 168000,
      addedAt: now,
      hasSubtitle: true,
      lineCount: 18,
      hasTranslation: true,
      source: 'lrclib',
    },
    {
      id: 'demo-song-2',
      path: 'C:\\Users\\demo\\Music\\月と紙風船.mp3',
      fileName: '月と紙風船.mp3',
      title: '月と紙風船',
      artist: 'デモ歌手',
      album: '',
      durationMs: 214000,
      addedAt: now,
      hasSubtitle: false,
      lineCount: 0,
      hasTranslation: false,
      source: '',
    },
  ];
  return {
    songs,
    subs: { 'demo-song-1': enDoc() },
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
    keys: {
      'asr:elevenlabs': { hasKey: true, masked: '••••••9f2a' },
      'tr:glm': { hasKey: true, masked: '••••••3c7d' },
    },
  };
}

function load(): MockState {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MockState;
      if (parsed && Array.isArray(parsed.songs)) {parsed.settings=normalizeSettings(parsed.settings);return parsed;}
    }
  } catch {
    /* ignore */
  }
  const s = seed();
  save(s);
  return s;
}

function save(s: MockState) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

function refreshView(s: MockState) {
  for (const song of s.songs) {
    const doc = s.subs[song.id];
    song.hasSubtitle = !!doc;
    song.lineCount = doc ? doc.lines.length : 0;
    song.hasTranslation = !!doc && doc.lines.some((l) => !!l.translation.trim());
    song.source = doc?.source ?? '';
  }
}

function fmtLrc(ms: number): string {
  const cs = Math.floor(ms / 10);
  const m = Math.floor(cs / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `[${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}]`;
}

function fmtSrt(ms: number): string {
  const msPart = Math.floor(ms % 1000);
  const total = Math.floor(ms / 1000);
  const s = total % 60;
  const m = Math.floor(total / 60) % 60;
  const h = Math.floor(total / 3600);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(msPart).padStart(3, '0')}`;
}

function exportContent(doc: SubtitleDoc, format: string): string {
  if (format === 'srt') {
    // Imported SRT uses explicit intervals, unlike start-only sources.
    const visible = boundedCueSource(doc.source)
      ? doc.lines.filter(l => !(l.end > l.t && l.end + doc.offsetMs <= 0))
      : doc.lines;
    if (boundedCueSource(doc.source) && !visible.length) {
      throw '时间偏移后没有可见字幕可以导出，请调整字幕偏移';
    }
    return visible
      .map((l, i) => {
        const t0 = Math.max(0, l.t + doc.offsetMs);
        const shiftedEnd = Math.max(0, l.end + doc.offsetMs);
        const t1 = shiftedEnd > t0 ? shiftedEnd : t0 + 3000;
        return `${i + 1}\n${fmtSrt(t0)} --> ${fmtSrt(t1)}\n${l.text}\n${l.translation}\n`;
      })
      .join('\n');
  }
  if (format === 'txt') {
    return doc.lines.map((l) => `${l.text}\n${l.translation}\n`).join('\n');
  }
  let out = `[ti:${doc.title}]\n[ar:${doc.artist}]\n[by:FloatLyric]\n`;
  for (const l of doc.lines) {
    out += `${fmtLrc(Math.max(0, l.t + doc.offsetMs))}${l.text}\n`;
    if (l.translation) out += `${fmtLrc(Math.max(0, l.t + doc.offsetMs))}${l.translation}\n`;
  }
  return out;
}

function browserDownload(name: string, content: string) {
  try {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch {
    /* ignore */
  }
}

export async function runJob(
  id: string,
  opts: { forceAsr?: boolean; skipTranslate?: boolean } = {},
  onProgress?: (p: JobProgress) => void,
): Promise<PipelineResult> {
  const st = load();
  if(!opts.forceAsr&&st.subs[id])return {subtitle:st.subs[id],warning:null};
  const route=offlineRoute(st.settings,'asr');
  if(route.blocked)throw OFFLINE_MESSAGE;
  const song = st.songs.find((s) => s.id === id);
  if (!song) throw '歌曲不在媒体库中';
  const step = async (stage: string, percent: number, message: string, wait: number) => {
    onProgress?.({ id, stage, percent, message });
    await sleep(wait);
  };
  await step('lookup', 8, '本机字幕检查完成（演示）', 150);
  let doc = st.subs[id];
  const recognized=!doc||opts.forceAsr;
  if (recognized) {
    await step('lookup', 14, '已确认使用识别服务（演示）', 120);
    await step('asr', 32, '正在模拟识别，不发送音频…', 950);
    await step('asr', 62, '识别完成', 300);
    doc = jaDoc(id, song.title, song.artist, 'asr:elevenlabs');
  }
  await step('save', 72, '原文已缓存', 280);
  const live=load().settings;
  const canTranslate=st.settings.autoTranslate&&!opts.skipTranslate&&!route.skipTranslate&&!(live.offlineMode&&!isLocalService(st.settings.translateProvider,st.settings.translateBaseUrl));
  if (canTranslate) {
    await step('translate', 84, '正在翻译歌词…', 850);
  }
  await step('save', 100, '已缓存', 220);
  if(recognized&&!canTranslate)doc={...doc,targetLang:'',translator:'',lines:doc.lines.map(l=>({...l,translation:''}))};
  else if(recognized&&canTranslate)doc={...doc,targetLang:st.settings.targetLang,translator:'本地演示',lines:doc.lines.map((l,i)=>({...l,translation:sameTargetLanguage(st.settings.targetLang,'zh-Hans')?l.translation:`[演示 · ${targetLanguageName(st.settings.targetLang)} · ${i+1}]`}))};
  const updated=load();updated.subs[id]=doc;refreshView(updated);save(updated);
  return {subtitle:doc,warning:recognized&&st.settings.autoTranslate&&!canTranslate&&live.offlineMode?'原文已缓存，离线模式未调用外部翻译。':null};
}

export async function invoke(cmd: string, rawArgs?: Record<string, unknown>): Promise<unknown> {
  const args = (rawArgs ?? {}) as Record<string, any>;
  const st = load();
  switch (cmd) {
    case 'get_settings':
      return st.settings;
    case 'get_playback_state':return validPlayback(st.playback,st.songs);
    case 'save_playback_state':
      st.playback=validPlayback(args.state,st.songs);save(st);return st.playback;
    case 'save_settings':
      st.settings = normalizeSettings(args.settings as Settings);
      save(st);
      return st.settings;
    case 'get_song_artwork':
      return null; // A browser preview does not have access to embedded artwork.
    case 'list_songs':
      refreshView(st);
      return st.songs;
    case 'import_songs': {
      const paths: string[] = args.paths ?? [];
      for (const p of paths) {
        const fileName = p.split(/[\\/]/).pop() || 'audio.mp3';
        const stem = fileName.replace(/\.[^.]+$/, '');
        let title = stem;
        let artist = '';
        const idx = stem.indexOf(' - ');
        if (idx > 0) {
          artist = stem.slice(0, idx).trim();
          title = stem.slice(idx + 3).trim();
        }
        const id = 'mock-' + Math.random().toString(36).slice(2, 10);
        st.songs.push({
          id,
          path: p,
          fileName,
          title,
          artist: artist || '未知歌手',
          album: '',
          durationMs: 195000,
          addedAt: Math.floor(Date.now() / 1000),
          hasSubtitle: false,
          lineCount: 0,
          hasTranslation: false,
          source: '',
        });
      }
      refreshView(st);
      save(st);
      return st.songs;
    }
    case 'remove_song': {
      st.songs = st.songs.filter((s) => s.id !== args.id);
      delete st.subs[args.id];
      save(st);
      return st.songs;
    }
    case 'get_subtitle':
      return st.subs[args.id] ?? null;
    case 'import_subtitle': {
      const song = st.songs.find((s) => s.id === args.id);
      if (!song) throw '歌曲不在媒体库中';
      const doc = st.subs[args.id] ?? jaDoc(args.id, song.title, song.artist, 'import:lrc');
      st.subs[args.id] = doc;
      refreshView(st);
      save(st);
      return doc;
    }
    case 'save_subtitle': {
      const doc = args.doc as SubtitleDoc;
      st.subs[doc.hash] = doc;
      refreshView(st);
      save(st);
      return doc;
    }
    case 'delete_subtitle':
      delete st.subs[args.id];
      refreshView(st);
      save(st);
      return null;
    case 'export_subtitle': {
      const doc = st.subs[args.id];
      if (!doc) throw '还没有字幕可以导出';
      const path = String(args.path ?? '');
      const name = path.split(/[\\/]/).pop() || `subtitle.${args.format}`;
      browserDownload(name, exportContent(doc, String(args.format ?? 'lrc')));
      return path;
    }
    case 'discover_subtitle': return st.subs[args.id] ?? null;
    case 'translate_subtitle': {
      if(offlineRoute(st.settings,'translate').blocked)throw OFFLINE_MESSAGE;
      const doc = st.subs[args.id];
      if (!doc) throw '这首歌还没有字幕，请先识别或导入字幕';
      if(!args.replace&&doc.lines.some(l=>l.translation.trim())&&!sameTargetLanguage(doc.targetLang,st.settings.targetLang))throw '已有译文语言与目标语言不同，请确认重新翻译原文';
      await sleep(600);
      // Browser preview only; never present these placeholders as real translations.
      const preview = { ...doc, targetLang: st.settings.targetLang, translator: '本地演示',
        lines: doc.lines.map((line, i) => line.text.trim() && (args.replace || !line.translation.trim())
          ? { ...line, translation: `[演示 · ${targetLanguageName(st.settings.targetLang)} · ${i + 1}]` } : line) };
      const updated=load();updated.subs[args.id]=preview;refreshView(updated);save(updated);
      return { subtitle: preview, warning: null } satisfies PipelineResult;
    }
    case 'api_key_status':
      return st.keys[mockCredentialRef(String(args.keyRef), String(args.baseUrl ?? ""))] ?? { hasKey: false, masked: '' };
    case 'api_key_set': {
      const key = String(args.key ?? '').trim();
      if (key.length < 6) throw 'Key 太短，请检查是否复制完整';
      const status: KeyStatus = { hasKey: true, masked: '••••••' + key.slice(-4) };
      st.keys[mockCredentialRef(String(args.keyRef), String(args.baseUrl ?? ""))] = status;
      save(st);
      return status;
    }
    case 'api_key_delete':
      delete st.keys[mockCredentialRef(String(args.keyRef), String(args.baseUrl ?? ""))];
      save(st);
      return { hasKey: false, masked: '' };
    case 'test_connection': {
      if(st.settings.offlineMode&&!isLocalService(args.provider,args.baseUrl??''))throw OFFLINE_MESSAGE;
      const status = st.keys[mockCredentialRef(String(args.keyRef), String(args.baseUrl ?? ""))];
      if (!status?.hasKey && !(args.provider==='custom' && String(args.baseUrl??'').trim())) throw '还没有填写这个服务商的 API Key';
      await sleep(650);
      return args.kind === 'asr' ? '连接成功（模拟）' : '连接成功（模型回复：OK）';
    }
    case 'overlay_open':
    case 'overlay_hide':
      return null;
    case 'overlay_set_locked': {
      st.settings.overlay = { ...st.settings.overlay, locked: !!args.locked };
      save(st);
      return st.settings.overlay;
    }
    case 'overlay_update': {
      const next = args.overlay as Partial<OverlaySettings>;
      st.settings.overlay = {...DEFAULT_OVERLAY, ...st.settings.overlay, ...next,
        x: st.settings.overlay?.x??null, y: st.settings.overlay?.y??null};
      save(st);
      return st.settings.overlay;
    }
    case 'overlay_reset_position':
      st.settings.overlay = {...st.settings.overlay, x:null, y:null};
      save(st);
      return st.settings.overlay;
    case 'overlay_fit_height':
      return null;
    case 'overlay_save_position':
      st.settings.overlay = { ...st.settings.overlay, x: args.x, y: args.y };
      save(st);
      return null;
    default:
      throw `未知命令：${cmd}`;
  }
}

export function resetMock() {
  try {
    localStorage.removeItem(LS_KEY);
  } catch {
    /* ignore */
  }
}

export { DEFAULT_OVERLAY };