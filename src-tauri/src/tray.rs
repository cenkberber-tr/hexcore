//! System tray: closing the window can hide it to the tray instead of quitting
//! (a setting, on by default). The tray icon brings the window back. Its menu
//! has Show, a few shortcuts (queue, set up the last lobby again, accounts)
//! and Quit. Labels and which shortcuts are usable come from the frontend, so
//! they follow the app language and the client's state; a shortcut click goes
//! back to the frontend as a "tray-action" event.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Runtime, State, Window, WindowEvent};

struct Items {
    show: MenuItem<tauri::Wry>,
    queue: MenuItem<tauri::Wry>,
    lobby: MenuItem<tauri::Wry>,
    accounts: MenuItem<tauri::Wry>,
    quit: MenuItem<tauri::Wry>,
}

pub struct TrayState {
    close_to_tray: AtomicBool,
    items: Mutex<Option<Items>>,
}

impl Default for TrayState {
    fn default() -> Self {
        Self { close_to_tray: AtomicBool::new(true), items: Mutex::new(None) }
    }
}

fn show_main<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

pub fn setup(app: &tauri::App) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Show", true, None::<&str>)?;
    let queue = MenuItem::with_id(app, "queue", "Find match", false, None::<&str>)?;
    let lobby = MenuItem::with_id(app, "lobby", "Set up the last lobby again", false, None::<&str>)?;
    let accounts = MenuItem::with_id(app, "accounts", "Accounts", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&show, &sep1, &queue, &lobby, &accounts, &sep2, &quit])?;
    *app.state::<TrayState>().items.lock().unwrap() = Some(Items { show, queue, lobby, accounts, quit });

    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("Hexcore")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_main(app),
            "quit" => app.exit(0),
            id @ ("queue" | "lobby" | "accounts") => {
                // Accounts opens a page, so the window comes up for it.
                if id == "accounts" {
                    show_main(app);
                }
                let _ = app.emit("tray-action", id);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

/// Called for every window event; hides instead of closing when enabled.
pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event {
        if window.label() == "main" && window.state::<TrayState>().close_to_tray.load(Ordering::Relaxed) {
            api.prevent_close();
            let _ = window.hide();
        }
    }
}

/// Turn close-to-tray on/off and set the fixed menu labels in the app language.
#[tauri::command]
pub fn tray_configure(state: State<'_, TrayState>, close_to_tray: bool, show_label: String, quit_label: String, accounts_label: Option<String>) {
    state.close_to_tray.store(close_to_tray, Ordering::Relaxed);
    if let Some(items) = state.items.lock().unwrap().as_ref() {
        let _ = items.show.set_text(show_label);
        let _ = items.quit.set_text(quit_label);
        if let Some(label) = accounts_label {
            let _ = items.accounts.set_text(label);
        }
    }
}

/// The shortcuts that depend on the client: their labels and whether they can be used now.
#[tauri::command]
pub fn tray_update(state: State<'_, TrayState>, queue_label: String, queue_enabled: bool, lobby_label: String, lobby_enabled: bool) {
    if let Some(items) = state.items.lock().unwrap().as_ref() {
        let _ = items.queue.set_text(queue_label);
        let _ = items.queue.set_enabled(queue_enabled);
        let _ = items.lobby.set_text(lobby_label);
        let _ = items.lobby.set_enabled(lobby_enabled);
    }
}
