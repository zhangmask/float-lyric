use crate::models::KeyStatus;

// The release currently enables Windows Credential Manager only. Never
// silently persist in keyring's non-persistent fallback on another OS.
fn require_native_store() -> Result<(),String> {
    if cfg!(target_os="windows") { Ok(()) } else { Err("此平台暂未集成原生安全凭据库".into()) }
}

const SERVICE: &str = "com.floatlyric.app";

pub fn set_key(key_ref: &str, secret: &str) -> Result<(), String> {
    require_native_store()?;
    let entry = keyring::Entry::new(SERVICE, key_ref)
        .map_err(|e| format!("系统凭据库初始化失败: {e}"))?;
    entry
        .set_password(secret)
        .map_err(|e| format!("保存 Key 到系统凭据库失败: {e}"))
}

pub fn get_key(key_ref: &str) -> Result<String, String> {
    require_native_store()?;
    let entry = keyring::Entry::new(SERVICE, key_ref)
        .map_err(|e| format!("系统凭据库初始化失败: {e}"))?;
    match entry.get_password() {
        Ok(s) => Ok(s),
        Err(keyring::Error::NoEntry) => Err("还没有填写这个服务商的 API Key".into()),
        Err(e) => Err(format!("读取系统凭据库失败: {e}")),
    }
}

pub fn delete_key(key_ref: &str) -> Result<(), String> {
    require_native_store()?;
    let entry = keyring::Entry::new(SERVICE, key_ref)
        .map_err(|e| format!("系统凭据库初始化失败: {e}"))?;
    match entry.delete_credential() {
        Ok(_) => Ok(()),
        Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("删除 Key 失败: {e}")),
    }
}

pub fn status(key_ref: &str) -> KeyStatus {
    match get_key(key_ref) {
        Ok(k) if !k.is_empty() => KeyStatus {
            has_key: true,
            masked: mask(&k),
        },
        _ => KeyStatus {
            has_key: false,
            masked: String::new(),
        },
    }
}

fn mask(k: &str) -> String {
    let n = k.chars().count();
    if n <= 4 {
        "••••".into()
    } else {
        let tail: String = k.chars().skip(n - 4).collect();
        format!("••••••{}", tail)
    }
}