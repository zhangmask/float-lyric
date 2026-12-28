#![allow(dead_code)]
#[path = "../../../src-tauri/src/models.rs"] pub mod models;
#[path = "../../../src-tauri/src/lrc.rs"] pub mod lrc;
#[path = "../../../src-tauri/src/storage.rs"] pub mod storage;
#[path = "../../../src-tauri/src/meta.rs"] pub mod meta;
#[path = "../../../src-tauri/src/service_routes.rs"] pub mod service_routes;
#[path = "../../../src-tauri/src/providers.rs"] pub mod providers;

#[cfg(test)]
mod contract_tests {
    use super::*;
    use serde_json::{json,Value};
    use std::io::{Read,Write};
    use std::path::Path;
    use std::net::TcpListener;
    use std::time::Duration;
    fn fixture(status:u16,extra:&str,body:String)->(String,std::thread::JoinHandle<String>) {
        let listener=TcpListener::bind("127.0.0.1:0").unwrap();
        let base=format!("http://{}/v1",listener.local_addr().unwrap());
        let extra=extra.to_string();
        let handler=std::thread::spawn(move || {
            let(mut s,_)=listener.accept().unwrap();s.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
            let mut raw=Vec::new();
            let mut buf=[0u8;8192];
            loop {
                let n=s.read(&mut buf).unwrap();
                if n==0 {break;}
                raw.extend_from_slice(&buf[..n]);
                if let Some(end)=raw.windows(4).position(|w|w==b"\r\n\r\n"){
                    let headers=String::from_utf8_lossy(&raw[..end]).to_ascii_lowercase();
                    let length=headers.lines().find_map(|l|l.strip_prefix("content-length: ")).and_then(|v|v.trim().parse::<usize>().ok()).unwrap_or(0);
                    if raw.len()>=end+4+length{break;}
                }
            }
            let header=format!("HTTP/1.1 {status} fixture\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n{extra}\r\n",body.len());
            s.write_all(header.as_bytes()).unwrap();s.write_all(body.as_bytes()).unwrap();
            String::from_utf8_lossy(&raw).to_string()
        });
        (base,handler)
    }
    fn completion(rows:Value)->String { json!({"choices":[{"message":{"content":rows.to_string()}}]}).to_string() }
    #[tokio::test] async fn local_translation_reorders_ids_exactly_and_no_key_sent() {
        let (base,worker)=fixture(200,"",completion(json!([{"id":2,"translation":"المفتاح أخضر."},{"id":1,"translation":"السحابة زرقاء."}])));
        let out=providers::translate("custom",&base,"fixture","", "العربية","","",&["Die Wolke ist blau.".into(),"Der Schlüssel ist grün.".into()]).await.unwrap();
        assert_eq!(out,vec!["السحابة زرقاء.","المفتاح أخضر."]);
        let raw=worker.join().unwrap();
        assert!(raw.starts_with("POST /v1/chat/completions "));
        assert!(!raw.to_ascii_lowercase().contains("authorization:"));
        let body:Value=serde_json::from_str(raw.split_once("\r\n\r\n").unwrap().1).unwrap();
        let input:Value=serde_json::from_str(body["messages"][1]["content"].as_str().unwrap()).unwrap();
        assert_eq!(input["lines"][0]["id"],1);
        assert_eq!(input["lines"][1]["text"],"Der Schlüssel ist grün.");
    }
    #[tokio::test] async fn guarded_translation_stops_before_next_request() {
        use std::sync::atomic::{AtomicUsize,Ordering};
        let rows:Vec<_>=(1..=50).map(|id|json!({"id":id,"translation":"fixture"})).collect();
        let (base,worker)=fixture(200,"",completion(json!(rows)));
        let count=AtomicUsize::new(0);
        let guard=||if count.fetch_add(1,Ordering::SeqCst)==0{Ok(())}else{Err("offline fixture".into())};
        let texts=vec!["fixture".into();51];
        let result=providers::translate_guarded("custom",&base,"fixture","","en","","",&texts,&guard).await;
        assert_eq!(result.unwrap_err(),"offline fixture");
        assert_eq!(count.load(Ordering::SeqCst),2);
        worker.join().unwrap();
    }
    #[tokio::test] async fn invalid_response_does_not_guess_or_retry() {
        for bad in [json!([{"id":1,"translation":"a"},{"id":1,"translation":"b"}]),json!([{"id":1,"translation":"a"},{"id":3,"translation":"b"}]),json!([{"id":1,"translation":""},{"id":2,"translation":"b"}]),json!(["a","b"])]{
            let (base,worker)=fixture(200,"",completion(bad));
            let error=providers::translate("custom",&base,"fixture","", "ar","","",&["one".into(),"two".into()]).await.unwrap_err();
            assert!(error.contains("ID"),"{error}");
            worker.join().unwrap();
        }
    }
    #[tokio::test] async fn redirect_is_not_followed_or_credentials_forwarded() {
        let next=TcpListener::bind("127.0.0.1:0").unwrap();
        next.set_nonblocking(true).unwrap();
        let extra=format!("Location: http://{}/receiver\r\n",next.local_addr().unwrap());
        let (base,worker)=fixture(307,&extra,"{}".into());
        let e=providers::translate("custom",&base,"fixture","sentinel-not-real-key","ar","","",&["one".into()]).await.unwrap_err();
        assert!(e.contains("重定向"));
        assert!(!e.contains("sentinel"));
        assert!(next.accept().is_err());
        assert!(worker.join().unwrap().contains("sentinel-not-real-key"));
    }
    #[tokio::test] async fn generic_asr_rejects_untimed_and_bad_intervals() {
        let file=std::env::temp_dir().join(format!("floatlyric-provider-test-{}.wav",std::process::id()));
        std::fs::write(&file,b"original local dummy file; service fixture never decodes").unwrap();
        for v in [json!({"text":"Untimed transcript"}),json!({"segments":[{"start":2.0,"end":1.0,"text":"Invalid"}]})]{
            let(base,w)=fixture(200,"",v.to_string());
            assert!(providers::transcribe("custom",&base,"whisper-small","",&file,10000,"en").await.is_err());
            w.join().unwrap();
        }
        let _=std::fs::remove_file(&file);
        assert!(providers::transcribe("openai","https://api.openai.com/v1","gpt-4o-transcribe","dummy",Path::new("never-read.wav"),1000,"en").await.unwrap_err().contains("时间戳"));
    }
    #[tokio::test] async fn error_body_cannot_leak_provider_secret() {
        let(base,w)=fixture(401,"",json!({"error":{"message":"SENSITIVE_SENTINEL"}}).to_string());
        let error=providers::translate("custom",&base,"fixture","private-sentinel","ar","","",&["one".into()]).await.unwrap_err();
        assert!(error.contains("401"));
        assert!(!error.contains("SENSITIVE_SENTINEL") && !error.contains("private-sentinel"));
        w.join().unwrap();
    }
}

#[path = "../../../src-tauri/src/data_management.rs"] pub mod data_management;
