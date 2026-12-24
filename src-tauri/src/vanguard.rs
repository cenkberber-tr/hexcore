//! Riot Vanguard health.
//!
//! When the Riot Client (or League) starts before Vanguard is up, League shows
//! "An unexpected error occurred while signing in" and never finishes signing in
//! (`/lol-login/v1/session` reports `state: "ERROR"`). The known fix is to start
//! Vanguard's tray app (`vgtray.exe`, which brings up the `vgc` service), close
//! every Riot/League process and start League again. This module does exactly
//! that; it never touches Vanguard's files or settings.

use std::path::PathBuf;
use std::process::Command;
use std::time::Duration;

use serde::Serialize;

use crate::error::{AppError, AppResult};

fn err(msg: impl Into<String>) -> AppError {
    AppError::InvalidRequest(msg.into())
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn vanguard_dir() -> PathBuf {
    PathBuf::from(std::env::var_os("ProgramFiles").unwrap_or_else(|| "C:\\Program Files".into())).join("Riot Vanguard")
}

fn tray_exe() -> Option<PathBuf> {
    let p = vanguard_dir().join("vgtray.exe");
    p.exists().then_some(p)
}

fn tray_running() -> bool {
    let mut sys = sysinfo::System::new();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    sys.processes().values().any(|p| p.name().to_string_lossy().eq_ignore_ascii_case("vgtray.exe"))
}

/// Query the `vgc` service directly via the Win32 Service Control Manager (no admin rights or subprocesses).
#[cfg(windows)]
fn service_running() -> bool {
    use windows_sys::Win32::System::Services::{
        CloseServiceHandle, OpenSCManagerW, OpenServiceW, QueryServiceStatus,
        SC_MANAGER_CONNECT, SERVICE_QUERY_STATUS, SERVICE_RUNNING, SERVICE_STATUS,
    };
    unsafe {
        let scm = OpenSCManagerW(std::ptr::null(), std::ptr::null(), SC_MANAGER_CONNECT);
        if scm.is_null() {
            return false;
        }
        let name = wide("vgc");
        let svc = OpenServiceW(scm, name.as_ptr(), SERVICE_QUERY_STATUS);
        if svc.is_null() {
            CloseServiceHandle(scm);
            return false;
        }
        let mut status: SERVICE_STATUS = std::mem::zeroed();
        let ok = QueryServiceStatus(svc, &mut status) != 0 && status.dwCurrentState == SERVICE_RUNNING;
        CloseServiceHandle(svc);
        CloseServiceHandle(scm);
        ok
    }
}

#[cfg(not(windows))]
fn service_running() -> bool {
    false
}

fn wait_for_service(tries: u32) -> bool {
    for _ in 0..tries {
        if service_running() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(500));
    }
    service_running()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VanguardStatus {
    pub installed: bool,
    pub tray_running: bool,
    pub service_running: bool,
}

fn status() -> VanguardStatus {
    VanguardStatus { installed: tray_exe().is_some(), tray_running: tray_running(), service_running: service_running() }
}

/// Start the tray app if it isn't running (no administrator rights needed) and
/// wait a few seconds for the service. Returns whether the service is up.
pub(crate) fn ensure_running() -> bool {
    let Some(exe) = tray_exe() else { return false };
    if service_running() && tray_running() {
        return true;
    }
    if !tray_running() {
        let mut c = Command::new(&exe);
        c.current_dir(vanguard_dir());
        if let Err(e) = c.spawn() {
            log::warn!("could not start vgtray: {e}");
        }
    }
    wait_for_service(16)
}

/// Called before every League launch. With the tray app up Vanguard is ready: its `vgc` service
/// starts on demand, and the Riot Client starts it itself while it launches League (seen on every
/// launch in Vanguard's own log). Waiting for the service here only ever ran into the 8 second
/// limit. Only when the tray app has to be started first is it given time to come up.
pub(crate) fn ready_for_launch() {
    if !tray_running() {
        ensure_running();
    }
}

/// Last resort: start the service elevated via ShellExecuteW("runas") without PowerShell.
#[cfg(windows)]
fn start_service_elevated() -> bool {
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_HIDE;
    let verb = wide("runas");
    let file = wide("sc.exe");
    let params = wide("start vgc");
    unsafe {
        ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), file.as_ptr(), params.as_ptr(), std::ptr::null(), SW_HIDE);
    }
    wait_for_service(16)
}

#[cfg(not(windows))]
fn start_service_elevated() -> bool {
    false
}

#[tauri::command]
pub fn vanguard_status() -> VanguardStatus {
    status()
}

/// Close League and the Riot Client, bring Vanguard up, then start League again.
#[tauri::command]
pub async fn vanguard_repair() -> AppResult<VanguardStatus> {
    tauri::async_runtime::spawn_blocking(|| -> AppResult<VanguardStatus> {
        if tray_exe().is_none() {
            return Err(err("VANGUARD_NOT_INSTALLED"));
        }
        crate::accounts::close_riot()?;
        if !ensure_running() && !start_service_elevated() {
            return Err(err("VANGUARD_NOT_RUNNING"));
        }
        // Give the service a moment to settle before League connects to it.
        std::thread::sleep(Duration::from_secs(2));
        crate::accounts::launch_riot(true)?;
        log::info!("vanguard repaired, League restarted");
        Ok(status())
    })
    .await
    .map_err(|e| err(e.to_string()))?
}
