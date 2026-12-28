//! Local-only backup, restore and diagnostics. No audio or credential access.
use crate::{lrc, models::{OverlaySettings, Settings, Song, SubtitleDoc},storage};
use serde::{Deserialize, Serialize};
use sha1::{Digest,Sha1};
use std::{collections::HashSet,fs,io::{self,Read,Write},path::Path};
const MAX_BYTES:u64=64*1024*1024;
const MAX_TRACKS:usize=50_000;
const MAX_DOCS:usize=20_000;
const JOURNAL:&str=".restore-journal-v1.json";

#[derive(Clone,Debug,Serialize,Deserialize)]
#[serde(rename_all="camelCase",deny_unknown_fields)]
struct PortablePreferences {
    target_lang:String,auto_translate:bool,motion:String,
    overlay:OverlaySettings,resume_playback:bool,playback_volume:f64,playback_rate:f64,end_action:String,
    lyric_font_size:String,lyric_show:String,lyric_alignment:String,offline_mode:bool,
}
impl From<&Settings> for PortablePreferences {
    fn from(s:&Settings)->Self{
        let mut overlay=s.overlay.clone();overlay.x=None;overlay.y=None;
        Self{target_lang:s.target_lang.clone(),auto_translate:s.auto_translate,motion:s.motion.clone(),overlay,
            resume_playback:s.resume_playback,playback_volume:s.playback_volume,playback_rate:s.playback_rate,
            end_action:s.end_action.clone(),lyric_font_size:s.lyric_font_size.clone(),lyric_show:s.lyric_show.clone(),
            lyric_alignment:s.lyric_alignment.clone(),offline_mode:s.offline_mode}
    }
}
impl PortablePreferences {
    fn apply(&self,s:&mut Settings){
        s.target_lang=self.target_lang.clone();s.auto_translate=self.auto_translate;s.motion=self.motion.clone();
        let mut overlay=self.overlay.clone();overlay.x=s.overlay.x;overlay.y=s.overlay.y;
        // An imported backup must not lock an unseen overlay. Retain current lock and location.
        overlay.locked=s.overlay.locked;s.overlay=overlay;s.resume_playback=self.resume_playback;
        s.playback_volume=self.playback_volume;s.playback_rate=self.playback_rate;s.end_action=self.end_action.clone();
        s.lyric_font_size=self.lyric_font_size.clone();s.lyric_show=self.lyric_show.clone();s.lyric_alignment=self.lyric_alignment.clone();
        // A restore must never silently re-enable network access.
        s.offline_mode=s.offline_mode||self.offline_mode;s.normalize_preferences();
    }
    fn validate(&self)->Result<(),String>{
        let o=&self.overlay;
        if crate::languages::canonical_target_language(&self.target_lang).is_none()
            || !self.playback_volume.is_finite()|| !(0.0..=1.0).contains(&self.playback_volume)
            || !self.playback_rate.is_finite()|| !(0.5..=2.0).contains(&self.playback_rate)
            || !["next","stop"].contains(&self.end_action.as_str())
            || !["s","m","l","xl"].contains(&self.lyric_font_size.as_str())
            || !["system","on","off"].contains(&self.motion.as_str())
            || !["bilingual","original","translation"].contains(&self.lyric_show.as_str())
            || !["center","start"].contains(&self.lyric_alignment.as_str())
            || !["s","m","l","xl"].contains(&o.font_size.as_str()) || !(320..=900).contains(&o.width)
            || !["center","start"].contains(&o.alignment.as_str())||!o.opacity.is_finite()||!(0.3..=1.0).contains(&o.opacity)
            || !["bilingual","original","translation"].contains(&o.show.as_str())
            || !["card","glass","text"].contains(&o.background.as_str()){
            return Err("备份设置格式不受支持".into());
        }Ok(())
    }
}

#[derive(Debug,Serialize,Deserialize)]
#[serde(rename_all="camelCase",deny_unknown_fields)]
struct Backup { format:String,version:u32,includes_paths:bool,settings:Option<PortablePreferences>,tracks:Vec<Song>,subtitles:Vec<SubtitleDoc> }

