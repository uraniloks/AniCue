//! Updates come exclusively from the public, stable GitHub Releases channel.
use anyhow::{ensure, Context, Result};
use serde_json::{json, Value};

use semver::Version;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, OpenOptions},
    io::{self, Read},
    os::windows::{fs::OpenOptionsExt, process::CommandExt},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{mpsc, Arc, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};

const REPO: &str = include_str!("../release-repo.txt");
const ASSET: &str = "AniCue-Setup.exe";
const LIMIT: u64 = 256 * 1024 * 1024;

const CURRENT: &str = env!("CARGO_PKG_VERSION");

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    prerelease: bool,
    draft: bool,
    assets: Vec<Asset>,
}
#[derive(Deserialize)]
struct Asset {
    name: String,
    size: u64,
    state: String,
    digest: Option<String>,
}

#[derive(Clone, Debug)]
pub struct Update {
    pub version: Version,
    size: u64,
    sha256: String,
}

fn parse(bytes: &[u8], current: &str) -> Result<Option<Update>> {
    let release: Release = serde_json::from_slice(bytes).context("Непонятный ответ GitHub")?;
    let tag = release.tag_name;
    let version =
        Version::parse(tag.strip_prefix('v').unwrap_or(&tag)).context("Неверный номер релиза")?;
    if release.draft
        || release.prerelease
        || !version.pre.is_empty()
        || !version.build.is_empty()
        || version <= Version::parse(current)?
    {
        return Ok(None);
    }
    ensure!(tag == format!("v{version}"), "У релиза нестандартное имя");
    let asset = release
        .assets
        .into_iter()
        .find(|f| f.name == ASSET && f.state == "uploaded")
        .context("В релизе нет готового установщика")?;
    let hash = asset
        .digest
        .as_deref()
        .and_then(|d| d.strip_prefix("sha256:"))
        .filter(|s| s.len() == 64 && s.bytes().all(|c| c.is_ascii_hexdigit()))
        .context("Установщик без контрольной суммы SHA-256")?;
    ensure!(
        (1..=LIMIT).contains(&asset.size),
        "Неверный размер установщика"
    );
    Ok(Some(Update {
        version,
        size: asset.size,
        sha256: hash.to_ascii_lowercase(),
    }))
}

fn curl(url: &str, limit: u64, timeout: u32) -> Result<Command> {
    let root = std::env::var_os("SystemRoot").context("Нет системной папки Windows")?;
    let mut cmd = Command::new(PathBuf::from(root).join("System32/curl.exe"));
    cmd.creation_flags(0x08000000)
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .args([
            "--disable",
            "--silent",
            "--fail",
            "--proto",
            "=https",
            "--proto-redir",
            "=https",
            "--location",
            "--max-redirs",
            "4",
            "--connect-timeout",
            "8",
            "--max-time",
            &timeout.to_string(),
            "--max-filesize",
            &limit.to_string(),
            "--user-agent",
            &format!("AniCue/{CURRENT}"),
            url,
        ]);
    Ok(cmd)
}

fn check(current: &str) -> Result<Option<Update>> {
    let repo = REPO.trim();
    let url = format!("https://api.github.com/repos/{repo}/releases/latest");
    let result = curl(&url, 2_000_000, 20)?
        .output()
        .context("Не удалось запустить системный curl")?;
    ensure!(
        result.status.success(),
        "Не удалось проверить GitHub. Повтори позже."
    );
    parse(&result.stdout, current)
}

fn verify(mut file: impl Read, update: &Update) -> Result<()> {
    let mut hash = Sha256::new();
    let count = io::copy(&mut file, &mut hash)?;
    ensure!(
        count == update.size && format!("{:x}", hash.finalize()) == update.sha256,
        "Проверка установщика не прошла. Попробуй скачать заново."
    );
    Ok(())
}

