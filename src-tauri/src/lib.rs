mod artwork;
mod discovery;
mod keys;
mod lrc;
mod meta;
mod models;
mod pipeline;
mod providers;
mod storage;
mod service_routes;

use models::*;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};

pub struct AppState {
    pub data_dir: PathBuf,
    pub running: Mutex<HashSet<String>>,
}

fn view_of(dir: &Path, song: Song) -> SongView {
    let sub = storage::load_subtitle(dir, &song.id);
    SongView {
        has_subtitle: sub.is_some(),
        line_count: sub.as_ref().map(|d| d.lines.len()).unwrap_or(0),
        has_translation: sub
            .as_ref()
            .map(|d| d.lines.iter().any(|l| !l.translation.trim().is_empty()))
            .unwrap_or(false),
        source: sub.as_ref().map(|d| d.source.clone()).unwrap_or_default(),
        song,
    }
}

// ---------------------------------------------------------------------------
// Settings & library
// ---------------------------------------------------------------------------

#[tauri::command]
fn get_settings(state: State<AppState>) -> Settings {
    storage::load_settings(&state.data_dir)
}

#[tauri::command]
fn save_settings(state: State<AppState>, settings: Settings) -> Result<Settings, String> {
    storage::save_settings(&state.data_dir, &settings)?;
    Ok(settings)
}

#[tauri::command]
fn list_songs(state: State<AppState>) -> Vec<SongView> {
    storage::load_library(&state.data_dir)
        .into_iter()
        .map(|s| view_of(&state.data_dir, s))
        .collect()
}

#[tauri::command]
async fn get_song_artwork(state: State<'_, AppState>, id: String) -> Result<Option<String>, String> {
    let dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || artwork::for_song(&dir, &id))
        .await.map_err(|_| "无法读取封面".to_string())
}

#[tauri::command]
fn import_songs(
    app: AppHandle,
    state: State<AppState>,
    paths: Vec<String>,
) -> Result<Vec<SongView>, String> {
    let dir = &state.data_dir;
    let mut lib = storage::load_library(dir);
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let mut changed = false;
    for p in paths {
        let path = PathBuf::from(&p);
        if !path.is_file() {
            continue;
        }
        let ext = path
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        if !meta::AUDIO_EXTS.contains(&ext.as_str()) {
            continue;
        }
        let hash = meta::audio_hash(&path)?;
        let _ = app.asset_protocol_scope().allow_file(&path);
        if lib.iter().any(|s| s.id == hash) {
            continue;
        }
        let m = meta::read_meta(&path);
        let file_name = path
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default();
        lib.push(Song {
            id: hash,
            path: p,
            file_name,
            title: m.title,
            artist: m.artist,
            album: m.album,
            duration_ms: m.duration_ms,
            added_at: now,
        });
        changed = true;
    }
    if changed {
        storage::save_library(dir, &lib)?;
    }
    Ok(lib
        .into_iter()
        .map(|s| view_of(dir, s))
        .collect::<Vec<SongView>>())
}

#[tauri::command]
fn remove_song(state: State<AppState>, id: String) -> Result<Vec<SongView>, String> {
    let mut lib = storage::load_library(&state.data_dir);
    lib.retain(|s| s.id != id);
    storage::save_library(&state.data_dir, &lib)?;
    Ok(lib
        .into_iter()
        .map(|s| view_of(&state.data_dir, s))
        .collect())
}

// ---------------------------------------------------------------------------
// Subtitles
// ---------------------------------------------------------------------------

#[tauri::command]
fn get_subtitle(state: State<AppState>, id: String) -> Result<Option<SubtitleDoc>, String> {
    storage::load_subtitle_checked(&state.data_dir, &id)
}

