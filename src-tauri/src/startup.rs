//! "Start with Windows": a shortcut to the app in the user's Startup folder
//! (shell:startup, %APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup).
//! Windows starts everything in that folder at sign-in, and Task Manager lists
//! it under Startup apps, where it can also be turned off.
//!
//! Before 1.4.2 this went through tauri-plugin-autostart, which writes a value
//! under HKCU\...\Run. That value is moved to the shortcut on the first start,
//! so the app never starts twice. The shortcut points at the running exe and is
//! rewritten on every start, so it follows the app when it's updated or moved.
//! The uninstaller removes it (installer/hooks.nsh).

use std::path::PathBuf;
use std::process::Command;

use crate::error::{AppError, AppResult};

/// The shortcut's file name, and the Run value the old plugin wrote (the product name).
const NAME: &str = "Hexcore";
const RUN_SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn err(msg: impl Into<String>) -> AppError {
    AppError::InvalidRequest(msg.into())
}

fn io(e: std::io::Error) -> AppError {
    err(format!("STARTUP_FILE:{e}"))
}

fn hidden(mut c: Command) -> Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    c
}

fn shortcut() -> AppResult<PathBuf> {
    let appdata = std::env::var_os("APPDATA").ok_or_else(|| err("STARTUP_FOLDER_UNKNOWN"))?;
    Ok(PathBuf::from(appdata).join(r"Microsoft\Windows\Start Menu\Programs\Startup").join(format!("{NAME}.lnk")))
}

/// Creates (or rewrites) the shortcut through Windows' own shell object. The
/// paths go in as environment variables, never into the script text.
fn write_shortcut() -> AppResult<()> {
    let lnk = shortcut()?;
    if let Some(dir) = lnk.parent() {
        std::fs::create_dir_all(dir).map_err(io)?;
    }
    let exe = std::env::current_exe().map_err(io)?;
    let dir = exe.parent().map(PathBuf::from).unwrap_or_default();
    let script = "$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:ST_LNK); \
                  $s.TargetPath = $env:ST_EXE; $s.WorkingDirectory = $env:ST_DIR; \
                  $s.IconLocation = $env:ST_EXE + ',0'; $s.Description = $env:ST_DESC; $s.Save()";
    let mut c = Command::new("powershell");
    c.args(["-NoProfile", "-NonInteractive", "-Command", script])
        .env("ST_LNK", &lnk)
        .env("ST_EXE", &exe)
        .env("ST_DIR", &dir)
        .env("ST_DESC", NAME);
    let out = hidden(c).output().map_err(io)?;
    if !out.status.success() || !lnk.exists() {
        log::warn!("startup shortcut not created: {}", String::from_utf8_lossy(&out.stderr).trim());
        return Err(err("STARTUP_SHORTCUT_FAILED"));
    }
    Ok(())
}

/// Whether the old plugin's Run value is there (queried directly via Win32 Registry API).
#[cfg(windows)]
fn legacy_run_value() -> bool {
    use windows_sys::Win32::System::Registry::{RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY_CURRENT_USER, KEY_QUERY_VALUE};
    unsafe {
        let mut hkey = std::ptr::null_mut();
        let sub = wide(RUN_SUBKEY);
        if RegOpenKeyExW(HKEY_CURRENT_USER, sub.as_ptr(), 0, KEY_QUERY_VALUE, &mut hkey) != 0 {
            return false;
        }
        let val = wide(NAME);
        let exists = RegQueryValueExW(hkey, val.as_ptr(), std::ptr::null(), std::ptr::null_mut(), std::ptr::null_mut(), std::ptr::null_mut()) == 0;
        RegCloseKey(hkey);
        exists
    }
}

#[cfg(not(windows))]
fn legacy_run_value() -> bool {
    false
}

#[cfg(windows)]
fn remove_legacy_run_value() {
    use windows_sys::Win32::System::Registry::{RegCloseKey, RegDeleteValueW, RegOpenKeyExW, HKEY_CURRENT_USER, KEY_SET_VALUE};
    unsafe {
        let mut hkey = std::ptr::null_mut();
        let sub = wide(RUN_SUBKEY);
        if RegOpenKeyExW(HKEY_CURRENT_USER, sub.as_ptr(), 0, KEY_SET_VALUE, &mut hkey) != 0 {
            return;
        }
        let val = wide(NAME);
        let _ = RegDeleteValueW(hkey, val.as_ptr());
        RegCloseKey(hkey);
    }
}

#[cfg(not(windows))]
fn remove_legacy_run_value() {}

/// Quick check whether an existing `.lnk` file already points to the current executable,
/// avoiding unnecessary PowerShell invocations on every launch.
fn shortcut_matches_current_exe(lnk: &PathBuf) -> bool {
    let Ok(exe) = std::env::current_exe() else { return false };
    let Ok(bytes) = std::fs::read(lnk) else { return false };
    let exe_str = exe.to_string_lossy();
    let utf16: Vec<u8> = exe_str.encode_utf16().flat_map(u16::to_le_bytes).collect();
    bytes.windows(utf16.len()).any(|w| w == utf16.as_slice())
        || bytes.windows(exe_str.len()).any(|w| w.eq_ignore_ascii_case(exe_str.as_bytes()))
}

#[tauri::command]
pub fn startup_enabled() -> AppResult<bool> {
    Ok(shortcut()?.exists())
}

#[tauri::command]
pub fn startup_set(enabled: bool) -> AppResult<bool> {
    if enabled {
        write_shortcut()?;
    } else {
        let lnk = shortcut()?;
        if lnk.exists() {
            std::fs::remove_file(&lnk).map_err(io)?;
        }
    }
    // Either way the old Run value goes: on, the shortcut replaces it; off, it would still start the app.
    remove_legacy_run_value();
    startup_enabled()
}

/// The farewell version: this Hexcore no longer starts with Windows. Another one's shortcut stays.
pub fn stop_own() {
    if let Ok(lnk) = shortcut() {
        if shortcut_matches_current_exe(&lnk) {
            let _ = std::fs::remove_file(lnk);
        }
    }
}

/// At launch: move a pre-1.4.2 Run value to the shortcut, and point an existing
/// shortcut at this exe (after an update or a move). Errors are only logged.
pub fn sync_on_launch() {
    // Development builds run from target\, which a shortcut shouldn't point at.
    if cfg!(debug_assertions) {
        return;
    }
    let had_run_value = legacy_run_value();
    let lnk = shortcut().ok();
    let has_shortcut = lnk.as_ref().is_some_and(|p| p.exists());
    let needs_write = had_run_value || (has_shortcut && !lnk.as_ref().is_some_and(shortcut_matches_current_exe));
    if needs_write {
        match write_shortcut() {
            Ok(()) => {
                if had_run_value {
                    remove_legacy_run_value();
                    log::info!("moved start-with-Windows from the Run key to the Startup folder");
                }
            }
            Err(e) => log::warn!("could not update the startup shortcut: {e}"),
        }
    }
}
