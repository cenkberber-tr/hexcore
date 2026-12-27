//! Working together with Rose (github.com/Alban1911/Rose), a separate app the user installs and
//! runs. Rose does every change to the game's files; Hexcore only talks to a running Rose, as one
//! more client of the WebSocket Rose opens for its own Pengu plugins on 127.0.0.1 (a port from
//! 50000 to 50099, told by `GET /bridge-port`). Hexcore shows Rose's state and settings, lets the
//! user manage and pick custom mods, and starts Rose. It writes no game files itself.
//!
//! Rose sends every reply and state change to all its clients. Only the messages about custom mods,
//! settings, party mode and the game flow are passed on to the UI (`rose://message`); Rose's messages about
//! Riot's own skins are dropped here, and the UI can send only the requests in `OUTGOING`.
use crate::error::{AppError, AppResult};
use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use serde_json::Value;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::sync::broadcast;
use tokio_tungstenite::tungstenite::Message;

const FIRST_PORT: u16 = 50_000;
const LAST_PORT: u16 = 50_099;
const EXE: &str = "Rose.exe";

/// What the UI may ask Rose for: custom mods, settings, the current skin selection, party mode, and stopping an injection.
const OUTGOING: &[&str] = &[
    "settings-request",
    "settings-save",
    "path-validate",
    "open-mods-folder",
    "open-logs-folder",
    "stop-injection",
    "skin-hover",
    "chroma-selection",
    "request-skin-mods",
    "select-skin-mod",
    "dismiss-custom-mod",
    "request-maps",
    "request-game-maps",
    "request-fonts",
    "request-announcers",
    "request-others",
    "request-category-mods",
    "select-map",
    "select-font",
    "select-announcer",
    "select-other",
    "request-manage-categories",
    "request-manage-champion-mods",
    "request-manage-category-mods",
    "add-custom-mods-category-selected",
    "add-custom-mods-champion-selected",
    "add-custom-mods-skin-selected",
    "delete-champion-mod",
    "delete-champion-mods",
    "delete-category-mod",
    "delete-category-mods",
    "rename-champion-mod",
    "rename-category-mod",
    "request-mods-refresh-state",
    "refresh-mods",
    "stop-mods-refresh",
    "party-get-state",
    "party-enable",
    "party-disable",
    "party-add-peer",
    "party-remove-peer",
];

/// What Rose says that the UI hears.
const INCOMING: &[&str] = &[
    "settings-data",
    "settings-saved",
    "path-validation-result",
    "injection-stopped",
    "phase-change",
    "champion-locked",
    "skin-mods-response",
    "custom-mod-selection-result",
    "custom-mod-state",
    "maps-response",
    "game-maps-response",
    "fonts-response",
    "announcers-response",
    "others-response",
    "category-mods-response",
    "manage-categories-response",
    "manage-champion-mods-response",
    "manage-category-mods-response",
    "champions-list-response",
    "folder-opened-response",
    "mod-import-started",
    "mod-import-progress",
    "champion-mod-deleted",
    "champion-mods-bulk-deleted",
    "category-mod-deleted",
    "category-mods-bulk-deleted",
    "champion-mod-renamed",
    "category-mod-renamed",
    "mods-refresh-progress",
    "mods-refresh-result",
    "mods-refresh-state",
    "party-state",
    "party-enabled",
    "party-disabled",
    "party-peer-added",
    "party-peer-removed",
];

#[derive(Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RoseStatus {
    /// Where Rose.exe is, when it was found.
    path: Option<String>,
    /// Rose.exe is running.
    running: bool,
    /// Hexcore is connected to Rose's bridge.
    connected: bool,
    port: Option<u16>,
}

static STATUS: Mutex<RoseStatus> = Mutex::new(RoseStatus { path: None, running: false, connected: false, port: None });
static OUTBOX: OnceLock<broadcast::Sender<String>> = OnceLock::new();

fn outbox() -> &'static broadcast::Sender<String> {
    OUTBOX.get_or_init(|| broadcast::channel(64).0)
}

