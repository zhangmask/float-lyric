//! Explicit opt-in real-service tests using the production Rust providers module.
//! No test runs on compilation. Never pass keys in CLI arguments or print them.
use floatlyric_native_providers::{meta, providers, models::Line, lrc, storage};
use std::{path::Path, time::Instant};

fn env(name:&str) -> Result<String,String> {
    std::env::var(name).ok().filter(|s|!s.trim().is_empty()).ok_or(format!("Missing {name}"))
}
async fn run() -> Result<(),String> {
    let mode=std::env::args().nth(1).ok_or("Specify audioshake | llm | openrouter | deepseek | local-llm | local-asr")?;
    let t=Instant::now();
    if mode=="audioshake" || mode=="local-asr" {
        let wav=env("FLOATLYRIC_TEST_WAV")?;
        let p=Path::new(&wav);
        let duration=meta::read_meta(p).duration_ms;
        let (provider,base,model,key) = if mode=="audioshake" {
            // The cooperating worker already verified the exact authorized synthetic fixture.
            if std::fs::metadata(p).map_err(|_|"fixture missing")?.len()!=490924 || !(15330..=15350).contains(&duration) {
                return Err("Real test requires the original 15.34s 490924-byte synthetic fixture".into());
            }
            ("audioshake",providers::provider_base("audioshake").to_string(),"alignment".to_string(),env("FLOATLYRIC_TEST_AUDIOSHAKE_KEY")?)
        } else {
            ("custom",env("FLOATLYRIC_TEST_LOCAL_BASE")?,env("FLOATLYRIC_TEST_LOCAL_MODEL")?,String::new())
        };
        if mode=="local-asr" && !base.starts_with("http://127.0.0.1:") && !base.starts_with("http://[::1]:") {
            return Err("Offline test accepts only local loopback service".into());
        }
        let (lang,lines)=providers::transcribe(provider,&base,&model,&key,p,duration,"en").await?;
        if lines.is_empty() || lines.iter().any(|l| l.end<=l.t || l.text.trim().is_empty() || l.end>duration+1000) {
            return Err("Invalid genuine timing result".into());
        }
        let doc=floatlyric_native_providers::models::SubtitleDoc{version:1, hash:"0123456789abcdef0123456789abcdef01234567".into(),source:format!("asr:{provider}"),source_lang:lang.clone(),lines:lines.clone(),..Default::default()};
        let dir=std::env::temp_dir().join(format!("floatlyric-api-fixture-{}",std::process::id()));
        std::fs::create_dir_all(&dir).map_err(|_|"cannot create fixture output")?;
        storage::save_subtitle(&dir,&doc)?;
        let reopened=storage::load_subtitle_checked(&dir,&doc.hash)?.ok_or("saved subtitles missing")?;
        let intervals=|v:&[Line]|v.iter().map(|l|(l.t,l.end)).collect::<Vec<_>>();
        if intervals(&reopened.lines)!=intervals(&lines) { return Err("Cache changed timing".into()); }
        let srt=lrc::to_srt(&reopened)?;
        println!("{}",serde_json::json!({"mode":mode,"provider":provider,"model":model,"language":lang,"duration_ms":duration,"elapsed_s":t.elapsed().as_secs_f64(),"lines":reopened.lines,"srt":srt}));
    } else if matches!(mode.as_str(),"llm"|"openrouter"|"deepseek"|"local-llm") {
        let (provider,base,model,key)=if mode=="openrouter" {
            ("openrouter",providers::provider_base("openrouter").to_string(),"google/gemma-4-31b-it:free".to_string(),env("FLOATLYRIC_TEST_OPENROUTER_KEY")?)
        } else if mode=="deepseek" {
            ("deepseek",providers::provider_base("deepseek").to_string(),"deepseek-flash".to_string(),env("FLOATLYRIC_TEST_DEEPSEEK_KEY")?)
        } else if mode=="llm" {
            let base=env("FLOATLYRIC_TEST_LLM_BASE")?;
            let model=env("FLOATLYRIC_TEST_LLM_MODEL")?;
            if base=="https://openrouter.ai/api/v1" && !model.ends_with(":free") {return Err("OpenRouter test must use :free model".into());}
            ("custom",base,model,env("FLOATLYRIC_TEST_LLM_KEY")?)
        } else {
            let base=env("FLOATLYRIC_TEST_LOCAL_BASE")?;
            if !base.starts_with("http://127.0.0.1:") && !base.starts_with("http://[::1]:") {return Err("Offline test accepts only local loopback service".into());}
            ("custom",base,env("FLOATLYRIC_TEST_LOCAL_MODEL")?,String::new())
        };
        let (texts,target): (Vec<String>,&str) = if mode=="local-llm" {
            (vec!["The blue cloud passes by.","A green key lies in the sand.","The blue cloud passes by."].into_iter().map(String::from).collect(),"简体中文")
        } else {
            (vec!["Die blaue Wolke zieht vorbei.","Der kleine Schlüssel liegt im Sand.","Die blaue Wolke zieht vorbei."].into_iter().map(String::from).collect(),"العربية")
        };
        let mut lines:Vec<Line>=texts.iter().enumerate().map(|(i,s)|Line{t:1000+2000*i as u64,end:2500+2000*i as u64,text:s.clone(),translation:String::new()}).collect();
        let before=serde_json::to_value(&lines).unwrap();
        let (result,usage)=providers::translate_report(provider,&base,&model,&key,target,"Original synthetic fixture","",&texts).await?;
        if result.len()!=lines.len() || result.iter().any(|s|s.trim().is_empty()) {return Err("Invalid translation response".into());}
        if result.iter().any(|s|!s.chars().any(|c|if mode=="local-llm" { ('\u{4e00}'..='\u{9fff}').contains(&c) } else { ('\u{0600}'..='\u{06ff}').contains(&c) })) {return Err("Expected target language output script".into());}
        for (line,translation) in lines.iter_mut().zip(result) { line.translation=translation; }
        let mut check=lines.clone(); for l in &mut check {l.translation.clear();}
        if serde_json::to_value(&check).unwrap()!=before {return Err("Translation changed source or timing".into());}
        println!("{}",serde_json::json!({"mode":mode,"provider":provider,"model":model,"elapsed_s":t.elapsed().as_secs_f64(),"lines":lines,"source_and_timing_unchanged":true,"usage":usage}));
    } else { return Err("Unknown test mode".into()); }
    Ok(())
}
#[tokio::main]
async fn main() {
    if let Err(e)=run().await { eprintln!("TEST_FAILED: {e}"); std::process::exit(1); }
}
