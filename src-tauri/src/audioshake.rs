//! AudioShake's native music alignment Tasks API. One approved file, one target,
//! one POST task, polling only thereafter. No retry that could bill another task.
use super::{err_from_response, http_client, net_err, valid_timing};
use crate::{meta::mime_for, models::Line};
use reqwest::Url;
use serde_json::{json, Value};
use std::{path::Path, time::{Duration, Instant}};

const MAX_JSON: usize = 8 * 1024 * 1024;

async fn response_json(resp: reqwest::Response) -> Result<Value, String> {
    let status = resp.status().as_u16();
    if !(200..300).contains(&status) { return Err(err_from_response(status, "")); }
    let mut resp = resp;
    let mut bytes = Vec::new();
    while let Some(chunk) = resp.chunk().await.map_err(net_err)? {
        if bytes.len().saturating_add(chunk.len()) > MAX_JSON { return Err("AudioShake 返回内容过大".into()); }
        bytes.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&bytes).map_err(|_| "AudioShake 返回的 JSON 格式不正确".into())
}

fn id(v: &Value) -> Result<&str, String> {
    v["id"].as_str().filter(|s| !s.is_empty() && s.len() <= 160 && s.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_'))
        .ok_or("AudioShake 未返回有效任务 ID".into())
}

fn parse_alignment(v: &Value, duration_ms: u64) -> Result<(String, Vec<Line>), String> {
    let lang = v["metadata"]["language"].as_str().unwrap_or("").to_string();
    let rows = v["lines"].as_array().filter(|a| !a.is_empty())
        .ok_or("AudioShake 未返回带时间戳的歌词行")?;
    let mut lines = Vec::with_capacity(rows.len());
    let mut previous_start = None;
    for row in rows {
        let text = row["text"].as_str().map(str::trim).filter(|s| !s.is_empty())
            .ok_or("AudioShake 返回空歌词行")?;
        let (Some(start), Some(end)) = (row["start"].as_f64(), row["end"].as_f64()) else {
            return Err("AudioShake 返回缺少时间戳的歌词行".into());
        };
        if !valid_timing(start,end) { return Err("AudioShake 返回无效歌词时间".into()); }
        let t = (start * 1000.0).round() as u64;
        let end = (end * 1000.0).round() as u64;
        if end <= t || previous_start.is_some_and(|p| t <= p) || (duration_ms > 0 && end > duration_ms.saturating_add(1000)) {
            return Err("AudioShake 返回超出音频范围或乱序的歌词时间".into());
        }
        previous_start = Some(t);
        lines.push(Line { t, end, text:text.to_string(), translation:String::new() });
    }
    Ok((lang,lines))
}

fn signed_result_url(target: &Value) -> Result<Url, String> {
    let links = target["output"].as_array().ok_or("AudioShake 未返回歌词下载地址")?;
    let link = links.iter().find(|o| o["format"].as_str() == Some("json"))
        .and_then(|o|o["link"].as_str()).ok_or("AudioShake 未返回 JSON 歌词")?;
    let url = Url::parse(link).map_err(|_|"AudioShake 歌词地址格式不正确")?;
    // Only HTTPS signed storage URLs; no user info, local/private literal,
    // localhost or arbitrary hosted service. Result GET carries no API key.
    let host = url.host_str().unwrap_or("");
    let allowed = host == "api.audioshake.ai" || host.ends_with(".audioshake.ai")
        || host == "storage.googleapis.com" || host.ends_with(".storage.googleapis.com")
        || host.ends_with(".amazonaws.com") || host.ends_with(".cloudfront.net");
    if !allowed || url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() || url.fragment().is_some() {
        return Err("AudioShake 返回未识别的下载服务；未连接或发送密钥。请检查服务状态。".into());
    }
    Ok(url)
}

pub async fn test_connection(base: &str,key:&str) -> Result<String,String> {
    let client = http_client(30,base)?;
    // Harmless account-scoped list request: no input or billable task.
    let r = client.get(format!("{base}/tasks?limit=1")).header("x-api-key",key).send().await.map_err(net_err)?;
    response_json(r).await?;
    Ok("AudioShake 凭据连接成功（未上传音频、未创建收费任务）".into())
}

pub async fn transcribe_guarded(base: &str,key:&str,path:&Path,duration_ms:u64,language:&str,guard:&(dyn Fn()->Result<(),String>+Sync)) -> Result<(String,Vec<Line>),String> {
    if duration_ms == 0 || duration_ms > 45*60*1000 { return Err("AudioShake 歌词识别需要已知时长且不超过 45 分钟的音频".into()); }
    let mut target = json!({"model":"alignment","formats":["json"]});
    if !language.is_empty() {
        if language.len()!=2 || !language.bytes().all(|c|c.is_ascii_lowercase()) { return Err("AudioShake 语言提示必须为两字母代码".into()); }
        target["language"] = json!(language);
    }
    let size = std::fs::metadata(path).map_err(|_|"无法读取音频")?.len();
    // Desktop app currently buffers multipart requests. Bound memory explicitly.
    if size == 0 || size > 100*1024*1024 { return Err("当前 AudioShake 接入支持 100 MB 以内的音频，请压缩后重试".into()); }
    let bytes = std::fs::read(path).map_err(|_|"无法读取音频")?;
    let mime = mime_for(path);
    // Use a generic filename; actual path and personal file name aren't transmitted.
    let ext = path.extension().and_then(|s|s.to_str()).unwrap_or("wav");
    if !matches!(ext.to_ascii_lowercase().as_str(),"wav"|"mp3"|"flac"|"aiff"|"aif"|"aac"|"m4a"|"mp4"|"mov") {
        return Err("此音频格式暂不受 AudioShake 接入支持".into());
    }
    let part = reqwest::multipart::Part::bytes(bytes).file_name(format!("audio.{}",ext.to_ascii_lowercase()))
        .mime_str(mime).map_err(|_|"音频格式不正确")?;
    let client = http_client(120,base)?;
    guard()?;
    let upload = client.post(format!("{base}/assets")).header("x-api-key",key)
        .multipart(reqwest::multipart::Form::new().part("file",part)).send().await.map_err(net_err)?;
    let upload = response_json(upload).await?;
    let asset = id(&upload)?;
    guard()?;
    let response = client.post(format!("{base}/tasks")).header("x-api-key",key)
        .json(&json!({"assetId":asset,"targets":[target]})).send().await.map_err(|_|"AudioShake 创建任务未确认，可能已受理；请先查看服务商任务记录，不要直接重试".to_string())?;
    let task = response_json(response).await?;
    let task_id = id(&task)?;
    let deadline = Instant::now()+Duration::from_secs(300);
    loop {
        if Instant::now() >= deadline { return Err("AudioShake 任务未在 5 分钟内完成；可能仍在服务商处理，请先查看任务记录，避免重复收费。".into()); }
        guard()?;
        let resp = client.get(format!("{base}/tasks/{task_id}")).header("x-api-key",key)
            .send().await.map_err(|_|"AudioShake 查询失败；请先查看服务商任务记录，避免重复收费".to_string())?;
        let v = response_json(resp).await?;
        let target = v["targets"].as_array().and_then(|a|a.iter().find(|x|x["model"].as_str()==Some("alignment")))
            .ok_or("AudioShake 任务未返回 alignment 目标")?;
        match target["status"].as_str() {
            Some("completed") => {
                let url = signed_result_url(target)?;
                // New client, no auth header; signed URL already authorizes this object.
                guard()?;
                let download = http_client(90,url.as_str())?.get(url).send().await.map_err(net_err)?;
                let data = response_json(download).await?;
                return parse_alignment(&data,duration_ms);
            },
            Some("error" | "failed") => return Err("AudioShake 歌词任务失败，请查看服务商任务记录；没有自动重试".into()),
            Some("processing" | "queued" | "pending") => tokio::time::sleep(Duration::from_secs(2)).await,
            _ => return Err("AudioShake 返回未知任务状态；没有创建新任务".into())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn parsed_line_boundaries_are_original_and_ordered() {
        let v=json!({"metadata":{"language":"en"},"lines":[
            {"start":1.0000003,"end":4.8400622,"text":"Copper lanterns glow at dawn"},
            {"start":6.0400004,"end":9.5200621,"text":"Silver rivers carry stars"},
            {"start":10.6000003,"end":14.2400618,"text":"Turn the quiet wheel again"}
        ]});
        let (lang, lines)=parse_alignment(&v,15340).unwrap();
        assert_eq!(lang,"en");
        assert_eq!(lines.iter().map(|l|(l.t,l.end)).collect::<Vec<_>>(),vec![(1000,4840),(6040,9520),(10600,14240)]);
        assert!(parse_alignment(&json!({"text":"untimed"}),15340).is_err());
        assert!(parse_alignment(&json!({"lines":[{"start":1.0,"end":0.1,"text":"x"}]}),15340).is_err());
    }
    #[test] fn signed_results_require_known_https_storage_and_no_key() {
        assert!(signed_result_url(&json!({"output":[{"format":"json","link":"https://example.test/result?token=x"}]})).is_err());
        assert!(signed_result_url(&json!({"output":[{"format":"json","link":"http://127.0.0.1:9000/secret"}]})).is_err());
        assert!(signed_result_url(&json!({"output":[{"format":"json","link":"https://bucket.s3.amazonaws.com/result?token=x"}]})).is_ok());
    }
}
