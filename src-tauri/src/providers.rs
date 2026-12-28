use crate::lrc;
use crate::meta::mime_for;
use crate::models::Line;
use crate::service_routes::normalize_base;
#[path = "audioshake.rs"] mod audioshake;
use base64::Engine;
use serde_json::{json, Value};
use std::path::Path;
use std::time::Duration;

const UA: &str = "FloatLyric/0.1.0";

pub fn provider_base(provider: &str) -> &'static str {
    match provider {
        "audioshake" => "https://api.audioshake.ai",
        "elevenlabs" => "https://api.elevenlabs.io/v1",
        "mai" | "openrouter" => "https://openrouter.ai/api/v1",
        "openai" => "https://api.openai.com/v1",
        "groq" => "https://api.groq.com/openai/v1",
        "gemini" => "https://generativelanguage.googleapis.com/v1beta",
        "glm" => "https://open.bigmodel.cn/api/paas/v4",
        "deepseek" => "https://api.deepseek.com",
        "qwen" => "https://dashscope.aliyuncs.com/compatible-mode/v1",
        "kimi" => "https://api.moonshot.cn/v1",
        _ => "",
    }
}

fn http_client(timeout_secs: u64, base: &str) -> Result<reqwest::Client, String> {
    let mut builder = reqwest::Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .connect_timeout(Duration::from_secs(20))
        .user_agent(UA)
        // Never transfer audio or credentials to an unconfirmed redirect.
        .redirect(reqwest::redirect::Policy::none())
        .retry(reqwest::retry::never());
    if let Ok(url) = reqwest::Url::parse(base) {
        if matches!(url.host_str(), Some("127.0.0.1" | "[::1]" | "localhost")) {
            builder = builder.no_proxy();
        }
    }
    builder.build().map_err(|_| "无法初始化网络连接".into())
}

fn net_err(e: reqwest::Error) -> String {
    // reqwest errors may include signed URLs. Never display the URL or response text.
    if e.is_timeout() {
        "请求超时，请检查网络或稍后重试".into()
    } else if e.is_connect() {
        "无法连接服务商，请检查网络或代理设置".into()
    } else {
        "网络请求失败，请检查服务状态".into()
    }
}

