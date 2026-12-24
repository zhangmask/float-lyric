use crate::models::{Settings, Song, SubtitleDoc};
use std::path::{Path, PathBuf};

pub fn library_path(dir: &Path) -> PathBuf {
    dir.join("library.json")
}

pub fn settings_path(dir: &Path) -> PathBuf {
    dir.join("settings.json")
}

pub fn subs_dir(dir: &Path) -> PathBuf {
    dir.join("subs")
}

pub fn subtitle_json_path(dir: &Path, id: &str) -> PathBuf {
    subs_dir(dir).join(format!("{id}.json"))
}

pub fn subtitle_lrc_path(dir: &Path, id: &str) -> PathBuf {
    subs_dir(dir).join(format!("{id}.lrc"))
}

pub fn load_library(dir: &Path) -> Vec<Song> {
    let p = library_path(dir);
    match std::fs::read_to_string(&p) {
        Ok(s) => serde_json::from_str::<Vec<Song>>(&s).unwrap_or_default(),
        Err(_) => Vec::new(),
    }
}

pub fn save_library(dir: &Path, lib: &[Song]) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| format!("创建数据目录失败: {e}"))?;
    let s = serde_json::to_string_pretty(lib).map_err(|e| e.to_string())?;
    std::fs::write(library_path(dir), s).map_err(|e| format!("写入媒体库失败: {e}"))
}

pub fn load_settings(dir: &Path) -> Settings {
    let p = settings_path(dir);
    match std::fs::read_to_string(&p) {
        Ok(s) => serde_json::from_str::<Settings>(&s).unwrap_or_default(),
        Err(_) => Settings::default(),
    }
}

pub fn save_settings(dir: &Path, st: &Settings) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| format!("创建数据目录失败: {e}"))?;
    let s = serde_json::to_string_pretty(st).map_err(|e| e.to_string())?;
    std::fs::write(settings_path(dir), s).map_err(|e| format!("保存设置失败: {e}"))
}

pub fn load_subtitle(dir: &Path, id: &str) -> Option<SubtitleDoc> {
    let p = subtitle_json_path(dir, id);
    let s = std::fs::read_to_string(p).ok()?;
    serde_json::from_str::<SubtitleDoc>(&s).ok()
}

pub fn save_subtitle(dir: &Path, doc: &SubtitleDoc) -> Result<(), String> {
    std::fs::create_dir_all(subs_dir(dir)).map_err(|e| format!("创建字幕目录失败: {e}"))?;
    let mut d = doc.clone();
    if d.version == 0 {
        d.version = 1;
    }
    let json = serde_json::to_string_pretty(&d).map_err(|e| e.to_string())?;
    std::fs::write(subtitle_json_path(dir, &d.hash), json)
        .map_err(|e| format!("写入字幕缓存失败: {e}"))?;
    let lrc = crate::lrc::to_lrc(&d);
    std::fs::write(subtitle_lrc_path(dir, &d.hash), lrc)
        .map_err(|e| format!("写入 LRC 失败: {e}"))?;
    Ok(())
}

pub fn delete_subtitle(dir: &Path, id: &str) {
    let _ = std::fs::remove_file(subtitle_json_path(dir, id));
    let _ = std::fs::remove_file(subtitle_lrc_path(dir, id));
}