fn safe_dir(path:&Path)->Result<(),String>{
    match fs::symlink_metadata(path){
        Ok(m) if m.is_dir()&&!m.file_type().is_symlink()=>Ok(()),
        Err(e) if e.kind()==io::ErrorKind::NotFound=>Ok(()),
        _=>Err("本地数据目录异常，已停止操作".into())
    }
}
fn read_regular(path:&Path)->Result<Option<Vec<u8>>,String>{
    let m=match fs::symlink_metadata(path){Ok(m)=>m,Err(e) if e.kind()==io::ErrorKind::NotFound=>return Ok(None),Err(_)=>return Err("无法读取本地数据".into())};
    if !m.is_file()||m.file_type().is_symlink()||m.len()>MAX_BYTES{return Err("文件类型或大小不受支持".into());}
    let mut bytes=Vec::new();fs::File::open(path).and_then(|f|f.take(MAX_BYTES+1).read_to_end(&mut bytes)).map_err(|_|"读取文件失败")?;
    if bytes.len() as u64>MAX_BYTES{return Err("文件超过64 MB限制".into())}Ok(Some(bytes))
}
fn library_snapshot(dir:&Path)->Result<(Option<Vec<u8>>,Vec<Song>),String>{
    safe_dir(dir)?;
    let raw=read_regular(&storage::library_path(dir))?;
    let tracks=raw.as_ref().map(|b|serde_json::from_slice::<Vec<Song>>(b).map_err(|_|"媒体库已损坏，请先保留原文件")).transpose()?.unwrap_or_default();
    if tracks.len()>MAX_TRACKS||tracks.iter().any(|s|!storage::valid_id(&s.id)){return Err("本地媒体库编号或数量异常".into())}
    Ok((raw,tracks))
}
fn settings_snapshot(dir:&Path)->Result<(Option<Vec<u8>>,Settings),String>{
    let raw=read_regular(&storage::settings_path(dir))?;
    let mut settings=raw.as_ref().map(|b|serde_json::from_slice::<Settings>(b).map_err(|_|"本地设置已损坏，请先保存原文件")).transpose()?.unwrap_or_default();
    settings.normalize_preferences();Ok((raw,settings))
}
fn valid_text(s:&str,max:usize)->bool{s.len()<=max&&!s.contains('\0')}
fn validate_doc(d:&SubtitleDoc)->bool{
    storage::valid_id(&d.hash)&&d.version==1&&d.lines.len()<=50_000
        &&d.offset_ms.unsigned_abs()<=86_400_000
        &&[&d.title,&d.artist,&d.source,&d.source_lang,&d.target_lang,&d.translator].iter().all(|v|valid_text(v,4096))
        &&d.lines.iter().all(|l|l.t<=86_400_000&&l.end<=86_400_000&&(l.end==0||l.end>=l.t)&&valid_text(&l.text,64*1024)&&valid_text(&l.translation,64*1024))
        &&d.lines.windows(2).all(|w|w[0].t<=w[1].t)
}
fn validate(b:&Backup)->Result<(),String>{
    if b.format!="floatlyric-backup"||b.version!=1||b.tracks.len()>MAX_TRACKS||b.subtitles.len()>MAX_DOCS{return Err("未知的备份格式或数据数量过大".into())}
    if let Some(p)=&b.settings{p.validate()?;}
    let mut ids=HashSet::new();
    for t in &b.tracks{
        if !storage::valid_id(&t.id)||!ids.insert(&t.id)||t.duration_ms>86_400_000
        || ![&t.file_name,&t.title,&t.artist,&t.album].iter().all(|s|valid_text(s,4096))||!valid_text(&t.path,32768)
        ||(!b.includes_paths&&!t.path.is_empty()){return Err("备份歌曲记录无效或重复".into())}
    }
    ids.clear();
    if b.subtitles.iter().any(|d|!validate_doc(d)||!ids.insert(&d.hash)){return Err("备份字幕格式无效或重复".into())}Ok(())
}
fn list_documents(dir:&Path)->Result<Vec<SubtitleDoc>,String>{
    let sub=storage::subs_dir(dir);safe_dir(&sub)?;
    let iter=match fs::read_dir(sub){Ok(i)=>i,Err(e) if e.kind()==io::ErrorKind::NotFound=>return Ok(Vec::new()),Err(_)=>return Err("无法读取字幕目录".into())};
    let mut docs=Vec::new(); let mut bytes=0u64;
    for e in iter{
        let p=e.map_err(|_|"无法读取字幕")?.path();
        let id=match (p.extension().and_then(|s|s.to_str()),p.file_stem().and_then(|s|s.to_str())){(Some("json"),Some(id)) if storage::valid_id(id)=>id,_=>continue};
        let raw=read_regular(&p)?.ok_or("字幕已改变，请重试")?;
        bytes=bytes.saturating_add(raw.len() as u64);if bytes>MAX_BYTES||docs.len()>=MAX_DOCS{return Err("字幕备份超出64 MB或数量限制".into())}
        let d:SubtitleDoc=serde_json::from_slice(&raw).map_err(|_|"发现损坏字幕，已停止备份，原文件未改动")?;
        if d.hash!=id||!validate_doc(&d){return Err("发现异常字幕，已停止备份，原文件未改动".into());} docs.push(d);
    }
    docs.sort_by(|a,b|a.hash.cmp(&b.hash));Ok(docs)
}

