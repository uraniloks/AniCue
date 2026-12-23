use std::{env, path::PathBuf, process::Command};
fn main() {
    bundle_extension();
    // The distributed app can carry a small offline cache. Its images are
    // independently owned and a source checkout must build without them.
    println!("cargo:rustc-check-cfg=cfg(bundled_portraits)");
    println!("cargo:rerun-if-changed=PORTRAITS.txt");
    println!("cargo:rerun-if-changed=web");
    let portraits: Vec<_> = include_str!("PORTRAITS.txt")
        .lines()
        .filter_map(|line| line.split_once("https://cdn.anidb.net/images/main/"))
        .map(|(_, file)| PathBuf::from("web/portraits").join(file.trim()))
        .collect();
    if portraits.len() == 12 && portraits.iter().all(|p| p.is_file()) {
        println!("cargo:rustc-cfg=bundled_portraits");
    }
    println!("cargo:rerun-if-changed=app.rc");
    println!("cargo:rerun-if-changed=app.ico");
    if !env::var("TARGET").unwrap().ends_with("windows-gnu") {
        return;
    }
    let obj = PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("app.o");
    let exe = env::var("WINDRES").unwrap_or_else(|_| {
        if cfg!(windows) {
            "windres".to_string()
        } else {
            "x86_64-w64-mingw32-windres".to_string()
        }
    });
    assert!(Command::new(exe)
        .args(["-i", "app.rc", "-O", "coff", "-o"])
        .arg(&obj)
        .status()
        .unwrap()
        .success());
    println!("cargo:rustc-link-arg={}", obj.display());
}

// Embed the untouched Edge distribution, including its notices. No download at runtime.
fn bundle_extension() {
    use flate2::{write::GzEncoder, Compression};
    use std::{fs, io::Write, path::Path};
    fn walk(base: &Path, dir: &Path, out: &mut impl Write) {
        let mut paths = fs::read_dir(dir)
            .unwrap()
            .map(|p| p.unwrap().path())
            .collect::<Vec<_>>();
        paths.sort();
        for p in paths {
            assert!(!p.is_symlink());
            if p.is_dir() {
                walk(base, &p, out);
                continue;
            }
            let name = p
                .strip_prefix(base)
                .unwrap()
                .to_str()
                .unwrap()
                .replace('\\', "/");
            let data = fs::read(p).unwrap();
            out.write_all(&(name.len() as u32).to_le_bytes()).unwrap();
            out.write_all(&(data.len() as u32).to_le_bytes()).unwrap();
            out.write_all(name.as_bytes()).unwrap();
            out.write_all(&data).unwrap();
        }
    }
    let base = Path::new("vendor/uBOLite");
    domain_list(base);
    println!("cargo:rerun-if-changed=vendor/uBOLite");
    assert!(base.join("manifest.json").is_file());
    let path = PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("ubol.gz");
    let mut out = GzEncoder::new(fs::File::create(path).unwrap(), Compression::fast());
    walk(base, base, &mut out);
    out.write_all(&0u32.to_le_bytes()).unwrap();
    out.finish().unwrap();
}

// Import only unconditional, domain-only blocking rules. Leave contextual
// rules, exceptions, URL pattern matching and redirects to the extension.
fn domain_list(base: &std::path::Path) {
    use std::{collections::BTreeSet, fs, io::Write};
    let mut hosts = BTreeSet::<String>::new();
    for file in ["easylist.json", "rus-0.json"] {
        let rules: Vec<serde_json::Value> =
            serde_json::from_slice(&fs::read(base.join(file)).unwrap()).unwrap();
        for r in rules {
            let c = &r["condition"];
            if r["action"]["type"] != "block" || c.as_object().map(|o| o.len()) != Some(1) {
                continue;
            }
            if let Some(domains) = c["requestDomains"].as_array() {
                for d in domains {
                    let d = d.as_str().unwrap();
                    if d.contains('.')
                        && d.bytes()
                            .all(|b| b.is_ascii_alphanumeric() || b".-".contains(&b))
                    {
                        hosts.insert(d.to_ascii_lowercase());
                    }
                }
            }
        }
    }
    assert!(hosts.len() > 50000);
    let path = PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("host-rules.txt");
    let mut out = std::io::BufWriter::new(fs::File::create(path).unwrap());
    for name in hosts {
        writeln!(out, "{name}").unwrap()
    }
    out.flush().unwrap();
}
