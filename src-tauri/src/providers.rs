use crate::lrc;
use crate::meta::mime_for;
use crate::models::Line;
use base64::Engine;
use serde_json::{json, Value};
use std::path::Path;
use std::time::Duration;

const UA: &str = "FloatLyric/0.1.0";

pub fn provider_base(provider: &str) -> &'static str {
    match provider {
        "elevenlabs" => "https://api.elevenlabs.io/v1",
        "mai" | "openrouter" => "https://openrouter.ai/api/v1",
        "openai" => "https://api.openai.com/v1",
        "groq" => "https://api.groq.com/openai/v1",
        "gemini" => "https://generativelanguage.googleapis.com/v1beta",
        "glm" => "https://open.bigmodel.cn/api/paas/v4",
        "deepseek" => "https://api.deepseek.com/v1",
        "qwen" => "https://dashscope.aliyuncs.com/compatible-mode/v1",
        "kimi" => "https://api.moonshot.cn/v1",
        _ => "",
    }
}

fn http_client(timeout_secs: u64) -> reqwest::Client {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .connect_timeout(Duration::from_secs(20))
        .user_agent(UA)
        .build()
        .unwrap_or_else(|_| reqwest::Client::new())
}

fn net_err(e: reqwest::Error) -> String {
    if e.is_timeout() {
        "请求超时，请检查网络或稍后重试".into()
    } else if e.is_connect() {
        format!("无法连接服务商（网络或代理问题）：{e}")
    } else {
        format!("网络请求失败：{e}")
    }
}

fn err_from_response(status: u16, body: &str) -> String {
    let mut detail = String::new();
    if let Ok(v) = serde_json::from_str::<Value>(body) {
        detail = v["error"]["message"]
            .as_str()
            .or_else(|| v["message"].as_str())
            .or_else(|| v["error"].as_str())
            .or_else(|| v["detail"].as_str())
            .unwrap_or("")
            .to_string();
    }
    if detail.is_empty() {
        detail = body.chars().take(200).collect::<String>().replace('\n', " ");
    }
    let suffix = if detail.trim().is_empty() {
        String::new()
    } else {
        format!("：{}", detail.trim())
    };
    match status {
        400 => format!("请求被拒绝（400）{suffix}"),
        401 => format!("API Key 无效或已过期（401）{suffix}"),
        402 => format!("余额或额度不足（402）{suffix}"),
        403 => format!("没有权限或 Key 被禁用（403）{suffix}"),
        404 => format!("接口地址或模型名不存在（404）{suffix}"),
        413 => "音频文件太大（413），请换用支持更大文件的识别服务商".to_string(),
        429 => format!("请求过于频繁或额度用尽（429）{suffix}"),
        500..=599 => format!("服务商暂时出错（{status}）{suffix}"),
        _ => format!("请求失败（{status}）{suffix}"),
    }
}

fn is_cjk(c: char) -> bool {
    ('\u{3000}'..='\u{9fff}').contains(&c)
        || ('\u{f900}'..='\u{faff}').contains(&c)
        || ('\u{ff00}'..='\u{ffef}').contains(&c)
}

fn push_word(buf: &mut String, w: &str) {
    let w = w.trim();
    if w.is_empty() {
        return;
    }
    if buf.is_empty() {
        buf.push_str(w);
        return;
    }
    let prev = buf.chars().last().unwrap();
    let cur = w.chars().next().unwrap();
    if is_cjk(prev) || is_cjk(cur) {
        buf.push_str(w);
    } else {
        buf.push(' ');
        buf.push_str(w);
    }
}