#[derive(Debug,Serialize)]
#[serde(rename_all="camelCase")]
pub struct DataUsage {pub directory:String,pub library_bytes:u64,pub settings_bytes:u64,pub subtitle_bytes:u64,pub temporary_bytes:u64,pub track_count:usize,pub subtitle_count:usize}
pub fn data_usage(dir:&Path)->Result<DataUsage,String>{
    let (raw,tracks)=library_snapshot(dir)?;
    let file_len=|path:&Path|fs::symlink_metadata(path).ok().filter(|m|m.is_file()&&!m.file_type().is_symlink()).map_or(0,|m|m.len());
    let mut subtitle_bytes=0u64;let mut count=0;let sub=storage::subs_dir(dir);safe_dir(&sub)?;
    if let Ok(entries)=fs::read_dir(&sub){for entry in entries{let p=entry.map_err(|_|"无法读取字幕目录")?.path();
        let len=file_len(&p);subtitle_bytes=subtitle_bytes.saturating_add(len);
        if len>0&&p.extension().is_some_and(|e|e=="json")&&p.file_stem().and_then(|x|x.to_str()).is_some_and(storage::valid_id){count+=1;}
    }}
    Ok(DataUsage{directory:dir.to_string_lossy().into(),library_bytes:raw.map_or(0,|r|r.len() as u64),settings_bytes:file_len(&storage::settings_path(dir))+file_len(&dir.join("playback.json")),subtitle_bytes,temporary_bytes:0,track_count:tracks.len(),subtitle_count:count})
}

#[derive(Debug,Serialize)]
#[serde(rename_all="camelCase")]
pub struct BackupCounts {pub tracks:usize,pub subtitles:usize}
/// Only write a new file; never replace a user's existing file or follow a link.
fn write_new(path:&Path,bytes:&[u8])->Result<(),String>{
    let mut f=fs::OpenOptions::new().write(true).create_new(true).open(path).map_err(|_|"无法新建文件，请选择未使用的文件名")?;
    if f.write_all(bytes).and_then(|_|f.sync_all()).is_err(){drop(f);let _=fs::remove_file(path);return Err("文件保存失败".into())}Ok(())
}
pub fn export_backup(dir:&Path,path:&Path,include_paths:bool)->Result<BackupCounts,String>{
    if occupied(&dir.join(JOURNAL))?{return Err("请先重启完成数据恢复".into())}
    let (_,mut tracks)=library_snapshot(dir)?;
    if !include_paths{for t in &mut tracks{t.path.clear();}}
    let b=Backup{format:"floatlyric-backup".into(),version:1,includes_paths:include_paths,settings:Some(PortablePreferences::from(&settings_snapshot(dir)?.1)),tracks,subtitles:list_documents(dir)?};
    validate(&b)?;let bytes=serde_json::to_vec(&b).map_err(|_|"无法生成备份")?;
    if bytes.len() as u64>MAX_BYTES{return Err("备份超过64 MB限制".into())}
    write_new(path,&bytes)?;Ok(BackupCounts{tracks:b.tracks.len(),subtitles:b.subtitles.len()})
}
#[derive(Debug,Serialize,PartialEq,Eq)]
#[serde(rename_all="camelCase")]
pub struct Preview {pub tracks:usize,pub subtitles:usize,pub new_tracks:usize,pub new_subtitles:usize,pub conflicting_tracks:usize,pub conflicting_subtitles:usize,pub includes_paths:bool,pub settings_included:bool,pub confirmation_token:String}
fn occupied(p:&Path)->Result<bool,String>{match fs::symlink_metadata(p){Ok(_)=>Ok(true),Err(e)if e.kind()==io::ErrorKind::NotFound=>Ok(false),Err(_)=>Err("无法检查本地字幕".into())}}
fn prepare(dir:&Path,path:&Path)->Result<(Backup,Preview),String>{
    let bytes=read_regular(path)?.ok_or("备份文件不存在")?;
    let b:Backup=serde_json::from_slice(&bytes).map_err(|_|"备份文件格式异常")?;validate(&b)?;
    let (raw,lib)=library_snapshot(dir)?;safe_dir(&storage::subs_dir(dir))?;
    let existing:HashSet<_>=lib.iter().map(|s|s.id.as_str()).collect();
    let nt=b.tracks.iter().filter(|t|!existing.contains(t.id.as_str())).count();
    let mut sha=Sha1::new();
    for part in [&bytes,&raw.unwrap_or_default(),&settings_snapshot(dir)?.0.unwrap_or_default()] {
        sha.update((part.len() as u64).to_le_bytes());sha.update(part);
    }
    let mut ns=0;
    for d in &b.subtitles{
        let exists=occupied(&storage::subtitle_json_path(dir,&d.hash))?||occupied(&storage::subtitle_lrc_path(dir,&d.hash))?;
        sha.update([exists as u8]);if !exists{ns+=1}
    }
    let p=Preview{tracks:b.tracks.len(),subtitles:b.subtitles.len(),new_tracks:nt,new_subtitles:ns,conflicting_tracks:b.tracks.len()-nt,conflicting_subtitles:b.subtitles.len()-ns,includes_paths:b.includes_paths,settings_included:b.settings.is_some(),confirmation_token:format!("{:x}",sha.finalize())};
    Ok((b,p))
}
pub fn preview_backup(dir:&Path,path:&Path)->Result<Preview,String>{if occupied(&dir.join(JOURNAL))?{return Err("请先重启完成数据恢复".into())}prepare(dir,path).map(|(_,p)|p)}