fn update(app: &AppHandle, change: impl FnOnce(&mut RoseStatus)) {
    let now = {
        let mut s = STATUS.lock().unwrap();
        let before = s.clone();
        change(&mut s);
        (*s != before).then(|| s.clone())
    };
    if let Some(now) = now {
        let _ = app.emit("rose://status", now);
    }
}

/// Where the installer puts Rose (Inno Setup's `{autopf}\Rose`).
fn installed_path() -> Option<PathBuf> {
    ["ProgramW6432", "ProgramFiles", "ProgramFiles(x86)"]
        .iter()
        .filter_map(|v| std::env::var_os(v))
        .map(|dir| PathBuf::from(dir).join("Rose").join(EXE))
        .find(|p| p.is_file())
}

/// Rose's running process, with its exe's path when Windows tells it.
fn running(sys: &mut sysinfo::System) -> Option<Option<PathBuf>> {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, UpdateKind};
    sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_exe(UpdateKind::OnlyIfNotSet));
    sys.processes().values().find(|p| p.name().eq_ignore_ascii_case(EXE)).map(|p| p.exe().map(PathBuf::from))
}

/// Asks one port whether Rose's bridge is there.
async fn ask_port(http: &reqwest::Client, port: u16) -> Option<u16> {
    let body = http.get(format!("http://127.0.0.1:{port}/bridge-port")).send().await.ok()?.text().await.ok()?;
    body.trim().parse::<u16>().ok().filter(|p| (FIRST_PORT..=LAST_PORT).contains(p))
}

/// Finds Rose's bridge: the port it had last, then every port in its range at once.
async fn find_port(http: &reqwest::Client, last: Option<u16>) -> Option<u16> {
    if let Some(p) = last {
        if let Some(found) = ask_port(http, p).await {
            return Some(found);
        }
    }
    let asks = (FIRST_PORT..=LAST_PORT).map(|p| ask_port(http, p));
    futures_util::future::join_all(asks).await.into_iter().flatten().next()
}

/// Watches for Rose and stays connected to it while it runs.
pub async fn run(app: AppHandle) {
    let http = reqwest::Client::builder().timeout(Duration::from_millis(400)).no_proxy().build().unwrap_or_default();
    let mut sys = sysinfo::System::new();
    let mut last_port = None;
    loop {
        let found = tauri::async_runtime::spawn_blocking(move || {
            let r = running(&mut sys);
            (r, sys)
        })
        .await;
        let Ok((process, back)) = found else { return };
        sys = back;
        let path = process.clone().flatten().or_else(installed_path).map(|p| p.to_string_lossy().into_owned());
        update(&app, |s| {
            s.path = path;
            s.running = process.is_some();
        });
        if process.is_some() {
            if let Some(port) = find_port(&http, last_port).await {
                last_port = Some(port);
                connect(&app, port).await;
            }
        }
        tokio::time::sleep(Duration::from_secs(3)).await;
    }
}

/// One connection to Rose, until it closes.
async fn connect(app: &AppHandle, port: u16) {
    // A client with no Origin header: Rose takes it as not being a web page.
    let Ok((ws, _)) = tokio_tungstenite::connect_async(format!("ws://127.0.0.1:{port}")).await else { return };
    log::info!("rose: connected on {port}");
    let (mut tx, mut rx) = ws.split();
    let mut outgoing = outbox().subscribe();
    update(app, |s| {
        s.connected = true;
        s.port = Some(port);
    });
    loop {
        tokio::select! {
            msg = rx.next() => match msg {
                Some(Ok(Message::Text(text))) => {
                    let Ok(v) = serde_json::from_str::<Value>(&text) else { continue };
                    if v.get("type").and_then(Value::as_str).is_some_and(|t| INCOMING.contains(&t)) {
                        let _ = app.emit("rose://message", v);
                    }
                }
                Some(Ok(Message::Ping(p))) => { let _ = tx.send(Message::Pong(p)).await; }
                Some(Ok(_)) => {}
                _ => break,
            },
            out = outgoing.recv() => match out {
                Ok(text) => if tx.send(Message::Text(text)).await.is_err() { break },
                Err(broadcast::error::RecvError::Lagged(_)) => {}
                Err(_) => break,
            },
        }
    }
    log::info!("rose: disconnected");
    update(app, |s| {
        s.connected = false;
        s.port = None;
    });
}

