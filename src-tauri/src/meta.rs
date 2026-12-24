use lofty::prelude::*;
use lofty::probe::Probe;
use sha1::{Digest, Sha1};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

pub const AUDIO_EXTS: &[&str] = &[
    "mp3", "flac", "wav", "m4a", "ogg", "aac", "opus", "wma", "aiff", "aif",
];

pub struct Meta {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: u64,
}

/// sha1(size + first 1MB + last 1MB) -> hex
pub fn audio_hash(path: &Path) -> Result<String, String> {
    let meta = std::fs::metadata(path).map_err(|e| format!("读取文件信息失败: {e}"))?;
    let len = meta.len();
    let mut hasher = Sha1::new();
    hasher.update(len.to_le_bytes());
    let mut f = File::open(path).map_err(|e| format!("打开文件失败: {e}"))?;
    let chunk = 1024 * 1024usize;
    let mut buf = vec![0u8; chunk];
    let n = f.read(&mut buf).map_err(|e| format!("读取文件失败: {e}"))?;
    hasher.update(&buf[..n]);
    if len > chunk as u64 {
        let start = len.saturating_sub(chunk as u64);
        f.seek(SeekFrom::Start(start))
            .map_err(|e| format!("定位文件失败: {e}"))?;
        let n2 = f.read(&mut buf).map_err(|e| format!("读取文件失败: {e}"))?;
        hasher.update(&buf[..n2]);
    }
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(40);
    for b in digest {
        hex.push_str(&format!("{:02x}", b));
    }
    Ok(hex)
}

pub fn read_meta(path: &Path) -> Meta {
    let stem = path
        .file_stem()
        .map(|s| s.to_string_lossy().trim().to_string())
        .unwrap_or_default();
    let mut meta = Meta {
        title: stem.clone(),
        artist: String::new(),
        album: String::new(),
        duration_ms: 0,
    };

    // If the filename looks like "Artist - Title", use it as a fallback split.
    if let Some((a, t)) = stem.split_once(" - ") {
        if !a.trim().is_empty() && !t.trim().is_empty() {
            meta.artist = a.trim().to_string();
            meta.title = t.trim().to_string();
        }
    }

    if let Ok(probe) = Probe::open(path) {
        if let Ok(tagged) = probe.options(lofty::config::ParseOptions::new().read_cover_art(false)).read() {
            let props = tagged.properties();
            meta.duration_ms = props.duration().as_millis() as u64;
            let tag = tagged.primary_tag().or_else(|| tagged.first_tag());
            if let Some(tag) = tag {
                if let Some(t) = tag.title() {
                    let s = t.trim();
                    if !s.is_empty() {
                        meta.title = s.to_string();
                    }
                }
                if let Some(a) = tag.artist() {
                    let s = a.trim();
                    if !s.is_empty() {
                        meta.artist = s.to_string();
                    }
                }
                if let Some(a) = tag.album() {
                    let s = a.trim();
                    if !s.is_empty() {
                        meta.album = s.to_string();
                    }
                }
            }
        }
    }
    meta
}

pub fn mime_for(path: &Path) -> &'static str {
    match path
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default()
        .as_str()
    {
        "mp3" => "audio/mpeg",
        "flac" => "audio/flac",
        "wav" => "audio/wav",
        "m4a" => "audio/mp4",
        "ogg" | "opus" => "audio/ogg",
        "aac" => "audio/aac",
        "wma" => "audio/x-ms-wma",
        "aiff" | "aif" => "audio/aiff",
        _ => "application/octet-stream",
    }
}