/// Group word-level timestamps into subtitle lines.
fn group_words(words: &[(f64, f64, String)], fallback_text: &str) -> Vec<Line> {
    let mut lines: Vec<Line> = Vec::new();
    let mut cur = String::new();
    let mut start = 0f64;
    let mut end = 0f64;
    let mut prev_end = 0f64;
    let mut count = 0usize;
    for (s, e, w) in words {
        let gap = if count == 0 { 0.0 } else { *s - prev_end };
        if count > 0 && (gap > 0.9 || cur.chars().count() >= 52) {
            let text = cur.trim().to_string();
            if !text.is_empty() {
                lines.push(Line {
                    t: (start * 1000.0).max(0.0) as u64,
                    end: (end * 1000.0).max(0.0) as u64,
                    text,
                    translation: String::new(),
                });
            }
            cur.clear();
            count = 0;
        }
        if count == 0 {
            start = *s;
        }
        push_word(&mut cur, w);
        end = *e;
        prev_end = *e;
        count += 1;
    }
    if count > 0 && !cur.trim().is_empty() {
        lines.push(Line {
            t: (start * 1000.0).max(0.0) as u64,
            end: (end * 1000.0).max(0.0) as u64,
            text: cur.trim().to_string(),
            translation: String::new(),
        });
    }
    if lines.is_empty() && !fallback_text.trim().is_empty() {
        lines.push(Line {
            t: 0,
            end: 0,
            text: fallback_text.trim().to_string(),
            translation: String::new(),
        });
    }
    lrc::finalize_lines(lines)
}

// ---------------------------------------------------------------------------
// ASR
// ---------------------------------------------------------------------------

pub async fn transcribe(
    provider: &str,
    base: &str,
    model: &str,
    key: &str,
    path: &Path,
    _duration_ms: u64,
    language: &str,
) -> Result<(String, Vec<Line>), String> {
    // Local / self-hosted OpenAI-compatible servers usually have no API key.
    if key.trim().is_empty() && provider != "custom" {
        return Err("还没有填写识别服务的 API Key".into());
    }
    if base.trim().is_empty() {
        return Err("没有配置识别服务的接口地址（Base URL）".into());
    }
    match provider {
        "elevenlabs" => asr_elevenlabs(base, model, key, path).await,
        "gemini" => asr_gemini(base, model, key, path).await,
        _ => asr_openai_compat(base, model, key, path, provider == "custom", language).await,
    }
}

async fn asr_elevenlabs(
    base: &str,
    model: &str,
    key: &str,
    path: &Path,
) -> Result<(String, Vec<Line>), String> {
    let bytes = std::fs::read(path).map_err(|e| format!("读取音频失败：{e}"))?;
    let name = path
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "audio.mp3".into());
    let part = reqwest::multipart::Part::bytes(bytes)
        .file_name(name)
        .mime_str(mime_for(path))
        .map_err(|e| e.to_string())?;
    let model_id = if model.trim().is_empty() {
        "scribe_v2"
    } else {
        model.trim()
    };
    let form = reqwest::multipart::Form::new()
        .part("file", part)
        .text("model_id", model_id.to_string());
    let url = format!("{}/speech-to-text", base.trim_end_matches('/'));
    let client = http_client(600);
    let resp = client
        .post(url)
        .header("xi-api-key", key)
        .multipart(form)
        .send()
        .await
        .map_err(net_err)?;
    let status = resp.status().as_u16();
    let text = resp.text().await.map_err(net_err)?;
    if !(200..300).contains(&status) {
        return Err(err_from_response(status, &text));
    }
    let v: Value = serde_json::from_str(&text)
        .map_err(|e| format!("ElevenLabs 返回格式异常：{e}"))?;
    let lang = v["language_code"].as_str().unwrap_or("").to_string();
    let mut words: Vec<(f64, f64, String)> = Vec::new();
    if let Some(arr) = v["words"].as_array() {
        for w in arr {
            let ty = w["type"].as_str().unwrap_or("word");
            if ty != "word" {
                continue;
            }
            let s = w["text"].as_str().unwrap_or("").to_string();
            if s.trim().is_empty() {
                continue;
            }
            let st = w["start"].as_f64().unwrap_or(0.0);
            let en = w["end"].as_f64().unwrap_or(st);
            words.push((st, en, s));
        }
    }
    let lines = group_words(&words, v["text"].as_str().unwrap_or(""));
    if lines.is_empty() {
        return Err("ElevenLabs 没有返回可用的歌词文本".into());
    }
    Ok((lang, lines))
}

