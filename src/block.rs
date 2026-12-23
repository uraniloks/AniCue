//! Narrow rules for the video tab, also available on runtimes without MV3.
//! Only request URIs are inspected. Response bodies always stay in the browser.
pub const NETWORKS: &[&str] = &[
    "adfinity.pro",
    "digitalcaramel.com",
    "an.yandex.ru",
    "an.yandex.com",
    "yandexadexchange.net",
    "adfox.ru",
    "adfox.yandex.ru",
    "ads.yandex.ru",
    "ads.yandex.com",
    "doubleclick.net",
    "googlesyndication.com",
    "googletagservices.com",
    "googleadservices.com",
    "ad.mail.ru",
    "adriver.ru",
    "adform.net",
    "adsrvr.org",
    "adspend.ru",
    "adsterra.com",
    "popads.net",
    "popcash.net",
    "onclickads.net",
    "propellerads.com",
    "moatads.com",
    "betweendigital.com",
    "videonow.ru",
    "buzzoola.com",
];
pub const SHARED: &[&str] = &["yandex.ru", "yandex.com", "yastatic.net", "yandex.net"];
fn matches(host: &str, domain: &str) -> bool {
    host == domain || host.strip_suffix(domain).is_some_and(|p| p.ends_with('.'))
}
pub fn blocks(url: &str) -> bool {
    let Some(rest) = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"))
    else {
        return false;
    };
    let boundary = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let authority = &rest[..boundary];
    let host = authority
        .rsplit('@')
        .next()
        .unwrap_or("")
        .split(':')
        .next()
        .unwrap_or("")
        .trim_end_matches('.')
        .to_ascii_lowercase();
    if listed(&host) {
        return true;
    }
    if NETWORKS.iter().any(|d| matches(&host, d)) {
        return true;
    }
    let path = rest[boundary..].split(['?', '#']).next().unwrap_or("");
    if matches(&host, "yummyanime.tv") {
        return path == "/theme/js/app-banner.js" || path.starts_with("/uploads/banner/");
    }
    SHARED.iter().any(|d| matches(&host, d))
        && [
            "/ads/",
            "/an/",
            "/adfox/",
            "/partner-code-bundles/",
            "/partner-code/",
        ]
        .iter()
        .any(|p| path.starts_with(p))
}
fn listed(mut host: &str) -> bool {
    static DOMAINS: std::sync::OnceLock<Vec<&'static str>> = std::sync::OnceLock::new();
    let rules = DOMAINS.get_or_init(|| {
        include_str!(concat!(env!("OUT_DIR"), "/host-rules.txt"))
            .lines()
            .collect()
    });
    while let Some((_, parent)) = host.split_once('.') {
        if rules.binary_search(&host).is_ok() {
            return true;
        }
        host = parent;
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn blocks_ad_requests_only() {
        for u in [
            "https://yandex.ru/ads/system/context.js",
            "https://cdn.adfinity.pro/code/1617/adfinity.js?5",
            "https://cdn.digitalcaramel.com/caramel.js",
            "https://vak345.com/s.js?v=1",
            "https://yummyanime.tv/uploads/banner/ad1.jpg",
            "https://googleads.g.doubleclick.net/pagead/ads",
            "https://an.yandex.ru/some-ad",
            "http://ADFOX.RU:80/test",
            "https://yummyanime.tv/theme/js/app-banner.js?v=1",
            "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
        ] {
            assert!(blocks(u), "{u}")
        }
        for u in [
            "https://animejoy.ru/video.mp4?ref=https://cdn.adfinity.pro/",
            "https://old.yummyani.me/episodes",
            "https://animejoy.ru/templates/AnimeJoy/playlists/player.js?=v0509242",
            "https://animejoya.ru/images/series.jpg",
            "https://js.hcaptcha.com/1/api.js",
            "https://yummyanime.tv/theme/js/player-relay.js",
            "https://fsst.online/embed",
            "https://iv.sibnet.ru/shell.php",
            "https://dzen.ru/embed/",
            "https://my.mail.ru/video/embed/",
            "https://ebd.cda.pl/video/",
            "https://vk.com/video_ext.php",
            "https://politician-as.newplayjj.com/embed",
            "https://notdoubleclick.net/ads/",
            "https://adfinity.pro.other.net/ad.js",
            "https://yandex.ru/captcha",
            "https://yastatic.net/player/video.js",
            "https://cdn.anidb.net/images/main/123.jpg",
            "https://player.example/ads/system/context.js",
            "https://yummyanime.tv/theme/js/app.js",
            "blob:https://an.yandex.ru/id",
            "https://adfinity.pro@player.example/live.m3u8",
        ] {
            assert!(!blocks(u), "{u}")
        }
    }
    #[test]
    fn suffix_check() {
        assert!(listed("cdn.000491b06a.com"));
        assert!(!listed("foo000491b06a.com"));
        assert!(!listed("000491b06a.com.example.org"));
    }
}