fn err_from_response(status: u16, _body: &str) -> String {
    // Providers may echo credentials, signed URLs and input. Show only status.
    match status {
        300..=399 => "服务返回重定向；为保护音频和密钥，未自动转发".into(),
        400 => "请求被拒绝（400），请检查模型及接口格式".into(),
        401 => "API Key 无效或已过期（401）".into(),
        402 => "余额或额度不足（402）".into(),
        403 => "没有权限或 Key 被禁用（403）".into(),
        404 => "接口地址或模型名不存在（404）".into(),
        413 => "音频文件太大（413），请换用支持更大文件的识别服务商".into(),
        429 => "请求过于频繁或额度用尽（429）".into(),
        500..=599 => format!("服务商暂时出错（{status}）"),
        _ => format!("请求失败（{status}）"),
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
fn group_words(words: &[(f64, f64, String)], _fallback_text: &str) -> Vec<Line> {
    let mut lines: Vec<Line> = Vec::new();
    let mut cur = String::new();
    let mut start = 0f64;
    let mut end = 0f64;
    let mut prev_end = 0f64;
    let mut count = 0usize;
    for (s, e, w) in words {
        if !valid_timing(*s, *e) { continue; }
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
    lrc::finalize_lines(lines)
}

// ---------------------------------------------------------------------------
// ASR
// ---------------------------------------------------------------------------

fn valid_timing(start: f64, end: f64) -> bool {
    start.is_finite() && end.is_finite() && start >= 0.0 && end > start && end <= 24.0 * 3600.0
}

fn check_asr_model(provider: &str, model: &str) -> Result<(), String> {
    match provider {
        "openai" if model.trim() != "whisper-1" => Err("此 OpenAI 识别模型不返回当前需要的歌词时间戳。请选择 whisper-1（旧版）或其他带时间戳的服务。".into()),
        "audioshake" if model.trim() != "alignment" => Err("AudioShake 歌词请使用 alignment 模型。".into()),
        "audioshake" | "elevenlabs" | "gemini" | "mai" | "groq" | "openai" | "custom" => Ok(()),
        _ => Err("未知识别服务，请选择受支持的供应商或 OpenAI 兼容自定义接口。".into()),
    }
}

pub async fn transcribe(
    provider: &str,
    base: &str,
    model: &str,
    key: &str,
    path: &Path,
    duration_ms: u64,
    language: &str,
) -> Result<(String, Vec<Line>), String> {
    transcribe_guarded(provider,base,model,key,path,duration_ms,language,&||Ok(())).await
}

pub async fn transcribe_guarded(
    provider:&str,base:&str,model:&str,key:&str,path:&Path,duration_ms:u64,language:&str,
    guard:&(dyn Fn()->Result<(),String>+Sync),
)->Result<(String,Vec<Line>),String>{
    guard()?;
    check_asr_model(provider, model)?;
    let normalized = normalize_base(base)?;
    let base = normalized.as_str();
    // Local / self-hosted OpenAI-compatible servers usually have no API key.
    if key.trim().is_empty() && provider != "custom" {
        return Err("还没有填写识别服务的 API Key".into());
    }
    if base.trim().is_empty() {
        return Err("没有配置识别服务的接口地址（Base URL）".into());
    }
    match provider {
        "audioshake" => audioshake::transcribe_guarded(base, key, path, duration_ms, language, guard).await,
        "elevenlabs" => asr_elevenlabs(base, model, key, path,guard).await,
        "gemini" => asr_gemini(base, model, key, path,guard).await,
        _ => asr_openai_compat(base, model, key, path, provider == "custom" || provider == "openai" || provider == "groq", language,guard).await,
    }
}

async fn asr_elevenlabs(
    base: &str,
    model: &str,
    key: &str,
    path: &Path,
    guard:&(dyn Fn()->Result<(),String>+Sync),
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
    let client = http_client(600, base)?;
    guard()?;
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
            if let (Some(st), Some(en)) = (w["start"].as_f64(), w["end"].as_f64()) {
                if valid_timing(st, en) { words.push((st, en, s)); }
            }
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
    guard:&(dyn Fn()->Result<(),String>+Sync),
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
    let client = http_client(600, base)?;
    let mut req = client.post(url).multipart(form);
    if !key.trim().is_empty() {
        req = req.bearer_auth(key);
    }
    guard()?;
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
            let (Some(start), Some(end)) = (s["start"].as_f64(), s["end"].as_f64()) else { continue; };
            if !valid_timing(start, end) { continue; }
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
                if let (Some(st), Some(en)) = (w["start"].as_f64(), w["end"].as_f64()) {
                    if valid_timing(st,en) { words.push((st,en,s)); }
                }
            }
            if !words.is_empty() {
                out = group_words(&words, v["text"].as_str().unwrap_or(""));
            }
        }
    }
    if out.is_empty() {
        return Err("识别服务没有返回有效的歌词时间戳；未生成伪造字幕。请选择带时间戳的模型或服务。".into());
    }
    Ok((lang, lrc::finalize_lines(out)))
}

