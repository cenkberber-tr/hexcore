//! The main window: its size, its place between runs, Ctrl+R and the UI scale.
//!
//! Like the League client, the window has fixed sizes, chosen in Settings:
//! 1024×576, 1280×720 or 1600×900, plus full screen (which the client doesn't
//! have). It can't be resized by hand. The UI is laid out for 1280×720 and the
//! webview's zoom scales it to the window, so every page keeps the client's
//! proportions: 0.8 at 1024×576, 1.25 at 1600×900. In full screen the smaller
//! side decides the zoom and the layout fills the rest of the screen.

use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{LogicalSize, Manager, PhysicalPosition, PhysicalSize, Size};

/// Whether the window is in "full screen" now: a borderless window over the monitor's work
/// area (windowed full screen, the taskbar stays), not the OS full screen.
static FULL: AtomicBool = AtomicBool::new(false);

use crate::error::{AppError, AppResult};

/// The size the UI is laid out for, in logical pixels (the client's default).
const DESIGN_W: f64 = 1280.0;
const DESIGN_H: f64 = 720.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WindowMode {
    Small,
    Medium,
    Large,
    Full,
}

impl WindowMode {
    pub const ALL: [WindowMode; 4] = [WindowMode::Small, WindowMode::Medium, WindowMode::Large, WindowMode::Full];

