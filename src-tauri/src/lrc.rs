use crate::models::{Line, SubtitleDoc};

/// Parse "[mm:ss.xx]" / "[mm:ss.xxx]" / "[mm:ss]" / "[hh:mm:ss.xx]" -> ms
pub fn parse_tag_timestamp(tag: &str) -> Option<u64> {
    let t = tag.trim();
    if t.is_empty() {
        return None;
    }
    // only digits, ':' and '.' allowed
    if !t
        .chars()
        .all(|c| c.is_ascii_digit() || c == ':' || c == '.')
    {
        return None;
    }
    let parts: Vec<&str> = t.split(':').collect();
    if parts.len() < 2 || parts.len() > 3 {
        return None;
    }
    let (h, m, s) = match parts.len() {
        2 => (0u64, parts[0], parts[1]),
        _ => (
            parts[0].parse::<u64>().ok()?,
            parts[1],
            parts[2],
        ),
    };
    let m: u64 = m.parse().ok()?;
    let (sec, frac) = match s.split_once('.') {
        Some((a, b)) => (a, b),
        None => (s, ""),
    };
    let sec: u64 = sec.parse().ok()?;
    let ms: u64 = if frac.is_empty() {
        0
    } else {
        let digits: String = frac.chars().take(3).collect();
        let mut d = digits.clone();
        while d.len() < 3 {
            d.push('0');
        }
        d.parse().ok()?
    };
    Some(((h * 3600 + m * 60 + sec) * 1000) + ms)
}

fn strip_enhanced(text: &str) -> String {
    let mut out = String::new();
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '<' {
            // drop until '>'
            for d in chars.by_ref() {
                if d == '>' {
                    break;
                }
            }
        } else {
            out.push(c);
        }
    }
    out
}

/// Parse LRC text into lines. Consecutive lines with the same timestamp are
/// treated as original + translation (the common bilingual LRC convention).
pub fn parse_lrc(content: &str) -> Vec<Line> {
    let mut raw: Vec<(u64, String, usize)> = Vec::new();
    let mut order = 0usize;
    for raw_line in content.lines() {
        let line = raw_line.trim().trim_start_matches('\u{feff}').trim();
        if line.is_empty() {
            continue;
        }
        let mut rest = line;
        let mut times: Vec<u64> = Vec::new();
        loop {
            if !rest.starts_with('[') {
                break;
            }
            if let Some(end_idx) = rest.find(']') {
                let tag = &rest[1..end_idx];
                if let Some(ts) = parse_tag_timestamp(tag) {
                    times.push(ts);
                }
                rest = &rest[end_idx + 1..];
            } else {
                break;
            }
        }
        let text = strip_enhanced(rest).trim().to_string();
        for t in times {
            raw.push((t, text.clone(), order));
            order += 1;
        }
    }
    raw.sort_by(|a, b| a.0.cmp(&b.0).then(a.2.cmp(&b.2)));

    let mut lines: Vec<Line> = Vec::new();
    for (t, text, _) in raw {
        if let Some(last) = lines.last_mut() {
            if last.t == t {
                if last.text.is_empty() {
                    last.text = text;
                } else if last.translation.is_empty() && !text.is_empty() {
                    if text != last.text {
                        last.translation = text;
                    }
                } else if !text.is_empty() && text != last.text && text != last.translation {
                    if last.translation.is_empty() {
                        last.translation = text;
                    } else {
                        last.translation.push_str(" / ");
                        last.translation.push_str(&text);
                    }
                }
                continue;
            }
        }
        lines.push(Line {
            t,
            end: 0,
            text,
            translation: String::new(),
        });
    }
    finalize_lines(lines)
}

fn parse_srt_ts(s: &str) -> Option<u64> {
    // "00:00:01,000" (also accept '.')
    let t = s.trim().replace(',', ".");
    let parts: Vec<&str> = t.split(':').collect();
    if parts.len() != 3 {
        return None;
    }
    let h: u64 = parts[0].trim().parse().ok()?;
    let m: u64 = parts[1].trim().parse().ok()?;
    let (sec_s, ms_s) = parts[2].split_once('.').unwrap_or((parts[2], "0"));
    let sec: u64 = sec_s.trim().parse().ok()?;
    let ms_str: String = ms_s.trim().chars().take(3).collect();
    let mut d = ms_str.clone();
    while d.len() < 3 {
        d.push('0');
    }
    let ms: u64 = d.parse().ok()?;
    Some(((h * 3600 + m * 60 + sec) * 1000) + ms)
}