#[tauri::command]
fn import_subtitle(
    state: State<AppState>,
    id: String,
    path: String,
) -> Result<SubtitleDoc, String> {
    let content =
        std::fs::read_to_string(&path).map_err(|e| format!("读取字幕文件失败：{e}"))?;
    let ext = Path::new(&path)
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    let lines = if ext == "srt" {
        lrc::parse_srt(&content)
    } else {
        lrc::parse_lrc(&content)
    };
    if lines.is_empty() {
        return Err("没有解析到字幕行，请确认是 LRC 或 SRT 文件".into());
    }
    let lib = storage::load_library(&state.data_dir);
    let song = lib
        .iter()
        .find(|s| s.id == id)
        .cloned()
        .ok_or_else(|| "歌曲不在媒体库中".to_string())?;
    let ext_label = if ext.is_empty() { "lrc".to_string() } else { ext };
    let doc = SubtitleDoc {
        version: 1,
        hash: id.clone(),
        title: song.title.clone(),
        artist: song.artist.clone(),
        source: format!("import:{ext_label}"),
        source_lang: String::new(),
        target_lang: String::new(),
        translator: String::new(),
        offset_ms: 0,
        lines,
    };
    storage::save_subtitle(&state.data_dir, &doc)?;
    Ok(doc)
}

#[tauri::command]
fn save_subtitle(state: State<AppState>, mut doc: SubtitleDoc) -> Result<SubtitleDoc, String> {
    doc.lines = lrc::finalize_lines(doc.lines);
    storage::save_subtitle(&state.data_dir, &doc)?;
    Ok(doc)
}

#[tauri::command]
fn delete_subtitle(state: State<AppState>, id: String) -> Result<(), String> {
    storage::delete_subtitle(&state.data_dir, &id);
    Ok(())
}

#[tauri::command]
fn export_subtitle(
    state: State<AppState>,
    id: String,
    format: String,
    path: String,
) -> Result<String, String> {
    let doc = storage::load_subtitle(&state.data_dir, &id)
        .ok_or_else(|| "这首歌还没有字幕可以导出".to_string())?;
    let content = match format.as_str() {
        "srt" => lrc::to_srt(&doc)?,
        "txt" => lrc::to_txt(&doc),
        _ => lrc::to_lrc(&doc),
    };
    std::fs::write(&path, content).map_err(|e| format!("写入导出文件失败：{e}"))?;
    Ok(path)
}

// ---------------------------------------------------------------------------
// Pipeline
// ---------------------------------------------------------------------------

#[tauri::command]
async fn discover_subtitle(app: AppHandle, id: String) -> Result<Option<SubtitleDoc>, String> {
    let state = app.state::<AppState>();
    let dir = state.data_dir.clone();
    {
        let mut running = state.running.lock().map_err(|_| "状态锁异常".to_string())?;
        if !running.insert(id.clone()) { return Err("这首歌正在处理中，请稍候".into()); }
    }
    let track = id.clone();
    let result = tauri::async_runtime::spawn_blocking(move || discovery::find(&dir, &track)).await
        .map_err(|_| "本机字幕查找未完成".to_string()).and_then(|r| r);
    if let Ok(mut running) = state.running.lock() { running.remove(&id); }
    if matches!(result, Ok(Some(_))) { let _ = app.emit("library:updated", ()); }
    result
}

#[tauri::command]
async fn run_job(
    app: AppHandle,
    id: String,
    force_asr: Option<bool>,
    skip_translate: Option<bool>,
    audio_confirmed: Option<bool>,
    approved: Option<Settings>,
) -> Result<PipelineResult, String> {
    let approved = approved.ok_or_else(|| "请确认当前服务".to_string())?;
    if audio_confirmed != Some(true) { return Err("识别前须确认上传此音频及可能产生的费用".into()); }
    let dir = app.state::<AppState>().data_dir.clone();
    {
        let st = app.state::<AppState>();
        let mut r = st.running.lock().map_err(|_| "状态锁异常".to_string())?;
        if r.contains(&id) {
            return Err("这首歌正在处理中，请稍候".into());
        }
        r.insert(id.clone());
    }
    let res = pipeline::run_pipeline(
        app.clone(),
        dir,
        id.clone(),
        force_asr.unwrap_or(false),
        skip_translate.unwrap_or(false),
        &approved,
    )
    .await;
    if let Ok(mut r) = app.state::<AppState>().running.lock() {
        r.remove(&id);
    }
    let _ = app.emit("library:updated", ());
    res
}

