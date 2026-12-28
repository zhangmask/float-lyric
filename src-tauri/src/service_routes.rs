//! Canonical service URLs and endpoint-scoped key references. Never carry a
//! credential from the official service to a user's different gateway.
use reqwest::Url;
use sha1::{Digest, Sha1};

pub fn normalize_base(raw: &str) -> Result<String, String> {
    let url = Url::parse(raw.trim()).map_err(|_| "请填写有效的接口地址")?;
    let loopback = matches!(url.host_str(), Some("127.0.0.1" | "[::1]" | "localhost"));
    if url.host_str().is_none()
        || !((url.scheme() == "https") || (url.scheme() == "http" && loopback))
        || !url.username().is_empty() || url.password().is_some()
        || url.query().is_some() || url.fragment().is_some()
    {
        return Err("接口必须使用 HTTPS（本机回环地址可使用 HTTP），且不能在地址中填入密钥或其他参数".into());
    }
    Ok(url.as_str().trim_end_matches('/').to_string())
}

pub fn effective_base(provider: &str, custom: &str) -> Result<String, String> {
    let base = if custom.trim().is_empty() { crate::providers::provider_base(provider) } else { custom };
    normalize_base(base)
}

pub fn credential_ref(key_ref: &str, custom: &str) -> Result<String, String> {
    let (kind, provider) = key_ref.split_once(':').ok_or("服务类型不正确")?;
    if !matches!(kind, "asr" | "tr") || provider.is_empty() || !provider.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') {
        return Err("服务类型不正确".into());
    }
    let effective = effective_base(provider, custom)?;
    // All legacy provider-only entries have unknown origin; deliberately do not
    // migrate them. User re-enters the credential once for the exact endpoint.
    let digest = Sha1::digest(effective.as_bytes());
    Ok(format!("{key_ref}:endpoint:{digest:x}"))
}

pub fn offline_allowed(provider:&str,base:&str)->bool {
    provider=="custom" && normalize_base(base).ok().and_then(|b|Url::parse(&b).ok())
        .is_some_and(|u|matches!(u.host_str(),Some("127.0.0.1"|"[::1]"|"localhost")))
}
pub fn require_route(offline:bool,provider:&str,base:&str)->Result<(),String>{
    if offline&&!offline_allowed(provider,base){Err("离线模式：外部服务已暂停，请确认本机服务或关闭离线模式。".into())}
    else{Ok(())}
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn offline_mode_only_allows_explicit_custom_loopback() {
        for base in ["http://127.0.0.1:9000/v1","http://localhost/v1","https://[::1]/v1"]{
            assert!(require_route(true,"custom",base).is_ok());
            assert!(require_route(true,"openai",base).is_err());
        }
        for base in ["https://example.invalid/v1","http://localhost.evil.invalid/test","http://127.0.0.1/?q=x","http://localhost@evil.invalid/v1"] {
            assert!(require_route(true,"custom",base).is_err());
        }
        assert!(require_route(false,"openai","https://api.openai.com/v1").is_ok());
    }
    #[test]
    fn canonical_base_is_stable_but_new_destination_and_legacy_are_distinct() {
        assert_ne!(credential_ref("tr:openrouter", "").unwrap(), "tr:openrouter");
        assert_eq!(credential_ref("tr:openrouter", "https://OPENROUTER.AI/api/v1/").unwrap(), credential_ref("tr:openrouter", "").unwrap());
        assert_ne!(credential_ref("tr:openrouter", "https://example.org/v1").unwrap(), credential_ref("tr:openrouter", "").unwrap());
        assert_ne!(credential_ref("tr:custom", "https://example.org/v1").unwrap(), credential_ref("tr:custom", "https://example.org/v2").unwrap());
        assert_ne!(credential_ref("tr:custom", "https://example.org/v1").unwrap(), "tr:custom");
    }
    #[test]
    fn no_cleartext_external_credentials_or_query_secrets() {
        for base in ["http://example.org/v1", "https://user:secret@example.org/v1", "https://example.org/?key=x", "https://example.org/#fragment", "file:///etc/passwd"] {
            assert!(normalize_base(base).is_err(), "{base}");
        }
        assert!(normalize_base("http://127.0.0.1:8000/v1").is_ok());
        assert!(normalize_base("http://[::1]:8000/v1").is_ok());
    }
}
