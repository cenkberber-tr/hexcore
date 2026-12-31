//! Everything the app writes lives in one folder next to the executable:
//!
//! ```text
//! <install dir>\data\
//!   settings.json       app settings (mirrored from localStorage)
//!   window-state.json   main window size and position
//!   accounts\           saved accounts (passwords and sessions DPAPI-sealed)
//!   logs\               log files
//!   webview\            WebView2 profile (localStorage, Data Dragon cache, presets)
//!   media\              the player's own photos and videos for the backdrops
//!   art\                 the client's interface art, from CommunityDragon
//!   cache\              downloaded tool installers
//! ```
//!
//! If the install folder can't be written to (e.g. installed under Program
//! Files by hand), the app falls back to %LOCALAPPDATA%\app.hexcore.desktop
//! so it still works; Settings shows that it isn't portable then.
//!
//! The uninstaller keeps `data\` unless "Delete application data" is ticked
//! (see `installer/hooks.nsh`), and updates never touch it.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use serde::Serialize;
use tauri::Manager;

struct Root {
    dir: PathBuf,
    portable: bool,
}

static ROOT: OnceLock<Root> = OnceLock::new();

/// Can we create files in `dir`? (Creates it if needed.)
fn writable(dir: &Path) -> bool {
    if std::fs::create_dir_all(dir).is_err() {
        return false;
    }
    let probe = dir.join(".write-test");
    let ok = std::fs::write(&probe, b"ok").is_ok();
    let _ = std::fs::remove_file(&probe);
    ok
}

/// The folder next to the executable, when it can be written to.
fn portable_dir() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?.join("data");
    writable(&dir).then_some(dir)
}

/// Where the app's files go when the install folder can't be written to (what Tauri calls the
/// app's local data folder).
fn fallback_dir() -> PathBuf {
    std::env::var_os("LOCALAPPDATA").map(|p| PathBuf::from(p).join("app.hexcore.desktop")).unwrap_or_else(|| std::env::temp_dir().join("Hexcore"))
}

/// Pick the data folder. Must run before anything reads or writes app files.
pub fn init(app: &tauri::AppHandle) -> PathBuf {
    ROOT.get_or_init(|| match portable_dir() {
        Some(dir) => Root { dir, portable: true },
        None => {
            let dir = app.path().app_local_data_dir().unwrap_or_else(|_| std::env::temp_dir().join("Hexcore"));
            let _ = std::fs::create_dir_all(&dir);
            Root { dir, portable: false }
        }
    })
    .dir
    .clone()
}

/// The data folder. The setup window's calls (`pengu::run_setup`) come before `init` and must get
/// the same one: the client then loads Pengu from there at every start.
pub fn root() -> PathBuf {
    ROOT.get().map(|r| r.dir.clone()).unwrap_or_else(|| portable_dir().unwrap_or_else(fallback_dir))
}

/// A subfolder of the data folder, created on first use.
pub fn sub(name: &str) -> std::io::Result<PathBuf> {
    let dir = root().join(name);
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

/// The log folder, without needing `init` (the log plugin is set up before the app exists).
pub fn log_dir() -> PathBuf {
    portable_dir().unwrap_or_else(fallback_dir).join("logs")
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DataDirs {
    pub data: String,
    pub logs: String,
    /// False when the install folder isn't writable and %LOCALAPPDATA% is used instead.
    pub portable: bool,
}

#[tauri::command]
pub fn data_dirs() -> DataDirs {
    let r = ROOT.get();
    DataDirs {
        data: root().display().to_string(),
        logs: log_dir().display().to_string(),
        portable: r.map(|r| r.portable).unwrap_or(false),
    }
}

/// How much of the end of the log `log_tail` reads, in bytes.
const TAIL: u64 = 256 * 1024;

/// The last lines of the newest log file, for the Debug window.
#[tauri::command]
pub fn log_tail(lines: usize) -> Vec<String> {
    use std::io::{Read, Seek, SeekFrom};
    let newest = std::fs::read_dir(log_dir()).ok().and_then(|dir| {
        dir.flatten()
            .filter(|f| f.path().extension().is_some_and(|e| e == "log"))
            .max_by_key(|f| f.metadata().and_then(|m| m.modified()).ok())
    });
    let read = |path: PathBuf| -> std::io::Result<Vec<u8>> {
        let mut file = std::fs::File::open(path)?;
        let from = file.metadata()?.len().saturating_sub(TAIL);
        file.seek(SeekFrom::Start(from))?;
        let mut bytes = Vec::new();
        file.read_to_end(&mut bytes)?;
        Ok(bytes)
    };
    let Some(bytes) = newest.and_then(|f| read(f.path()).ok()) else { return Vec::new() };
    let text = String::from_utf8_lossy(&bytes);
    let all: Vec<&str> = text.lines().collect();
    all[all.len().saturating_sub(lines.min(1000))..].iter().map(|l| l.to_string()).collect()
}