#[tauri::command]
async fn translate_subtitle(app: AppHandle, id: String, replace: Option<bool>, text_confirmed: Option<bool>, approved: Option<Settings>) -> Result<PipelineResult, String> {
    let approved = approved.ok_or_else(|| "请确认当前服务".to_string())?;
    if text_confirmed != Some(true) { return Err("请先确认发送歌词文本及可能产生的费用".into()); }
    let dir = app.state::<AppState>().data_dir.clone();
    {
        let st = app.state::<AppState>();
        let mut r = st.running.lock().map_err(|_| "状态锁异常".to_string())?;
        if r.contains(&id) {
            return Err("这首歌正在处理中，请稍候".into());
        }
        r.insert(id.clone());
    }
    let res = pipeline::translate_existing(app.clone(), dir, id.clone(), replace.unwrap_or(false), &approved).await;
    if let Ok(mut r) = app.state::<AppState>().running.lock() {
        r.remove(&id);
    }
    let _ = app.emit("library:updated", ());
    res
}

// ---------------------------------------------------------------------------
// BYOK keys & connection test
// ---------------------------------------------------------------------------

#[tauri::command]
fn api_key_status(key_ref: String, base_url: Option<String>) -> Result<KeyStatus,String> {
    let scoped = service_routes::credential_ref(&key_ref, base_url.as_deref().unwrap_or(""))?;
    Ok(keys::status(&scoped))
}

#[tauri::command]
fn api_key_set(key_ref: String, key: String, base_url: Option<String>) -> Result<KeyStatus, String> {
    let k = key.trim();
    if k.is_empty() {
        return Err("Key 不能为空".into());
    }
    let scoped = service_routes::credential_ref(&key_ref,base_url.as_deref().unwrap_or(""))?;
    keys::set_key(&scoped, k)?;
    Ok(keys::status(&scoped))
}

#[tauri::command]
fn api_key_delete(key_ref: String, base_url: Option<String>) -> Result<KeyStatus, String> {
    let scoped = service_routes::credential_ref(&key_ref,base_url.as_deref().unwrap_or(""))?;
    keys::delete_key(&scoped)?;
    Ok(keys::status(&scoped))
}

#[tauri::command]
async fn test_connection(
    kind: String,
    provider: String,
    base_url: String,
    model: String,
    key_ref: String,
) -> Result<String, String> {
    let namespace = match kind.as_str() { "asr" => "asr", "translate" => "tr", _ => return Err("未知的连接类型".into()) };
    let expected = format!("{namespace}:{provider}");
    if key_ref != expected { return Err("服务凭据不匹配".into()); }
    let scoped = service_routes::credential_ref(&expected,&base_url)?;
    let base = service_routes::effective_base(&provider,&base_url)?;
    let key = match keys::get_key(&scoped) {
        Ok(k) => k,
        Err(_) if provider == "custom" => String::new(),
        Err(e) => return Err(e),
    };
    match kind.as_str() {
        "asr" => providers::test_asr(&provider, &base, &model, &key).await,
        "translate" => providers::test_llm(&provider, &base, &model, &key).await,
        _ => Err("未知的连接类型".into()),
    }
}

// ---------------------------------------------------------------------------
// Overlay window
// ---------------------------------------------------------------------------

// NOTE: must be `async` — creating a webview from a synchronous command runs on
// the main thread and deadlocks the WebView2 message loop on Windows.
/// Overlay window size per font step (logical px): tall enough for a two-line
/// serif original plus its translation without clipping.
fn overlay_width(font_size: &str) -> f64 {
    match font_size {
        "s" => 600.0,
        "l" => 780.0,
        "xl" => 900.0,
        _ => 680.0,
    }
}

fn apply_overlay_width(win: &tauri::WebviewWindow, font_size: &str) {
    let w = overlay_width(font_size);
    let scale = win.scale_factor().unwrap_or(1.0);
    let h = win
        .inner_size()
        .map(|s| s.height as f64 / scale)
        .unwrap_or(120.0);
    let _ = win.set_size(tauri::LogicalSize::new(w, h));
}

