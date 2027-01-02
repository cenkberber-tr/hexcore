//! Hexcore's setup window: one page to install, a progress page, and the uninstaller's window.
//!
//! It is also the file Hexcore's updater downloads. The updater starts it with NSIS's arguments
//! (`/P /UPDATE /R …`): then only the progress shows. `/S` runs NSIS's installer with nothing shown.
#![windows_subsystem = "windows"]
mod draw;
mod page;
mod steps;
mod words;

use draw::Fonts;
use page::{App, Hit, Page, H, W};
use std::cell::RefCell;
use std::path::PathBuf;
use steps::{wide, Stage};
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows_sys::Win32::Graphics::Dwm::DwmSetWindowAttribute;
use windows_sys::Win32::Graphics::Gdi::*;
use windows_sys::Win32::System::Com::{CoInitializeEx, CoTaskMemFree, COINIT_APARTMENTTHREADED};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::System::Environment::GetCommandLineW;
use windows_sys::Win32::UI::HiDpi::{GetDpiForSystem, GetDpiForWindow};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::*;
use windows_sys::Win32::UI::Shell::{SHBrowseForFolderW, SHGetPathFromIDListW, BIF_NEWDIALOGSTYLE, BIF_RETURNONLYFSDIRS, BROWSEINFOW};
use windows_sys::Win32::UI::WindowsAndMessaging::*;

thread_local!(static APP: RefCell<Option<App>> = const { RefCell::new(None) });

enum Do {
    Nothing,
    Quit,
    Minimise,
    Pick,
}

/// A press on a control. What needs the window itself is left to the caller.
fn press(app: &mut App, h: Hit) -> Do {
    match h {
        Hit::Min => return Do::Minimise,
        Hit::Close | Hit::Second => return Do::Quit,
        Hit::Pick => return Do::Pick,
        Hit::Inside => app.inside = !app.inside,
        Hit::Desktop => app.desktop = !app.desktop,
        Hit::Data => app.data = !app.data,
        Hit::Main => match app.page {
            Page::Done => {
                let _ = std::process::Command::new(app.dir.join("hexcore.exe")).current_dir(&app.dir).spawn();
                return Do::Quit;
            }
            Page::Removed => return Do::Quit,
            _ => app.work(),
        },
    }
    Do::Nothing
}

fn with<R>(f: impl FnOnce(&mut App) -> R) -> Option<R> {
    APP.with(|a| a.try_borrow_mut().ok().and_then(|mut a| a.as_mut().map(f)))
}

unsafe fn redraw(hwnd: HWND) {
    InvalidateRect(hwnd, std::ptr::null(), 0);
}

unsafe fn act(hwnd: HWND, what: Do) {
    match what {
        Do::Nothing => {}
        Do::Quit => {
            DestroyWindow(hwnd);
        }
        Do::Minimise => {
            ShowWindow(hwnd, SW_MINIMIZE);
        }
        Do::Pick => {
            if let Some(dir) = pick_folder(hwnd) {
                with(|a| {
                    a.dir = dir;
                    a.old = steps::installed_version(&a.dir);
                });
                redraw(hwnd);
            }
        }
    }
}

unsafe fn pick_folder(owner: HWND) -> Option<PathBuf> {
    let title = wide(words::pick());
    let mut path = [0u16; 1024];
    let mut info: BROWSEINFOW = std::mem::zeroed();
    info.hwndOwner = owner;
    info.lpszTitle = title.as_ptr();
    info.ulFlags = BIF_NEWDIALOGSTYLE | BIF_RETURNONLYFSDIRS;
    let id = SHBrowseForFolderW(&info);
    if id.is_null() {
        return None;
    }
    let ok = SHGetPathFromIDListW(id, path.as_mut_ptr());
    CoTaskMemFree(id.cast());
    if ok == 0 {
        return None;
    }
    let dir = PathBuf::from(String::from_utf16_lossy(&path[..path.iter().position(|c| *c == 0)?]));
    // A folder of its own, so uninstalling never touches anything else.
    let own = dir.file_name().is_some_and(|n| n.eq_ignore_ascii_case(steps::PRODUCT));
    Some(if own { dir } else { dir.join(steps::PRODUCT) })
}

unsafe fn paint(hwnd: HWND) {
    let mut ps: PAINTSTRUCT = std::mem::zeroed();
    let dc = BeginPaint(hwnd, &mut ps);
    with(|a| {
        a.draw();
        let (w, h) = (a.shown.width() as i32, a.shown.height() as i32);
        let mut info: BITMAPINFO = std::mem::zeroed();
        info.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
        info.bmiHeader.biWidth = w;
        info.bmiHeader.biHeight = -h;
        info.bmiHeader.biPlanes = 1;
        info.bmiHeader.biBitCount = 32;
        // Windows wants blue first.
        let mut out = a.shown.data().to_vec();
        out.chunks_exact_mut(4).for_each(|p| p.swap(0, 2));
        SetDIBitsToDevice(dc, 0, 0, w as u32, h as u32, 0, 0, 0, h as u32, out.as_ptr().cast(), &info, DIB_RGB_COLORS);
    });
    EndPaint(hwnd, &ps);
}

