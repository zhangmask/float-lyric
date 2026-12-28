//! A bounded, offline first stage. Only inspect sidecars adjacent to the one
//! library track the listener selected; no directory walk, network or inference.
use crate::{lrc, models::{Song, SubtitleDoc}, storage};
use std::{fs, io::Read, path::Path};

const LIMIT: u64 = 2 * 1024 * 1024;

fn sidecar(song: &Song) -> Result<Option<SubtitleDoc>, String> {
    if song.path.is_empty(){return Ok(None)}
    let audio = Path::new(&song.path);
    for ext in ["lrc", "srt", "LRC", "SRT"] {
        let path = audio.with_extension(ext);
        let meta = match fs::symlink_metadata(&path) {
            Ok(meta) => meta,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            Err(_) => return Err("无法读取同名字幕，请检查权限或手动导入".into()),
        };
        if !meta.file_type().is_file() || meta.len() > LIMIT { continue; }
        let mut bytes = Vec::new();
        fs::File::open(&path).and_then(|f| f.take(LIMIT + 1).read_to_end(&mut bytes))
            .map_err(|_| "同名字幕读取失败，请手动导入".to_string())?;
        if bytes.len() as u64 > LIMIT { continue; }
        let Ok(text) = std::str::from_utf8(&bytes) else { continue };
        let format = ext.to_ascii_lowercase();
        let lines = if format == "srt" { lrc::parse_srt(text) } else { lrc::parse_lrc(text) };
        if lines.is_empty() || lines.iter().all(|l| l.text.trim().is_empty()) { continue; }
        return Ok(Some(SubtitleDoc { version: 1, hash: song.id.clone(),
            title: song.title.clone(), artist: song.artist.clone(), source: format!("import:{format}"),
            source_lang: String::new(), target_lang: String::new(), translator: String::new(),
            offset_ms: 0, lines }));
    }
    Ok(None)
}

pub fn find(dir: &Path, id: &str) -> Result<Option<SubtitleDoc>, String> {
    let song = storage::load_library(dir).into_iter().find(|s| s.id == id)
        .ok_or_else(|| "歌曲不在媒体库中".to_string())?;
    if let Some(doc) = storage::load_subtitle_checked(dir, id)? {
        if doc.lines.iter().any(|line| !line.text.trim().is_empty()) { return Ok(Some(doc)); }
    }
    if let Some(doc) = sidecar(&song)? {
        storage::save_subtitle(dir, &doc)?;
        return Ok(Some(doc));
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_only_named_timed_sidecars_and_preserves_explicit_srt_ends() {
        let folder = std::env::temp_dir().join(format!("floatlyric-sidecar-{}-{:?}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir(&folder).unwrap();
        let song = Song { id: "fixture".into(), path: folder.join("demo.wav").to_string_lossy().into(), file_name: "demo.wav".into(), title: "Demo".into(), artist: String::new(), album: String::new(), duration_ms: 8000, added_at: 0 };
        fs::write(folder.join("other.lrc"), "[00:01.00]Not this track").unwrap();
        assert!(sidecar(&song).unwrap().is_none());
        fs::write(folder.join("demo.srt"), "1\n00:00:01,300 --> 00:00:02,700\nDas Fenster ist offen.\n").unwrap();
        let d = sidecar(&song).unwrap().unwrap();
        assert_eq!((d.source.as_str(), d.lines[0].t, d.lines[0].end), ("import:srt", 1300, 2700));
        fs::remove_dir_all(folder).unwrap();
    }
}
