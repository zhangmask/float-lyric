use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Song {
    pub id: String,
    pub path: String,
    #[serde(default)]
    pub file_name: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub artist: String,
    #[serde(default)]
    pub album: String,
    #[serde(default)]
    pub duration_ms: u64,
    #[serde(default)]
    pub added_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Line {
    pub t: u64,
    pub end: u64,
    pub text: String,
    pub translation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct SubtitleDoc {
    pub version: u32,
    pub hash: String,
    pub title: String,
    pub artist: String,
    /// lrclib | asr:<provider> | import:lrc | import:srt | manual
    pub source: String,
    pub source_lang: String,
    pub target_lang: String,
    pub translator: String,
    pub offset_ms: i64,
    pub lines: Vec<Line>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OverlaySettings {
    /// s | m | l | xl
    pub font_size: String,
    /// Logical pixels, independent of font size.
    pub width: u32,
    /// center | start
    pub alignment: String,
    /// 0.3 .. 1.0
    pub opacity: f64,
    /// bilingual | original | translation
    pub show: String,
    /// card | glass | text
    pub background: String,
    pub locked: bool,
    pub x: Option<i32>,
    pub y: Option<i32>,
}

impl Default for OverlaySettings {
    fn default() -> Self {
        Self {
            font_size: "m".into(),
            width: 560,
            alignment: "center".into(),
            opacity: 0.94,
            show: "bilingual".into(),
            background: "card".into(),
            locked: false,
            x: None,
            y: None,
        }
    }
}

/// Only explicitly changed controls are applied. Position is managed by the
/// native overlay window, not by a stale settings copy in either webview.
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OverlayPatch {
    pub font_size: Option<String>,
    pub width: Option<u32>,
    pub alignment: Option<String>,
    pub opacity: Option<f64>,
    pub show: Option<String>,
    pub background: Option<String>,
    pub locked: Option<bool>,
}

impl OverlaySettings {
    pub fn apply(&mut self, patch: OverlayPatch) -> Result<(), String> {
        if let Some(value) = patch.font_size {
            if !["s", "m", "l", "xl"].contains(&value.as_str()) { return Err("无效字号".into()); }
            self.font_size = value;
        }
        if let Some(value) = patch.width {
            self.width = value.clamp(320, 900);
        }
        if let Some(value) = patch.alignment {
            if !["center","start"].contains(&value.as_str()) {return Err("无效对齐方式".into());}
            self.alignment=value;
        }
        if let Some(value) = patch.opacity {
            if !value.is_finite() { return Err("无效不透明度".into()); }
            self.opacity = value.clamp(0.3, 1.0);
        }
        if let Some(value) = patch.show {
            if !["bilingual", "original", "translation"].contains(&value.as_str()) { return Err("无效显示内容".into()); }
            self.show = value;
        }
        if let Some(value) = patch.background {
            if !["card", "glass", "text"].contains(&value.as_str()) { return Err("无效背景".into()); }
            self.background = value;
        }
        if let Some(locked) = patch.locked { self.locked = locked; }
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub asr_provider: String,
    pub asr_model: String,
    pub asr_base_url: String,
    /// ISO-639-1 hint passed to the recognition service; empty = auto detect
    pub asr_language: String,
    pub translate_provider: String,
    pub translate_model: String,
    pub translate_base_url: String,
    pub target_lang: String,
    pub use_lrclib: bool,
    pub auto_translate: bool,
    /// system | on | off — whether UI motion follows the OS "reduce motion" setting
    pub motion: String,
    pub overlay: OverlaySettings,
    pub resume_playback: bool,
    pub playback_volume: f64,
    pub playback_rate: f64,
    pub end_action: String,
    pub lyric_font_size: String,
    pub lyric_show: String,
    pub lyric_alignment: String,
    pub offline_mode: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            asr_provider: "elevenlabs".into(),
            asr_model: "scribe_v2".into(),
            asr_base_url: String::new(),
            asr_language: String::new(),
            translate_provider: "glm".into(),
            translate_model: "glm-5.3-flash".into(),
            translate_base_url: String::new(),
            target_lang: crate::languages::DEFAULT_TARGET_LANGUAGE.into(),
            use_lrclib: true,
            auto_translate: true,
            motion: "system".into(),
            overlay: OverlaySettings::default(),
            resume_playback: true,
            playback_volume: 1.0,
            playback_rate: 1.0,
            end_action: "next".into(),
            lyric_font_size: "m".into(),
            lyric_show: "bilingual".into(),
            lyric_alignment: "start".into(),
            offline_mode: false,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SongView {
    #[serde(flatten)]
    pub song: Song,
    pub has_subtitle: bool,
    pub line_count: usize,
    pub has_translation: bool,
    pub source: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyStatus {
    pub has_key: bool,
    pub masked: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PipelineResult {
    pub subtitle: SubtitleDoc,
    pub warning: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobProgress {
    pub id: String,
    pub stage: String,
    pub percent: u32,
    pub message: String,
}
impl Settings {
    /// Sanitize old or hand-edited persisted preferences without changing service routes.
    pub fn normalize_preferences(&mut self) {
        self.target_lang=crate::languages::normalize_target_language(&self.target_lang);
        if !self.playback_volume.is_finite() { self.playback_volume=1.0; }
        if !self.playback_rate.is_finite() { self.playback_rate=1.0; }
        self.playback_volume=self.playback_volume.clamp(0.0,1.0);
        self.playback_rate=self.playback_rate.clamp(0.5,2.0);
        if !["next","stop"].contains(&self.end_action.as_str()) {self.end_action="next".into();}
        if !["s","m","l","xl"].contains(&self.lyric_font_size.as_str()) {self.lyric_font_size="m".into();}
        if !["bilingual","original","translation"].contains(&self.lyric_show.as_str()) {self.lyric_show="bilingual".into();}
        if !["start","center"].contains(&self.lyric_alignment.as_str()) {self.lyric_alignment="start".into();}
        if !["system","on","off"].contains(&self.motion.as_str()) {self.motion="system".into();}
    }
    pub fn require_online(&self) -> Result<(), String> {
        if self.offline_mode { Err("离线模式已开启；关闭后可手动确认联网操作。".into()) } else { Ok(()) }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all="camelCase", default)]
pub struct PlaybackState {
    pub track_id: Option<String>,
    pub position_ms: u64,
}