pub struct Ready {
    pub update: Update,
    path: PathBuf,
    // Prevent replacement between verification and CreateProcess.
    _lock: File,
}
fn download(root: &Path, update: Update, progress: impl Fn(u8)) -> Result<Ready> {
    // Never use an asset URL, command or path from a JSON response.
    let url = format!(
        "https://github.com/{}/releases/download/v{}/{ASSET}",
        REPO.trim(),
        update.version
    );
    let dir = root.join("updates");
    fs::create_dir_all(&dir)?;
    let path = dir.join(format!("AniCue-{}.exe", update.version));
    // Keep at most one completed installer from previous downloads.
    for entry in fs::read_dir(&dir)?.flatten() {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if let Some(version) = name
            .strip_prefix("AniCue-")
            .and_then(|v| v.strip_suffix(".exe"))
        {
            if Version::parse(version).is_ok_and(|v| v < update.version) {
                let _ = fs::remove_file(entry.path());
            }
        }
    }
    let part = dir.join(format!(
        "{}.partial",
        SystemTime::now().duration_since(UNIX_EPOCH)?.as_nanos()
    ));
    if !path.is_file() || verify(File::open(&path)?, &update).is_err() {
        let save = || -> Result<()> {
            let mut file = OpenOptions::new()
                .create_new(true)
                .write(true)
                .open(&part)?;
            let mut child = curl(&url, update.size, 300)?
                .stdout(Stdio::piped())
                .spawn()?;
            let result = (|| -> io::Result<u64> {
                use std::io::Write;
                let mut stream = child.stdout.take().unwrap().take(update.size + 1);
                let mut buf = vec![0; 65536];
                let mut total = 0u64;
                let mut last = 0;
                loop {
                    let count = stream.read(&mut buf)?;
                    if count == 0 {
                        return Ok(total);
                    }
                    file.write_all(&buf[..count])?;
                    total += count as u64;
                    let pct = (100 * total / update.size).min(100) as u8;
                    if pct != last {
                        progress(pct);
                        last = pct;
                    }
                }
            })();
            if !matches!(result,Ok(n) if n==update.size) {
                let _ = child.kill();
            }
            let status = child.wait()?;
            ensure!(
                status.success() && result? == update.size,
                "Загрузка прервалась. Попробуй ещё раз."
            );
            file.sync_all()?;
            drop(file);
            verify(File::open(&part)?, &update)?;
            fs::rename(&part, &path)?;
            Ok(())
        };
        if let Err(e) = save() {
            let _ = fs::remove_file(&part);
            return Err(e);
        }
    }
    let mut lock = OpenOptions::new().read(true).share_mode(1).open(&path)?;
    verify(&mut lock, &update)?;
    Ok(Ready {
        update,
        path,
        _lock: lock,
    })
}

// No wizard, progress window, prompts or Windows reboot. Inno restarts
// the application once it has replaced the files and closed the uninstall log.
fn setup_command(setup: &Path, target: &Path) -> Command {
    let mut cmd = Command::new(setup);
    let mut dir = std::ffi::OsString::from("/DIR=");
    dir.push(target);
    cmd.args([
        "/SP-",
        "/VERYSILENT",
        "/SUPPRESSMSGBOXES",
        "/NORESTART",
        "/NOCLOSEAPPLICATIONS",
        "/ANICUEUPDATE=1",
    ])
    .arg(dir);
    if !target.join("unins000.dat").is_file() && !target.join("unins000.exe").is_file() {
        cmd.args(["/ANICUEPORTABLE=1", "/CURRENTUSER"]);
    }
    cmd
}

pub struct Updater {
    tx: mpsc::Sender<bool>,
    ready: Arc<Mutex<Option<Ready>>>,
    receipt: PathBuf,
}

impl Updater {
    pub fn start(root: PathBuf, emit: impl Fn(Value) + Send + 'static) -> Self {
        let receipt = root.join("update-pending.txt");
        let ready = Arc::new(Mutex::new(None));
        let slot = ready.clone();
        let (tx, rx) = mpsc::channel::<bool>();
        std::thread::spawn(move || {
            let mut available = None;
            for fetch in rx {
                let result = (|| -> Result<Value> {
                    if !fetch {
                        available = check(CURRENT)?;
                        *slot.lock().unwrap() = None;
                        return Ok(match available.as_ref() {
                            Some(u) => {
                                json!({"status":"available","version":u.version.to_string()})
                            }
                            None => json!({"status":"current"}),
                        });
                    }
                    let update = available.clone().context("Сначала проверь обновления")?;
                    let version = update.version.to_string();
                    let setup = download(&root, update, |percent| {
                        emit(json!({"event":"updateProgress","percent":percent}));
                    })?;
                    *slot.lock().unwrap() = Some(setup);
                    Ok(json!({"status":"ready","version":version}))
                })();
                let mut event =
                    result.unwrap_or_else(|e| json!({"status":"error","message":e.to_string()}));
                event["event"] = json!("update");
                emit(event);
            }
        });
        Self { tx, ready, receipt }
    }

    pub fn request(&self, download: bool) -> Result<()> {
        self.tx
            .send(download)
            .context("Перезапусти AniCue и повтори проверку")
    }

    pub fn previous_result(&self) -> Option<bool> {
        let expected = fs::read_to_string(&self.receipt).ok()?;
        let _ = fs::remove_file(&self.receipt);
        Some(Version::parse(CURRENT).ok()? >= Version::parse(expected.trim()).ok()?)
    }

