//! The main window: its size, its place between runs, Ctrl+R and the UI scale.
//!
//! Like the League client, the window has fixed sizes, chosen in Settings:
//! 1024×576, 1280×720 or 1600×900. It can't be resized by hand. The UI is laid
//! out for 1280×720 and the webview's zoom scales it to the window, so every
//! page keeps the client's proportions: 0.8 at 1024×576, 1.25 at 1600×900.

use serde::Serialize;

use tauri::{LogicalSize, Manager, PhysicalPosition, Size};

use crate::error::{AppError, AppResult};

/// The size the UI is laid out for, in logical pixels (the client's default).
const DESIGN_W: f64 = 1280.0;
const DESIGN_H: f64 = 720.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WindowMode {
    Small,
    Medium,
    Large,
}

impl WindowMode {
    pub const ALL: [WindowMode; 3] = [WindowMode::Small, WindowMode::Medium, WindowMode::Large];

    /// As the frontend's `windowSize` setting spells it.
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "1024x576" => Some(Self::Small),
            "1280x720" => Some(Self::Medium),
            "1600x900" => Some(Self::Large),
            // Full screen was offered before Hexcore moved inside the client: the largest size now.
            "full" => Some(Self::Large),
            _ => None,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Self::Small => "1024x576",
            Self::Medium => "1280x720",
            Self::Large => "1600x900",
        }
    }

    /// Logical size of the mode.
    fn size(self) -> (f64, f64) {
        match self {
            Self::Small => (1024.0, 576.0),
            Self::Medium => (1280.0, 720.0),
            Self::Large => (1600.0, 900.0),
        }
    }
}

/// A value from settings.json (the frontend writes it).
fn saved_setting(key: &str) -> Option<serde_json::Value> {
    let raw = std::fs::read_to_string(crate::paths::root().join("settings.json")).ok()?;
    serde_json::from_str::<serde_json::Value>(&raw).ok()?.get(key).cloned()
}

/// The window size saved in settings, 1280×720 if none.
fn saved_mode() -> WindowMode {
    saved_setting("windowSize").and_then(|m| m.as_str().and_then(WindowMode::parse)).unwrap_or(WindowMode::Medium)
}

/// The mode the window is in: a smaller one than the setting's where that didn't fit.
static APPLIED: std::sync::Mutex<Option<WindowMode>> = std::sync::Mutex::new(None);

/// The monitor's work area (taskbar excluded) in logical pixels.
fn work_area(w: &tauri::WebviewWindow) -> Option<(f64, f64)> {
    let m = w.current_monitor().ok().flatten().or_else(|| w.primary_monitor().ok().flatten())?;
    let scale = m.scale_factor();
    let area = m.work_area();
    Some((area.size.width as f64 / scale, area.size.height as f64 / scale))
}

/// Whether a mode fits on the window's monitor.
fn fits(mode: WindowMode, area: Option<(f64, f64)>) -> bool {
    let (w, h) = mode.size();
    area.is_none_or(|(aw, ah)| w <= aw && h <= ah)
}

/// Put the window in a mode. A windowed mode that doesn't fit the monitor falls back to the
/// biggest one that does. Returns the mode used.
fn apply_mode(w: &tauri::WebviewWindow, wanted: WindowMode) -> AppResult<WindowMode> {
    let fail = |e: tauri::Error| AppError::InvalidRequest(e.to_string());
    let area = work_area(w);
    let mode = if fits(wanted, area) {
        wanted
    } else {
        [WindowMode::Large, WindowMode::Medium, WindowMode::Small].into_iter().find(|m| fits(*m, area)).unwrap_or(WindowMode::Small)
    };
    w.set_fullscreen(false).map_err(fail)?;
    let (width, height) = mode.size();
    w.set_size(Size::Logical(LogicalSize::new(width, height))).map_err(fail)?;
    // A bigger size now running off the screen: center it.
    if !on_screen(w) {
        center_in_work_area(w);
    }
    *APPLIED.lock().unwrap() = Some(mode);
    apply_zoom(w, mode);
    log::info!("window size {}", mode.name());
    Ok(mode)
}

