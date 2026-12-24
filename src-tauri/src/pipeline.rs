use crate::models::*;
use crate::providers;
use crate::{keys, storage};
use std::path::PathBuf;
use tauri::{AppHandle, Emitter};

fn emit(app: &AppHandle, id: &str, stage: &str, percent: u32, message: &str) {
    let _ = app.emit(
        "job:progress",
        JobProgress {
            id: id.to_string(),
            stage: stage.to_string(),
            percent,
            message: message.to_string(),
        },
    );
}

/// Read the stored API key. The `custom` provider may be a local server (Ollama, LM Studio,
/// Speaches, faster-whisper-server …) that needs no key at all, so a missing key is fine there.
fn resolve_key(provider: &str, key_ref: &str, what: &str) -> Result<String, String> {
    match keys::get_key(key_ref) {
        Ok(k) => Ok(k),
        Err(_) if provider == "custom" => Ok(String::new()),
        Err(e) => Err(format!("{e}（请在「设置」里填写{what}）")),
    }
}

fn resolve_base(provider: &str, custom: &str) -> String {
    if custom.trim().is_empty() {
        providers::provider_base(provider).to_string()
    } else {
        custom.trim().trim_end_matches('/').to_string()
    }
}

pub async fn run_pipeline(
    app: AppHandle,
    dir: PathBuf,
    id: String,
    force_asr: bool,
    skip_translate: bool,
) -> Result<PipelineResult, String> {
    let settings = storage::load_settings(&dir);
    let lib = storage::load_library(&dir);
    let song = lib
        .iter()
        .find(|s| s.id == id)
        .cloned()
        .ok_or_else(|| "歌曲不在媒体库中".to_string())?;

    let mut warning: Option<String> = None;

    // 1) LRCLIB free lyrics lookup
    let mut lines: Option<Vec<Line>> = None;
    let mut source = String::new();
    let mut source_lang = String::new();
    if settings.use_lrclib && !force_asr {
        emit(&app, &id, "lookup", 5, "正在查询免费歌词库 LRCLIB…");
        match providers::lrclib_lookup(&song.title, &song.artist, song.duration_ms).await {
            Ok(Some(found)) => {
                emit(&app, &id, "lookup", 22, "歌词库命中，跳过语音识别");
                lines = Some(found);
                source = "lrclib".into();
            }
            Ok(None) => {
                emit(&app, &id, "lookup", 10, "歌词库没有，改用识别服务");
            }
            Err(e) => {
                emit(&app, &id, "lookup", 10, &format!("歌词库查询失败（{e}），改用识别服务"));
            }
        }
    }

    // 2) ASR via user's provider
    if lines.is_none() {
        let key_ref = format!("asr:{}", settings.asr_provider);
        let key = resolve_key(
            &settings.asr_provider,
            &key_ref,
            "识别服务的 API Key",
        )?;
        let base = resolve_base(&settings.asr_provider, &settings.asr_base_url);
        emit(&app, &id, "asr", 28, "正在上传音频并识别（可能需要几十秒）…");
        let path = std::path::Path::new(&song.path);
        let (lang, found) = providers::transcribe(
            &settings.asr_provider,
            &base,
            &settings.asr_model,
            &key,
            path,
            song.duration_ms,
            &settings.asr_language,
        )
        .await?;
        source_lang = lang;
        source = format!("asr:{}", settings.asr_provider);
        emit(&app, &id, "asr", 66, "识别完成");
        lines = Some(found);
    }

    let mut doc = SubtitleDoc {
        version: 1,
        hash: id.clone(),
        title: song.title.clone(),
        artist: song.artist.clone(),
        source,
        source_lang,
        target_lang: String::new(),
        translator: String::new(),
        offset_ms: 0,
        lines: lines.unwrap_or_default(),
    };

    // Save original before translating so partial results are never lost.
    storage::save_subtitle(&dir, &doc)?;
    emit(&app, &id, "save", 70, "原文已缓存");

    // 3) Translate
    if settings.auto_translate && !skip_translate {
        let needs: Vec<usize> = doc
            .lines
            .iter()
            .enumerate()
            .filter(|(_, l)| !l.text.trim().is_empty() && l.translation.trim().is_empty())
            .map(|(i, _)| i)
            .collect();
        if !needs.is_empty() {
            let key_ref = format!("tr:{}", settings.translate_provider);
            match resolve_key(
                &settings.translate_provider,
                &key_ref,
                "翻译服务的 API Key",
            ) {
                Err(e) => {
                    warning = Some(format!(
                        "未翻译：{e}。在「设置」里填好翻译服务 Key 后可点「翻译」重试。"
                    ));
                }
                Ok(key) => {
                    let base = resolve_base(&settings.translate_provider, &settings.translate_base_url);
                    emit(&app, &id, "translate", 76, "正在翻译歌词…");
                    let texts: Vec<String> =
                        needs.iter().map(|&i| doc.lines[i].text.clone()).collect();
                    match providers::translate(
                        &settings.translate_provider,
                        &base,
                        &settings.translate_model,
                        &key,
                        &settings.target_lang,
                        &doc.title,
                        &doc.artist,
                        &texts,
                    )
                    .await
                    {
                        Ok(trs) if trs.len() == needs.len() => {
                            for (k, &i) in needs.iter().enumerate() {
                                doc.lines[i].translation = trs[k].trim().to_string();
                            }
                            doc.target_lang = settings.target_lang.clone();
                            doc.translator = settings.translate_model.clone();
                        }
                        Ok(_) => {
                            warning = Some("翻译返回行数不一致，已保留原文；可重试翻译".into());
                        }
                        Err(e) => {
                            warning = Some(format!("翻译失败：{e}。已保留原文，可稍后重试。"));
                        }
                    }
                }
            }
        }
    }

    storage::save_subtitle(&dir, &doc)?;
    emit(&app, &id, "save", 100, "已缓存");
    Ok(PipelineResult {
        subtitle: doc,
        warning,
    })
}