async fn asr_gemini(
    base: &str,
    model: &str,
    key: &str,
    path: &Path,
    guard:&(dyn Fn()->Result<(),String>+Sync),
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
    let client = http_client(600, base)?;
    guard()?;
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

/// Only the exact official OpenAI-compatible DeepSeek endpoint accepts these
/// provider-specific fields. Size the upper limit to the actual lyric batch.
fn chat_body(base: &str, model: &str, system: &str, user: &str) -> Value {
    let mut body = json!({
        "model": model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user}
        ],
        "temperature": 0.3,
        "stream": false
    });
    if matches!(base.trim_end_matches('/'), "https://api.deepseek.com" | "https://api.deepseek.com/v1")
        && matches!(model, "deepseek-flash" | "deepseek-v4-pro")
    {
        let (lines, chars) = serde_json::from_str::<Value>(user).ok()
            .and_then(|v| v["lines"].as_array().map(|rows| (
                rows.len(),
                rows.iter().filter_map(|r|r["text"].as_str()).map(|s|s.chars().count()).sum::<usize>()
            ))).unwrap_or((1,user.chars().count()));
        // Allow structured JSON and target-language expansion, while bounding
        // cost. A 50-line batch gets a materially larger budget than a test.
        let max_tokens = 64usize.saturating_add(lines.saturating_mul(48))
            .saturating_add(chars.saturating_mul(2)).clamp(256, 16384);
        body["thinking"] = json!({"type":"disabled"});
        body["max_tokens"] = json!(max_tokens);
    }
    body
}

/// Numeric billing metadata only; never return reasoning or an arbitrary
/// provider error body. Exposed to the opt-in verification harness.
#[derive(Debug, Default, serde::Serialize)]
pub struct CompletionUsage {
    pub prompt_tokens: Option<u64>,
    pub completion_tokens: Option<u64>,
    pub total_tokens: Option<u64>,
    pub prompt_cache_hit_tokens: Option<u64>,
    pub prompt_cache_miss_tokens: Option<u64>,
}
struct ChatResponse {
    content: String,
    usage: CompletionUsage,
}

async fn chat_completion(
    client: &reqwest::Client,
    base: &str,
    model: &str,
    key: &str,
    system: &str,
    user: &str,
) -> Result<ChatResponse, String> {
    let body = chat_body(base,model,system,user);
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
    let u=&v["usage"];
    let usage=CompletionUsage {
        prompt_tokens: u["prompt_tokens"].as_u64(),
        completion_tokens: u["completion_tokens"].as_u64(),
        total_tokens: u["total_tokens"].as_u64(),
        prompt_cache_hit_tokens: u["prompt_cache_hit_tokens"].as_u64(),
        prompt_cache_miss_tokens: u["prompt_cache_miss_tokens"].as_u64(),
    };
    Ok(ChatResponse {content,usage})
}

fn parse_keyed_translation(content: &str, first: usize, n: usize) -> Option<Vec<String>> {
    let mut body = content.trim();
    if let Some(rest) = body.strip_prefix("```json") {
        body = rest.trim().strip_suffix("```")?.trim();
    } else if let Some(rest) = body.strip_prefix("```") {
        body = rest.trim().strip_suffix("```")?.trim();
    }
    #[derive(serde::Deserialize)]
    #[serde(deny_unknown_fields)]
    struct TranslationRow { id:usize, translation:String }
    // Deriving against the wire schema also rejects duplicate object keys;
    // parsing into a generic JSON map would silently keep the last key.
    let rows:Vec<TranslationRow>=serde_json::from_str(body).ok()?;
    if rows.len()!=n{return None;}
    let mut out=vec![None;n];
    for row in rows {
        let index=row.id.checked_sub(first)?;
        let text=row.translation.trim();
        if index>=n||out[index].is_some()||text.is_empty(){return None;}
        out[index]=Some(text.to_owned());
    }
    out.into_iter().collect()
}

pub async fn translate(
    provider: &str, base: &str, model: &str, key: &str, target_lang: &str,
    title: &str, artist: &str, texts: &[String],
) -> Result<Vec<String>,String> {
    translate_report(provider,base,model,key,target_lang,title,artist,texts).await.map(|(lines,_)|lines)
}

pub async fn translate_report(
    provider: &str,
    base: &str,
    model: &str,
    key: &str,
    target_lang: &str,
    title: &str,
    artist: &str,
    texts: &[String],
) -> Result<(Vec<String>,Vec<CompletionUsage>), String> {
    translate_report_guarded(provider,base,model,key,target_lang,title,artist,texts,&||Ok(())).await
}