fn center_in_work_area(w: &tauri::WebviewWindow) {
    let monitor = w.current_monitor().ok().flatten().or_else(|| w.primary_monitor().ok().flatten());
    let (Some(m), Ok(outer)) = (monitor, w.outer_size()) else {
        let _ = w.center();
        return;
    };
    let area = m.work_area();
    let x = area.position.x + (area.size.width as i32 - outer.width as i32).max(0) / 2;
    let y = area.position.y + (area.size.height as i32 - outer.height as i32).max(0) / 2;
    let _ = w.set_position(PhysicalPosition::new(x, y));
}

/// Whether the whole window is inside one monitor.
fn on_screen(w: &tauri::WebviewWindow) -> bool {
    let (Ok(p), Ok(z)) = (w.outer_position(), w.outer_size()) else { return true };
    w.available_monitors().unwrap_or_default().iter().any(|m| {
        let (mp, mz) = (m.position(), m.size());
        p.x >= mp.x && p.y >= mp.y && p.x + z.width as i32 <= mp.x + mz.width as i32 && p.y + z.height as i32 <= mp.y + mz.height as i32
    })
}

/// Settings › Window size.
#[tauri::command]
pub fn window_set_size(app: tauri::AppHandle, size: String) -> AppResult<String> {
    let w = app.get_webview_window("main").ok_or_else(|| AppError::InvalidRequest("no main window".into()))?;
    let mode = WindowMode::parse(&size).ok_or_else(|| AppError::InvalidRequest(format!("unknown window size {size}")))?;
    Ok(apply_mode(&w, mode)?.name().to_string())
}

/// Settings › Always on top: the window stays above other windows (games in exclusive
/// full screen still cover it).
#[tauri::command]
pub fn window_set_on_top(app: tauri::AppHandle, on: bool) -> AppResult<()> {
    let w = app.get_webview_window("main").ok_or_else(|| AppError::InvalidRequest("no main window".into()))?;
    w.set_always_on_top(on).map_err(|e| AppError::InvalidRequest(e.to_string()))?;
    Ok(())
}

/// Champion select started: the client brings its window forward, so Hexcore comes back over
/// it (Settings › Bring Hexcore forward in champion select). Windows won't hand focus to a
/// background window on request, so the window is made topmost for a moment, which lifts it
/// above the client, then returns to the user's Always on top setting.
#[tauri::command]
pub fn window_bring_to_front(app: tauri::AppHandle, keep_on_top: bool) -> AppResult<()> {
    // Hexcore is shown inside the client: it is already where the client is.
    if crate::bridge::in_client() {
        return Ok(());
    }
    let w = app.get_webview_window("main").ok_or_else(|| AppError::InvalidRequest("no main window".into()))?;
    let _ = w.unminimize();
    let _ = w.show();
    let _ = w.set_always_on_top(true);
    let _ = w.set_focus();
    if !keep_on_top {
        w.set_always_on_top(false).map_err(|e| AppError::InvalidRequest(e.to_string()))?;
    }
    Ok(())
}

/// Hexcore inside the client: its top bar moves the client's window. The client's window is
/// put into Windows' own move mode while the mouse button is still down, as a title bar does.
#[tauri::command]
pub fn client_window_drag() -> AppResult<()> {
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::UI::WindowsAndMessaging::{FindWindowW, PostMessageW, SC_MOVE, WM_SYSCOMMAND};
        const HTCAPTION: usize = 2;
        let class: Vec<u16> = "RCLIENT".encode_utf16().chain(std::iter::once(0)).collect();
        let hwnd = FindWindowW(class.as_ptr(), std::ptr::null());
        if !hwnd.is_null() {
            PostMessageW(hwnd, WM_SYSCOMMAND, SC_MOVE as usize | HTCAPTION, 0);
        }
    }
    Ok(())
}

/// The client's main window (LeagueClientUx draws it as class "RCLIENT"), as a screen
/// rectangle in physical pixels: left, top, width, height. None while it is closed or minimized.
#[cfg(windows)]
fn client_window_rect() -> Option<(i32, i32, u32, u32)> {
    use windows_sys::Win32::Foundation::RECT;
    use windows_sys::Win32::UI::WindowsAndMessaging::{FindWindowW, GetWindowRect, IsIconic, IsWindowVisible};
    let class: Vec<u16> = "RCLIENT".encode_utf16().chain(std::iter::once(0)).collect();
    unsafe {
        let hwnd = FindWindowW(class.as_ptr(), std::ptr::null());
        if hwnd.is_null() || IsIconic(hwnd) != 0 || IsWindowVisible(hwnd) == 0 {
            return None;
        }
        let mut r = RECT { left: 0, top: 0, right: 0, bottom: 0 };
        if GetWindowRect(hwnd, &mut r) == 0 || r.right <= r.left || r.bottom <= r.top {
            return None;
        }
        Some((r.left, r.top, (r.right - r.left) as u32, (r.bottom - r.top) as u32))
    }
}

