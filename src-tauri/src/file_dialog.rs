//! Windows' file dialogs, opened here for the UI. While Hexcore is shown inside the client its own
//! window is hidden, so a dialog has nothing to stand on: Windows opens it without the focus, behind
//! the client. `front` then puts it over the client's window and gives it the keyboard.
use serde::Serialize;
use tauri::Manager;
use tauri_plugin_dialog::{DialogExt, FileDialogBuilder};

use crate::error::{AppError, AppResult};

fn err(msg: impl Into<String>) -> AppError {
    AppError::InvalidRequest(msg.into())
}

/// A dialog that will open in front of whatever shows Hexcore. Show it right away. None while one
/// is open already: that one comes forward instead.
pub fn builder(app: &tauri::AppHandle) -> Option<FileDialogBuilder<tauri::Wry>> {
    let mut dialog = app.dialog().file();
    if crate::bridge::in_client() {
        if !front() {
            return None;
        }
    } else if let Some(w) = app.get_webview_window("main").filter(|w| w.is_visible().unwrap_or(false)) {
        dialog = dialog.set_parent(&w);
    }
    Some(dialog)
}

/// For a dialog the UI opens itself: called right before it. False: one is open already.
#[tauri::command]
pub fn file_dialog_front() -> bool {
    !crate::bridge::in_client() || front()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TextFile {
    text: String,
    /// Larger than asked for: not read.
    too_big: bool,
}

/// Lets the player choose a .json file and reads it, up to `max` bytes. None: nothing chosen.
#[tauri::command]
pub async fn json_file_open(app: tauri::AppHandle, label: String, max: u64) -> AppResult<Option<TextFile>> {
    tauri::async_runtime::spawn_blocking(move || -> AppResult<Option<TextFile>> {
        let Some(file) = builder(&app).and_then(|d| d.add_filter(label, &["json"]).blocking_pick_file()) else { return Ok(None) };
        let path = file.into_path().map_err(|e| err(e.to_string()))?;
        if std::fs::metadata(&path).map_err(|e| err(e.to_string()))?.len() > max {
            return Ok(Some(TextFile { text: String::new(), too_big: true }));
        }
        let raw = std::fs::read(&path).map_err(|e| err(e.to_string()))?;
        Ok(Some(TextFile { text: String::from_utf8_lossy(&raw).trim_start_matches('\u{feff}').to_string(), too_big: false }))
    })
    .await
    .map_err(|e| err(e.to_string()))?
}

/// Saves `text` as a .json file where the player chooses. False: nothing chosen.
#[tauri::command]
pub async fn json_file_save(app: tauri::AppHandle, label: String, name: String, text: String) -> AppResult<bool> {
    save(app, label, "json", name, text).await
}

/// The same for a .txt file.
#[tauri::command]
pub async fn text_file_save(app: tauri::AppHandle, label: String, name: String, text: String) -> AppResult<bool> {
    save(app, label, "txt", name, text).await
}

async fn save(app: tauri::AppHandle, label: String, kind: &'static str, name: String, text: String) -> AppResult<bool> {
    tauri::async_runtime::spawn_blocking(move || -> AppResult<bool> {
        let Some(file) = builder(&app).and_then(|d| d.add_filter(label, &[kind]).set_file_name(name).blocking_save_file()) else { return Ok(false) };
        let path = file.into_path().map_err(|e| err(e.to_string()))?;
        std::fs::write(path, text).map_err(|e| err(e.to_string()))?;
        Ok(true)
    })
    .await
    .map_err(|e| err(e.to_string()))?
}

/// Lets the player choose a folder, starting in `start`. None: nothing chosen.
#[tauri::command]
pub async fn folder_pick(app: tauri::AppHandle, title: String, start: Option<String>) -> AppResult<Option<String>> {
    tauri::async_runtime::spawn_blocking(move || -> AppResult<Option<String>> {
        let Some(mut dialog) = builder(&app) else { return Ok(None) };
        dialog = dialog.set_title(title);
        // The client writes its paths with forward slashes, which Windows' dialog doesn't take.
        if let Some(dir) = start.map(|s| std::path::PathBuf::from(s.replace('/', "\\"))).filter(|d| d.is_dir()) {
            dialog = dialog.set_directory(dir);
        }
        let Some(folder) = dialog.blocking_pick_folder() else { return Ok(None) };
        Ok(Some(folder.into_path().map_err(|e| err(e.to_string()))?.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|e| err(e.to_string()))?
}

#[cfg(not(windows))]
fn front() -> bool {
    true
}

/// Waits for the dialog about to open and puts it in front of the client. The client isn't locked
/// meanwhile, so the button can be pressed again: false then, with the open dialog brought forward.
#[cfg(windows)]
fn front() -> bool {
    if let Some(open) = win::dialogs().first() {
        win::over_client(*open);
        return false;
    }
    std::thread::spawn(move || {
        for _ in 0..250 {
            std::thread::sleep(std::time::Duration::from_millis(20));
            if let Some(dialog) = win::dialogs().first().copied() {
                return win::over_client(dialog);
            }
        }
    });
    true
}

#[cfg(windows)]
mod win {
    use windows_sys::Win32::Foundation::{BOOL, HWND, LPARAM, RECT};
    use windows_sys::Win32::System::Threading::{AttachThreadInput, GetCurrentProcessId, GetCurrentThreadId};
    use windows_sys::Win32::UI::WindowsAndMessaging::*;

    unsafe extern "system" fn collect(hwnd: HWND, list: LPARAM) -> BOOL {
        let mut pid = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == GetCurrentProcessId() && IsWindowVisible(hwnd) != 0 {
            let mut class = [0u16; 16];
            let n = GetClassNameW(hwnd, class.as_mut_ptr(), class.len() as i32).max(0) as usize;
            // Every standard dialog's class.
            if String::from_utf16_lossy(&class[..n]) == "#32770" {
                (*(list as *mut Vec<isize>)).push(hwnd as isize);
            }
        }
        1
    }

    /// This app's dialogs on screen.
    pub fn dialogs() -> Vec<isize> {
        let mut list: Vec<isize> = Vec::new();
        // SAFETY: `list` outlives the call, which runs `collect` before it returns.
        unsafe { EnumWindows(Some(collect), &mut list as *mut Vec<isize> as LPARAM) };
        list
    }

    pub fn over_client(dialog: isize) {
        let dialog = dialog as HWND;
        let class: Vec<u16> = "RCLIENT\0".encode_utf16().collect();
        // SAFETY: plain window calls; a window that is gone meanwhile makes them fail, nothing more.
        unsafe {
            let client = FindWindowW(class.as_ptr(), std::ptr::null());
            if !client.is_null() && IsIconic(client) == 0 {
                // Owned by the client's window it stays above it. Set afterwards and not given when it
                // opens: then Windows would lock the client's window until the dialog closes, and it
                // would stay locked if Hexcore were gone by then.
                SetWindowLongPtrW(dialog, GWLP_HWNDPARENT, client as isize);
                let (mut c, mut d): (RECT, RECT) = (std::mem::zeroed(), std::mem::zeroed());
                // On another screen, or beside the client: over its middle.
                if GetWindowRect(client, &mut c) != 0 && GetWindowRect(dialog, &mut d) != 0 && (d.left >= c.right || d.right <= c.left || d.top >= c.bottom || d.bottom <= c.top) {
                    let (x, y) = ((c.left + c.right - (d.right - d.left)) / 2, (c.top + c.bottom - (d.bottom - d.top)) / 2);
                    SetWindowPos(dialog, std::ptr::null_mut(), x, y.max(c.top), 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
                }
            }
            // Windows lets only the program in front hand the focus on: joined to its input for a moment.
            let me = GetCurrentThreadId();
            let ahead = GetWindowThreadProcessId(GetForegroundWindow(), std::ptr::null_mut());
            let joined = ahead != 0 && ahead != me && AttachThreadInput(me, ahead, 1) != 0;
            SetWindowPos(dialog, HWND_TOP, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE);
            let focused = SetForegroundWindow(dialog) != 0;
            if joined {
                AttachThreadInput(me, ahead, 0);
            }
            log::info!("file dialog over the client: focused {focused}");
        }
    }
}