#[tauri::command]
pub fn rose_status() -> RoseStatus {
    STATUS.lock().unwrap().clone()
}

/// Sends one request to Rose; only the kinds in `OUTGOING`.
#[tauri::command]
pub fn rose_send(message: Value) -> AppResult<()> {
    let kind = message.get("type").and_then(Value::as_str).unwrap_or_default();
    if !OUTGOING.contains(&kind) {
        return Err(AppError::InvalidRequest(format!("not a Rose request Hexcore sends: {kind}")));
    }
    let wire = if kind == "skin-hover" {
        let skin = message.get("skin").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty() && s.chars().count() <= 160 && !s.chars().any(char::is_control))
            .ok_or_else(|| AppError::InvalidRequest("invalid Rose skin name".into()))?;
        // Rose handles skin names from its plugin as untyped `{ skin, originalName, timestamp }` messages.
        serde_json::json!({ "skin": skin, "originalName": skin, "timestamp": message.get("timestamp").and_then(Value::as_u64).unwrap_or(0) })
    } else {
        message
    };
    if !STATUS.lock().unwrap().connected {
        return Err(AppError::InvalidRequest("ROSE_NOT_CONNECTED".into()));
    }
    outbox().send(wire.to_string()).map(|_| ()).map_err(|_| AppError::InvalidRequest("ROSE_NOT_CONNECTED".into()))
}

/// Rose's own rose (the icon its plugin puts in the client's top bar), from its install folder, as a
/// data URL; Hexcore's top bar shows it while Rose runs. Nothing is copied into Hexcore.
#[tauri::command]
pub fn rose_icon() -> Option<String> {
    use base64::Engine;
    let exe = STATUS.lock().unwrap().path.clone().map(PathBuf::from).or_else(installed_path)?;
    let png = std::fs::read(exe.parent()?.join("_internal").join("assets").join("golden_rose.png")).ok()?;
    png.starts_with(b"\x89PNG").then(|| format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(png)))
}

/// Starts Rose the way its installer does: as administrator (Windows asks, UAC).
#[tauri::command]
pub async fn rose_start() -> AppResult<()> {
    let path = STATUS.lock().unwrap().path.clone().map(PathBuf::from).or_else(installed_path).ok_or_else(|| AppError::InvalidRequest("ROSE_NOT_INSTALLED".into()))?;
    let ok = tauri::async_runtime::spawn_blocking(move || start_elevated(&path)).await.unwrap_or(false);
    ok.then_some(()).ok_or_else(|| AppError::InvalidRequest("ROSE_NOT_STARTED".into()))
}

fn start_elevated(path: &std::path::Path) -> bool {
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let (verb, file) = (wide("runas"), wide(&path.to_string_lossy()));
    let dir = wide(&path.parent().map(|d| d.to_string_lossy().into_owned()).unwrap_or_default());
    // Above 32: started; the user declining the UAC question comes back as an error code.
    let code = unsafe { ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), file.as_ptr(), std::ptr::null(), dir.as_ptr(), SW_SHOWNORMAL) };
    code as isize > 32
}

/* ------------------------------------------------------------------ */
/* Installing Rose                                                     */
/* ------------------------------------------------------------------ */

/// Rose is only published here (its README warns of copies elsewhere).
const RELEASES: &str = "https://api.github.com/repos/Alban1911/Rose/releases/latest";
const DOWNLOADS: &str = "https://github.com/Alban1911/Rose/releases/download/";

static INSTALLING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct InstallProgress {
    /// "finding", "downloading", "checking", "installing".
    stage: &'static str,
    version: Option<String>,
    done: u64,
    total: u64,
}

