//! WinHTTP handles the title dump, alternative search, portraits and XML. Cast pages stay in WebView2.
use crate::data::{self, Index};
use base64::{engine::general_purpose::STANDARD, Engine};
use std::{
    ffi::c_void,
    fs,
    hash::{DefaultHasher, Hash, Hasher},
    path::Path,
    ptr::{null, null_mut},
};
use windows::{
    core::{w, HSTRING, PCWSTR},
    Win32::Networking::WinHttp::*,
};
struct Handle(*mut c_void);
impl Handle {
    fn new(h: *mut c_void) -> Option<Self> {
        if h.is_null() {
            None
        } else {
            Some(Self(h))
        }
    }
}
impl Drop for Handle {
    fn drop(&mut self) {
        unsafe {
            let _ = WinHttpCloseHandle(self.0);
        }
    }
}
fn get(host: &str, path: &str, max: usize) -> Option<Vec<u8>> {
    unsafe {
        let s = Handle::new(WinHttpOpen(
            w!("AniCue/2.1.5 (Windows desktop)"),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            PCWSTR::null(),
            PCWSTR::null(),
            0,
        ))?;
        if host == "cdn.anidb.net" {
            WinHttpSetTimeouts(s.0, 3000, 3500, 4000, 5500).ok()?;
        } else {
            WinHttpSetTimeouts(s.0, 5000, 6000, 8000, 12000).ok()?;
        }
        let c = Handle::new(WinHttpConnect(s.0, &HSTRING::from(host), 443, 0))?;
        let r = Handle::new(WinHttpOpenRequest(
            c.0,
            w!("GET"),
            &HSTRING::from(path),
            PCWSTR::null(),
            PCWSTR::null(),
            null(),
            WINHTTP_FLAG_SECURE,
        ))?;
        WinHttpSetOption(
            Some(r.0),
            WINHTTP_OPTION_REDIRECT_POLICY,
            Some(&WINHTTP_OPTION_REDIRECT_POLICY_NEVER.to_ne_bytes()),
        )
        .ok()?;
        WinHttpSendRequest(r.0, None, None, 0, 0, 0).ok()?;
        WinHttpReceiveResponse(r.0, null_mut()).ok()?;
        let mut status = 0u32;
        let mut len = 4u32;
        WinHttpQueryHeaders(
            r.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            PCWSTR::null(),
            Some((&mut status as *mut u32).cast()),
            &mut len,
            null_mut(),
        )
        .ok()?;
        if status != 200 {
            return None;
        }
        let mut bytes = Vec::new();
        let mut buf = [0u8; 16384];
        loop {
            let mut n = 0u32;
            WinHttpReadData(r.0, buf.as_mut_ptr().cast(), buf.len() as u32, &mut n).ok()?;
            if n == 0 {
                break;
            }
            if bytes.len() + n as usize > max {
                return None;
            }
            bytes.extend_from_slice(&buf[..n as usize]);
        }
        Some(bytes)
    }
}
pub fn alternative(query: &str) -> Option<String> {
    if query.trim().is_empty() || query.chars().count() > 160 {
        return None;
    }
    let mut path = String::from("/index.php?do=search&subaction=search&story=");
    for b in query.bytes() {
        if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) {
            path.push(b as char);
        } else {
            path.push_str(&format!("%{b:02X}"));
        }
    }
    String::from_utf8(get("yummyanime.tv", &path, 512 * 1024)?).ok()
}
pub fn index(root: &Path) -> Index {
    let file = root.join("titles.dat.gz");
    let check = root.join("titles.last");
    let stale = |p: &Path, age: u64| {
        fs::metadata(p)
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.elapsed().ok())
            .map(|a| a.as_secs() > age)
            .unwrap_or(true)
    };
    if stale(&file, 604800) && stale(&check, 86400) {
        let _ = fs::write(&check, []);
        if let Some(bytes) = get("anidb.net", "/api/anime-titles.dat.gz", 6 * 1024 * 1024) {
            if let Ok(index) = Index::parse(&bytes) {
                let _ = data::write(&file, &bytes);
                return index;
            }
        }
    }
    fs::read(file)
        .ok()
        .and_then(|b| Index::parse(&b).ok())
        .unwrap_or_default()
}
fn portrait_path(root: &Path, url: &str) -> std::path::PathBuf {
    let mut hasher = DefaultHasher::new();
    url.hash(&mut hasher);
    root.join("faces")
        .join(format!("{:016x}.img", hasher.finish()))
}
/// Persist validated fallback bytes under the same cache key as the native fetcher.
pub fn store_portrait(root: &Path, url: &str, image: &str) {
    if let Some(bytes) = data::browser_image(url, image) {
        let _ = data::write(&portrait_path(root, url), &bytes);
    }
}
fn image_data(bytes: &[u8]) -> Option<String> {
    if bytes.len() > 3 * 1024 * 1024 {
        return None;
    }
    Some(format!(
        "data:image/{};base64,{}",
        data::mime(bytes)?,
        STANDARD.encode(bytes)
    ))
}

pub fn cached_portrait(root: &Path, url: &str) -> Option<String> {
    data::photo_parts(url)?;
    image_data(&fs::read(portrait_path(root, url)).ok()?)
}