async fn asr_openai_compat(
    base: &str,
    model: &str,
    key: &str,
    path: &Path,
    local: bool,
    language: &str,
) -> Result<(String, Vec<Line>), String> {
    let bytes = std::fs::read(path).map_err(|e| format!("读取音频失败：{e}"))?;
    let name = path
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "audio.mp3".into());
    let part = reqwest::multipart::Part::bytes(bytes)
        .file_name(name)
        .mime_str(mime_for(path))
        .map_err(|e| e.to_string())?;
    let mut form = reqwest::multipart::Form::new()
        .part("file", part)
        .text("response_format", "verbose_json");
    if !model.trim().is_empty() {
        form = form.text("model", model.trim().to_string());
    }
    if local {
        // Standard OpenAI extension: ask for word-level times so lines can break at pauses.
        // Servers that don't support it ignore the field.
        form = form.text("timestamp_granularities[]", "word");
    }
    // Explicit language hint: Whisper's own auto-detect only listens to the first 30 s, which is
    // often a pure instrumental intro in songs and makes it guess a random language.
    if !language.trim().is_empty() {
        form = form.text("language", language.trim().to_string());
    }
    let url = format!("{}/audio/transcriptions", base.trim_end_matches('/'));
    let client = http_client(600);
    let mut req = client.post(url).multipart(form);
    if !key.trim().is_empty() {
        req = req.bearer_auth(key);
    }
    let resp = req.send().await.map_err(net_err)?;
    let status = resp.status().as_u16();
    let text = resp.text().await.map_err(net_err)?;
    if !(200..300).contains(&status) {
        return Err(err_from_response(status, &text));
    }
    let v: Value = serde_json::from_str(&text)
        .map_err(|e| format!("识别服务返回格式异常：{e}"))?;
    let lang = v["language"].as_str().unwrap_or("").to_string();
    let mut out: Vec<Line> = Vec::new();
    // 1) `segments` are line-like when each one is short (local Whisper without VAD often
    //    returns exactly one lyric line per segment).
    let mut coarse = false;
    if let Some(segs) = v["segments"].as_array() {
        for s in segs {
            let start = s["start"].as_f64().unwrap_or(0.0);
            let end = s["end"].as_f64().unwrap_or(start);
            if end - start > 12.0 {
                coarse = true;
            }
            let t = s["text"].as_str().unwrap_or("").trim().to_string();
            if t.is_empty() {
                continue;
            }
            out.push(Line {
                t: (start * 1000.0).max(0.0) as u64,
                end: (end * 1000.0).max(0.0) as u64,
                text: t,
                translation: String::new(),
            });
        }
    }
    // 2) No segments, or some segment spans >12 s (typical when a local server has VAD on,
    //    which merges lines and can skip quiet outros): rebuild lines from word timestamps,
    //    breaking at pauses >0.9 s or 52 characters — the same rule as the ElevenLabs path.
    if out.is_empty() || coarse {
        if let Some(ws) = v["words"].as_array() {
            let mut words: Vec<(f64, f64, String)> = Vec::new();
            for w in ws {
                let s = w["word"]
                    .as_str()
                    .or_else(|| w["text"].as_str())
                    .unwrap_or("")
                    .to_string();
                if s.trim().is_empty() {
                    continue;
                }
                let st = w["start"].as_f64().unwrap_or(0.0);
                let en = w["end"].as_f64().unwrap_or(st);
                words.push((st, en, s));
            }
            if !words.is_empty() {
                out = group_words(&words, v["text"].as_str().unwrap_or(""));
            }
        }
    }
    if out.is_empty() {
        let t = v["text"].as_str().unwrap_or("").trim().to_string();
        if !t.is_empty() {
            out.push(Line {
                t: 0,
                end: 0,
                text: t,
                translation: String::new(),
            });
        }
    }
    if out.is_empty() {
        return Err("识别服务没有返回歌词文本（该服务商可能不支持 verbose_json 时间戳，请换一个服务商）".into());
    }
    Ok((lang, lrc::finalize_lines(out)))
}