/// The installer of Rose's latest release on GitHub: its version, name, address, size and checksum.
async fn latest_installer(http: &reqwest::Client) -> Result<(String, String, String, u64, Option<String>), String> {
    let release: Value = http.get(RELEASES).header("Accept", "application/vnd.github+json").send().await.map_err(|e| e.to_string())?.error_for_status().map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())?;
    let version = release.get("tag_name").and_then(Value::as_str).unwrap_or_default().to_string();
    let asset = release
        .get("assets")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .find(|a| a.get("name").and_then(Value::as_str).is_some_and(|n| n.starts_with("Rose_Setup") && n.to_ascii_lowercase().ends_with(".exe")))
        .ok_or("ROSE_NO_INSTALLER")?;
    let name = asset.get("name").and_then(Value::as_str).unwrap_or_default().to_string();
    let url = asset.get("browser_download_url").and_then(Value::as_str).unwrap_or_default().to_string();
    // Only from Rose's own release page, and a plain file name.
    if !url.starts_with(DOWNLOADS) || name.contains(['/', '\\']) || name.contains("..") {
        return Err("ROSE_NO_INSTALLER".into());
    }
    let size = asset.get("size").and_then(Value::as_u64).unwrap_or(0);
    let digest = asset.get("digest").and_then(Value::as_str).and_then(|d| d.strip_prefix("sha256:")).map(str::to_ascii_lowercase);
    Ok((version, name, url, size, digest))
}

/// Downloads the installer of Rose's latest release from its GitHub page, checks it against the
/// checksum GitHub gives, and runs it as administrator (Windows asks, UAC). Rose's own setup then
/// installs and starts it; Hexcore connects once it runs. Returns the version.
#[tauri::command]
pub async fn rose_install(app: AppHandle) -> AppResult<String> {
    use std::sync::atomic::Ordering;
    if INSTALLING.swap(true, Ordering::SeqCst) {
        return Err(AppError::InvalidRequest("ROSE_INSTALLING".into()));
    }
    let result = install(&app).await;
    INSTALLING.store(false, Ordering::SeqCst);
    result.map_err(AppError::InvalidRequest)
}

async fn install(app: &AppHandle) -> Result<String, String> {
    use sha2::{Digest, Sha256};
    let progress = |stage, version: &Option<String>, done, total| {
        let _ = app.emit("rose://install", InstallProgress { stage, version: version.clone(), done, total });
    };
    progress("finding", &None, 0, 0);
    let http = reqwest::Client::builder().user_agent("Hexcore").timeout(Duration::from_secs(600)).build().map_err(|e| e.to_string())?;
    let (version, name, url, size, digest) = latest_installer(&http).await?;
    let shown = Some(version.clone());
    let mut res = http.get(&url).send().await.map_err(|e| e.to_string())?.error_for_status().map_err(|e| e.to_string())?;
    let total = res.content_length().unwrap_or(size);
    let mut bytes = Vec::with_capacity(total as usize);
    let mut last = 0u64;
    while let Some(chunk) = res.chunk().await.map_err(|e| e.to_string())? {
        bytes.extend_from_slice(&chunk);
        let done = bytes.len() as u64;
        if done - last >= 256 * 1024 || done == total {
            last = done;
            progress("downloading", &shown, done, total);
        }
    }
    progress("checking", &shown, total, total);
    if size > 0 && bytes.len() as u64 != size {
        return Err("ROSE_BAD_DOWNLOAD".into());
    }
    if let Some(want) = digest {
        let got = Sha256::digest(&bytes).iter().map(|b| format!("{b:02x}")).collect::<String>();
        if got != want {
            return Err("ROSE_BAD_DOWNLOAD".into());
        }
    }
    let dir = std::env::temp_dir().join("hexcore-rose");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(&name);
    std::fs::write(&file, &bytes).map_err(|e| e.to_string())?;
    progress("installing", &shown, total, total);
    let started = tauri::async_runtime::spawn_blocking(move || start_elevated(&file)).await.unwrap_or(false);
    if !started {
        return Err("ROSE_SETUP_NOT_STARTED".into());
    }
    Ok(version)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rose_skin_messages_stay_out() {
        for kind in ["skin-state", "chroma-state", "historic-state", "random-mode-state", "skip-base-skin"] {
            assert!(!INCOMING.contains(&kind), "{kind}");
        }
        assert!(OUTGOING.contains(&"skin-hover"));
        assert!(OUTGOING.contains(&"chroma-selection"));
        for kind in ["dice-button-click", "find-match-hover", "skin-sync"] {
            assert!(!OUTGOING.contains(&kind), "{kind}");
        }
    }
}