    /// As the frontend's `windowSize` setting spells it.
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "1024x576" => Some(Self::Small),
            "1280x720" => Some(Self::Medium),
            "1600x900" => Some(Self::Large),
            "full" => Some(Self::Full),
            _ => None,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Self::Small => "1024x576",
            Self::Medium => "1280x720",
            Self::Large => "1600x900",
            Self::Full => "full",
        }
    }

    /// Logical size of a windowed mode.
    fn size(self) -> Option<(f64, f64)> {
        match self {
            Self::Small => Some((1024.0, 576.0)),
            Self::Medium => Some((1280.0, 720.0)),
            Self::Large => Some((1600.0, 900.0)),
            Self::Full => None,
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

/// The monitor's work area (taskbar excluded) in logical pixels.
fn work_area(w: &tauri::WebviewWindow) -> Option<(f64, f64)> {
    let m = w.current_monitor().ok().flatten().or_else(|| w.primary_monitor().ok().flatten())?;
    let scale = m.scale_factor();
    let area = m.work_area();
    Some((area.size.width as f64 / scale, area.size.height as f64 / scale))
}

/// Whether a mode fits on the window's monitor (full screen always does).
fn fits(mode: WindowMode, area: Option<(f64, f64)>) -> bool {
    match (mode.size(), area) {
        (Some((w, h)), Some((aw, ah))) => w <= aw && h <= ah,
        _ => true,
    }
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
    // Windowed full screen: no OS full screen (games and alt-tab treat it as a normal window).
    w.set_fullscreen(false).map_err(fail)?;
    let was_full = FULL.swap(mode.size().is_none(), Ordering::Relaxed);
    match mode.size() {
        None => {
            let monitor = w.current_monitor().ok().flatten().or_else(|| w.primary_monitor().ok().flatten());
            match monitor {
                Some(m) => {
                    let area = m.work_area();
                    w.set_size(Size::Physical(PhysicalSize::new(area.size.width, area.size.height))).map_err(fail)?;
                    w.set_position(PhysicalPosition::new(area.position.x, area.position.y)).map_err(fail)?;
                    // The window keeps an invisible frame (8px left, 1px top on Windows 11): move
                    // it by that much so the page itself covers the work area exactly.
                    if let (Ok(outer), Ok(inner)) = (w.outer_position(), w.inner_position()) {
                        let (dx, dy) = (inner.x - outer.x, inner.y - outer.y);
                        if dx != 0 || dy != 0 {
                            w.set_position(PhysicalPosition::new(area.position.x - dx, area.position.y - dy)).map_err(fail)?;
                        }
                    }
                }
                None => w.set_fullscreen(true).map_err(fail)?,
            }
        }
        Some((width, height)) => {
            w.set_size(Size::Logical(LogicalSize::new(width, height))).map_err(fail)?;
            // Coming out of full screen, or a bigger size now running off the screen: center it.
            if was_full || !on_screen(w) {
                center_in_work_area(w);
            }
        }
    }
    apply_zoom(w, mode);
    set_square_corners(w, mode == WindowMode::Full);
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
        .find(|m| m.size().is_some_and(|(mw, mh)| same(mw, lw) && same(mh, lh)));
    let mut mode = if FULL.load(Ordering::Relaxed) { WindowMode::Full } else { saved_mode() };
    if let Some(m) = matched {
        if m != mode || mode == WindowMode::Full {
            mode = apply_mode(&w, m)?;
        }
    } else if mode == WindowMode::Full {
        // Full screen already covers the client: nothing to line up.
        return Ok(Some(mode.name().to_string()));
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
    let bytes: u64 = tree.iter().filter_map(|pid| sys.process(*pid)).map(|p| p.memory()).sum();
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
    let mode = apply_mode(&w, saved_mode())?;
    if mode != WindowMode::Full {
        center_in_work_area(&w);
    }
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
    let w = tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?
        .data_directory(crate::paths::root().join("webview"))
        .visible(false)
        .build()?;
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
            if window.is_minimized().unwrap_or(false) || FULL.load(Ordering::Relaxed) {
                return;
            }
            if let Ok(p) = window.outer_position() {
                *window.state::<WindowStateStore>().0.lock().unwrap() = Some(SavedPlace { x: p.x, y: p.y });
            }
        }
        // Moving to a monitor with another scale changes the size in pixels: keep the zoom right.
        tauri::WindowEvent::ScaleFactorChanged { .. } => {
            if let Some(w) = window.app_handle().get_webview_window("main") {
                // Full screen also refills the new monitor's work area.
                if FULL.load(Ordering::Relaxed) {
                    let _ = apply_mode(&w, WindowMode::Full);
                } else {
                    apply_zoom(&w, saved_mode());
                }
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

/// The UI scale for a mode. Windowed modes have exact factors; full screen fits 1280×720 into
/// the work area (the smaller side decides, so nothing is cut off).
fn zoom_for(mode: WindowMode, screen: Option<(f64, f64)>) -> f64 {
    let (w, h) = match (mode.size(), screen) {
        (Some(size), _) => size,
        (None, Some(size)) => size,
        (None, None) => (DESIGN_W, DESIGN_H),
    };
    let z = (w / DESIGN_W).min(h / DESIGN_H);
    // Hundredths, so the page is never drawn at an odd factor.
    (z * 100.0).round().clamp(50.0, 400.0) / 100.0
}

/// Scale the UI for a mode (full screen measures the monitor's work area).
fn apply_zoom(w: &tauri::WebviewWindow, mode: WindowMode) {
    let screen = work_area(w);
    let zoom = zoom_for(mode, screen);
    match w.set_zoom(zoom) {
        Ok(()) => log::debug!("UI zoom {zoom} ({})", mode.name()),
        Err(e) => log::warn!("could not set the UI zoom: {e}"),
    }
}

#[cfg(test)]
mod tests {
    use super::{fits, zoom_for, WindowMode};

    #[test]
    fn modes_round_trip() {
        for m in WindowMode::ALL {
            assert_eq!(WindowMode::parse(m.name()), Some(m));
        }
        assert_eq!(WindowMode::parse("800x600"), None);
    }

    #[test]
    fn zoom_per_mode() {
        assert_eq!(zoom_for(WindowMode::Small, None), 0.8);
        assert_eq!(zoom_for(WindowMode::Medium, None), 1.0);
        assert_eq!(zoom_for(WindowMode::Large, None), 1.25);
        assert_eq!(zoom_for(WindowMode::Full, Some((1920.0, 1080.0))), 1.5);
        // Wider than 16:9: the height decides.
        assert_eq!(zoom_for(WindowMode::Full, Some((2560.0, 1080.0))), 1.5);
        assert_eq!(zoom_for(WindowMode::Full, Some((1454.5, 818.2))), 1.14);
    }

    #[test]
    fn sizes_must_fit_the_work_area() {
        let laptop = Some((1536.0, 816.0));
        assert!(fits(WindowMode::Medium, laptop));
        assert!(!fits(WindowMode::Large, laptop));
        assert!(fits(WindowMode::Full, laptop));
    }
}

/// Windows 11 rounds window corners; in windowed full screen the window fills the work area,
/// so its corners stay square there (the other sizes keep the system's rounding).
#[cfg(windows)]
fn set_square_corners(w: &tauri::WebviewWindow, square: bool) {
    use windows_sys::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DEFAULT, DWMWCP_DONOTROUND};
    let Ok(hwnd) = w.hwnd() else { return };
    let pref = if square { DWMWCP_DONOTROUND } else { DWMWCP_DEFAULT };
    // Fails harmlessly on Windows 10, which has no rounded corners.
    unsafe {
        DwmSetWindowAttribute(hwnd.0 as _, DWMWA_WINDOW_CORNER_PREFERENCE as u32, &pref as *const _ as *const _, std::mem::size_of_val(&pref) as u32);
    }
}

#[cfg(not(windows))]
fn set_square_corners(_w: &tauri::WebviewWindow, _square: bool) {}