async fn asr_gemini(
    base: &str,
    model: &str,
    key: &str,
    path: &Path,
) -> Result<(String, Vec<Line>), String> {
    let model = if model.trim().is_empty() {
        "gemini-3.5-flash"
    } else {
        model.trim()
    };
    let bytes = std::fs::read(path).map_err(|e| format!("读取音频失败：{e}"))?;
    let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
    let mime = mime_for(path);
    let prompt = "你是歌词转写器。请把这段歌曲音频里的歌词按演唱顺序逐行转写为原文（保持原语言，不要翻译、不要润色）。每行前面加时间戳，格式严格为 [mm:ss.xx]，例如：[00:12.34] 歌词文本。只输出歌词行，不要序号、解释或 Markdown 代码块。";
    let body = json!({
        "contents": [{
            "role": "user",
            "parts": [
                {"inline_data": {"mime_type": mime, "data": b64}},
                {"text": prompt}
            ]
        }],
        "generationConfig": {"temperature": 0}
    });
    let url = format!(
        "{}/models/{}:generateContent",
        base.trim_end_matches('/'),
        model
    );
    let client = http_client(600);
    let resp = client
        .post(url)
        .header("x-goog-api-key", key)
        .json(&body)
        .send()
        .await
        .map_err(net_err)?;
    let status = resp.status().as_u16();
    let text = resp.text().await.map_err(net_err)?;
    if !(200..300).contains(&status) {
        return Err(err_from_response(status, &text));
    }
    let v: Value = serde_json::from_str(&text)
        .map_err(|e| format!("Gemini 返回格式异常：{e}"))?;
    let mut content = String::new();
    if let Some(parts) = v["candidates"][0]["content"]["parts"].as_array() {
        for p in parts {
            if let Some(t) = p["text"].as_str() {
                content.push_str(t);
                content.push('\n');
            }
        }
    }
    let lines = lrc::parse_timestamped_lines(&content);
    if lines.is_empty() {
        return Err("Gemini 没有返回带时间戳的歌词（可能被安全策略拦截或格式不符），请重试或换服务商".into());
    }
    Ok((String::new(), lines))
}

// ---------------------------------------------------------------------------
// Translation (OpenAI-compatible chat completions)
// ---------------------------------------------------------------------------

async fn chat_completion(
    client: &reqwest::Client,
    base: &str,
    model: &str,
    key: &str,
    system: &str,
    user: &str,
) -> Result<String, String> {
    let body = json!({
        "model": model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user}
        ],
        "temperature": 0.3,
        "stream": false
    });
    let url = format!("{}/chat/completions", base.trim_end_matches('/'));
    let mut req = client.post(url).json(&body);
    if !key.trim().is_empty() {
        req = req.bearer_auth(key);
    }
    let resp = req.send().await.map_err(net_err)?;
    let status = resp.status().as_u16();
    let text = resp.text().await.map_err(net_err)?;
    if !(200..300).contains(&status) {
        return Err(err_from_response(status, &text));
    }
    let v: Value = serde_json::from_str(&text)
        .map_err(|e| format!("翻译服务返回格式异常：{e}"))?;
    let content = v["choices"][0]["message"]["content"]
        .as_str()
        .unwrap_or("")
        .to_string();
    if content.trim().is_empty() {
        return Err("翻译模型返回内容为空".into());
    }
    Ok(content)
}

fn parse_json_string_array(content: &str) -> Option<Vec<String>> {
    let mut t = content.trim();
    if let Some(rest) = t.strip_prefix("```") {
        // strip ```json or ```
        let rest = rest.strip_prefix("json").unwrap_or(rest);
        t = rest.trim();
        if let Some(end) = t.rfind("```") {
            t = &t[..end];
        }
        t = t.trim();
    }
    let start = t.find('[')?;
    let end = t.rfind(']')?;
    if end < start {
        return None;
    }
    let v: Value = serde_json::from_str(&t[start..=end]).ok()?;
    let arr = v.as_array()?;
    let mut out = Vec::with_capacity(arr.len());
    for x in arr {
        out.push(match x {
            Value::String(s) => s.clone(),
            Value::Null => String::new(),
            other => other.to_string(),
        });
    }
    Some(out)
}