pub fn parse_srt(content: &str) -> Vec<Line> {
    let normalized = content.replace("\r\n", "\n").replace('\r', "\n");
    let mut lines: Vec<Line> = Vec::new();
    for block in normalized.split("\n\n") {
        let rows: Vec<&str> = block
            .lines()
            .map(|l| l.trim())
            .filter(|l| !l.is_empty())
            .collect();
        if rows.is_empty() {
            continue;
        }
        let time_idx = rows.iter().position(|r| r.contains("-->"));
        let Some(ti) = time_idx else { continue };
        let tparts: Vec<&str> = rows[ti].split("-->").collect();
        if tparts.len() != 2 {
            continue;
        }
        let (Some(t0), Some(t1)) = (parse_srt_ts(tparts[0]), parse_srt_ts(tparts[1])) else {
            continue;
        };
        let texts: Vec<&str> = rows[ti + 1..].to_vec();
        if texts.is_empty() {
            continue;
        }
        let (text, translation) = if texts.len() == 1 {
            (texts[0].to_string(), String::new())
        } else if texts.len() == 2 {
            (texts[0].to_string(), texts[1].to_string())
        } else {
            (texts[0].to_string(), texts[1..].join(" "))
        };
        lines.push(Line {
            t: t0,
            end: t1,
            text,
            translation,
        });
    }
    finalize_lines(lines)
}

/// Sort, drop fully empty lines, fix end times.
pub fn finalize_lines(mut lines: Vec<Line>) -> Vec<Line> {
    lines.retain(|l| !l.text.trim().is_empty() || !l.translation.trim().is_empty());
    lines.sort_by_key(|l| l.t);
    let n = lines.len();
    for i in 0..n {
        if lines[i].end <= lines[i].t {
            lines[i].end = if i + 1 < n && lines[i + 1].t > lines[i].t {
                lines[i + 1].t
            } else {
                lines[i].t + 4000
            };
        }
        if i + 1 < n && lines[i].end > lines[i + 1].t && lines[i + 1].t > lines[i].t {
            lines[i].end = lines[i + 1].t;
        }
    }
    lines
}

fn fmt_lrc_time(ms: u64) -> String {
    let total_cs = ms / 10;
    let cs = total_cs % 100;
    let total_s = total_cs / 100;
    let s = total_s % 60;
    let m = total_s / 60;
    format!("[{:02}:{:02}.{:02}]", m, s, cs)
}

fn fmt_srt_time(ms: u64) -> String {
    let ms_part = ms % 1000;
    let total_s = ms / 1000;
    let s = total_s % 60;
    let m = (total_s / 60) % 60;
    let h = total_s / 3600;
    format!("{:02}:{:02}:{:02},{:03}", h, m, s, ms_part)
}

fn apply_offset(t: u64, offset_ms: i64) -> u64 {
    let v = t as i64 + offset_ms;
    if v < 0 {
        0
    } else {
        v as u64
    }
}

pub fn to_lrc(doc: &SubtitleDoc) -> String {
    let mut out = String::new();
    if !doc.title.is_empty() {
        out.push_str(&format!("[ti:{}]\n", doc.title.replace('\n', " ")));
    }
    if !doc.artist.is_empty() {
        out.push_str(&format!("[ar:{}]\n", doc.artist.replace('\n', " ")));
    }
    out.push_str("[by:FloatLyric]\n");
    for l in &doc.lines {
        let t = apply_offset(l.t, doc.offset_ms);
        let text = l.text.replace('\n', " ");
        out.push_str(&format!("{}{}\n", fmt_lrc_time(t), text));
        if !l.translation.trim().is_empty() {
            let tr = l.translation.replace('\n', " ");
            out.push_str(&format!("{}{}\n", fmt_lrc_time(t), tr));
        }
    }
    out
}

