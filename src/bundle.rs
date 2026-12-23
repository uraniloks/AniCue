//! Unpack the pinned extension to a path independent of where the EXE lives.
use flate2::read::GzDecoder;
use std::{
    fs,
    io::{self, Read},
    path::{Component, Path, PathBuf},
};

const ARCHIVE: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/ubol.gz"));
const VERSION: &str = "2026.1210.1510";
fn number(input: &mut impl Read) -> io::Result<usize> {
    let mut b = [0; 4];
    input.read_exact(&mut b)?;
    Ok(u32::from_le_bytes(b) as usize)
}
fn invalid() -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, "uBlock Origin Lite")
}
fn unpack(dir: &Path) -> io::Result<()> {
    let mut stream = GzDecoder::new(ARCHIVE);
    loop {
        let n = number(&mut stream)?;
        if n == 0 {
            break;
        }
        let len = number(&mut stream)?;
        if n > 512 || len > 64 * 1024 * 1024 {
            return Err(invalid());
        }
        let mut name = vec![0; n];
        stream.read_exact(&mut name)?;
        let name = std::str::from_utf8(&name).map_err(|_| invalid())?;
        if name.contains(['\\', ':'])
            || !Path::new(name)
                .components()
                .all(|c| matches!(c, Component::Normal(_)))
        {
            return Err(invalid());
        }
        let path = dir.join(name);
        fs::create_dir_all(path.parent().ok_or_else(invalid)?)?;
        let mut data = vec![0; len];
        stream.read_exact(&mut data)?;
        fs::write(path, data)?;
    }
    if stream.read(&mut [0])? != 0 {
        return Err(invalid());
    }
    let manifest: serde_json::Value =
        serde_json::from_slice(&fs::read(dir.join("manifest.json"))?)?;
    if manifest["version"] != VERSION || manifest["manifest_version"] != 3 {
        return Err(invalid());
    }
    Ok(())
}
pub fn install(base: &Path) -> io::Result<PathBuf> {
    let root = base.join("extensions");
    let dir = root.join(format!("uBOLite-{VERSION}"));
    // A single instance owns this directory. A partial extraction is never registered.
    if [
        "manifest.json",
        "js/background.js",
        "easylist.json",
        "ublock-filters.json",
    ]
    .iter()
    .all(|p| dir.join(p).is_file())
    {
        return Ok(dir);
    }
    let staging = root.join("uBOLite.tmp");
    if staging.exists() {
        fs::remove_dir_all(&staging)?
    }
    fs::create_dir_all(&staging)?;
    unpack(&staging)?;
    if dir.exists() {
        fs::remove_dir_all(&dir)?
    }
    fs::rename(&staging, &dir)?;
    Ok(dir)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn exact_extension() {
        let folder = std::env::temp_dir().join(format!("anicue-ext-test-{}", std::process::id()));
        let path = install(&folder).unwrap();
        fn check(a: &Path, b: &Path) -> usize {
            fs::read_dir(a)
                .unwrap()
                .map(|f| {
                    let f = f.unwrap();
                    let dest = b.join(f.file_name());
                    if f.path().is_dir() {
                        check(&f.path(), &dest)
                    } else {
                        assert!(fs::read(f.path()).unwrap() == fs::read(dest).unwrap());
                        1usize
                    }
                })
                .sum()
        }
        assert!(check(Path::new("vendor/uBOLite"), &path) > 900);
        assert_eq!(install(&folder).unwrap(), path);
        fs::remove_file(path.join("manifest.json")).unwrap();
        assert!(install(&folder).unwrap().join("manifest.json").is_file());
        fs::remove_dir_all(folder).unwrap();
    }
}