pub async fn translate_guarded(provider:&str,base:&str,model:&str,key:&str,target_lang:&str,title:&str,artist:&str,texts:&[String],guard:&(dyn Fn()->Result<(),String>+Sync))->Result<Vec<String>,String>{
    translate_report_guarded(provider,base,model,key,target_lang,title,artist,texts,guard).await.map(|(lines,_)|lines)
}
async fn translate_report_guarded(provider:&str,base:&str,model:&str,key:&str,target_lang:&str,title:&str,artist:&str,texts:&[String],guard:&(dyn Fn()->Result<(),String>+Sync))->Result<(Vec<String>,Vec<CompletionUsage>),String>{
    if texts.is_empty() {
        return Ok((Vec::new(),Vec::new()));
    }
    if key.trim().is_empty() && provider != "custom" {
        return Err("还没有填写翻译服务的 API Key".into());
    }
    let target=crate::languages::translation_target(target_lang)?;
    let normalized=normalize_base(base)?;
    let base=normalized.as_str();
    let client=http_client(240,base)?;
    let mut usage=Vec::new();
    let mut result: Vec<String> = Vec::with_capacity(texts.len());
    for chunk in texts.chunks(50) {
        let n = chunk.len();
        let first = result.len() + 1;
        let rows: Vec<_> = chunk.iter().enumerate().map(|(i,t)| json!({"id":first+i,"text":t})).collect();
        let user=json!({"targetLanguage":target.value,"title":title,"artist":artist,"lines":rows}).to_string();
        guard()?;
        let response=chat_completion(&client,base,model,key,&target.system,&user).await?;
        let parsed = parse_keyed_translation(&response.content, first, n)
            .ok_or("翻译返回结构错误、缺失、重复、未知 ID 或空译文，原字幕未修改。请检查模型后手动重试。")?;
        result.extend(parsed);
        usage.push(response.usage);
    }
    Ok((result,usage))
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
    let client = http_client(20, "https://lrclib.net")?;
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

pub async fn test_asr(provider: &str, base: &str, model: &str, key: &str) -> Result<String, String> {
    check_asr_model(provider,model)?;
    let normalized = normalize_base(base)?;
    let base = normalized.as_str();
    if key.trim().is_empty() && provider != "custom" {
        return Err("还没有填写 API Key".into());
    }
    if base.trim().is_empty() {
        return Err("没有配置接口地址".into());
    }
    let client = http_client(30, base)?;
    match provider {
        "audioshake" => audioshake::test_connection(base,key).await,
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
    let normalized = normalize_base(base)?;
    let base = normalized.as_str();
    let client = http_client(60, base)?;
    chat_completion(&client, base, model, key, "你是连接测试助手。", "只回复：OK").await?;
    Ok("连接成功（模型返回非空结果；未发送歌词或音频）".into())
}
#[cfg(test)]
mod deepseek_request_tests {
    use super::*;
    #[test]
    fn official_deepseek_bounded_nonthinking_but_custom_unmodified() {
        let tiny=json!({"lines":[{"id":1,"text":"Die blaue Wolke zieht vorbei."},{"id":2,"text":"Der kleine Schlüssel liegt im Sand."},{"id":3,"text":"Die blaue Wolke zieht vorbei."}]}).to_string();
        let body=chat_body("https://api.deepseek.com","deepseek-flash","translate",&tiny);
        assert_eq!(body["thinking"]["type"],"disabled");
        let cap=body["max_tokens"].as_u64().unwrap();
        assert!((256..=512).contains(&cap),"cap {cap}");
        let rows:Vec<_>=(1..=50).map(|id|json!({"id":id,"text":"A longer lyric fixture line to estimate the full batch."})).collect();
        let full=chat_body("https://api.deepseek.com/v1","deepseek-flash","translate",&json!({"lines":rows}).to_string());
        assert!(full["max_tokens"].as_u64().unwrap()>cap*5);
        let custom=chat_body("https://example.test/v1","deepseek-flash","translate",&tiny);
        assert!(custom.get("thinking").is_none()&&custom.get("max_tokens").is_none());
    }
}
