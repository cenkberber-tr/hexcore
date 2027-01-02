//! What the window sets in motion. The files, shortcuts and registry entries are the work of Tauri's
//! own NSIS installer, carried at the end of this program and run unseen, so updates and the
//! uninstaller go on as they always did.
use std::fs;
use std::io::{Read, Seek, SeekFrom, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ};

pub const PRODUCT: &str = match option_env!("HEXCORE_PRODUCT") {
    Some(p) => p,
    None => "Hexcore",
};
pub const VERSION: &str = match option_env!("HEXCORE_VERSION") {
    Some(v) => v,
    None => "0.0.0",
};
/// Written after the installer and its length at the end of this program (scripts/release.mjs).
const MARK: &[u8; 8] = b"HXSETUP1";
const NO_WINDOW: u32 = 0x0800_0000;
/// This program's name in the install folder, where it is the uninstaller's window.
pub const INSTALLED_AS: &str = "hexcore-setup.exe";

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Stage {
    Copying,
    WebView,
    Attaching,
    Removing,
    Installed { attached: Option<bool> },
    Failed,
    Removed,
    Kept,
}
pub type Shared = Arc<Mutex<Stage>>;

pub fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}

fn reg(root: HKEY, key: &str, name: &str) -> Option<String> {
    let (key, name) = (wide(key), wide(name));
    let mut buf = [0u16; 1024];
    let mut len = std::mem::size_of_val(&buf) as u32;
    let r = unsafe { RegGetValueW(root, key.as_ptr(), name.as_ptr(), RRF_RT_REG_SZ, std::ptr::null_mut(), buf.as_mut_ptr().cast(), &mut len) };
    (r == 0)
        .then(|| String::from_utf16_lossy(&buf[..buf.iter().position(|c| *c == 0).unwrap_or(0)]).trim_matches('"').to_string())
        .filter(|s| !s.is_empty())
}

/// The version installed now, if there is one with its program still there.
pub fn installed_version(dir: &Path) -> Option<String> {
    if !dir.join("hexcore.exe").is_file() {
        return None;
    }
    reg(HKEY_CURRENT_USER, &format!(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{PRODUCT}"), "DisplayVersion")
}

/// Where it is installed now, or the usual place.
pub fn default_dir() -> PathBuf {
    reg(HKEY_CURRENT_USER, &format!(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{PRODUCT}"), "InstallLocation")
        .map(PathBuf::from)
        .filter(|d| d.join("hexcore.exe").is_file())
        .unwrap_or_else(|| PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap_or_default()).join(PRODUCT))
}

fn webview_missing() -> bool {
    const ID: &str = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
    reg(HKEY_LOCAL_MACHINE, &format!(r"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{ID}"), "pv").is_none()
        && reg(HKEY_CURRENT_USER, &format!(r"Software\Microsoft\EdgeUpdate\Clients\{ID}"), "pv").is_none()
}

fn temp_dir() -> PathBuf {
    std::env::temp_dir().join(format!("hexcore-setup-{}", std::process::id()))
}

/// Folders earlier runs left behind (a program can't delete itself while it runs). One in use
/// keeps its program: Windows refuses to delete a running file.
pub fn tidy() {
    let Ok(all) = fs::read_dir(std::env::temp_dir()) else { return };
    for e in all.flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        let ours = name.strip_prefix("hexcore-setup-").is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()));
        if ours && fs::remove_file(e.path().join(INSTALLED_AS)).map_or_else(|x| x.kind() == std::io::ErrorKind::NotFound, |_| true) {
            let _ = fs::remove_file(e.path().join("installer.exe"));
            let _ = fs::remove_dir(e.path());
        }
    }
}

/// Unpacks the installer carried at the end of this program.
fn unpack() -> std::io::Result<PathBuf> {
    let bad = || std::io::Error::new(std::io::ErrorKind::InvalidData, "no installer inside");
    let mut me = fs::File::open(std::env::current_exe()?)?;
    let end = me.metadata()?.len();
    let mut tail = [0u8; 16];
    me.seek(SeekFrom::End(-16))?;
    me.read_exact(&mut tail)?;
    let len = u64::from_le_bytes(tail[..8].try_into().unwrap());
    if &tail[8..] != MARK || len > end - 16 {
        return Err(bad());
    }
    me.seek(SeekFrom::Start(end - 16 - len))?;
    let dir = temp_dir();
    fs::create_dir_all(&dir)?;
    let path = dir.join("installer.exe");
    let mut out = fs::File::create(&path)?;
    if std::io::copy(&mut me.take(len), &mut out)? != len {
        return Err(bad());
    }
    out.flush()?;
    Ok(path)
}

/// Runs the installer inside with these arguments as they are; its exit code.
pub fn run_inner(args: &str) -> i32 {
    let code = unpack().ok().and_then(|exe| Command::new(exe).raw_arg(args).status().ok()).and_then(|s| s.code()).unwrap_or(2);
    let _ = fs::remove_file(temp_dir().join("installer.exe"));
    let _ = fs::remove_dir(temp_dir());
    code
}