fn parse_translation_fallback(content: &str) -> Vec<String> {
    let mut out = Vec::new();
    for raw in content.lines() {
        let mut s: String = raw.trim().to_string();
        if s.is_empty() || s.starts_with("```") || s == "[" || s == "]" {
            continue;
        }
        // strip leading [12] / 12. / 12、 / 12)
        if s.starts_with('[') {
            if let Some(i) = s.find(']') {
                let head = s[1..i].to_string();
                if head.chars().all(|c| c.is_ascii_digit()) {
                    s = s[i + 1..].trim().to_string();
                }
            }
        }
        let chars: Vec<char> = s.chars().collect();
        let mut k = 0;
        while k < chars.len() && chars[k].is_ascii_digit() {
            k += 1;
        }
        if k > 0 && k < chars.len() && (chars[k] == '.' || chars[k] == '、' || chars[k] == ')') {
            s = chars[k + 1..].iter().collect::<String>().trim().to_string();
        }
        let cleaned = s.trim().trim_end_matches(',').trim().trim_matches('"');
        if !cleaned.is_empty() {
            out.push(cleaned.to_string());
        }
    }
    out
}

pub async fn translate(
    provider: &str,
    base: &str,
    model: &str,
    key: &str,
    target_lang: &str,
    title: &str,
    artist: &str,
    texts: &[String],
) -> Result<Vec<String>, String> {
    if texts.is_empty() {
        return Ok(Vec::new());
    }
    if key.trim().is_empty() && provider != "custom" {
        return Err("还没有填写翻译服务的 API Key".into());
    }
    let client = http_client(240);
    let mut result: Vec<String> = Vec::with_capacity(texts.len());
    for chunk in texts.chunks(50) {
        let n = chunk.len();
        let mut numbered = String::new();
        for (i, t) in chunk.iter().enumerate() {
            numbered.push_str(&format!("[{}] {}\n", i + 1, t.replace('\n', " ")));
        }
        let sys = format!(
            "你是专业歌词翻译。把用户给出的歌词逐行翻译成{target_lang}。规则：1) 严格保持行数和顺序，不合并不拆分不遗漏；2) 只输出一个 JSON 字符串数组，数组长度必须是 {n}，第 i 个元素是第 i 行译文；3) 不要输出任何解释或 Markdown 代码块；4) 译文自然、贴近原意，可保留人名和专有名词原文。"
        );
        let user = format!(
            "歌曲：{} — {}\n歌词：\n{}",
            if title.trim().is_empty() { "未知" } else { title.trim() },
            if artist.trim().is_empty() { "未知" } else { artist.trim() },
            numbered
        );
        let content = chat_completion(&client, base, model, key, &sys, &user).await?;
        let mut parsed = parse_json_string_array(&content).filter(|v| v.len() == n);
        if parsed.is_none() {
            let fb = parse_translation_fallback(&content);
            if fb.len() == n {
                parsed = Some(fb);
            }
        }
        if parsed.is_none() {
            let user2 = format!(
                "请只输出 JSON 字符串数组（长度必须为 {n}），不要输出任何其他文字。\n{}",
                user
            );
            let c2 = chat_completion(&client, base, model, key, &sys, &user2).await?;
            parsed = parse_json_string_array(&c2).filter(|v| v.len() == n);
            if parsed.is_none() {
                return Err("翻译结果行数不一致或无法解析（已重试一次）".into());
            }
        }
        result.extend(parsed.unwrap());
    }
    Ok(result)
}

// ---------------------------------------------------------------------------
// LRCLIB lookup
// ---------------------------------------------------------------------------