pub fn to_srt(doc: &SubtitleDoc) -> Result<String, String> {
    let mut out = String::new();
    let mut number = 0;
    for l in &doc.lines {
        // Only imported SRT has explicit bounded intervals. A valid cue
        // ending at or before zero is absent from playback; do not revive
        // it with the fallback for an invalid duration.
        if matches!(doc.source.as_str(), "import:srt" | "asr:audioshake") && l.end > l.t
            && i128::from(l.end) + i128::from(doc.offset_ms) <= 0
        {
            continue;
        }
        let t0 = apply_offset(l.t, doc.offset_ms);
        let mut t1 = apply_offset(l.end, doc.offset_ms);
        if t1 <= t0 {
            t1 = t0 + 3000;
        }
        number += 1;
        out.push_str(&format!("{}\n", number));
        out.push_str(&format!(
            "{} --> {}\n",
            fmt_srt_time(t0),
            fmt_srt_time(t1)
        ));
        out.push_str(&l.text.replace('\n', " "));
        out.push('\n');
        if !l.translation.trim().is_empty() {
            out.push_str(&l.translation.replace('\n', " "));
            out.push('\n');
        }
        out.push('\n');
    }
    if matches!(doc.source.as_str(), "import:srt" | "asr:audioshake") && out.is_empty() {
        return Err("时间偏移后没有可见字幕可以导出，请调整字幕偏移".into());
    }
    Ok(out)
}

pub fn to_txt(doc: &SubtitleDoc) -> String {
    let mut out = String::new();
    for l in &doc.lines {
        out.push_str(&l.text);
        out.push('\n');
        if !l.translation.trim().is_empty() {
            out.push_str(&l.translation);
            out.push('\n');
        }
        out.push('\n');
    }
    out
}

