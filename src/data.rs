//! File store, AniDB title matching and input validation, independent of WebView2.
use flate2::read::GzDecoder;
use serde_json::Value;
use std::{
    collections::HashMap,
    fs,
    io::{self, Read, Write},
    path::Path,
};
pub const LIMIT: usize = 32 * 1024 * 1024;
pub const UI: &str = "https://app.anicue.invalid/index.html";
pub fn host(url: &str) -> Option<&str> {
    if url.len() > 6000
        || url.contains('\\')
        || url.chars().any(|c| c.is_control() || c.is_whitespace())
    {
        return None;
    }
    let h = url
        .strip_prefix("https://")?
        .split(['/', '?', '#'])
        .next()?;
    if h.is_empty()
        || h.starts_with('.')
        || h.ends_with('.')
        || h.contains("..")
        || !h
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b".-".contains(&c))
    {
        None
    } else {
        Some(h)
    }
}
pub fn permitted(tab: usize, url: &str) -> bool {
    if tab == 0 {
        return url == UI;
    }
    matches!(
        (tab, host(url)),
        (
            1,
            Some(
                "animejoy.ru"
                    | "www.animejoy.ru"
                    | "yummyani.me"
                    | "old.yummyani.me"
                    | "www.yummyani.me"
                    | "yummyanime.tv"
                    | "www.yummyanime.tv"
            )
        ) | (2, Some("anidb.net" | "www.anidb.net"))
    )
}
pub fn photo_parts(url: &str) -> Option<(&str, &str)> {
    let h = host(url)?;
    let path = url.strip_prefix("https://")?.strip_prefix(h)?;
    if path.len() > 1500
        || !path.starts_with('/')
        || path.contains("..")
        || path.contains('%')
        || path.contains('#')
    {
        return None;
    }
    match h {
        "cdn.anidb.net" if path.starts_with("/images/") => {}
        "static.yani.tv"
        | "shikimori.one"
        | "shikimori.io"
        | "shikimori.me"
        | "static.tvmaze.com"
        | "image.tmdb.org"
        | "media.themoviedb.org" => {}
        _ => return None,
    }
    Some((h, path))
}
pub fn mime(d: &[u8]) -> Option<&'static str> {
    if d.starts_with(&[255, 216, 255]) {
        Some("jpeg")
    } else if d.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("png")
    } else if d.starts_with(b"RIFF") && d.get(8..12) == Some(b"WEBP") {
        Some("webp")
    } else if d.get(4..12) == Some(b"ftypavif") || d.get(4..12) == Some(b"ftypavis") {
        Some("avif")
    } else if d.starts_with(b"GIF8") {
        Some("gif")
    } else {
        None
    }
}
/// Browser fallback can populate the image cache, never an arbitrary path.
pub fn browser_image(url: &str, data: &str) -> Option<Vec<u8>> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let (host, path) = photo_parts(url)?;
    if host != "cdn.anidb.net"
        || !path.starts_with("/images/main/")
        || data.len() > 4 * 1024 * 1024 + 64
    {
        return None;
    }
    let (kind, encoded) = data.split_once(',')?;
    let bytes = STANDARD.decode(encoded).ok()?;
    if bytes.len() > 3 * 1024 * 1024 || kind != format!("data:image/{};base64", mime(&bytes)?) {
        return None;
    }
    Some(bytes)
}
pub fn write(path: &Path, b: &[u8]) -> io::Result<()> {
    let tmp = path.with_extension("part");
    let mut f = fs::File::create(&tmp)?;
    f.write_all(b)?;
    f.sync_all()?;
    drop(f);
    fs::rename(tmp, path)
}
fn valid(object: &Value) -> bool {
    object["projects"].as_array().is_some_and(|lst| {
        !lst.is_empty()
            && lst.iter().all(|s| {
                s["uid"].is_string()
                    && s["show"]["title"].is_string()
                    && s["episodes"]
                        .as_object()
                        .is_some_and(|rows| rows.values().all(|v| v["roles"].is_array()))
            })
    })
}
pub fn save(dir: &Path, s: &Value) -> io::Result<()> {
    let bytes = serde_json::to_vec(s)?;
    if !valid(s) || bytes.len() > LIMIT {
        return Err(io::Error::from(io::ErrorKind::InvalidData));
    }
    let file = dir.join("studio.json");
    if let Some(old) = load(&file) {
        write(&dir.join("studio.bak"), &serde_json::to_vec(&old)?)?;
    }
    write(&file, &bytes)
}
pub fn load(path: &Path) -> Option<Value> {
    if fs::metadata(path).ok()?.len() > LIMIT as u64 {
        return None;
    }
    let data = serde_json::from_slice(&fs::read(path).ok()?).ok()?;
    valid(&data).then_some(data)
}
fn key(s: &str) -> String {
    s.chars()
        .flat_map(char::to_lowercase)
        .filter(|c| c.is_alphanumeric())
        .map(|c| if c == 'ё' { 'е' } else { c })
        .collect()
}
#[derive(Default)]
pub struct Index(HashMap<String, (u32, u8)>);
#[derive(Default)]
pub struct Catalog {
    years: HashMap<u32, u32>,
    mal: HashMap<u32, u32>,
    names: Index,
}
impl Catalog {
    pub fn bundled() -> Self {
        let mut catalog = Self::default();
        for line in include_str!("../vendor/anime-ids/catalog.tsv").lines() {
            let mut fields = line.splitn(4, '\t');
            let mut num = || {
                fields
                    .next()
                    .and_then(|v| v.parse::<u32>().ok())
                    .unwrap_or(0)
            };
            let (id, mal, year) = (num(), num(), num());
            if id == 0 {
                continue;
            }
            if mal != 0 {
                catalog.mal.insert(mal, id);
            }
            if year != 0 {
                catalog.years.insert(id, year);
            }
            if let Some(title) = fields.next() {
                let name = key(title);
                if !name.is_empty() {
                    catalog
                        .names
                        .0
                        .entry(name)
                        .and_modify(|p| p.0 = 0)
                        .or_insert((id, 1));
                }
            }
        }
        catalog
    }
    pub fn lookup(&self, v: &Value, full: impl FnOnce() -> Option<u32>) -> Option<u32> {
        let year = v["year"].as_u64().unwrap_or(0);
        let compatible =
            |id: &u32| year == 0 || self.years.get(id).is_none_or(|&y| year == y as u64);
        let mal = v["mal"].as_u64().and_then(|m| u32::try_from(m).ok());
        if let Some(id) = mal
            .and_then(|m| self.mal.get(&m))
            .copied()
            .filter(compatible)
        {
            return Some(id);
        }
        self.names
            .find(&v["names"])
            .filter(compatible)
            .or_else(|| full().filter(compatible))
    }
}
impl Index {
    pub fn parse(b: &[u8]) -> io::Result<Self> {
        let mut s = String::new();
        GzDecoder::new(b)
            .take(16 * 1024 * 1024)
            .read_to_string(&mut s)?;
        let mut m = HashMap::<String, (u32, u8)>::new();
        for row in s.lines().filter(|x| !x.starts_with('#')) {
            let mut parts = row.splitn(4, '|');
            let Some(id) = parts.next().and_then(|i| i.parse::<u32>().ok()) else {
                continue;
            };
            let quality = match parts.next() {
                Some("1") => 3,
                Some("4") => 2,
                Some("2") => 1,
                _ => continue,
            };
            if !matches!(
                parts.next(),
                Some("x-jat" | "ru" | "en" | "ja" | "x-zht" | "zh-Hans" | "zh-Hant")
            ) {
                continue;
            }
            let Some(title) = parts.next() else { continue };
            let name = key(title);
            if name.is_empty() {
                continue;
            }
            let pair = m.entry(name).or_insert((id, quality));
            if pair.1 < quality {
                *pair = (id, quality)
            } else if pair.1 == quality && pair.0 != id {
                pair.0 = 0
            }
        }
        if m.is_empty() {
            return Err(io::Error::from(io::ErrorKind::InvalidData));
        }
        Ok(Self(m))
    }
    pub fn find(&self, titles: &Value) -> Option<u32> {
        let mut found = None;
        for name in titles
            .as_array()?
            .iter()
            .take(128)
            .filter_map(Value::as_str)
        {
            let Some(&(id, _)) = self.0.get(&key(name)) else {
                continue;
            };
            if id == 0 {
                continue;
            }
            if found.is_some_and(|x| x != id) {
                return None;
            }
            found = Some(id);
        }
        found
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn fallback_images() {
        let url = "https://cdn.anidb.net/images/main/37.png";
        let png = "data:image/png;base64,iVBORw0KGgo=";
        assert_eq!(browser_image(url, png), Some(b"\x89PNG\r\n\x1a\n".to_vec()));
        assert!(browser_image("https://cdn.anidb.net/images/main/../x", png).is_none());
        assert!(
            browser_image("https://cdn.anidb.net.example.com/images/main/37.png", png).is_none()
        );
        assert!(browser_image(url, "data:image/png;base64,PGh0bWw+").is_none());
        assert!(browser_image(url, "data:image/jpeg;base64,iVBORw0KGgo=").is_none());
        assert!(browser_image(url, "data:image/svg+xml;base64,PHN2Zy8+").is_none());
    }
    #[test]
    fn boundaries() {
        assert!(permitted(0, UI));
        assert!(!permitted(0, "https://app.anicue.invalid/index.html?x=1"));
        assert!(permitted(2, "https://anidb.net/episode/49283"));
        for url in [
            "https://anidb.net.evil.org/episode/1",
            "https://anidb.net@some.net/",
            "https://anidb.net\\@example.net",
            "file:///test",
            "http://anidb.net/",
            "https://animejoy.ru/",
        ] {
            assert!(!permitted(2, url))
        }
        assert!(permitted(1, "https://old.yummyani.me/catalog/item/test"));
        assert!(!permitted(1, UI));
        assert!(photo_parts("https://cdn.anidb.net/images/main/234.jpg").is_some());
        assert!(photo_parts("https://cdn.anidb.net/images/../foo").is_none());
        assert!(photo_parts("https://localhost/a.jpg").is_none());
        assert_eq!(mime(b"<svg></svg>"), None);
    }
    #[test]
    fn season_lookup() {
        let c = Catalog::bundled();
        let v = json!({"mal":49114, "year":2022, "names":["The Case Study of Vanitas"]});
        assert_eq!(c.lookup(&v, || panic!()), Some(16367));
        let v = json!({"year":2022, "names":["Vanitas no Karte Part 2"]});
        assert_eq!(c.lookup(&v, || panic!()), Some(16367));
        let v = json!({"year":2022, "names":["Vanitas no Karte"]});
        assert_eq!(c.lookup(&v, || Some(16174)), None);
        assert_eq!(
            c.lookup(&json!({"year":2021,"mal":48580}), || None),
            Some(16174)
        );
    }
    #[test]
    fn matches_only_when_unambiguous() {
        let mut z = flate2::write::GzEncoder::new(vec![], Default::default());
        z.write_all(
            "7|2|ru|СЁМГА\n8|1|ru|Сёмга\n7|4|en|Dub\n8|4|en|Dub\n6|1|x-jat|Sousou no Frieren\n"
                .as_bytes(),
        )
        .unwrap();
        let i = Index::parse(&z.finish().unwrap()).unwrap();
        assert_eq!(i.find(&json!(["семга"])), Some(8));
        assert_eq!(i.find(&json!(["Dub"])), None);
        assert_eq!(i.find(&json!(["Sousou No Frieren", "Семга"])), None);
        assert_eq!(i.find(&json!(["Sousou no Frieren!"])), Some(6));
    }
    #[test]
    fn restore() {
        let t = std::env::temp_dir().join(format!("anicue-test-{}", std::process::id()));
        fs::create_dir_all(&t).unwrap();
        let mut val = json!({"projects":[{"uid":"123","show":{"title":"🎙"},"episodes":{"1":{"roles":[{"name":"Ник"}]}}}]});
        save(&t, &val).unwrap();
        let older = val.clone();
        val["projects"][0]["episodes"]["1"]["roles"][0]["actor"] = json!("Актёр");
        save(&t, &val).unwrap();
        assert!(save(&t, &json!({})).is_err());
        assert_eq!(load(&t.join("studio.json")), Some(val));
        assert_eq!(load(&t.join("studio.bak")), Some(older));
        fs::remove_dir_all(t).unwrap();
    }
    #[test]
    fn real_titles_if_provided() {
        if let Ok(p) = std::env::var("ANICUE_TITLE_SAMPLE") {
            let i = Index::parse(&fs::read(p).unwrap()).unwrap();
            assert_eq!(
                i.find(&json!([
                    "Мемуары Ванитаса (2022)",
                    "Vanitas no Karte 2",
                    "The Case Study of Vanitas (2022)"
                ])),
                Some(16367)
            );
            assert_eq!(i.find(&json!(["Sousou no Frieren"])), Some(17617));
            assert_eq!(
                i.find(&json!([
                    "Frieren at the Funeral",
                    "Frieren: Beyond Journey's End",
                    "Провожающая в последний путь Фрирен"
                ])),
                Some(17617)
            );
        }
    }
}