/// Fit the overlay window height to the rendered card height (CSS px).
/// `current_css_height` is the webview viewport height before the resize; it
/// lets us convert CSS px to physical px regardless of Windows DPI scaling.
#[tauri::command]
fn overlay_fit_height(
    win: tauri::WebviewWindow,
    css_height: f64,
    current_css_height: f64,
) -> Result<(), String> {
    let inner = win.inner_size().map_err(|e| e.to_string())?;
    let factor = if current_css_height > 0.0 {
        inner.height as f64 / current_css_height
    } else {
        1.0
    };
    let h = (css_height.clamp(36.0, 520.0) * factor).round() as u32;
    win.set_size(tauri::PhysicalSize::new(inner.width, h))
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn overlay_open(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let settings = storage::load_settings(&state.data_dir);
    if let Some(win) = app.get_webview_window("overlay") {
        let _ = win.show();
        let _ = win.set_always_on_top(true);
        let _ = win.set_ignore_cursor_events(settings.overlay.locked);
        apply_overlay_width(&win, &settings.overlay.font_size);
    } else {
        let w = overlay_width(&settings.overlay.font_size);
        let b = WebviewWindowBuilder::new(&app, "overlay", WebviewUrl::App("index.html".into()))
            .title("FloatLyric")
            .inner_size(w, 120.0)
            .min_inner_size(420.0, 40.0)
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .skip_taskbar(true)
            .shadow(false)
            .resizable(false)
            .focused(false)
            .visible(true);
        let win = b.build().map_err(|e| format!("创建悬浮窗失败：{e}"))?;
        if let (Some(x), Some(y)) = (settings.overlay.x, settings.overlay.y) {
            let _ = win.set_position(tauri::PhysicalPosition::new(x, y));
        }
        let _ = win.set_ignore_cursor_events(settings.overlay.locked);
    }
    let _ = app.emit("overlay:settings", &settings.overlay);
    Ok(())
}

#[tauri::command]
fn overlay_hide(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("overlay") {
        let _ = win.hide();
    }
    Ok(())
}

#[tauri::command]
fn overlay_set_locked(
    app: AppHandle,
    state: State<AppState>,
    locked: bool,
) -> Result<OverlaySettings, String> {
    let mut settings = storage::load_settings(&state.data_dir);
    settings.overlay.locked = locked;
    storage::save_settings(&state.data_dir, &settings)?;
    if let Some(win) = app.get_webview_window("overlay") {
        let _ = win.set_ignore_cursor_events(locked);
    }
    let _ = app.emit("overlay:settings", &settings.overlay);
    Ok(settings.overlay)
}

#[tauri::command]
fn overlay_update(
    app: AppHandle,
    state: State<AppState>,
    overlay: OverlaySettings,
) -> Result<OverlaySettings, String> {
    let mut settings = storage::load_settings(&state.data_dir);
    let mut next = overlay;
    if next.x.is_none() {
        next.x = settings.overlay.x;
    }
    if next.y.is_none() {
        next.y = settings.overlay.y;
    }
    settings.overlay = next.clone();
    storage::save_settings(&state.data_dir, &settings)?;
    if let Some(win) = app.get_webview_window("overlay") {
        let _ = win.set_ignore_cursor_events(next.locked);
        apply_overlay_width(&win, &next.font_size);
    }
    let _ = app.emit("overlay:settings", &next);
    Ok(next)
}

#[tauri::command]
fn overlay_save_position(
    state: State<AppState>,
    x: i32,
    y: i32,
) -> Result<(), String> {
    let mut settings = storage::load_settings(&state.data_dir);
    settings.overlay.x = Some(x);
    settings.overlay.y = Some(y);
    storage::save_settings(&state.data_dir, &settings)
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| PathBuf::from("."));
            let _ = std::fs::create_dir_all(dir.join("subs"));
            app.manage(AppState {
                data_dir: dir,
                running: Mutex::new(HashSet::new()),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            save_settings,
            list_songs,
            get_song_artwork,
            import_songs,
            remove_song,
            get_subtitle,
            import_subtitle,
            save_subtitle,
            delete_subtitle,
            export_subtitle,
            discover_subtitle,
            run_job,
            translate_subtitle,
            api_key_status,
            api_key_set,
            api_key_delete,
            test_connection,
            overlay_open,
            overlay_hide,
            overlay_set_locked,
            overlay_update,
            overlay_fit_height,
            overlay_save_position
        ])
        .run(tauri::generate_context!())
        .expect("error while running FloatLyric");
}