fn set(shared: &Shared, stage: Stage) {
    *shared.lock().unwrap() = stage;
}

pub struct Wanted {
    pub dir: PathBuf,
    pub inside: bool,
    pub desktop: bool,
}

pub fn install(w: Wanted, shared: Shared) {
    set(&shared, if webview_missing() { Stage::WebView } else { Stage::Copying });
    // `/D=` has to come last and takes no quotes.
    let code = run_inner(&format!("/S{} /D={}", if w.desktop { "" } else { " /NS" }, w.dir.display()));
    let exe = w.dir.join("hexcore.exe");
    if code != 0 || !exe.is_file() {
        return set(&shared, Stage::Failed);
    }
    let own = |arg: &str| Command::new(&exe).arg(arg).status().is_ok_and(|s| s.success());
    let attached = if w.inside {
        set(&shared, Stage::Attaching);
        Some(own("--setup-attach"))
    } else {
        own("--setup-no-attach");
        None
    };
    set(&shared, Stage::Installed { attached });
}

/// An update asked for by Hexcore itself: its own arguments, unseen instead of NSIS's window.
pub fn update(args: String, shared: Shared) {
    set(&shared, Stage::Copying);
    set(&shared, if run_inner(&args) == 0 { Stage::Installed { attached: None } } else { Stage::Failed });
}

/// Deletes what NSIS could not: the browser parts of a Hexcore just closed hold their files a moment longer.
fn gone(data: &Path) -> bool {
    for _ in 0..40 {
        if !data.exists() || fs::remove_dir_all(data).is_ok() {
            return true;
        }
        std::thread::sleep(std::time::Duration::from_millis(250));
    }
    false
}

/// `last`: no Hexcore comes after this one (the farewell version), so what it only downloaded or made
/// for itself goes even when the player's own things (accounts, settings, media) stay.
pub fn remove(dir: PathBuf, data: bool, last: bool, shared: Shared) {
    set(&shared, Stage::Removing);
    // Out of the client first, while Hexcore is there to do it: without Pengu's files the client
    // could not start.
    let exe = dir.join("hexcore.exe");
    if exe.is_file() && !Command::new(&exe).arg("--setup-remove").status().is_ok_and(|s| s.success()) {
        return set(&shared, Stage::Kept);
    }
    let old = dir.join("uninstall.exe");
    // Tried again after only the data was left: the program is gone already.
    if exe.is_file() || old.is_file() {
        // `_?=`: runs in place, so its end can be waited for.
        let ok = Command::new(&old)
            .raw_arg(format!("/S{} _?={}", if data { " /DELETEAPPDATA" } else { "" }, dir.display()))
            .creation_flags(NO_WINDOW)
            .status()
            .is_ok_and(|s| s.success());
        if !ok || exe.is_file() {
            return set(&shared, Stage::Failed);
        }
    }
    // In place, NSIS's uninstaller can't delete itself.
    for _ in 0..20 {
        let left = [&old, &dir.join(INSTALLED_AS)].into_iter().filter(|f| f.exists() && fs::remove_file(f).is_err()).count();
        if left == 0 {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(150));
    }
    let rest: &[&str] = match (data, last) {
        (true, _) => &["data"],
        (_, true) => &["data/art", "data/cache", "data/logs", "data/pengu"],
        _ => &[],
    };
    if !rest.iter().all(|r| gone(&dir.join(r))) {
        return set(&shared, Stage::Failed);
    }
    let _ = fs::remove_dir(&dir);
    set(&shared, Stage::Removed);
}

/// The uninstaller's window runs from a copy, so that the install folder can go.
pub fn from_a_copy(dir: &Path, how: &str) -> bool {
    let to = temp_dir();
    let copy = to.join(INSTALLED_AS);
    let Ok(me) = std::env::current_exe() else { return false };
    fs::create_dir_all(&to).is_ok()
        && fs::copy(me, &copy).is_ok()
        && Command::new(copy).arg(how).arg(dir).current_dir(&to).spawn().is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn data_held_for_a_moment_still_goes() {
        let data = std::env::temp_dir().join(format!("hexcore-gone-test-{}", std::process::id())).join("data");
        fs::create_dir_all(data.join("webview")).unwrap();
        // Opened without sharing, as the browser does.
        use std::os::windows::fs::OpenOptionsExt;
        let held = fs::OpenOptions::new().write(true).create(true).truncate(true).share_mode(0).open(data.join("webview/lock")).unwrap();
        let later = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(700));
            drop(held);
        });
        assert!(gone(&data));
        later.join().unwrap();
        assert!(!data.exists());
        assert!(gone(&data), "gone already is fine");
        let _ = fs::remove_dir(data.parent().unwrap());
    }
}