/// Parse LLM-ish output like "[00:12.34] text" per line (used for Gemini ASR).
pub fn parse_timestamped_lines(text: &str) -> Vec<Line> {
    let mut lines: Vec<Line> = Vec::new();
    for raw in text.lines() {
        let s = raw.trim().trim_start_matches('-').trim().trim_start_matches('*').trim();
        if !s.starts_with('[') {
            continue;
        }
        let Some(close) = s.find(']') else { continue };
        let tag = &s[1..close];
        let Some(ts) = parse_tag_timestamp(tag) else {
            continue;
        };
        let body = s[close + 1..].trim().trim_start_matches(':').trim();
        if body.is_empty() {
            continue;
        }
        lines.push(Line {
            t: ts,
            end: 0,
            text: body.to_string(),
            translation: String::new(),
        });
    }
    finalize_lines(lines)
}
#[cfg(test)]
mod cue_timing_tests {
    use super::*;
    use std::{path::PathBuf, sync::atomic::{AtomicUsize, Ordering}};
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    const ID: &str = "0123456789abcdef0123456789abcdef01234567";
    struct Fixture(PathBuf);
    impl Fixture {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!(
                "float-srt-cues-{}-{}", std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed)
            ));
            std::fs::create_dir(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for Fixture {
        fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); }
    }
    fn intervals(lines: &[Line]) -> Vec<(u64, u64)> {
        lines.iter().map(|l| (l.t, l.end)).collect()
    }

    #[test]
    fn srt_import_text_edit_offset_reopen_and_export_preserve_explicit_intervals() {
        let raw = "1\n00:00:01,000 --> 00:00:03,000\nCue A\n甲\n\n2\n00:00:04,000 --> 00:00:07,000\nCue B\n乙\n\n3\n00:00:08,003 --> 00:00:08,115\nCue C\n丙\n";
        let mut doc = SubtitleDoc { version: 1, hash: ID.into(), source: "import:srt".into(),
            lines: parse_srt(raw), ..Default::default() };
        let expected = vec![(1000,3000),(4000,7000),(8003,8115)];
        assert_eq!(intervals(&doc.lines), expected);
        doc.lines[1].translation = "Edited translation".into();
        doc.offset_ms = 200;
        // This is the same finalize + storage path used by save_subtitle.
        doc.lines = finalize_lines(doc.lines);
        let fixture = Fixture::new();
        crate::storage::save_subtitle(&fixture.0, &doc).unwrap();
        let loaded = crate::storage::load_subtitle_checked(&fixture.0, ID).unwrap().unwrap();
        assert_eq!(intervals(&loaded.lines), expected);
        assert_eq!(loaded.offset_ms, 200);
        assert_eq!(loaded.lines[1].translation, "Edited translation");
        let export = to_srt(&loaded).unwrap();
        assert!(export.contains("00:00:01,200 --> 00:00:03,200"));
        assert!(export.contains("00:00:04,200 --> 00:00:07,200"));
        assert!(export.contains("00:00:08,203 --> 00:00:08,315"));
        assert_eq!(intervals(&parse_srt(&export)), vec![(1200,3200),(4200,7200),(8203,8315)]);
    }

    #[test]
    fn negative_offset_omits_wholly_clipped_and_renumbers_srt() {
        let raw = "1\n00:00:00,100 --> 00:00:00,150\nA\n\n2\n00:00:00,160 --> 00:00:00,180\nBoundary\n\n3\n00:00:00,180 --> 00:00:00,450\nB\n乙\n\n4\n00:00:00,800 --> 00:00:00,900\nC";
        let mut doc = SubtitleDoc { source: "import:srt".into(), offset_ms: -200,
            lines: parse_srt(raw), ..Default::default() };
        let expected = "1\n00:00:00,000 --> 00:00:00,250\nB\n乙\n\n2\n00:00:00,600 --> 00:00:00,700\nC\n\n";
        assert_eq!(to_srt(&doc).unwrap(), expected);
        assert_eq!(intervals(&parse_srt(expected)), vec![(0,250),(600,700)]);
        for delta in [0, 200] {
            doc.offset_ms = delta;
            let output = to_srt(&doc).unwrap();
            let shifted: Vec<_> = doc.lines.iter().map(|l| (l.t + delta as u64, l.end + delta as u64)).collect();
            assert_eq!(intervals(&parse_srt(&output)), shifted);
        }
        // A cue ending exactly at zero is invisible, not a zero-length
        // cue to be extended. This separate fixture avoids overlap clipping.
        let boundary = SubtitleDoc { source: "import:srt".into(), offset_ms: -200,
            lines: parse_srt("1\n00:00:00,100 --> 00:00:00,200\nBoundary"),
            ..Default::default() };
        assert!(to_srt(&boundary).unwrap_err().contains("没有可见字幕"));
        doc.offset_ms = -900;
        assert!(to_srt(&doc).unwrap_err().contains("没有可见字幕"));
        assert_eq!(doc.lines.len(), 4);
    }

    #[test]
    fn invalid_duration_and_legacy_source_keep_existing_export_fallback() {
        let mut doc = SubtitleDoc { source: "import:srt".into(), offset_ms: -200,
            lines: vec![Line { t: 100, end: 100, text: "Invalid".into(), translation: "".into() }],
            ..Default::default() };
        assert!(to_srt(&doc).unwrap().contains("00:00:00,000 --> 00:00:03,000"));
        doc.source = "import:lrc".into();
        doc.lines[0].end = 150;
        assert!(to_srt(&doc).unwrap().contains("00:00:00,000 --> 00:00:03,000"));
        assert!(to_lrc(&doc).contains("[00:00.00]Invalid"));
        doc.source = "asr:synthetic".into();
        assert!(to_srt(&doc).unwrap().contains("00:00:00,000 --> 00:00:03,000"));
    }

    #[test]
    fn lrc_inference_and_srt_retime_normalization_remain_compatible() {
        let mut lines = parse_lrc("[00:01.00]Cue A\n[00:01.00]甲\n[00:04.00]Cue B\n[00:09.00]Cue C");
        assert_eq!(intervals(&lines), vec![(1000,4000),(4000,9000),(9000,13000)]);
        assert_eq!(lines[0].translation, "甲");
        // A structural LRC edit supplies new start-derived bounds.
        lines.remove(1);
        for l in &mut lines { l.end = 0; }
        assert_eq!(intervals(&finalize_lines(lines)), vec![(1000,9000),(9000,13000)]);
        let mut explicit = parse_srt("1\n00:00:01,000 --> 00:00:03,000\nCue A\n\n2\n00:00:04,000 --> 00:00:07,000\nCue B");
        explicit[0].t = 2500;
        explicit[0].end = 4500;
        assert_eq!(intervals(&finalize_lines(explicit)), vec![(2500,4000),(4000,7000)]);
    }
}
