use crate::models::{PlaybackState, Settings, Song, SubtitleDoc};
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
    atomic_write(&library_path(dir), s.as_bytes()).map_err(|e| format!("写入媒体库失败: {e}"))
}

pub fn load_settings(dir: &Path) -> Settings {
    let p = settings_path(dir);
    let mut settings = std::fs::read_to_string(&p).ok().and_then(|s| serde_json::from_str::<Settings>(&s).ok()).unwrap_or_default();
    settings.normalize_preferences();
    settings
}

pub fn network_offline(dir:&Path)->Result<bool,String>{
    match std::fs::read(settings_path(dir)){
        Ok(bytes)=>serde_json::from_slice::<Settings>(&bytes).map(|s|s.offline_mode).map_err(|_|"无法确认网络偏好，已暂停发送".into()),
        Err(e) if e.kind()==std::io::ErrorKind::NotFound=>Ok(false),
        Err(_)=>Err("无法读取网络偏好，已暂停发送".into()),
    }
}

pub fn save_settings(dir: &Path, st: &Settings) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| format!("创建数据目录失败: {e}"))?;
    let s = serde_json::to_string_pretty(st).map_err(|e| e.to_string())?;
    atomic_write(&settings_path(dir), s.as_bytes()).map_err(|e| format!("保存设置失败: {e}"))
}

pub fn load_subtitle(dir: &Path, id: &str) -> Option<SubtitleDoc> {
    let p = subtitle_json_path(dir, id);
    let s = std::fs::read_to_string(p).ok()?;
    serde_json::from_str::<SubtitleDoc>(&s).ok()
}

/// Interactive reads must distinguish absent subtitles from damaged or
/// unreadable ones; only a truly missing file may offer "create new".
pub fn load_subtitle_checked(dir: &Path, id: &str) -> Result<Option<SubtitleDoc>, String> {
    if id.len() != 40 || !id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) {
        return Err("无效的歌曲编号".into());
    }
    let p = subtitle_json_path(dir, id);
    let content = match std::fs::read_to_string(&p) {
        Ok(content) => content,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("无法读取已有字幕：{e}")),
    };
    // SubtitleDoc has serde defaults for backwards-compatible optional fields.
    // Require the identity and line array so {} and wrong-song files cannot
    // silently turn into apparently empty subtitles.
    let json: serde_json::Value = serde_json::from_str(&content)
        .map_err(|e| format!("已有字幕损坏：{e}"))?;
    if json.get("hash").and_then(|v| v.as_str()) != Some(id)
        || !json.get("lines").is_some_and(|v| v.is_array())
    {
        return Err("已有字幕编号或结构无效，请先恢复字幕文件".into());
    }
    serde_json::from_value(json)
        .map(Some)
        .map_err(|e| format!("已有字幕损坏：{e}"))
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
pub fn valid_id(id: &str) -> bool {
    id.len()==40 && id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

pub fn atomic_write(path: &Path, data: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    use std::sync::atomic::{AtomicU64, Ordering};
    static SEQ: AtomicU64=AtomicU64::new(0);
    let parent=path.parent().ok_or_else(||std::io::Error::other("invalid parent"))?;
    std::fs::create_dir_all(parent)?;
    let stamp=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_nanos();
    let temp=parent.join(format!(".floatlyric-write-{}-{stamp}-{}.tmp",std::process::id(),SEQ.fetch_add(1,Ordering::Relaxed)));
    let result=(||{
        let mut f=std::fs::OpenOptions::new().write(true).create_new(true).open(&temp)?;
        f.write_all(data)?;
        f.sync_all()?;
        drop(f);
        std::fs::rename(&temp,path)?;
        #[cfg(unix)] { let _=std::fs::File::open(parent).and_then(|f|f.sync_all()); }
        Ok(())
    })();
    if result.is_err() {let _=std::fs::remove_file(temp);}
    result
}

pub fn load_playback(dir:&Path) -> PlaybackState {
    let mut state: PlaybackState=std::fs::read(dir.join("playback.json")).ok().and_then(|s|serde_json::from_slice(&s).ok()).unwrap_or_default();
    normalize_playback(dir,&mut state);
    state
}

fn normalize_playback(dir:&Path, state:&mut PlaybackState) {
    if let Some(song)=state.track_id.as_deref().filter(|id|valid_id(id)).and_then(|id|load_library(dir).into_iter().find(|s|s.id==id)) {
        if song.duration_ms>0 {state.position_ms=state.position_ms.min(song.duration_ms);}
        else {state.position_ms=state.position_ms.min(24*60*60*1000);}
    } else {state.track_id=None;state.position_ms=0;}
}

pub fn save_playback(dir:&Path,mut state:PlaybackState)->Result<PlaybackState,String>{
    normalize_playback(dir,&mut state);
    let bytes=serde_json::to_vec(&state).map_err(|_|"播放进度格式异常")?;
    atomic_write(&dir.join("playback.json"),&bytes).map_err(|_|"保存播放进度失败")?;
    Ok(state)
}

#[cfg(test)]
mod subtitle_checked_tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    const ID: &str = "0123456789abcdef0123456789abcdef01234567";
    static SEQ: AtomicUsize = AtomicUsize::new(0);
    struct Fixture(PathBuf);
    impl Fixture {
        fn new() -> Self {
            let p = std::env::temp_dir().join(format!("float-sub-read-{}-{}", std::process::id(),
                SEQ.fetch_add(1, Ordering::Relaxed)));
            std::fs::create_dir(&p).unwrap();
            std::fs::create_dir(subs_dir(&p)).unwrap();
            Self(p)
        }
    }
    impl Drop for Fixture {
        fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); }
    }

    #[test]
    fn subtitle_checked_absence_and_valid_legacy_document() {
        let f = Fixture::new();
        assert!(load_subtitle_checked(&f.0, ID).unwrap().is_none());
        let p = subtitle_json_path(&f.0, ID);
        let legacy = serde_json::json!({"hash": ID, "lines":[{"text":"Synthetic subtitle"}]}).to_string();
        std::fs::write(&p, &legacy).unwrap();
        let doc = load_subtitle_checked(&f.0, ID).unwrap().unwrap();
        assert_eq!(doc.lines.len(), 1);
        assert_eq!(doc.lines[0].text, "Synthetic subtitle");
        assert_eq!(std::fs::read_to_string(&p).unwrap(), legacy);
        assert!(load_subtitle_checked(&f.0, "../untrusted").is_err());
    }

    #[test]
    fn subtitle_checked_corrupt_and_unreadable_are_errors_not_absence() {
        let f = Fixture::new();
        let p = subtitle_json_path(&f.0, ID);
        let wrong_id = serde_json::json!({"hash":"another-track","lines":[]}).to_string();
        let wrong_lines = serde_json::json!({"hash":ID,"lines":"broken"}).to_string();
        for content in ["{", "{}", "[]", "null", &wrong_id, &wrong_lines] {
            std::fs::write(&p, content).unwrap();
            assert!(load_subtitle_checked(&f.0, ID).is_err());
            assert_eq!(std::fs::read_to_string(&p).unwrap(), content);
        }
        std::fs::write(&p, [0xff, 0xfe]).unwrap();
        assert!(load_subtitle_checked(&f.0, ID).is_err());
        std::fs::remove_file(&p).unwrap();
        std::fs::create_dir(&p).unwrap();
        assert!(load_subtitle_checked(&f.0, ID).is_err());
        assert!(p.is_dir());
    }
}