#[cfg(not(windows))]
fn client_window_rect() -> Option<(i32, i32, u32, u32)> {
    None
}

/// Settings › Sit over the client: Hexcore's page is put exactly where the client's window is.
/// The client's three sizes are Hexcore's too: a client at one of them gives Hexcore that size
/// (saved as the Window size); any other size keeps Hexcore's and lines up the top-left corners.
/// Returns the window size used, or None when the client's window isn't on screen.
#[tauri::command]
pub fn window_match_client(app: tauri::AppHandle) -> AppResult<Option<String>> {
    if crate::bridge::in_client() {
        return Ok(None);
    }
    let w = app.get_webview_window("main").ok_or_else(|| AppError::InvalidRequest("no main window".into()))?;
    let Some((x, y, width, height)) = client_window_rect() else { return Ok(None) };
    let fail = |e: tauri::Error| AppError::InvalidRequest(e.to_string());
    let _ = w.unminimize();
    // The client's size in logical pixels on the monitor it sits on.
    let scale = w
        .available_monitors()
        .unwrap_or_default()
        .into_iter()
        .find(|m| {
            let (p, z) = (m.position(), m.size());
            x >= p.x && y >= p.y && x < p.x + z.width as i32 && y < p.y + z.height as i32
        })
        .map(|m| m.scale_factor())
        .unwrap_or_else(|| w.scale_factor().unwrap_or(1.0));
    let (lw, lh) = (width as f64 / scale, height as f64 / scale);
    let same = |a: f64, b: f64| (a - b).abs() <= 2.0;
    let matched = [WindowMode::Small, WindowMode::Medium, WindowMode::Large]
        .into_iter()
        .find(|m| {
            let (mw, mh) = m.size();
            same(mw, lw) && same(mh, lh)
        });
    let mut mode = saved_mode();
    if let Some(m) = matched {
        if m != mode {
            mode = apply_mode(&w, m)?;
        }
    }
    // Line up the page, not the invisible frame around it.
    w.set_position(PhysicalPosition::new(x, y)).map_err(fail)?;
    if let (Ok(outer), Ok(inner)) = (w.outer_position(), w.inner_position()) {
        let (dx, dy) = (inner.x - outer.x, inner.y - outer.y);
        if dx != 0 || dy != 0 {
            w.set_position(PhysicalPosition::new(x - dx, y - dy)).map_err(fail)?;
        }
    }
    Ok(Some(mode.name().to_string()))
}

/// A process's own memory in bytes, without what it shares with others: the figure Task Manager
/// shows. WebView2's processes share most of their code, so adding up whole working sets counts
/// it many times over (659 MB where 273 were in use). None on a Windows without this counter.
fn private_memory(pid: u32) -> Option<u64> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::ProcessStatus::{K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS_EX2};
    use windows_sys::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    // SAFETY: plain Win32 calls; the struct is ours, zeroed, and passed with its real size.
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return None;
        }
        let mut c: PROCESS_MEMORY_COUNTERS_EX2 = std::mem::zeroed();
        let size = std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX2>() as u32;
        c.cb = size;
        let ok = K32GetProcessMemoryInfo(process, std::ptr::from_mut(&mut c).cast(), size) != 0;
        CloseHandle(process);
        (ok && c.PrivateWorkingSetSize > 0).then_some(c.PrivateWorkingSetSize as u64)
    }
}

/// While Hexcore shows inside the client its own window is hidden with nothing drawn in it, yet its
/// WebView2 holds on to all it used. `on` asks it to give back what it can; what still runs there
/// (automation, the tray) goes on. Older WebView2 versions don't know the call: nothing changes.
pub fn save_memory<R: tauri::Runtime>(window: &tauri::WebviewWindow<R>, on: bool) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL};
    use windows_core::Interface;
    let _ = window.with_webview(move |view| {
        let level = if on { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
        // SAFETY: COM calls on the webview's own thread, on objects Tauri keeps alive during them.
        let done = unsafe { view.controller().CoreWebView2().and_then(|v| v.cast::<ICoreWebView2_19>()).and_then(|v| v.SetMemoryUsageTargetLevel(level)) };
        match done {
            Ok(()) => log::info!("own window's memory target: {}", if on { "low" } else { "normal" }),
            Err(e) => log::info!("own window's memory target can't be set: {e}"),
        }
    });
}

