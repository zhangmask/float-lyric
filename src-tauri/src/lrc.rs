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

pub fn to_srt(doc: &SubtitleDoc) -> String {
    let mut out = String::new();
    for (i, l) in doc.lines.iter().enumerate() {
        let t0 = apply_offset(l.t, doc.offset_ms);
        let mut t1 = apply_offset(l.end, doc.offset_ms);
        if t1 <= t0 {
            t1 = t0 + 3000;
        }
        out.push_str(&format!("{}\n", i + 1));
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
    out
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