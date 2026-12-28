use crate::models::*;
use crate::providers;
use crate::{keys, service_routes, storage};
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
fn resolve_key(provider: &str, key_ref: &str, base_url: &str, what: &str) -> Result<String, String> {
    let scoped = service_routes::credential_ref(key_ref, base_url)?;
    match keys::get_key(&scoped) {
        Ok(k) => Ok(k),
        Err(_) if provider == "custom" => Ok(String::new()),
        Err(e) => Err(format!("{e}（请在「设置」里填写{what}）")),
    }
}

fn check_current(dir:&std::path::Path,provider:&str,base:&str)->Result<(),String>{
    service_routes::require_route(storage::network_offline(dir)?,provider,base)
}

fn same_translation(a: &Settings, b: &Settings) -> bool {
    a.translate_provider == b.translate_provider && a.translate_model == b.translate_model
        && a.translate_base_url == b.translate_base_url && crate::languages::same_target_language(&a.target_lang,&b.target_lang)
}

pub async fn run_pipeline(
    app: AppHandle,
    dir: PathBuf,
    id: String,
    force_asr: bool,
    skip_translate: bool,
    approved: &Settings,
) -> Result<PipelineResult, String> {
    let settings = storage::load_settings(&dir);
    if approved.asr_provider != settings.asr_provider || approved.asr_model != settings.asr_model
        || approved.asr_base_url != settings.asr_base_url || approved.asr_language != settings.asr_language
        || approved.auto_translate != settings.auto_translate || !same_translation(approved, &settings) {
        return Err("服务设置已改变，请重新确认；没有上传音频".into());
    }
    let lib = storage::load_library(&dir);
    let song = lib
        .iter()
        .find(|s| s.id == id)
        .cloned()
        .ok_or_else(|| "歌曲不在媒体库中".to_string())?;

    let mut warning: Option<String> = None;

    // A local cache or newly arrived sidecar wins even after the confirmation.
    // force_asr is the explicit replace action; the native command separately
    // requires one-track audio consent before reaching this point.
    if !force_asr {
        if let Some(doc) = crate::discovery::find(&dir, &id)? {
            return Ok(PipelineResult { subtitle: doc, warning: None });
        }
    }
    if song.path.is_empty(){return Err("请先重新导入此歌曲的原始音频文件。".into())}
    let key_ref = format!("asr:{}", settings.asr_provider);
    let key = resolve_key(&settings.asr_provider, &key_ref, &settings.asr_base_url, "识别服务的 API Key")?;
    let base = service_routes::effective_base(&settings.asr_provider, &settings.asr_base_url)?;
    emit(&app, &id, "asr", 28, "正在向已确认的服务发送音频…");
    let asr_guard=||check_current(&dir,&settings.asr_provider,&base);
    asr_guard()?;
    let (source_lang, lines) = providers::transcribe_guarded(
        &settings.asr_provider, &base, &settings.asr_model, &key,
        std::path::Path::new(&song.path), song.duration_ms, &settings.asr_language,&asr_guard,
    ).await?;
    let source = format!("asr:{}", settings.asr_provider);
    emit(&app, &id, "asr", 66, "识别完成");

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
        lines,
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
            let translate_base=service_routes::effective_base(&settings.translate_provider,&settings.translate_base_url);
            if let Err(e)=translate_base.as_ref().map_err(|e|e.clone()).and_then(|base|check_current(&dir,&settings.translate_provider,base)){
                return Ok(PipelineResult{subtitle:doc,warning:Some(format!("已保留识别原文，未发送译文请求：{e}"))});
            }
            let key_ref = format!("tr:{}", settings.translate_provider);
            match resolve_key(
                &settings.translate_provider,
                &key_ref,
                &settings.translate_base_url,
                "翻译服务的 API Key",
            ) {
                Err(e) => {
                    warning = Some(format!(
                        "未翻译：{e}。在「设置」里填好翻译服务 Key 后可点「翻译」重试。"
                    ));
                }
                Ok(key) => {
                    let base = service_routes::effective_base(&settings.translate_provider, &settings.translate_base_url)?;
                    emit(&app, &id, "translate", 76, "正在翻译歌词…");
                    let texts: Vec<String> =
                        needs.iter().map(|&i| doc.lines[i].text.clone()).collect();
                    match providers::translate_guarded(
                        &settings.translate_provider,
                        &base,
                        &settings.translate_model,
                        &key,
                        &settings.target_lang,
                        &doc.title,
                        &doc.artist,
                        &texts,
                        &||check_current(&dir,&settings.translate_provider,&base),
                    )
                    .await
                    {
                        Ok(trs) if trs.len() == needs.len() && trs.iter().all(|x|!x.trim().is_empty()) => {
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
    replace: bool,
    approved: &Settings,
) -> Result<PipelineResult, String> {
    let settings = storage::load_settings(&dir);
    if !same_translation(approved, &settings) {
        return Err("翻译设置已改变，请重新确认；没有发送歌词".into());
    }
    let mut doc = storage::load_subtitle(&dir, &id)
        .ok_or_else(|| "这首歌还没有字幕，请先识别或导入字幕".to_string())?;
    if !replace && !crate::languages::same_target_language(&doc.target_lang,&settings.target_lang)
        && doc.lines.iter().any(|l| !l.translation.trim().is_empty())
    {
        return Err("已有译文语言与目标语言不同，请确认重新翻译原文".into());
    }
    let needs: Vec<usize> = doc
        .lines
        .iter()
        .enumerate()
        .filter(|(_, l)| !l.text.trim().is_empty() && (replace || l.translation.trim().is_empty()))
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
        &settings.translate_base_url,
        "翻译服务的 API Key",
    )?;
    let base = service_routes::effective_base(&settings.translate_provider, &settings.translate_base_url)?;
    emit(&app, &id, "translate", 30, "正在翻译歌词…");
    let texts: Vec<String> = needs.iter().map(|&i| doc.lines[i].text.clone()).collect();
    check_current(&dir,&settings.translate_provider,&base)?;
    let trs = providers::translate_guarded(
        &settings.translate_provider,
        &base,
        &settings.translate_model,
        &key,
        &settings.target_lang,
        &doc.title,
        &doc.artist,
        &texts,
        &||check_current(&dir,&settings.translate_provider,&base),
    )
    .await?;
    if trs.len() != needs.len() || trs.iter().any(|s| s.trim().is_empty()) {
        return Err("译文行数或内容不完整，原有字幕未改动".into());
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