/// Settings › Caching mode: the memory Hexcore uses, in MB. The app's own process and the
/// WebView2 processes under it (browser, renderer and GPU processes hold the pages), as Task
/// Manager adds them up for the app. Only WebView2: the client opened by Quick Sign-in is a
/// child of Hexcore too, and its gigabytes are not Hexcore's.
#[tauri::command]
pub fn app_memory_mb() -> u64 {
    use std::collections::HashSet;
    let mut sys = sysinfo::System::new();
    sys.refresh_processes_specifics(
        sysinfo::ProcessesToUpdate::All,
        true,
        sysinfo::ProcessRefreshKind::nothing().with_memory(),
    );
    let me = sysinfo::Pid::from_u32(std::process::id());
    let mut tree: HashSet<sysinfo::Pid> = HashSet::from([me]);
    // Parents come in any order: sweep until no new child is found.
    loop {
        let before = tree.len();
        for (pid, p) in sys.processes() {
            let webview = p.name().to_string_lossy().to_ascii_lowercase().starts_with("msedgewebview2");
            if let Some(parent) = p.parent() {
                if webview && tree.contains(&parent) && !tree.contains(pid) {
                    tree.insert(*pid);
                }
            }
        }
        if tree.len() == before {
            break;
        }
    }
    let bytes: u64 = tree.iter().filter_map(|pid| sys.process(*pid)).map(|p| private_memory(p.pid().as_u32()).unwrap_or_else(|| p.memory())).sum();
    bytes / (1024 * 1024)
}

#[derive(Serialize)]
pub struct WindowSizeOption {
    size: &'static str,
    /// False when the window wouldn't fit on this monitor.
    fits: bool,
}

/// The sizes Settings offers, and which of them fit on the window's monitor.
#[tauri::command]
pub fn window_sizes(app: tauri::AppHandle) -> Vec<WindowSizeOption> {
    let area = app.get_webview_window("main").and_then(|w| work_area(&w));
    WindowMode::ALL.iter().map(|m| WindowSizeOption { size: m.name(), fits: fits(*m, area) }).collect()
}

/// Ctrl+R: the window back to its size (from settings), centered, and the UI redrawn. Helps
/// when a resolution or DPI change left the window off-screen or half-drawn.
#[tauri::command]
pub fn window_reset(app: tauri::AppHandle) -> AppResult<()> {
    // Hexcore is shown inside the client: its own window stays put away.
    if crate::bridge::in_client() {
        return Ok(());
    }
    let w = app.get_webview_window("main").ok_or_else(|| AppError::InvalidRequest("no main window".into()))?;
    let _ = w.unminimize();
    let _ = w.show();
    apply_mode(&w, saved_mode())?;
    center_in_work_area(&w);
    let _ = w.set_focus();
    w.reload().map_err(|e| AppError::InvalidRequest(e.to_string()))?;
    Ok(())
}

// ---------------------------------------------------------------------------
// The window's place between runs, kept in data\window-state.json.

#[derive(serde::Serialize, serde::Deserialize, Clone, Copy, Debug)]
struct SavedPlace {
    /// Outer position, physical pixels, of the windowed (not full screen) window.
    x: i32,
    y: i32,
}

/// The main window's last place, written to disk when the app closes.
#[derive(Default)]
pub struct WindowStateStore(std::sync::Mutex<Option<SavedPlace>>);

fn state_path() -> std::path::PathBuf {
    crate::paths::root().join("window-state.json")
}

/// Create the main window from tauri.conf.json (where it has `create: false`), with its
/// WebView2 profile in the data folder, at its saved size and place.
pub fn create_main(app: &tauri::App) -> tauri::Result<()> {
    let Some(config) = app.config().app.windows.iter().find(|w| w.label == "main").cloned() else {
        return Ok(());
    };
    let mut builder = tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?
        .data_directory(crate::paths::root().join("webview"))
        .visible(false);
    if let Some(args) = crate::display::browser_args() {
        builder = builder.additional_browser_args(&args);
    }
    let w = builder.build()?;
    restore_place(&w);
    if let Err(e) = apply_mode(&w, saved_mode()) {
        log::warn!("could not set the window size: {e}");
    }
    if saved_setting("alwaysOnTop").and_then(|v| v.as_bool()).unwrap_or(false) {
        let _ = w.set_always_on_top(true);
    }
    w.show()?;
    Ok(())
}