fn key(a: &mut App, vk: u16) -> Do {
    let hits = a.hits();
    match vk {
        VK_TAB if !hits.is_empty() => {
            let n = hits.len();
            let back = unsafe { GetKeyState(VK_SHIFT as i32) } < 0;
            let now = a.focus.and_then(|f| hits.iter().position(|h| *h == f));
            let next = match (now, back) {
                (None, false) => 0,
                (None, true) => n - 1,
                (Some(i), false) => (i + 1) % n,
                (Some(i), true) => (i + n - 1) % n,
            };
            a.focus = Some(hits[next]);
            Do::Nothing
        }
        VK_SPACE => a.focus.map_or(Do::Nothing, |f| press(a, f)),
        VK_RETURN if !hits.is_empty() => {
            let f = a.focus.unwrap_or(Hit::Main);
            press(a, f)
        }
        VK_ESCAPE if a.page != Page::Working => Do::Quit,
        _ => Do::Nothing,
    }
}

const TIMER: usize = 1;
const WM_MOUSELEAVE: u32 = 0x02a3;

unsafe extern "system" fn on_message(hwnd: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    let point = || {
        let s = with(|a| a.scale).unwrap_or(1.0);
        ((l & 0xffff) as i16 as f32 / s, ((l >> 16) & 0xffff) as i16 as f32 / s)
    };
    match msg {
        WM_PAINT => paint(hwnd),
        WM_ERASEBKGND => return 1,
        WM_TIMER => {
            let now = with(|a| {
                let moving = a.tick();
                (moving, a.updating && a.bar > 0.995 && matches!(*a.stage.lock().unwrap(), Stage::Installed { .. }))
            });
            match now {
                Some((_, true)) => {
                    DestroyWindow(hwnd);
                }
                Some((true, _)) if IsIconic(hwnd) == 0 => redraw(hwnd),
                _ => {}
            }
        }
        WM_MOUSEMOVE => {
            let (x, y) = point();
            with(|a| a.hover = a.hit(x, y));
            let mut t = TRACKMOUSEEVENT { cbSize: std::mem::size_of::<TRACKMOUSEEVENT>() as u32, dwFlags: TME_LEAVE, hwndTrack: hwnd, dwHoverTime: 0 };
            TrackMouseEvent(&mut t);
        }
        WM_MOUSELEAVE => {
            with(|a| a.hover = None);
        }
        WM_SETCURSOR if (l & 0xffff) as u32 == HTCLIENT => {
            let hand = with(|a| a.hover.is_some()).unwrap_or(false);
            SetCursor(LoadCursorW(std::ptr::null_mut(), if hand { IDC_HAND } else { IDC_ARROW }));
            return 1;
        }
        WM_LBUTTONDOWN => {
            let (x, y) = point();
            let on = with(|a| {
                a.down = a.hit(x, y);
                a.focus = None;
                a.down.is_some()
            });
            redraw(hwnd);
            if on == Some(false) {
                // Dragged by anything that isn't a control.
                ReleaseCapture();
                SendMessageW(hwnd, WM_NCLBUTTONDOWN, HTCAPTION as usize, 0);
            }
        }
        WM_LBUTTONUP => {
            let (x, y) = point();
            let what = with(|a| match a.down.take() {
                Some(d) if a.hit(x, y) == Some(d) => press(a, d),
                _ => Do::Nothing,
            });
            redraw(hwnd);
            act(hwnd, what.unwrap_or(Do::Nothing));
        }
        WM_KEYDOWN => {
            let what = with(|a| key(a, w as u16));
            act(hwnd, what.unwrap_or(Do::Nothing));
        }
        WM_CLOSE => {
            // Never in the middle of the work.
            if with(|a| a.page != Page::Working) == Some(true) {
                DestroyWindow(hwnd);
            }
        }
        WM_DPICHANGED => {
            let r = &*(l as *const RECT);
            with(|a| a.fit((w & 0xffff) as f32 / 96.0));
            SetWindowPos(hwnd, std::ptr::null_mut(), r.left, r.top, r.right - r.left, r.bottom - r.top, SWP_NOZORDER | SWP_NOACTIVATE);
            redraw(hwnd);
        }
        WM_DESTROY => PostQuitMessage(0),
        _ => return DefWindowProcW(hwnd, msg, w, l),
    }
    0
}