pub fn portrait(root: &Path, url: &str, refresh: bool) -> Option<String> {
    let (h, p) = data::photo_parts(url)?;
    let file = portrait_path(root, url);
    let old = if refresh {
        None
    } else {
        fs::read(&file).ok().filter(|b| data::mime(b).is_some())
    };
    let bytes = if let Some(b) = old {
        b
    } else {
        match get(h, p, 3 * 1024 * 1024).filter(|b| data::mime(b).is_some()) {
            Some(b) => {
                let _ = data::write(&file, &b);
                b
            }
            None => fs::read(&file).ok()?,
        }
    };
    image_data(&bytes)
}

// Only retain numeric AniDB image resources, never pages or third-party requests.
pub fn page_image_url(raw: &str) -> Option<String> {
    let path = raw
        .split(['?', '#'])
        .next()?
        .strip_prefix("https://cdn.anidb.net/images/")?;
    let (size, name) = path.split_once('/')?;
    if size != "main" && (size.is_empty() || !size.bytes().all(|b| b.is_ascii_digit())) {
        return None;
    }
    let (id, ext) = name.split_once('.')?;
    if id.is_empty()
        || id.len() > 12
        || !id.bytes().all(|b| b.is_ascii_digit())
        || !matches!(ext, "jpg" | "jpeg" | "png" | "webp" | "gif" | "avif")
    {
        return None;
    }
    Some(format!("https://cdn.anidb.net/images/main/{name}"))
}

pub fn cache_page_image(root: &Path, url: &str, bytes: &[u8]) -> bool {
    if data::mime(bytes).is_none() || bytes.len() > 3 * 1024 * 1024 {
        return false;
    }
    let path = portrait_path(root, url);
    if fs::read(&path).is_ok_and(|b| data::mime(&b).is_some()) {
        return false;
    }
    // Use a different staging file than the concurrent WinHTTP download.
    let temp = path.with_extension("webview");
    fs::write(&temp, bytes)
        .and_then(|_| fs::rename(temp, path))
        .is_ok()
}

#[test]
fn cached_page_photo_recovers_from_invalid_file() {
    let dir = std::env::temp_dir().join(format!("anicue-cache-{}", std::process::id()));
    fs::create_dir_all(dir.join("faces")).unwrap();
    let url = "https://cdn.anidb.net/images/main/156345.jpg";
    let file = portrait_path(&dir, url);
    fs::write(&file, b"<html>").unwrap();
    assert!(cached_portrait(&dir, url).is_none());
    assert!(cache_page_image(&dir, url, &[255, 216, 255, 1]));
    assert!(!cache_page_image(&dir, url, &[255, 216, 255, 2]));
    assert_eq!(
        cached_portrait(&dir, url).unwrap(),
        "data:image/jpeg;base64,/9j/AQ=="
    );
    fs::remove_file(file).unwrap();
    fs::remove_dir(dir.join("faces")).unwrap();
    fs::remove_dir(dir).unwrap();
}

#[test]
fn page_image_filter() {
    assert_eq!(
        page_image_url("https://cdn.anidb.net/images/65/268597.jpg?v=2").as_deref(),
        Some("https://cdn.anidb.net/images/main/268597.jpg")
    );
    for bad in [
        "https://example.org/images/main/1.jpg",
        "https://cdn.anidb.net/images/main/../a.jpg",
        "https://cdn.anidb.net/images/main/1.svg",
        "https://anidb.net/episode/251907",
    ] {
        assert!(page_image_url(bad).is_none());
    }
}

#[test]
#[ignore = "queries AniMap and the public AniDB image CDN"]
fn live_vanitas_portraits() {
    let xml = season(16367).unwrap();
    assert!(xml.contains("id=\"251907\""));
    let root = std::env::temp_dir().join(format!("anicue-portrait-{}", std::process::id()));
    fs::create_dir(&root).unwrap();
    fs::create_dir(root.join("faces")).unwrap();
    for id in [
        "268597", "271974", "271976", "272103", "272105", "272106", "272102", "272088",
    ] {
        let url = format!("https://cdn.anidb.net/images/main/{id}.jpg");
        assert!(xml.contains(&format!("<picture>{id}.jpg</picture>")));
        assert!(portrait(&root, &url, false).is_some(), "{id}");
        fs::remove_file(portrait_path(&root, &url)).unwrap();
    }
    fs::remove_dir(root.join("faces")).unwrap();
    fs::remove_dir(root).unwrap();
}

/// Optional, user-initiated season list from the AniMap XML archive.
pub fn season(aid: u64) -> Option<String> {
    if !(1..=9999999).contains(&aid) {
        return None;
    }
    let path = format!("/api/anidb/{aid}/raw/xml");
    let xml = String::from_utf8(get("animap.id", &path, 4 * 1024 * 1024)?).ok()?;
    if xml.contains("<!DOCTYPE") || !xml.contains("<anime ") || !xml.contains("<characters>") {
        return None;
    }
    Some(xml)
}

#[test]
#[ignore = "queries the public YummyAnime search page"]
fn live_alternative() {
    let html = alternative("Мемуары Ванитаса 2").expect("search page");
    assert!(html.contains("1212-memuary-vanitasa-2.html"));
}