    // Keep the verified file locked through process creation. Failure leaves the editor running.
    pub fn launch(&self, version: &str) -> Result<()> {
        let slot = self.ready.lock().unwrap();
        let setup = slot.as_ref().context("Повтори загрузку обновления")?;
        ensure!(
            setup.update.version.to_string() == version,
            "Повтори проверку версии"
        );
        let exe = std::env::current_exe()?;
        let dir = exe.parent().context("Нет папки приложения")?;
        ensure!(
            dir.join("AniCue.exe").is_file() && dir.join("WebView2Loader.dll").is_file(),
            "Для обновления помести AniCue.exe и WebView2Loader.dll в одну папку"
        );
        fs::write(&self.receipt, version)?;
        if let Err(e) = setup_command(&setup.path, dir).spawn() {
            let _ = fs::remove_file(&self.receipt);
            return Err(e).context("Не удалось запустить установщик");
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn release(tag: &str) -> serde_json::Value {
        serde_json::json!({"tag_name":tag,"draft":false,"prerelease":false,
          "assets":[{"name":ASSET,"size":3,"state":"uploaded","digest":format!("sha256:{:x}",Sha256::digest(b"abc"))}]})
    }
    fn parse_test(value: serde_json::Value) -> Result<Option<Update>> {
        parse(&serde_json::to_vec(&value)?, "0.9.0")
    }
    #[test]
    fn only_new_stable_versions_are_offered() -> Result<()> {
        for tag in ["v0.9.0", "v0.8.4", "v0.10.0-beta.1", "v1.0.0+build"] {
            assert!(parse_test(release(tag))?.is_none());
        }
        for field in ["draft", "prerelease"] {
            let mut r = release("v0.10.0");
            r[field] = true.into();
            assert!(parse_test(r)?.is_none());
        }
        assert!(parse_test(release("v0.10.0"))?.is_some());
        assert!(parse_test(release("v1.0.0/../evil")).is_err());
        Ok(())
    }
    #[test]
    fn unverified_assets_are_rejected() {
        for (field, val) in [
            ("name", "unsafe.exe".into()),
            ("state", "starter".into()),
            ("size", 0.into()),
            ("size", (LIMIT + 1).into()),
            ("digest", "sha256:abc".into()),
            ("digest", serde_json::Value::Null),
        ] {
            let mut r = release("v0.10.0");
            r["assets"][0][field] = val;
            assert!(parse_test(r).is_err());
        }
        let update = parse_test(release("v0.10.0")).unwrap().unwrap();
        assert!(verify(&b"abc"[..], &update).is_ok());
        assert!(verify(&b"abd"[..], &update).is_err());
        assert!(verify(&b"ab"[..], &update).is_err());
    }
    #[test]
    fn silent_setup_preserves_unicode_target_and_disallows_windows_restart() {
        let folder = std::env::temp_dir().join(format!("проверка пробел {}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        for portable in [true, false] {
            let marker = folder.join("unins000.dat");
            if !portable {
                fs::write(&marker, b"test").unwrap();
            }
            let cmd = setup_command(Path::new("setup.exe"), &folder);
            let args = cmd
                .get_args()
                .map(|a| a.to_string_lossy().to_string())
                .collect::<Vec<_>>();
            for arg in [
                "/VERYSILENT",
                "/SUPPRESSMSGBOXES",
                "/NORESTART",
                "/SP-",
                "/ANICUEUPDATE=1",
            ] {
                assert!(args.iter().any(|a| a == arg));
            }
            assert!(args.contains(&format!("/DIR={}", folder.display())));
            assert_eq!(args.iter().any(|s| s == "/ANICUEPORTABLE=1"), portable);
            if !portable {
                fs::remove_file(marker).unwrap();
            }
        }
        fs::remove_dir(folder).unwrap();
    }

    #[test]
    #[ignore = "downloads the public stable release into a temporary directory"]
    fn public_channel_download() -> Result<()> {
        let root = std::env::temp_dir().join(format!("anicue-test-update-{}", std::process::id()));
        fs::create_dir(&root)?;
        let update = check("0.0.0")?.context("no stable release")?;
        let ready = download(&root, update, |_| {})?;
        println!(
            "verified {} {} bytes",
            ready.update.version, ready.update.size
        );
        let path = ready.path.clone();
        let update = ready.update.clone();
        drop(ready);
        drop(download(&root, update, |_| panic!("cache unused"))?);
        fs::remove_file(path)?;
        fs::remove_dir(root.join("updates"))?;
        fs::remove_dir(root)?;
        Ok(())
    }
}