#[derive(Serialize,Deserialize)]
#[serde(rename_all="camelCase",deny_unknown_fields)]
struct Journal {version:u32,old_library:Option<String>,old_settings:Option<String>,new_library_digest:Option<String>,new_settings_digest:Option<String>,restore_settings:bool,created:Vec<(String,String,String)>}
fn sha_bytes(bytes:&[u8])->String{format!("{:x}",Sha1::digest(bytes))}
// Stage complete bytes privately before publishing the new filename, without
// replacing any existing file. This prevents an interrupted restore from
// leaving a partially written subtitle that the recovery journal can't identify.
fn publish_new_asset(path:&Path,bytes:&[u8])->Result<(),String>{
    let parent=path.parent().ok_or("无效字幕目录")?;
    let stamp=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_nanos();
    let stage=parent.join(format!(".restore-stage-{}-{stamp}.tmp",std::process::id()));
    write_new(&stage,bytes)?;
    let result=fs::hard_link(&stage,path).map_err(|_|"无法提交新字幕；已有文件不会被覆盖".to_string());
    let _=fs::remove_file(stage);result
}
fn rollback(dir:&Path,j:&Journal)->Result<(),String>{
    if j.version!=1||j.created.len()>MAX_DOCS||j.created.iter().any(|(id,json,lrc)|!storage::valid_id(id)||!storage::valid_id(json)||!storage::valid_id(lrc)){return Err("恢复日志格式无效，原数据未自动移除".into())}
    safe_dir(dir)?;safe_dir(&storage::subs_dir(dir))?;
    fn unchanged_or_transaction(path:&Path,old:&Option<String>,new:&Option<String>)->Result<(),String>{
        let actual=read_regular(path)?.map(|b|sha_bytes(&b));
        let old_hash=old.as_ref().map(|s|sha_bytes(s.as_bytes()));
        if actual==old_hash||new.as_ref().is_some_and(|digest|actual.as_ref()==Some(digest)){Ok(())}
        else{Err("本地数据在恢复期间被其他操作改变；保留文件，请手动检查".into())}
    }
    unchanged_or_transaction(&storage::library_path(dir),&j.old_library,&j.new_library_digest)?;
    if j.restore_settings{unchanged_or_transaction(&storage::settings_path(dir),&j.old_settings,&j.new_settings_digest)?}
    // Never remove a file unless its exact content matches our own pending restore.
    for (id,jh,lh) in &j.created{for (p,h) in [(storage::subtitle_json_path(dir,id),jh),(storage::subtitle_lrc_path(dir,id),lh)]{
        if let Some(bytes)=read_regular(&p)?{if sha_bytes(&bytes)==*h{fs::remove_file(&p).map_err(|_|"恢复回滚失败")?;}else{return Err("待恢复文件已改变，保留原文件，请手动处理".into())}}
    }}
    fn revert(path:&Path,old:&Option<String>)->Result<(),String>{
        if let Some(bytes)=old{storage::atomic_write(path,bytes.as_bytes()).map_err(|_|"无法恢复原始配置")?}
        else if occupied(path)?{fs::remove_file(path).map_err(|_|"无法恢复原始配置")?;}Ok(())
    }
    revert(&storage::library_path(dir),&j.old_library)?;
    if j.restore_settings{revert(&storage::settings_path(dir),&j.old_settings)?;}Ok(())
}
pub fn recover_pending(dir:&Path)->Result<(),String>{
    let p=dir.join(JOURNAL);
    if let Some(bytes)=read_regular(&p)?{
        let j:Journal=serde_json::from_slice(&bytes).map_err(|_|"恢复日志损坏；请保留本地数据并联系支持")?;
        rollback(dir,&j)?;fs::remove_file(p).map_err(|_|"无法清理恢复日志")?;
    }Ok(())
}
#[derive(Debug,Serialize)]
#[serde(rename_all="camelCase")]
pub struct RestoreResult {#[serde(flatten)]pub preview:Preview,pub skipped:usize}
pub fn restore_backup(dir:&Path,path:&Path,token:&str,restore_settings:bool)->Result<RestoreResult,String>{
    if occupied(&dir.join(JOURNAL))?{return Err("存在未完成恢复，请重启应用处理后再试".into())}
    let (b,p)=prepare(dir,path)?;
    if p.confirmation_token!=token{return Err("备份或本地数据已变化，请重新预览确认".into())}
    let (raw,mut lib)=library_snapshot(dir)?;
    let existing:HashSet<String>=lib.iter().map(|s|s.id.clone()).collect();
    let mut writes:Vec<(String,Vec<u8>,Vec<u8>)>=vec![];
    for mut t in b.tracks{if !existing.contains(&t.id){t.path.clear();lib.push(t);}}
    if lib.len()>MAX_TRACKS{return Err("恢复后的媒体库过大".into())}
    for d in b.subtitles{
        if occupied(&storage::subtitle_json_path(dir,&d.hash))?||occupied(&storage::subtitle_lrc_path(dir,&d.hash))?{continue}
        let bytes=serde_json::to_vec_pretty(&d).map_err(|_|"备份字幕异常")?;
        let lrc=lrc::to_lrc(&d).into_bytes();writes.push((d.hash,bytes,lrc));
    }
    let prefs=if restore_settings{b.settings}else{None};
    let (old_settings,mut new_settings)=settings_snapshot(dir)?;
    if let Some(pref)=&prefs{pref.apply(&mut new_settings);}
    let new_library_digest=if p.new_tracks>0{Some(sha_bytes(&serde_json::to_vec_pretty(&lib).map_err(|_|"媒体库恢复格式异常")?))}else{None};
    let new_settings_digest=if prefs.is_some(){Some(sha_bytes(&serde_json::to_vec_pretty(&new_settings).map_err(|_|"设置恢复格式异常")?))}else{None};
    let j=Journal{version:1,old_library:raw.map(String::from_utf8).transpose().map_err(|_|"本地媒体库编码无效")?,
        old_settings:old_settings.map(String::from_utf8).transpose().map_err(|_|"本地设置编码无效")?,new_library_digest,new_settings_digest,restore_settings:prefs.is_some(),
        created:writes.iter().map(|(id,j,l)|(id.clone(),sha_bytes(j),sha_bytes(l))).collect()};
    // Persist journal before changes. Every individual replacement is atomic;
    // interrupted transactions roll back on the next startup.
    fs::create_dir_all(storage::subs_dir(dir)).map_err(|_|"无法建立字幕目录")?;
    let journal=serde_json::to_vec(&j).map_err(|_|"无法建立恢复日志")?;
    if journal.len() as u64>MAX_BYTES{return Err("本地数据过大，无法安全恢复".into())}
    storage::atomic_write(&dir.join(JOURNAL),&journal).map_err(|_|"无法写入恢复日志")?;
    let result=(||{
        for (id,json,lrc) in &writes{publish_new_asset(&storage::subtitle_json_path(dir,id),json)?;publish_new_asset(&storage::subtitle_lrc_path(dir,id),lrc)?;}
        if p.new_tracks>0{storage::save_library(dir,&lib)?;}
        if prefs.is_some(){storage::save_settings(dir,&new_settings)?;}
        fs::remove_file(dir.join(JOURNAL)).map_err(|_|"无法完成恢复事务")?;Ok(())
    })();
    if let Err(e)=result{
        recover_pending(dir).map_err(|_|"恢复未完成，回滚遇到错误。请勿删除数据目录，重启或联系支持。")?;return Err(e)
    }
    let skipped=p.conflicting_tracks+p.conflicting_subtitles;Ok(RestoreResult{preview:p,skipped})
}
#[derive(Debug,Serialize)]
#[serde(rename_all="camelCase")]
pub struct CacheResult {pub removed_bytes:u64,pub removed_files:usize}
/// No disposable cache producer exists: generated and edited subtitles are assets.
pub fn clear_temporary_cache()->CacheResult{CacheResult{removed_bytes:0,removed_files:0}}

#[derive(Debug,Serialize)]
#[serde(rename_all="camelCase")]
pub struct AppInfo {pub version:String,pub platform:String,pub architecture:String,pub release_url:String,pub feedback_url:String,pub help_url:String}
pub fn app_info()->AppInfo{AppInfo{version:env!("CARGO_PKG_VERSION").into(),platform:std::env::consts::OS.into(),architecture:std::env::consts::ARCH.into(),release_url:"https://github.com/zhangmask/float-lyric/releases".into(),feedback_url:"https://github.com/zhangmask/float-lyric/issues".into(),help_url:"https://github.com/zhangmask/float-lyric#readme".into()}}
pub fn diagnostic_info(version:&str)->String{format!("FloatLyric {}\nOS: {}\nArchitecture: {}\nLocal-first mode\nNo personal data, paths, lyrics or credentials included.",version,std::env::consts::OS,std::env::consts::ARCH)}
pub fn save_diagnostic(path:&Path,version:&str)->Result<(),String>{write_new(path,diagnostic_info(version).as_bytes())}

#[cfg(test)]
mod tests{
    use super::*;use crate::models::{Line,PlaybackState};
    struct Fixture(std::path::PathBuf);
    impl Fixture{fn new()->Self{let p=std::env::temp_dir().join(format!("floatlyric-data-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));fs::create_dir_all(&p).unwrap();Self(p)}}
    impl Drop for Fixture{fn drop(&mut self){let _=fs::remove_dir_all(&self.0);}}
    const A:&str="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const B:&str="bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    fn song(id:&str)->Song{Song{id:id.into(),path:"C:/private-user/secret.wav".into(),file_name:"fixture.wav".into(),title:"Synthetic fixture".into(),artist:"".into(),album:"".into(),added_at:0,duration_ms:2000}}
    fn doc(id:&str)->SubtitleDoc{SubtitleDoc{version:1,hash:id.into(),source:"manual".into(),lines:vec![Line{t:100,end:900,text:"Fixture line".into(),translation:"Test line".into()}],..Default::default()}}
    #[test]fn portable_backup_preserves_assets_never_reads_audio_or_keys(){
        let source=Fixture::new();let target=Fixture::new();
        storage::save_library(&source.0,&[song(A)]).unwrap();storage::save_subtitle(&source.0,&doc(A)).unwrap();storage::save_subtitle(&source.0,&doc(B)).unwrap();
        let mut s=Settings::default();s.asr_base_url="https://example.invalid/private/secret".into();s.target_lang="English".into();s.playback_volume=0.4;storage::save_settings(&source.0,&s).unwrap();
        let backup=source.0.join("backup.json");let counts=export_backup(&source.0,&backup,false).unwrap();assert_eq!((counts.tracks,counts.subtitles),(1,2));
        let raw=fs::read_to_string(&backup).unwrap();assert!(!raw.contains("private-user")&&!raw.contains("example.invalid")&&!raw.contains("asrBaseUrl"));
        assert!(export_backup(&source.0,&backup,false).is_err());
        let p=preview_backup(&target.0,&backup).unwrap();assert_eq!((p.new_tracks,p.new_subtitles),(1,2));
        assert!(restore_backup(&target.0,&backup,"invalid",true).is_err());
        let out=restore_backup(&target.0,&backup,&p.confirmation_token,true).unwrap();assert_eq!(out.skipped,0);
        let restored=storage::load_library(&target.0);assert!(restored[0].path.is_empty());assert_eq!(restored[0].id,A);
        assert_eq!(storage::load_subtitle(&target.0,B).unwrap().lines[0].text,"Fixture line");
        assert_eq!(storage::load_settings(&target.0).playback_volume,0.4);
        assert!(storage::load_settings(&target.0).asr_base_url.is_empty());
        assert_eq!(data_usage(&target.0).unwrap().subtitle_count,2);assert_eq!(clear_temporary_cache().removed_files,0);
    }
    #[test]fn restore_keeps_existing_tracks_subtitles_and_service_routes(){
        let source=Fixture::new();let target=Fixture::new();
        storage::save_library(&source.0,&[song(A),song(B)]).unwrap();
        storage::save_subtitle(&source.0,&doc(A)).unwrap();storage::save_subtitle(&source.0,&doc(B)).unwrap();
        let mut local=song(A);local.title="Keep local".into();storage::save_library(&target.0,&[local]).unwrap();
        let mut d=doc(A);d.lines[0].text="Keep edit".into();storage::save_subtitle(&target.0,&d).unwrap();
        let mut s=Settings::default();s.offline_mode=true;s.asr_base_url="https://untouched.invalid/v1".into();storage::save_settings(&target.0,&s).unwrap();
        let backup=source.0.join("backup.json");export_backup(&source.0,&backup,true).unwrap();
        let p=preview_backup(&target.0,&backup).unwrap();assert!(p.includes_paths);
        assert_eq!((p.conflicting_tracks,p.conflicting_subtitles,p.new_tracks,p.new_subtitles),(1,1,1,1));
        restore_backup(&target.0,&backup,&p.confirmation_token,true).unwrap();
        let list=storage::load_library(&target.0);assert_eq!(list[0].title,"Keep local");assert!(list[1].path.is_empty());
        assert_eq!(storage::load_subtitle(&target.0,A).unwrap().lines[0].text,"Keep edit");
        let s=storage::load_settings(&target.0);assert!(s.offline_mode);assert_eq!(s.asr_base_url,"https://untouched.invalid/v1");
    }
    #[test]fn malformed_backup_and_changed_preview_rejected(){
        let source=Fixture::new();let target=Fixture::new();storage::save_library(&source.0,&[song(A)]).unwrap();
        let backup=source.0.join("backup.json");export_backup(&source.0,&backup,false).unwrap();
        let p=preview_backup(&target.0,&backup).unwrap();storage::save_library(&target.0,&[song(B)]).unwrap();
        assert!(restore_backup(&target.0,&backup,&p.confirmation_token,false).is_err());
        let mut v:serde_json::Value=serde_json::from_slice(&fs::read(&backup).unwrap()).unwrap();v["tracks"][0]["id"]=serde_json::json!("../../outside");
        fs::write(&backup,serde_json::to_vec(&v).unwrap()).unwrap();assert!(preview_backup(&target.0,&backup).is_err());
    }
    #[test]fn directory_scan_and_batch_export_are_bounded_and_no_overwrite(){
        let source=Fixture::new();let target=Fixture::new();
        fs::create_dir(source.0.join("album")).unwrap();
        fs::write(source.0.join("album/fixture.WAV"),b"synthetic").unwrap();
        fs::write(source.0.join("ignore.txt"),b"synthetic").unwrap();
        #[cfg(unix)]std::os::unix::fs::symlink(&source.0,source.0.join("loop")).unwrap();
        let scan=scan_audio_folder(&source.0).unwrap();assert_eq!(scan.paths.len(),1);
        storage::save_subtitle(&source.0,&doc(A)).unwrap();
        let out=batch_export_subtitles(&source.0,&target.0,"srt").unwrap();assert_eq!(out.exported,1);
        let path=target.0.join(format!("FloatLyric-{A}.srt"));let raw=fs::read(&path).unwrap();
        let out=batch_export_subtitles(&source.0,&target.0,"srt").unwrap();assert_eq!(out.skipped,1);assert_eq!(fs::read(path).unwrap(),raw);
        assert!(batch_export_subtitles(&source.0,&target.0,"../../txt").is_err());
    }
    #[test]fn playback_clamps_and_rejects_unknown_track(){
        let source=Fixture::new();storage::save_library(&source.0,&[song(A)]).unwrap();
        storage::save_playback(&source.0,PlaybackState{track_id:Some(A.into()),position_ms:9000}).unwrap();assert_eq!(storage::load_playback(&source.0).position_ms,2000);
        storage::save_playback(&source.0,PlaybackState{track_id:Some("../x".into()),position_ms:500}).unwrap();assert!(storage::load_playback(&source.0).track_id.is_none());
        let mut settings:Settings=serde_json::from_str("{}").unwrap();assert!(settings.resume_playback);settings.playback_volume=9.0;settings.playback_rate=0.1;settings.normalize_preferences();assert_eq!((settings.playback_volume,settings.playback_rate),(1.0,0.5));
    }
    #[test]fn recover_interrupted_restore_without_removing_unrelated_assets(){
        let target=Fixture::new();storage::save_library(&target.0,&[song(A)]).unwrap();storage::save_subtitle(&target.0,&doc(A)).unwrap();
        let old=fs::read_to_string(storage::library_path(&target.0)).unwrap();
        let d=doc(B);let json=serde_json::to_vec_pretty(&d).unwrap();let lrc=lrc::to_lrc(&d).into_bytes();
        let j=Journal{version:1,old_library:Some(old),old_settings:None,new_library_digest:Some(sha_bytes(&serde_json::to_vec_pretty(&vec![song(A),song(B)]).unwrap())),new_settings_digest:None,restore_settings:false,created:vec![(B.into(),sha_bytes(&json),sha_bytes(&lrc))]};
        storage::atomic_write(&target.0.join(JOURNAL),&serde_json::to_vec(&j).unwrap()).unwrap();
        write_new(&storage::subtitle_json_path(&target.0,B),&json).unwrap();storage::save_library(&target.0,&[song(A),song(B)]).unwrap();
        recover_pending(&target.0).unwrap();
        assert_eq!(storage::load_library(&target.0).len(),1);assert!(storage::load_subtitle(&target.0,A).is_some());assert!(storage::load_subtitle(&target.0,B).is_none());
        assert!(!target.0.join(JOURNAL).exists());
    }
}