pub async fn lrclib_lookup(
    title: &str,
    artist: &str,
    duration_ms: u64,
) -> Result<Option<Vec<Line>>, String> {
    if title.trim().is_empty() {
        return Ok(None);
    }
    let client = http_client(20);
    let mut req = client
        .get("https://lrclib.net/api/search")
        .query(&[("track_name", title.trim())]);
    if !artist.trim().is_empty() {
        req = req.query(&[("artist_name", artist.trim())]);
    }
    let resp = req
        .header("User-Agent", UA)
        .send()
        .await
        .map_err(net_err)?;
    let status = resp.status().as_u16();
    let text = resp.text().await.map_err(net_err)?;
    if !(200..300).contains(&status) {
        return Err(err_from_response(status, &text));
    }
    let arr: Vec<Value> = serde_json::from_str(&text)
        .map_err(|e| format!("歌词库返回格式异常：{e}"))?;
    let mut best: Option<(u64, String)> = None;
    for item in &arr {
        let Some(synced) = item["syncedLyrics"].as_str() else {
            continue;
        };
        if synced.trim().is_empty() {
            continue;
        }
        let dur_ms = (item["duration"].as_f64().unwrap_or(0.0) * 1000.0) as i64;
        let diff = if duration_ms > 0 {
            (dur_ms - duration_ms as i64).unsigned_abs()
        } else {
            0
        };
        let better = match &best {
            None => true,
            Some((d, _)) => diff < *d,
        };
        if better {
            best = Some((diff, synced.to_string()));
        }
    }
    let Some((diff, synced)) = best else {
        return Ok(None);
    };
    // If the closest candidate is way off in duration, don't trust it.
    if duration_ms > 0 && diff > 20_000 {
        return Ok(None);
    }
    let lines = lrc::parse_lrc(&synced);
    if lines.is_empty() {
        Ok(None)
    } else {
        Ok(Some(lines))
    }
}

// ---------------------------------------------------------------------------
// Connection tests
// ---------------------------------------------------------------------------

async fn read_status(resp: reqwest::Response) -> Result<(u16, String), String> {
    let status = resp.status().as_u16();
    let text = resp.text().await.map_err(net_err)?;
    Ok((status, text))
}

pub async fn test_asr(provider: &str, base: &str, _model: &str, key: &str) -> Result<String, String> {
    if key.trim().is_empty() && provider != "custom" {
        return Err("还没有填写 API Key".into());
    }
    if base.trim().is_empty() {
        return Err("没有配置接口地址".into());
    }
    let client = http_client(30);
    match provider {
        "elevenlabs" => {
            let url = format!("{}/user", base.trim_end_matches('/'));
            let resp = client
                .get(url)
                .header("xi-api-key", key)
                .send()
                .await
                .map_err(net_err)?;
            let (status, text) = read_status(resp).await?;
            if (200..300).contains(&status) {
                Ok("ElevenLabs 连接成功".into())
            } else {
                Err(err_from_response(status, &text))
            }
        }
        "gemini" => {
            let url = format!("{}/models", base.trim_end_matches('/'));
            let resp = client
                .get(url)
                .header("x-goog-api-key", key)
                .send()
                .await
                .map_err(net_err)?;
            let (status, text) = read_status(resp).await?;
            if (200..300).contains(&status) {
                Ok("Gemini 连接成功".into())
            } else {
                Err(err_from_response(status, &text))
            }
        }
        _ => {
            let url = format!("{}/models", base.trim_end_matches('/'));
            let mut req = client.get(url);
            if !key.trim().is_empty() {
                req = req.bearer_auth(key);
            }
            let resp = req.send().await.map_err(net_err)?;
            let (status, text) = read_status(resp).await?;
            if (200..300).contains(&status) {
                Ok("连接成功".into())
            } else {
                Err(err_from_response(status, &text))
            }
        }
    }
}

pub async fn test_llm(provider: &str, base: &str, model: &str, key: &str) -> Result<String, String> {
    if key.trim().is_empty() && provider != "custom" {
        return Err("还没有填写 API Key".into());
    }
    if base.trim().is_empty() {
        return Err("没有配置接口地址".into());
    }
    if model.trim().is_empty() {
        return Err("没有填写模型名".into());
    }
    let client = http_client(60);
    let out = chat_completion(&client, base, model, key, "你是连接测试助手。", "只回复：OK").await?;
    let brief: String = out.trim().chars().take(20).collect();
    Ok(format!("连接成功（模型回复：{}）", brief))
}