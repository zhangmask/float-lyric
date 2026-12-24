//! Read-only album art. Never persist artwork in Song/library.json and never
//! resolve relative cover paths, links in tags, or a path supplied by the UI.
use base64::{engine::general_purpose::STANDARD, Engine};
use lofty::{
    config::ParseOptions,
    file::{FileType, TaggedFileExt},
    picture::{Picture, PictureType},
    probe::Probe,
};
use std::{
    fs::File,
    io::{self, BufReader, Read, Seek, SeekFrom},
    path::{Component, Path},
};

const MAX_FILE: u64 = 256 * 1024 * 1024;
const MAX_READ: usize = 20 * 1024 * 1024;
const MAX_IMAGE: usize = 4 * 1024 * 1024;
const MAX_EDGE: u32 = 4096;
const MAX_PIXELS: u64 = 12_000_000;

pub fn for_song(dir: &Path, id: &str) -> Option<String> {
    if id.len() != 40 || !id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) {
        return None;
    }
    let song = crate::storage::load_library(dir).into_iter().find(|s| s.id == id)?;
    from_path(Path::new(&song.path))
}

// Cap bytes actually read (including re-reads) without preventing the tag
// reader seeking over media to end-of-file tags. Lofty's own allocation limit
// remains enabled. BufReader is outside this wrapper, to meter underlying I/O.
struct Budget<R> { inner: R, left: usize }
impl<R: Read> Read for Budget<R> {
    fn read(&mut self, out: &mut [u8]) -> io::Result<usize> {
        if out.is_empty() { return Ok(0); }
        if self.left == 0 { return Err(io::Error::other("cover read limit")); }
        let limit = out.len().min(self.left);
        let n = self.inner.read(&mut out[..limit])?;
        self.left -= n;
        Ok(n)
    }
}
impl<R: Seek> Seek for Budget<R> {
    fn seek(&mut self, pos: SeekFrom) -> io::Result<u64> { self.inner.seek(pos) }
}

fn from_path(path: &Path) -> Option<String> {
    if !path.is_absolute() || path.components().any(|c| c == Component::ParentDir)
        || path.as_os_str().len() > 32768 { return None; }
    #[cfg(windows)]
    if !matches!(path.components().next(), Some(Component::Prefix(p)) if matches!(
        p.kind(), std::path::Prefix::Disk(_) | std::path::Prefix::VerbatimDisk(_)
    )) { return None; }
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    if !crate::meta::AUDIO_EXTS.contains(&ext.as_str()) { return None; }
    // Check before opening: never block on a named pipe or other special file.
    let stat = std::fs::symlink_metadata(path).ok()?;
    if !stat.is_file() || stat.len() == 0 || stat.len() > MAX_FILE { return None; }
    let file = File::open(path).ok()?;
    let stat = file.metadata().ok()?;
    if !stat.is_file() || stat.len() > MAX_FILE { return None; }
    let reader = BufReader::new(Budget { inner: file, left: MAX_READ });
    let options = ParseOptions::new().read_properties(false).read_cover_art(true);
    let probe = Probe::with_file_type(reader, FileType::from_path(path)?).options(options);
    // Ogg is a container, not necessarily the Vorbis codec. .ogg may also
    // contain Opus. Use Lofty's bounded-reader content detection here only;
    // continue rejecting unrelated formats masquerading as Ogg.
    let probe = if ext == "ogg" {
        let detected = probe.guess_file_type().ok()?;
        if !matches!(detected.file_type(), Some(FileType::Vorbis | FileType::Opus)) {
            return None;
        }
        detected
    } else {
        probe
    };
    let tags = probe.read().ok()?;
    // Some formats (notably MP4 covr) don't identify a front cover. Try
    // the first usable image after all explicitly designated fronts.
    for front in [true, false] {
        for tag in tags.tags() {
            for pic in tag.pictures() {
                if (pic.pic_type() == PictureType::CoverFront) == front {
                    if let Some(data) = to_data_url(pic) { return Some(data); }
                }
            }
        }
    }
    None
}

