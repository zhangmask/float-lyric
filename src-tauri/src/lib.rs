mod artwork;
mod discovery;
mod keys;
mod lrc;
mod meta;
mod models;
mod languages;
mod pipeline;
mod providers;
mod storage;
mod data_management;
mod service_routes;

use models::*;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};

pub struct AppState {
    pub data_dir: PathBuf,
    pub running: Mutex<HashSet<String>>,
    pub settings_lock: Mutex<()>,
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
    let _guard = state.settings_lock.lock().unwrap_or_else(|e| e.into_inner());
    storage::load_settings(&state.data_dir)
}

#[tauri::command]
fn save_settings(state: State<AppState>, mut settings: Settings) -> Result<Settings, String> {
    let _guard = state.settings_lock.lock().map_err(|_| "设置状态异常")?;
    // General settings edits must not overwrite a detached window's newer controls or location.
    settings.overlay = storage::load_settings(&state.data_dir).overlay;
    settings.normalize_preferences();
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
    let _guard = state.settings_lock.lock().map_err(|_| "数据状态异常")?;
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
        if let Some(existing)=lib.iter_mut().find(|s|s.id==hash) {
            // A pathless restored index is a placeholder, not permission to read
            // the imported backup's private path. Explicit re-import relinks it.
            if existing.path.is_empty() || !Path::new(&existing.path).is_file() {
                existing.path=p;
                existing.file_name=path.file_name().map(|s|s.to_string_lossy().into_owned()).unwrap_or_default();
                changed=true;
            }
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
        let _=app.emit("library:updated",());
    }
    Ok(lib
        .into_iter()
        .map(|s| view_of(dir, s))
        .collect::<Vec<SongView>>())
}

#[tauri::command]
fn remove_song(state: State<AppState>, id: String) -> Result<Vec<SongView>, String> {
    let _guard=state.settings_lock.lock().map_err(|_|"数据状态异常")?;
    let mut lib = storage::load_library(&state.data_dir);
    lib.retain(|s| s.id != id);
    storage::save_library(&state.data_dir, &lib)?;
    Ok(lib
        .into_iter()
        .map(|s| view_of(&state.data_dir, s))
        .collect())
}

// ---------------------------------------------------------------------------
// Local data and playback preferences
// ---------------------------------------------------------------------------

fn main_only(window:&tauri::WebviewWindow)->Result<(),String>{
    if window.label()!="main"{Err("此操作只能从主窗口执行".into())}else{Ok(())}
}