fn restore_place(w: &tauri::WebviewWindow) {
    let Some(s) = std::fs::read_to_string(state_path()).ok().and_then(|raw| serde_json::from_str::<SavedPlace>(&raw).ok()) else {
        return;
    };
    let _ = w.set_position(PhysicalPosition::new(s.x, s.y));
    // The monitor may have been unplugged or rearranged since.
    if !on_screen(w) {
        center_in_work_area(w);
        return;
    }
    *w.state::<WindowStateStore>().0.lock().unwrap() = Some(s);
}

/// Follow moves of the main window (in memory; `persist` writes it).
pub fn track(window: &tauri::Window, event: &tauri::WindowEvent) {
    if window.label() != "main" {
        return;
    }
    match event {
        tauri::WindowEvent::Moved(_) => {
            if window.is_minimized().unwrap_or(false) {
                return;
            }
            if let Ok(p) = window.outer_position() {
                *window.state::<WindowStateStore>().0.lock().unwrap() = Some(SavedPlace { x: p.x, y: p.y });
            }
        }
        // Moving to a monitor with another scale changes the size in pixels: keep the zoom right.
        tauri::WindowEvent::ScaleFactorChanged { .. } => {
            if let Some(w) = window.app_handle().get_webview_window("main") {
                let mode = *APPLIED.lock().unwrap();
                apply_zoom(&w, mode.unwrap_or_else(saved_mode));
            }
        }
        tauri::WindowEvent::CloseRequested { .. } => persist(window.app_handle()),
        _ => {}
    }
}

/// Write the main window's place to disk.
pub fn persist(app: &tauri::AppHandle) {
    let Some(s) = *app.state::<WindowStateStore>().0.lock().unwrap() else { return };
    if let Ok(json) = serde_json::to_string(&s) {
        let _ = std::fs::write(state_path(), json);
    }
}

// ---------------------------------------------------------------------------
// UI scale

/// The UI scale for a mode: its size over 1280×720.
fn zoom_for(mode: WindowMode) -> f64 {
    let (w, h) = mode.size();
    let z = (w / DESIGN_W).min(h / DESIGN_H);
    // Hundredths, so the page is never drawn at an odd factor.
    (z * 100.0).round().clamp(50.0, 400.0) / 100.0
}

/// Scale the UI for a mode.
fn apply_zoom(w: &tauri::WebviewWindow, mode: WindowMode) {
    let zoom = zoom_for(mode);
    match w.set_zoom(zoom) {
        Ok(()) => log::debug!("UI zoom {zoom} ({})", mode.name()),
        Err(e) => log::warn!("could not set the UI zoom: {e}"),
    }
}

#[cfg(test)]
mod tests {
    use super::{private_memory, fits, zoom_for, WindowMode};

    #[test]
    fn modes_round_trip() {
        for m in WindowMode::ALL {
            assert_eq!(WindowMode::parse(m.name()), Some(m));
        }
        assert_eq!(WindowMode::parse("800x600"), None);
        // The old full screen setting opens at the largest size.
        assert_eq!(WindowMode::parse("full"), Some(WindowMode::Large));
    }

    #[test]
    fn own_memory_leaves_out_what_is_shared() {
        let own = private_memory(std::process::id()).unwrap_or(0);
        assert!(own > 0 && own < 4 * 1024 * 1024 * 1024);
        assert_eq!(private_memory(u32::MAX), None);
    }

    #[test]
    fn zoom_per_mode() {
        assert_eq!(zoom_for(WindowMode::Small), 0.8);
        assert_eq!(zoom_for(WindowMode::Medium), 1.0);
        assert_eq!(zoom_for(WindowMode::Large), 1.25);
    }

    #[test]
    fn sizes_must_fit_the_work_area() {
        let laptop = Some((1536.0, 816.0));
        assert!(fits(WindowMode::Medium, laptop));
        assert!(!fits(WindowMode::Large, laptop));
    }
}