#[derive(Debug,Serialize)]
#[serde(rename_all="camelCase")]
pub struct FolderScan {pub paths:Vec<String>,pub skipped:usize}
/// Scan only a deliberately picked directory, never follow symlinks/reparse
/// points, don't probe other disks; bounded depth and entry count.
pub fn scan_audio_folder(root:&Path)->Result<FolderScan,String>{
    fn is_link(m:&fs::Metadata)->bool{
        #[cfg(windows)]{use std::os::windows::fs::MetadataExt;m.file_type().is_symlink()||(m.file_attributes()&0x400)!=0}
        #[cfg(not(windows))]{m.file_type().is_symlink()}
    }
    let metadata=fs::symlink_metadata(root).map_err(|_|"无法打开选定文件夹")?;
    if !metadata.is_dir()||is_link(&metadata){return Err("请选择实际文件夹（不扫描符号链接）".into())}
    let root=fs::canonicalize(root).map_err(|_|"无法打开选定文件夹")?;
    let mut dirs=vec![(root,0usize)];let mut paths=vec![];let mut skipped=0;let mut examined=0;
    while let Some((dir,depth))=dirs.pop(){
        let entries=match fs::read_dir(&dir){Ok(entries)=>entries,Err(_)=>{skipped+=1;continue}};
        for entry in entries{
            examined+=1;if examined>20000{return Err("文件夹内容超过扫描限制，请分别选择子文件夹".into())}
            let p=match entry{Ok(e)=>e.path(),Err(_)=>{skipped+=1;continue}};
            let metadata=match fs::symlink_metadata(&p){Ok(m)=>m,Err(_)=>{skipped+=1;continue}};
            if is_link(&metadata){skipped+=1;continue;}
            if metadata.is_dir(){if depth<8&&!p.file_name().is_some_and(|n|n.to_string_lossy().starts_with('.')){dirs.push((p,depth+1));}else{skipped+=1;}continue;}
            if !metadata.is_file(){skipped+=1;continue;}
            if p.extension().and_then(|x|x.to_str()).is_some_and(|e|crate::meta::AUDIO_EXTS.contains(&e.to_ascii_lowercase().as_str())){
                if paths.len()>=5000{return Err("音频超过5000首，请分批选择子文件夹".into())}
                paths.push(p.to_string_lossy().into_owned());
            }
        }
    }
    paths.sort();Ok(FolderScan{paths,skipped})
}