#[tauri::command]
fn get_playback_state(state:State<AppState>)->PlaybackState{
    let _guard=state.settings_lock.lock().unwrap_or_else(|e|e.into_inner());
    storage::load_playback(&state.data_dir)
}
#[tauri::command]
fn save_playback_state(window:tauri::WebviewWindow, app:AppHandle,state:PlaybackState)->Result<PlaybackState,String>{
    main_only(&window)?;let st=app.state::<AppState>();let _guard=st.settings_lock.lock().map_err(|_|"播放状态异常")?;
    storage::save_playback(&st.data_dir,state)
}
#[tauri::command]
fn data_usage(window:tauri::WebviewWindow,state:State<AppState>)->Result<data_management::DataUsage,String>{
    main_only(&window)?;let _guard=state.settings_lock.lock().map_err(|_|"数据状态异常")?;
    data_management::data_usage(&state.data_dir)
}
fn launch_local_target(target:&std::ffi::OsStr,is_url:bool)->Result<(),String>{
    // No shell expansion; URLs are selected only from the hard-coded official list.
    #[cfg(target_os="windows")]
    let mut command=if is_url{let mut c=std::process::Command::new("rundll32.exe");c.arg("url.dll,FileProtocolHandler");c}else{std::process::Command::new("explorer.exe")};
    #[cfg(target_os="macos")] let mut command=std::process::Command::new("open");
    #[cfg(target_os="linux")] let mut command=std::process::Command::new("xdg-open");
    #[cfg(any(target_os="windows",target_os="macos",target_os="linux"))]
    {let _=is_url;command.arg(target).spawn().map_err(|_|"系统未能打开此位置或链接")?;Ok(())}
    #[cfg(not(any(target_os="windows",target_os="macos",target_os="linux")))]
    {let _=(target,is_url);Err("此平台尚未支持打开外部位置".into())}
}
#[tauri::command]
fn open_data_directory(window:tauri::WebviewWindow,state:State<AppState>)->Result<(),String>{
    main_only(&window)?;
    std::fs::create_dir_all(&state.data_dir).map_err(|_|"无法打开数据目录")?;
    launch_local_target(state.data_dir.as_os_str(),false)
}
#[tauri::command]
fn export_data_backup(window:tauri::WebviewWindow,state:State<AppState>,path:String,include_paths:bool)->Result<data_management::BackupCounts,String>{
    main_only(&window)?;
    let running=state.running.lock().map_err(|_|"数据状态异常")?;
    if !running.is_empty(){return Err("请等待当前识别或字幕操作完成后再备份".into());}
    let _guard=state.settings_lock.lock().map_err(|_|"数据状态异常")?;
    data_management::export_backup(&state.data_dir,Path::new(&path),include_paths)
}
#[tauri::command]
fn preview_data_backup(window:tauri::WebviewWindow,state:State<AppState>,path:String)->Result<data_management::Preview,String>{
    main_only(&window)?;
    let running=state.running.lock().map_err(|_|"数据状态异常")?;
    if !running.is_empty(){return Err("请等待当前字幕操作完成后再恢复".into());}
    let _guard=state.settings_lock.lock().map_err(|_|"数据状态异常")?;
    data_management::preview_backup(&state.data_dir,Path::new(&path))
}
#[tauri::command]
fn restore_data_backup(window:tauri::WebviewWindow,app:AppHandle,path:String,confirmation_token:String,restore_settings:bool)->Result<data_management::RestoreResult,String>{
    main_only(&window)?;let state=app.state::<AppState>();
    let result={
        let running=state.running.lock().map_err(|_|"数据状态异常")?;
        if !running.is_empty(){return Err("请等待当前字幕操作完成后再恢复".into());}
        let _guard=state.settings_lock.lock().map_err(|_|"数据状态异常")?;
        data_management::restore_backup(&state.data_dir,Path::new(&path),&confirmation_token,restore_settings)?
    };
    let _=app.emit("library:updated",());
    if restore_settings{let _=app.emit("settings:restored",());}
    Ok(result)
}
#[tauri::command]
async fn scan_audio_folder(window:tauri::WebviewWindow,path:String)->Result<data_management::FolderScan,String>{
    main_only(&window)?;
    tauri::async_runtime::spawn_blocking(move||data_management::scan_audio_folder(Path::new(&path))).await.map_err(|_|"文件夹扫描未完成".to_string())?
}
#[tauri::command]
fn batch_export_subtitles(window:tauri::WebviewWindow,state:State<AppState>,path:String,format:String)->Result<data_management::BatchExport,String>{
    main_only(&window)?;
    let running=state.running.lock().map_err(|_|"数据状态异常")?;
    if !running.is_empty(){return Err("请等待字幕操作完成后再导出".into())}
    let _guard=state.settings_lock.lock().map_err(|_|"数据状态异常")?;
    data_management::batch_export_subtitles(&state.data_dir,Path::new(&path),&format)
}
#[tauri::command]
fn clear_temporary_cache(window:tauri::WebviewWindow)->Result<data_management::CacheResult,String>{
    main_only(&window)?;Ok(data_management::clear_temporary_cache())
}
#[tauri::command]
fn app_info(window:tauri::WebviewWindow)->Result<data_management::AppInfo,String>{main_only(&window)?;Ok(data_management::app_info())}
#[tauri::command]
fn diagnostic_info(window:tauri::WebviewWindow)->Result<String,String>{main_only(&window)?;Ok(data_management::diagnostic_info(env!("CARGO_PKG_VERSION")))}
#[tauri::command]
fn save_diagnostic(window:tauri::WebviewWindow,path:String)->Result<(),String>{
    main_only(&window)?;data_management::save_diagnostic(Path::new(&path),env!("CARGO_PKG_VERSION"))
}
#[tauri::command]
fn open_official_link(window:tauri::WebviewWindow,kind:String)->Result<(),String>{
    main_only(&window)?;let info=data_management::app_info();
    let url=match kind.as_str(){"release"=>info.release_url,"feedback"=>info.feedback_url,"help"=>info.help_url,_=>return Err("无效的官方链接".into())};
    launch_local_target(std::ffi::OsStr::new(&url),true)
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
    let _guard=state.settings_lock.lock().map_err(|_|"数据状态异常")?;
    if !storage::valid_id(&id){return Err("无效的歌曲编号".into())}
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
    let _guard=state.settings_lock.lock().map_err(|_|"数据状态异常")?;
    if !storage::valid_id(&doc.hash){return Err("无效的歌曲编号".into())}
    doc.lines = lrc::finalize_lines(doc.lines);
    storage::save_subtitle(&state.data_dir, &doc)?;
    Ok(doc)
}

