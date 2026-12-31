//! A window that stays blank is noticed and repaired. The page reports when it is up
//! (`ui_report`, from src/boot.tsx). One that doesn't, or that never gets to draw, is started
//! once more as it was: the first start after an update can be slow by itself. Only then Hexcore
//! does without the graphics card (a missing or broken driver is the usual reason); if that
//! doesn't help either, Windows' WebView2 runtime needs repair and a message says so.
//! The tray menu has the same switch, for a window that is blank while the page believes it draws.
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use tauri::AppHandle;
use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, IDYES, MB_ICONWARNING, MB_SETFOREGROUND, MB_YESNO};

/// A start on a slow disk must fit in here.
const PATIENCE: Duration = Duration::from_secs(40);
/// A version's first start: its files are read and scanned for the first time, WebView2 may set itself up.
const FIRST_PATIENCE: Duration = Duration::from_secs(90);
/// On screen this long without a complaint, and the page is taken to draw (it waits 15 s itself).
const SETTLED: Duration = Duration::from_secs(30);
/// What wry passes by itself, which own arguments replace.
const DEFAULT_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required";
const REPAIR_PAGE: &str = "https://developer.microsoft.com/microsoft-edge/webview2/consumer/";

static UP: AtomicBool = AtomicBool::new(false);
static REPAIRING: AtomicBool = AtomicBool::new(false);

/// This file holds the version that had to do without the graphics card: the next one tries again.
fn flag() -> PathBuf {
    crate::paths::root().join("display-safe")
}

/// The last version whose page came up.
fn came_up() -> PathBuf {
    crate::paths::root().join("display-up")
}

/// The version that was started once more after its page stayed away.
fn started_again() -> PathBuf {
    crate::paths::root().join("display-again")
}

fn names_this_version(file: PathBuf) -> bool {
    std::fs::read_to_string(file).is_ok_and(|v| v.trim() == env!("CARGO_PKG_VERSION"))
}

fn write_version(file: PathBuf) -> bool {
    std::fs::write(file, env!("CARGO_PKG_VERSION")).is_ok()
}

#[derive(Debug, PartialEq)]
enum Next {
    WithCard,
    WithoutCard,
    Broken,
}

/// What a page that stays away leads to. `needed_before`: an older version had to do without the
/// graphics card on this computer, so no time is lost on a second try with it.
fn next_try(safe: bool, again: bool, needed_before: bool) -> Next {
    if safe {
        Next::Broken
    } else if again || needed_before {
        Next::WithoutCard
    } else {
        Next::WithCard
    }
}

/// Whether Hexcore draws without the graphics card.
pub fn safe_mode() -> bool {
    names_this_version(flag())
}

fn set_safe_mode(on: bool) {
    let done = if on { std::fs::write(flag(), env!("CARGO_PKG_VERSION")) } else { std::fs::remove_file(flag()) };
    if let Err(e) = done {
        log::warn!("display mode not saved: {e}");
    }
}

/// The webview's arguments, when they differ from the usual ones.
pub fn browser_args() -> Option<String> {
    safe_mode().then(|| format!("{DEFAULT_ARGS} --disable-gpu"))
}

/// Windows shows itself in Turkish: for what is said before (or without) the page.
pub fn turkish() -> bool {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetUserDefaultUILanguage() -> u16;
    }
    // The primary language is the lower ten bits; 0x1f is Turkish.
    unsafe { GetUserDefaultUILanguage() & 0x3ff == 0x1f }
}

/// Started before the window is made: making it can hang as well.
pub fn watch(app: &AppHandle) {
    let webview = tauri::webview_version().unwrap_or_else(|e| format!("not found ({e})"));
    log::info!("Hexcore {}, WebView2 {webview}{}", env!("CARGO_PKG_VERSION"), if safe_mode() { ", without the graphics card" } else { "" });
    let app = app.clone();
    let first = !flag().exists() && !names_this_version(started_again()) && !names_this_version(came_up());
    std::thread::spawn(move || {
        std::thread::sleep(if first { FIRST_PATIENCE } else { PATIENCE });
        if !UP.load(Ordering::SeqCst) {
            log::error!("the page did not come up");
            repair(&app);
        }
    });
}

/// From the page: it is up, or it is on screen and never gets to draw.
#[tauri::command]
pub fn ui_report(app: AppHandle, stuck: bool) {
    if stuck {
        log::error!("the page is up but nothing is drawn");
        std::thread::spawn(move || repair(&app));
    } else if !UP.swap(true, Ordering::SeqCst) {
        log::info!("the page is up");
        write_version(came_up());
        std::thread::spawn(|| {
            std::thread::sleep(SETTLED);
            if REPAIRING.load(Ordering::SeqCst) {
                return;
            }
            // It draws: what earlier starts went through no longer counts.
            let _ = std::fs::remove_file(started_again());
            if !safe_mode() {
                let _ = std::fs::remove_file(flag());
            }
        });
    }
}

fn repair(app: &AppHandle) {
    if REPAIRING.swap(true, Ordering::SeqCst) {
        return;
    }
    match next_try(safe_mode(), names_this_version(started_again()), flag().exists()) {
        Next::Broken => return webview_broken(),
        // Without the note it would start again and again: then without the graphics card at once.
        Next::WithCard if write_version(started_again()) => {}
        _ => set_safe_mode(true),
    }
    restart(app);
}

/// The tray's switch: with or without the graphics card, the other way from now.
pub fn toggle(app: &AppHandle) {
    set_safe_mode(!safe_mode());
    restart(app);
}

fn restart(app: &AppHandle) {
    log::info!("restarting {} the graphics card", if safe_mode() { "without" } else { "with" });
    app.request_restart();
    // A window that hangs doesn't get to that: started again from outside, once this one is gone.
    std::thread::spawn(|| {
        std::thread::sleep(Duration::from_secs(6));
        if let Ok(exe) = std::env::current_exe() {
            use std::os::windows::process::CommandExt;
            let _ = std::process::Command::new("cmd.exe")
                .raw_arg(format!("/C ping -n 3 127.0.0.1 >nul & start \"\" \"{}\"", exe.display()))
                .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
                .spawn();
        }
        std::process::exit(0);
    });
}

/// Says that WebView2 can't show the window, and offers its download page.
pub fn webview_broken() {
    let (title, text) = if turkish() {
        (
            "Hexcore",
            "Hexcore'un ekranı açılamadı. Ekranı gösteren Windows bileşeni (Microsoft Edge WebView2) eksik ya da bozuk görünüyor.\n\nİndirme sayfası açılsın mı? Kurduktan sonra Hexcore'u yeniden aç.",
        )
    } else {
        (
            "Hexcore",
            "Hexcore's screen could not open. The Windows component that shows it (Microsoft Edge WebView2) seems to be missing or damaged.\n\nOpen its download page? Start Hexcore again after installing it.",
        )
    };
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let answer = unsafe { MessageBoxW(std::ptr::null_mut(), wide(text).as_ptr(), wide(title).as_ptr(), MB_YESNO | MB_ICONWARNING | MB_SETFOREGROUND) };
    if answer == IDYES {
        let _ = tauri_plugin_opener::open_url(REPAIR_PAGE, None::<&str>);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_slow_start_gets_a_second_one_with_the_graphics_card() {
        assert_eq!(next_try(false, false, false), Next::WithCard);
        assert_eq!(next_try(false, true, false), Next::WithoutCard);
        assert_eq!(next_try(false, false, true), Next::WithoutCard);
        assert_eq!(next_try(true, true, true), Next::Broken);
    }
}