#[derive(Debug,Serialize)]
#[serde(rename_all="camelCase")]
pub struct BatchExport{pub exported:usize,pub skipped:usize,pub failed:usize}
pub fn batch_export_subtitles(dir:&Path,folder:&Path,format:&str)->Result<BatchExport,String>{
    if !["lrc","srt","txt"].contains(&format){return Err("字幕导出格式不受支持".into())}
    let meta=fs::symlink_metadata(folder).map_err(|_|"无法打开导出文件夹")?;
    if !meta.is_dir()||meta.file_type().is_symlink(){return Err("请选择实际的导出文件夹".into())}
    // All components of the output path are generated by us. No title/path
    // from a lyric document is used as a path component. Existing files survive.
    let mut result=BatchExport{exported:0,skipped:0,failed:0};
    for doc in list_documents(dir)?{
        let path=folder.join(format!("FloatLyric-{}.{}",doc.hash,format));
        if occupied(&path)?{result.skipped+=1;continue;}
        let content=match format{"srt"=>lrc::to_srt(&doc),"txt"=>Ok(lrc::to_txt(&doc)),_=>Ok(lrc::to_lrc(&doc))};
        match content{Ok(text) if write_new(&path,text.as_bytes()).is_ok()=>result.exported+=1,_=>result.failed+=1}
    }
    Ok(result)
}