/// Translate an existing cached subtitle (used by the 「翻译」/「补译」 button).
pub async fn translate_existing(
    app: AppHandle,
    dir: PathBuf,
    id: String,
) -> Result<PipelineResult, String> {
    let settings = storage::load_settings(&dir);
    let mut doc = storage::load_subtitle(&dir, &id)
        .ok_or_else(|| "这首歌还没有字幕，请先识别或导入字幕".to_string())?;
    let needs: Vec<usize> = doc
        .lines
        .iter()
        .enumerate()
        .filter(|(_, l)| !l.text.trim().is_empty() && l.translation.trim().is_empty())
        .map(|(i, _)| i)
        .collect();
    if needs.is_empty() {
        return Ok(PipelineResult {
            subtitle: doc,
            warning: Some("每一行都已有译文，无需翻译".into()),
        });
    }
    let key_ref = format!("tr:{}", settings.translate_provider);
    let key = resolve_key(
        &settings.translate_provider,
        &key_ref,
        "翻译服务的 API Key",
    )?;
    let base = resolve_base(&settings.translate_provider, &settings.translate_base_url);
    emit(&app, &id, "translate", 30, "正在翻译歌词…");
    let texts: Vec<String> = needs.iter().map(|&i| doc.lines[i].text.clone()).collect();
    let trs = providers::translate(
        &settings.translate_provider,
        &base,
        &settings.translate_model,
        &key,
        &settings.target_lang,
        &doc.title,
        &doc.artist,
        &texts,
    )
    .await?;
    if trs.len() != needs.len() {
        return Err("翻译结果行数不一致，请重试".into());
    }
    for (k, &i) in needs.iter().enumerate() {
        doc.lines[i].translation = trs[k].trim().to_string();
    }
    doc.target_lang = settings.target_lang.clone();
    doc.translator = settings.translate_model.clone();
    storage::save_subtitle(&dir, &doc)?;
    emit(&app, &id, "save", 100, "翻译完成");
    Ok(PipelineResult {
        subtitle: doc,
        warning: None,
    })
}