#[tauri::command]
fn delete_subtitle(state: State<AppState>, id: String) -> Result<(), String> {
    let _guard=state.settings_lock.lock().map_err(|_|"数据状态异常")?;
    if !storage::valid_id(&id){return Err("无效的歌曲编号".into())}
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
    let doc = storage::load_subtitle_checked(&state.data_dir, &id)?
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
    app: AppHandle,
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
    service_routes::require_route(storage::network_offline(&app.state::<AppState>().data_dir)?,&provider,&base)?;
    let key = match keys::get_key(&scoped) {
        Ok(k) => k,
        Err(_) if provider == "custom" => String::new(),
        Err(e) => return Err(e),
    };
    service_routes::require_route(storage::network_offline(&app.state::<AppState>().data_dir)?,&provider,&base)?;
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
fn overlay_width(width: u32) -> f64 { width.clamp(320,900) as f64 }

/// Work in physical desktop coordinates so negative-origin monitors and
/// mixed DPI are safe. Clamp both dimensions to the usable work area.
fn safe_overlay_position(
    area: (i32, i32, u32, u32), size: (u32, u32), saved: Option<(i32, i32)>,
    scale: f64,
) -> (i32, i32) {
    let (left, top, aw, ah) = area;
    let max_x = left.saturating_add(aw.saturating_sub(size.0) as i32);
    let max_y = top.saturating_add(ah.saturating_sub(size.1) as i32);
    let margin = (32.0 * scale).round() as i32;
    let (x, y) = saved.unwrap_or((
        left.saturating_add(aw.saturating_sub(size.0) as i32 / 2),
        max_y.saturating_sub(margin),
    ));
    (x.clamp(left, max_x), y.clamp(top, max_y))
}

fn overlay_monitor(win: &tauri::WebviewWindow, saved: Option<(i32, i32)>) -> Option<tauri::window::Monitor> {
    if let Some((x,y)) = saved {
        if let Ok(Some(m)) = win.monitor_from_point(x as f64, y as f64) { return Some(m); }
    }
    win.current_monitor().ok().flatten().or_else(|| win.primary_monitor().ok().flatten())
}

fn arrange_overlay(win: &tauri::WebviewWindow, width: u32, saved: Option<(i32,i32)>) -> Result<(), String> {
    let Some(m) = overlay_monitor(win, saved) else { return Ok(()) };
    let area = m.work_area();
    let scale = m.scale_factor().max(0.5);
    let w = ((overlay_width(width)*scale).round() as u32).min(area.size.width.saturating_sub(16).max(1));
    let h = win.inner_size().map_err(|e| e.to_string())?.height.min(area.size.height).max(1);
    if win.inner_size().map_err(|e| e.to_string())?.width != w {
        win.set_size(tauri::PhysicalSize::new(w,h)).map_err(|e|e.to_string())?;
    }
    let p = safe_overlay_position((area.position.x,area.position.y,area.size.width,area.size.height),(w,h),saved,scale);
    win.set_position(tauri::PhysicalPosition::new(p.0,p.1)).map_err(|e|e.to_string())
}

fn actual_position(win: &tauri::WebviewWindow) -> Option<(i32,i32)> {
    win.outer_position().ok().map(|p|(p.x,p.y))
}
fn persist_overlay_position(app: &AppHandle, win: &tauri::WebviewWindow) {
    if let Some((x,y))=actual_position(win) {
        let state=app.state::<AppState>();
        if let Ok(_guard)=state.settings_lock.lock() {
            let mut s=storage::load_settings(&state.data_dir);
            s.overlay.x=Some(x); s.overlay.y=Some(y);
            let _=storage::save_settings(&state.data_dir,&s);
        };
    }
}

/// Fit to content and keep the card on-screen, including when a new lyric is
/// longer than the last one. Only the detached window may resize itself.
#[tauri::command]
fn overlay_fit_height(win: tauri::WebviewWindow, css_height: f64, current_css_height: f64) -> Result<(), String> {
    if win.label() != "overlay" { return Err("无效悬浮窗口".into()); }
    if !css_height.is_finite() || !current_css_height.is_finite() || css_height <= 0.0 {return Err("无效窗口尺寸".into())}
    let inner=win.inner_size().map_err(|e|e.to_string())?;
    let factor=if current_css_height>0.0 {inner.height as f64/current_css_height} else {win.scale_factor().unwrap_or(1.0)};
    let mut h=(css_height.clamp(36.0,600.0)*factor).round() as u32;
    if let Some(m)=overlay_monitor(&win, actual_position(&win)) {
        let area=m.work_area();
        h=h.min(area.size.height).max(1);
        if h.abs_diff(inner.height)<=1 {return Ok(())}
        let saved=actual_position(&win).map(|(x,y)|{
            // If docked near the bottom, grow upward rather than covering the taskbar.
            let bottom=area.position.y as i64+area.size.height as i64;
            let gap=bottom-y as i64-inner.height as i64;
            if gap>=0 && gap<=(80.0*m.scale_factor()) as i64 {
                (x,y.saturating_add(inner.height as i32-h as i32))
            } else {(x,y)}
        });
        let (x,y)=safe_overlay_position((area.position.x,area.position.y,area.size.width,area.size.height),(inner.width,h),saved,m.scale_factor());
        win.set_size(tauri::PhysicalSize::new(inner.width,h)).map_err(|e|e.to_string())?;
        return win.set_position(tauri::PhysicalPosition::new(x,y)).map_err(|e|e.to_string())
    }
    win.set_size(tauri::PhysicalSize::new(inner.width,h)).map_err(|e|e.to_string())
}

#[tauri::command]
async fn overlay_open(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let settings={
        let _guard=state.settings_lock.lock().map_err(|_|"设置状态异常")?;
        storage::load_settings(&state.data_dir)
    };
    let win=if let Some(win)=app.get_webview_window("overlay") {win} else {
        WebviewWindowBuilder::new(&app,"overlay",WebviewUrl::App("index.html".into()))
            .title("FloatLyric · 悬浮字幕")
            .inner_size(overlay_width(settings.overlay.width),140.0)
            .min_inner_size(280.0,36.0)
            .decorations(false).transparent(true).always_on_top(true)
            .skip_taskbar(true).shadow(false).resizable(false).focused(false).visible(false)
            .build().map_err(|e|format!("创建悬浮窗失败：{e}"))?
    };
    let mut saved=settings.overlay.x.zip(settings.overlay.y);
    // A disconnected monitor must not strand an invisible, locked window.
    if let Some((x,y))=saved {
        if win.monitor_from_point(x as f64,y as f64).ok().flatten().is_none(){saved=None;}
    }
    arrange_overlay(&win,settings.overlay.width,saved)?;
    win.set_always_on_top(true).map_err(|e|e.to_string())?;
    win.set_ignore_cursor_events(settings.overlay.locked).map_err(|e|e.to_string())?;
    win.show().map_err(|e|e.to_string())?;
    let _=app.emit("overlay:settings",&settings.overlay);
    Ok(())
}

#[tauri::command]
fn overlay_hide(app: AppHandle) -> Result<(), String> {
    if let Some(win)=app.get_webview_window("overlay") {
        persist_overlay_position(&app,&win);
        win.hide().map_err(|e|e.to_string())?;
    }
    let _=app.emit("overlay:hidden",());
    Ok(())
}

fn apply_overlay_patch(app: &AppHandle,state: &AppState, patch: OverlayPatch) -> Result<OverlaySettings,String> {
    let (next,width_changed,lock_changed)={
        let _guard=state.settings_lock.lock().map_err(|_|"设置状态异常")?;
        let mut settings=storage::load_settings(&state.data_dir);
        let before_width=settings.overlay.width;
        let before_lock=settings.overlay.locked;
        settings.overlay.apply(patch)?;
        storage::save_settings(&state.data_dir,&settings)?;
        let width_changed=before_width!=settings.overlay.width;
        let lock_changed=before_lock!=settings.overlay.locked;
        (settings.overlay,width_changed,lock_changed)
    };
    if let Some(win)=app.get_webview_window("overlay") {
        if width_changed {arrange_overlay(&win,next.width,actual_position(&win))?;}
        if lock_changed {win.set_ignore_cursor_events(next.locked).map_err(|e|e.to_string())?;}
    }
    let _=app.emit("overlay:settings",&next);
    Ok(next)
}

#[tauri::command]
fn overlay_set_locked(app:AppHandle,state:State<AppState>,locked:bool) -> Result<OverlaySettings,String> {
    apply_overlay_patch(&app,&state,OverlayPatch{locked:Some(locked),..Default::default()})
}
#[tauri::command]
fn overlay_update(app:AppHandle,state:State<AppState>,overlay:OverlayPatch) -> Result<OverlaySettings,String> {
    apply_overlay_patch(&app,&state,overlay)
}
#[tauri::command]
fn overlay_save_position(win:tauri::WebviewWindow,state:State<AppState>,x:i32,y:i32) -> Result<(),String> {
    if win.label()!="overlay" {return Err("无效悬浮窗口".into())}
    let _guard=state.settings_lock.lock().map_err(|_|"设置状态异常")?;
    let mut settings=storage::load_settings(&state.data_dir);
    // Read current native coordinates; a delayed movement event cannot restore an older location.
    let (x,y)=actual_position(&win).unwrap_or((x,y));
    settings.overlay.x=Some(x);settings.overlay.y=Some(y);
    storage::save_settings(&state.data_dir,&settings)
}
#[tauri::command]
fn overlay_reset_position(app:AppHandle,state:State<AppState>) -> Result<OverlaySettings,String> {
    let next={
        let _guard=state.settings_lock.lock().map_err(|_|"设置状态异常")?;
        let mut settings=storage::load_settings(&state.data_dir);
        settings.overlay.x=None;settings.overlay.y=None;
        storage::save_settings(&state.data_dir,&settings)?;
        settings.overlay
    };
    if let Some(win)=app.get_webview_window("overlay") {arrange_overlay(&win,next.width,None)?;}
    let _=app.emit("overlay:settings",&next);
    Ok(next)
}

#[cfg(test)]
mod overlay_geometry_tests {
    use super::*;
    #[test] fn position_is_restored_or_clamped_including_negative_monitor_origin() {
        assert_eq!(safe_overlay_position((-1920,0,1920,1040),(840,180),None,1.5),(-1380,812));
        assert_eq!(safe_overlay_position((-1920,0,1920,1040),(840,180),Some((-80,970)),1.5),(-840,860));
        assert_eq!(safe_overlay_position((0,0,640,400),(900,650),Some((900,-80)),1.0),(0,0));
    }
    #[test] fn partial_overlay_changes_never_erase_other_preferences() {
        let mut o=OverlaySettings::default();
        o.x=Some(-900);o.y=Some(600);o.opacity=0.65;
        o.apply(OverlayPatch{width:Some(380),..Default::default()}).unwrap();
        o.apply(OverlayPatch{locked:Some(true),..Default::default()}).unwrap();
        assert_eq!((o.width,o.x,o.y,o.opacity,o.locked),(380,Some(-900),Some(600),0.65,true));
    }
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
            data_management::recover_pending(&dir).map_err(std::io::Error::other)?;
            app.manage(AppState {
                data_dir: dir,
                running: Mutex::new(HashSet::new()),
                settings_lock: Mutex::new(()),
            });
            Ok(())
        })
        .on_window_event(|window,event| {
            if let tauri::WindowEvent::CloseRequested{api,..}=event {
                if window.label()=="overlay" {
                    api.prevent_close();
                    if let Some(win)=window.app_handle().get_webview_window("overlay") {
                        persist_overlay_position(window.app_handle(),&win);
                        let _=win.hide();
                    }
                    let _=window.app_handle().emit("overlay:hidden",());
                } else if window.label()=="main" {
                    if let Some(win)=window.app_handle().get_webview_window("overlay") {
                        persist_overlay_position(window.app_handle(),&win);
                        let _=win.destroy();
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            save_settings,
            get_playback_state,
            save_playback_state,
            data_usage,
            open_data_directory,
            export_data_backup,
            preview_data_backup,
            restore_data_backup,
            clear_temporary_cache,
            scan_audio_folder,
            batch_export_subtitles,
            app_info,
            diagnostic_info,
            save_diagnostic,
            open_official_link,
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
            overlay_save_position,
            overlay_reset_position
        ])
        .run(tauri::generate_context!())
        .expect("error while running FloatLyric");
}