fn to_data_url(pic: &Picture) -> Option<String> {
    let bytes = pic.data();
    if bytes.len() > MAX_IMAGE { return None; }
    let (mime, w, h) = dimensions(bytes)?;
    if pic.mime_type().is_some_and(|m| m.as_str() != mime)
        || w == 0 || h == 0 || w > MAX_EDGE || h > MAX_EDGE
        || u64::from(w) * u64::from(h) > MAX_PIXELS { return None; }
    Some(format!("data:{mime};base64,{}", STANDARD.encode(bytes)))
}

// Fixed set of static image types. Ignore links/SVG/GIF/WebP and animations.
// Header checks cap the input to native WebView decoding; the UI then decodes,
// draws to a small canvas and uses only that fresh raster for the player.
fn dimensions(bytes: &[u8]) -> Option<(&'static str, u32, u32)> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR") {
        let width = u32::from_be_bytes(bytes.get(16..20)?.try_into().ok()?);
        let height = u32::from_be_bytes(bytes.get(20..24)?.try_into().ok()?);
        let mut pos: usize = 8;
        let mut has_data = false;
        while pos < bytes.len() {
            let len = u32::from_be_bytes(bytes.get(pos..pos + 4)?.try_into().ok()?) as usize;
            let kind = bytes.get(pos + 4..pos + 8)?;
            pos = pos.checked_add(12)?.checked_add(len)?;
            if pos > bytes.len() || kind == b"acTL" { return None; }
            if kind == b"IDAT" && len > 0 { has_data = true; }
            if kind == b"IEND" {
                return (len == 0 && has_data && pos == bytes.len()).then_some(("image/png", width, height));
            }
        }
        return None;
    }
    if !bytes.starts_with(&[0xff, 0xd8]) || !bytes.ends_with(&[0xff, 0xd9]) { return None; }
    let mut pos = 2;
    while bytes.get(pos) == Some(&0xff) {
        while bytes.get(pos) == Some(&0xff) { pos += 1; }
        let marker = *bytes.get(pos)?;
        pos += 1;
        if matches!(marker, 0x00 | 0xd0..=0xda) { return None; }
        let size = u16::from_be_bytes(bytes.get(pos..pos + 2)?.try_into().ok()?) as usize;
        if size < 2 { return None; }
        let seg = bytes.get(pos + 2..pos + size)?;
        if matches!(marker, 0xc0 | 0xc1 | 0xc2) && seg.len() >= 6 && seg[0] == 8 {
            let h = u16::from_be_bytes([seg[1], seg[2]]);
            let w = u16::from_be_bytes([seg[3], seg[4]]);
            return Some(("image/jpeg", w.into(), h.into()));
        }
        pos += size;
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{fs, path::PathBuf, sync::atomic::{AtomicUsize, Ordering}};

    // Private fixtures: no audio frames, no samples, no third-party artwork.
    // 2×2 flat PNGs generated from RGB scan lines and PNG's standard zlib/CRC.
    const RED: &str = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGPYoiECRAwQCgAczgPBaQULFAAAAABJRU5ErkJggg==";
    const BLUE: &str = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGOQi9oHRAwQCgAfdgTZwg2NAAAAAABJRU5ErkJggg==";
    const ID: &str = "0123456789abcdef0123456789abcdef01234567";
    static SEQ: AtomicUsize = AtomicUsize::new(0);
    struct Temp(PathBuf);
    impl Temp {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!("float-artwork-{}-{}",
                std::process::id(), SEQ.fetch_add(1, Ordering::Relaxed)));
            fs::create_dir(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for Temp {
        fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); }
    }

    fn block(t: u8, data: &[u8]) -> Vec<u8> {
        let mut a = vec![t];
        a.extend_from_slice(&(data.len() as u32).to_be_bytes()[1..]);
        a.extend_from_slice(data);
        a
    }
    fn picture(t: u32, b64: &str) -> Vec<u8> {
        let img = STANDARD.decode(b64).unwrap();
        let mut pic = Vec::new();
        pic.extend_from_slice(&t.to_be_bytes());
        pic.extend_from_slice(&9u32.to_be_bytes()); pic.extend_from_slice(b"image/png");
        for n in [0u32, 2, 2, 24, 0, img.len() as u32] {
            pic.extend_from_slice(&n.to_be_bytes());
        }
        pic.extend(img);
        pic
    }
    fn flac(pictures: &[(u32, &str)]) -> Vec<u8> {
        let mut a = b"fLaC".to_vec();
        let mut info = [0u8; 34]; // STREAMINFO only, no frames.
        info[0..4].copy_from_slice(&[0x10,0x00,0x10,0x00]);
        a.extend(block(if pictures.is_empty() { 0x80 } else { 0 }, &info));
        for (i, (kind, data)) in pictures.iter().enumerate() {
            a.extend(block(if i+1 == pictures.len() { 0x86 } else { 6 }, &picture(*kind, data)));
        }
        a
    }
    fn atom(t: &[u8; 4], data: Vec<u8>) -> Vec<u8> {
        let mut a = ((data.len() + 8) as u32).to_be_bytes().to_vec();
        a.extend(t); a.extend(data); a
    }
    fn m4a() -> Vec<u8> {
        // Container and metadata atoms only. MP4 'covr' has no front/back enum.
        let mut file = atom(b"ftyp", b"M4A \0\0\0\0isom".to_vec());
        let mut data = vec![0,0,0,14,0,0,0,0]; // MP4 data type 14 = PNG.
        data.extend(STANDARD.decode(BLUE).unwrap());
        let mut meta = vec![0,0,0,0];
        meta.extend(atom(b"ilst", atom(b"covr", atom(b"data", data))));
        file.extend(atom(b"moov", atom(b"udta", atom(b"meta", meta))));
        file
    }

    #[test]
    fn artwork_old_library_front_first_and_no_writes() {
        let d = Temp::new();
        let file = d.0.join("archive.flac");
        let audio = flac(&[(4,BLUE),(3,RED)]);
        fs::write(&file, &audio).unwrap();
        let library = serde_json::json!([{"id":ID,"path":file,"title":"already imported"}]).to_string();
        let library_path = d.0.join("library.json");
        fs::write(&library_path,&library).unwrap();
        fs::create_dir(d.0.join("subs")).unwrap();
        let sub = d.0.join("subs").join(format!("{ID}.json"));
        let settings = d.0.join("settings.json");
        fs::write(&sub,b"existing subtitle").unwrap();
        fs::write(&settings,b"existing settings").unwrap();
        assert_eq!(for_song(&d.0,ID),Some(format!("data:image/png;base64,{RED}")));
        assert_eq!(for_song(&d.0,"../anything"),None);
        assert_eq!(for_song(&d.0,"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"),None);
        assert_eq!(fs::read(file).unwrap(),audio);
        assert_eq!(fs::read_to_string(library_path).unwrap(),library);
        assert_eq!(fs::read(sub).unwrap(),b"existing subtitle");
        assert_eq!(fs::read(settings).unwrap(),b"existing settings");
    }
    #[test]
    fn artwork_m4a_untyped_cover_and_missing_cover() {
        let d = Temp::new();
        let file = d.0.join("art.m4a"); fs::write(&file,m4a()).unwrap();
        assert_eq!(from_path(&file),Some(format!("data:image/png;base64,{BLUE}")));
        let file = d.0.join("empty.flac"); fs::write(&file,flac(&[])).unwrap();
        assert_eq!(from_path(&file),None);
        assert_eq!(from_path(&d.0.join("not-there.flac")),None);
        fs::write(&file,b"not a media container").unwrap();
        assert_eq!(from_path(&file),None);
    }
    #[test]
    fn artwork_mp3_id3v23_apic_without_audio_frames() {
        // An ID3v2.3 tag *only*. Padding is part of the tag, not audio.
        let mut apic = vec![0];
        apic.extend_from_slice(b"image/png\0\x03\0");
        apic.extend(STANDARD.decode(RED).unwrap());
        let mut tag = b"APIC".to_vec();
        tag.extend_from_slice(&(apic.len() as u32).to_be_bytes());
        tag.extend_from_slice(&[0, 0]);
        tag.extend(apic);
        tag.resize(tag.len() + 160, 0);
        let n = tag.len() as u32;
        let mut file = b"ID3\x03\0\0".to_vec();
        for shift in [21,14,7,0] { file.push(((n >> shift) & 127) as u8); }
        file.extend(tag);
        let dir = Temp::new();
        let path = dir.0.join("tag-only.mp3"); fs::write(&path, file).unwrap();
        assert_eq!(from_path(&path), Some(format!("data:image/png;base64,{RED}")));
    }
    #[test]
    fn artwork_sizes_and_types() {
        let png = STANDARD.decode(RED).unwrap();
        assert_eq!(dimensions(&png),Some(("image/png",2,2)));
        assert_eq!(dimensions(b"not a raster"),None);
        assert_eq!(dimensions(&png[..24]),None);
        let mut large = png.clone();
        large[16..20].copy_from_slice(&8000u32.to_be_bytes());
        let pic = Picture::new_unchecked(PictureType::CoverFront,
            Some(lofty::picture::MimeType::Png),None,large);
        assert!(to_data_url(&pic).is_none());
        let wrong = Picture::new_unchecked(PictureType::CoverFront,
            Some(lofty::picture::MimeType::Jpeg),None,png);
        assert!(to_data_url(&wrong).is_none());
        let mut reader = Budget { inner: io::Cursor::new([1u8;8]),left:3 };
        let mut out = [0u8;5]; assert_eq!(reader.read(&mut out).unwrap(),3);
        reader.seek(SeekFrom::Start(0)).unwrap(); assert!(reader.read(&mut out).is_err());
    }

    #[test]
    fn container_extension_metadata_only() {
        let d=Temp::new();
        let p=d.0.join("tagged.wav"); let b=STANDARD.decode("UklGRnYAAABXQVZFSUQzIGoAAABJRDMDAAAAAABgQVBJQwAAAFYAAABpbWFnZS9wbmcAAwCJUE5HDQoaCgAAAA1JSERSAAAAAgAAAAIIAgAAAP3UmnMAAAAQSURBVHicY9iiIQJEDBAKABzOA8FpBQsUAAAAAElFTkSuQmCC").unwrap(); fs::write(&p,&b).unwrap();
        assert_eq!(from_path(&p),Some(format!("data:image/png;base64,{RED}")),"tagged.wav"); assert_eq!(fs::read(&p).unwrap(),b,"tagged.wav untouched");
        let p=d.0.join("untagged.wav"); let b=STANDARD.decode("UklGRhAAAABXQVZFSlVOSwQAAAB0ZXN0").unwrap(); fs::write(&p,&b).unwrap();
        assert_eq!(from_path(&p),None,"untagged.wav"); assert_eq!(fs::read(&p).unwrap(),b,"untagged.wav untouched");
        let p=d.0.join("tagged.aiff"); let b=STANDARD.decode("Rk9STQAAAHZBSUZGSUQzIAAAAGpJRDMDAAAAAABgQVBJQwAAAFYAAABpbWFnZS9wbmcAAwCJUE5HDQoaCgAAAA1JSERSAAAAAgAAAAIIAgAAAP3UmnMAAAAQSURBVHicY9iiIQJEDBAKABzOA8FpBQsUAAAAAElFTkSuQmCC").unwrap(); fs::write(&p,&b).unwrap();
        assert_eq!(from_path(&p),Some(format!("data:image/png;base64,{RED}")),"tagged.aiff"); assert_eq!(fs::read(&p).unwrap(),b,"tagged.aiff untouched");
        let p=d.0.join("untagged.aiff"); let b=STANDARD.decode("Rk9STQAAABBBSUZGSlVOSwAAAAR0ZXN0").unwrap(); fs::write(&p,&b).unwrap();
        assert_eq!(from_path(&p),None,"untagged.aiff"); assert_eq!(fs::read(&p).unwrap(),b,"untagged.aiff untouched");
        let p=d.0.join("tagged.opus"); let b=STANDARD.decode("T2dnUwACAAAAAAAAAABXEwAAAAAAAKelAzMBE09wdXNIZWFkAQEAAIC7AAAAAABPZ2dTAAQAAAAAAAAAAFcTAAABAAAAGH3VCgHHT3B1c1RhZ3MEAAAAdGVzdAEAAACvAAAATUVUQURBVEFfQkxPQ0tfUElDVFVSRT1BQUFBQXdBQUFBbHBiV0ZuWlM5d2JtY0FBQUFBQUFBQUFnQUFBQUlBQUFBWUFBQUFBQUFBQUVtSlVFNUhEUW9hQ2dBQUFBMUpTRVJTQUFBQUFnQUFBQUlJQWdBQUFQM1Vtbk1BQUFBUVNVUkJWSGljWTlpaUlRSkVEQkFLQUJ6T0E4RnBCUXNVQUFBQUFFbEZUa1N1UW1DQw==").unwrap(); fs::write(&p,&b).unwrap();
        assert_eq!(from_path(&p),Some(format!("data:image/png;base64,{RED}")),"tagged.opus"); assert_eq!(fs::read(&p).unwrap(),b,"tagged.opus untouched");
        let p=d.0.join("untagged.opus"); let b=STANDARD.decode("T2dnUwACAAAAAAAAAABXEwAAAAAAAKelAzMBE09wdXNIZWFkAQEAAIC7AAAAAABPZ2dTAAQAAAAAAAAAAFcTAAABAAAAevR/4gEUT3B1c1RhZ3MEAAAAdGVzdAAAAAA=").unwrap(); fs::write(&p,&b).unwrap();
        assert_eq!(from_path(&p),None,"untagged.opus"); assert_eq!(fs::read(&p).unwrap(),b,"untagged.opus untouched");
        let p=d.0.join("tagged.ogg"); let b=STANDARD.decode("T2dnUwACAAAAAAAAAABXEwAAAAAAACzbRo0BHgF2b3JiaXMAAAAAAYC7AAAAAAAAAAAAAAAAAACGAU9nZ1MAAAAAAAAAAAAAVxMAAAEAAAAUZqrNAccDdm9yYmlzBAAAAHRlc3QBAAAArwAAAE1FVEFEQVRBX0JMT0NLX1BJQ1RVUkU9QUFBQUF3QUFBQWxwYldGblpTOXdibWNBQUFBQUFBQUFBZ0FBQUFJQUFBQVlBQUFBQUFBQUFFbUpVRTVIRFFvYUNnQUFBQTFKU0VSU0FBQUFBZ0FBQUFJSUFnQUFBUDNVbW5NQUFBQVFTVVJCVkhpY1k5aWlJUUpFREJBS0FCek9BOEZwQlFzVUFBQUFBRWxGVGtTdVFtQ0MBT2dnUwAEAAAAAAAAAABXEwAAAgAAACEwwJABCAV2b3JiaXMB").unwrap(); fs::write(&p,&b).unwrap();
        assert_eq!(from_path(&p),Some(format!("data:image/png;base64,{RED}")),"tagged.ogg"); assert_eq!(fs::read(&p).unwrap(),b,"tagged.ogg untouched");
        let p=d.0.join("untagged.ogg"); let b=STANDARD.decode("T2dnUwACAAAAAAAAAABXEwAAAAAAACzbRo0BHgF2b3JiaXMAAAAAAYC7AAAAAAAAAAAAAAAAAACGAU9nZ1MAAAAAAAAAAAAAVxMAAAEAAAA0NIg5ARQDdm9yYmlzBAAAAHRlc3QAAAAAAU9nZ1MABAAAAAAAAAAAVxMAAAIAAAAhMMCQAQgFdm9yYmlzAQ==").unwrap(); fs::write(&p,&b).unwrap();
        assert_eq!(from_path(&p),None,"untagged.ogg"); assert_eq!(fs::read(&p).unwrap(),b,"untagged.ogg untouched");
        let p=d.0.join("opus-in-ogg.ogg"); let b=STANDARD.decode("T2dnUwACAAAAAAAAAABXEwAAAAAAAKelAzMBE09wdXNIZWFkAQEAAIC7AAAAAABPZ2dTAAQAAAAAAAAAAFcTAAABAAAAGH3VCgHHT3B1c1RhZ3MEAAAAdGVzdAEAAACvAAAATUVUQURBVEFfQkxPQ0tfUElDVFVSRT1BQUFBQXdBQUFBbHBiV0ZuWlM5d2JtY0FBQUFBQUFBQUFnQUFBQUlBQUFBWUFBQUFBQUFBQUVtSlVFNUhEUW9hQ2dBQUFBMUpTRVJTQUFBQUFnQUFBQUlJQWdBQUFQM1Vtbk1BQUFBUVNVUkJWSGljWTlpaUlRSkVEQkFLQUJ6T0E4RnBCUXNVQUFBQUFFbEZUa1N1UW1DQw==").unwrap(); fs::write(&p,&b).unwrap();
        assert_eq!(from_path(&p),Some(format!("data:image/png;base64,{RED}")),"opus-in-ogg.ogg"); assert_eq!(fs::read(&p).unwrap(),b,"opus-in-ogg.ogg untouched");
        let p=d.0.join("wrong-codec.ogg"); let b=STANDARD.decode("UklGRnYAAABXQVZFSUQzIGoAAABJRDMDAAAAAABgQVBJQwAAAFYAAABpbWFnZS9wbmcAAwCJUE5HDQoaCgAAAA1JSERSAAAAAgAAAAIIAgAAAP3UmnMAAAAQSURBVHicY9iiIQJEDBAKABzOA8FpBQsUAAAAAElFTkSuQmCC").unwrap();
        fs::write(&p,&b).unwrap(); assert_eq!(from_path(&p),None,"wrong-codec.ogg"); assert_eq!(fs::read(&p).unwrap(),b);
        let p=d.0.join("wrong-codec.wav"); let b=STANDARD.decode("T2dnUwACAAAAAAAAAABXEwAAAAAAAKelAzMBE09wdXNIZWFkAQEAAIC7AAAAAABPZ2dTAAQAAAAAAAAAAFcTAAABAAAAGH3VCgHHT3B1c1RhZ3MEAAAAdGVzdAEAAACvAAAATUVUQURBVEFfQkxPQ0tfUElDVFVSRT1BQUFBQXdBQUFBbHBiV0ZuWlM5d2JtY0FBQUFBQUFBQUFnQUFBQUlBQUFBWUFBQUFBQUFBQUVtSlVFNUhEUW9hQ2dBQUFBMUpTRVJTQUFBQUFnQUFBQUlJQWdBQUFQM1Vtbk1BQUFBUVNVUkJWSGljWTlpaUlRSkVEQkFLQUJ6T0E4RnBCUXNVQUFBQUFFbEZUa1N1UW1DQw==").unwrap();
        fs::write(&p,&b).unwrap(); assert_eq!(from_path(&p),None,"wrong-codec.wav"); assert_eq!(fs::read(&p).unwrap(),b);
        let p=d.0.join("broken.ogg"); let b=b"OggS garbage";
        fs::write(&p,b).unwrap(); assert_eq!(from_path(&p),None,"broken.ogg"); assert_eq!(fs::read(&p).unwrap(),b);
    }
}