/// The arguments as they were given, after this program's name.
fn raw_args() -> String {
    let all = unsafe {
        let p = GetCommandLineW();
        let n = (0..).take_while(|i| *p.add(*i) != 0).count();
        String::from_utf16_lossy(std::slice::from_raw_parts(p, n))
    };
    let rest = match all.strip_prefix('"') {
        Some(r) => r.split_once('"').map_or("", |r| r.1),
        None => all.split_once(' ').map_or("", |r| r.1),
    };
    rest.trim().to_string()
}

/// What the updater asked for, unseen: this window shows instead of NSIS's.
pub fn update_args() -> String {
    let args = raw_args();
    let rest: Vec<&str> = args.split(' ').filter(|a| !a.eq_ignore_ascii_case("/P") && !a.eq_ignore_ascii_case("/S")).collect();
    format!("/S {}", rest.join(" "))
}

fn main() {
    let args = raw_args();
    let has = |f: &str| args.split(' ').any(|a| a.eq_ignore_ascii_case(f));
    if has("/S") {
        std::process::exit(steps::run_inner(&args));
    }
    let mut dir = steps::default_dir();
    let mut removing = false;
    // The farewell version removes itself: at once, its page said so. With what the player saved, or without.
    let mut farewell = None;
    match std::env::args().nth(1).as_deref() {
        Some(a @ ("--uninstall" | "--farewell" | "--farewell-keep")) => {
            let here = std::env::current_exe().ok().and_then(|e| e.parent().map(PathBuf::from)).unwrap_or(dir);
            std::process::exit(!steps::from_a_copy(&here, &format!("{a}-from")) as i32);
        }
        Some(a @ ("--uninstall-from" | "--farewell-from" | "--farewell-keep-from")) => {
            removing = true;
            farewell = (a != "--uninstall-from").then_some(a == "--farewell-from");
            if let Some(d) = std::env::args_os().nth(2) {
                dir = PathBuf::from(d);
            }
        }
        _ => {}
    }
    steps::tidy();
    let updating = !removing && (has("/P") || has("/UPDATE"));
    unsafe {
        CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32);
        let mut anim: i32 = 1;
        SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION, 0, (&mut anim as *mut i32).cast(), 0);
        let app = App::new(Fonts::load(), dir, removing, updating, farewell, anim == 0);
        APP.with(|a| *a.borrow_mut() = Some(app));

        let module = GetModuleHandleW(std::ptr::null());
        let class = wide("HexcoreSetup");
        let mut wc: WNDCLASSW = std::mem::zeroed();
        wc.style = CS_DROPSHADOW;
        wc.lpfnWndProc = Some(on_message);
        wc.hInstance = module;
        wc.hIcon = LoadIconW(module, 1 as _);
        wc.hCursor = LoadCursorW(std::ptr::null_mut(), IDC_ARROW);
        wc.lpszClassName = class.as_ptr();
        RegisterClassW(&wc);

        let mut area: RECT = std::mem::zeroed();
        SystemParametersInfoW(SPI_GETWORKAREA, 0, (&mut area as *mut RECT).cast(), 0);
        let middle = |s: f32| {
            let (w, h) = ((W * s).round() as i32, (H * s).round() as i32);
            ((area.left + area.right - w) / 2, (area.top + area.bottom - h) / 2, w, h)
        };
        // Placed first, so the screen it is on says how large it has to be.
        let (x, y, w, h) = middle(GetDpiForSystem() as f32 / 96.0);
        let title = wide(words::window());
        let style = WS_POPUP | WS_MINIMIZEBOX | WS_SYSMENU;
        let none = std::ptr::null_mut();
        let hwnd = CreateWindowExW(WS_EX_APPWINDOW, class.as_ptr(), title.as_ptr(), style, x, y, w, h, none, none, module, std::ptr::null());
        if hwnd.is_null() {
            // No window at all: Tauri's own installer still can.
            std::process::exit(steps::run_inner(&args));
        }
        let scale = GetDpiForWindow(hwnd).max(96) as f32 / 96.0;
        let (x, y, w, h) = middle(scale);
        with(|a| {
            a.fit(scale);
            if a.updating || a.farewell.is_some() {
                a.work();
            }
        });
        SetWindowPos(hwnd, std::ptr::null_mut(), x, y, w, h, SWP_NOZORDER | SWP_NOACTIVATE);
        let round: u32 = 2; // DWMWCP_ROUND, Windows 11
        DwmSetWindowAttribute(hwnd, 33, (&round as *const u32).cast(), 4);
        ShowWindow(hwnd, SW_SHOW);
        SetForegroundWindow(hwnd);
        SetTimer(hwnd, TIMER, 16, None);
        let mut msg: MSG = std::mem::zeroed();
        while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }
}
