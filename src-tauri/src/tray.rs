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
    display: MenuItem<tauri::Wry>,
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

pub fn show_main<R: Runtime>(app: &AppHandle<R>) {
    // Hexcore is shown inside the client: its own window stays away (two Hexcores on screen
    // otherwise). The client comes to the front instead, with Hexcore's layer showing.
    if crate::bridge::in_client() {
        show_in_client(app);
        return;
    }
    show_main_window(app);
}

/// The client forward, with Hexcore's layer over it.
fn show_in_client<R: Runtime>(app: &AppHandle<R>) {
    crate::bridge::broadcast(serde_json::json!({ "type": "show-frame" }));
    let manager = app.state::<std::sync::Arc<crate::lcu::manager::LcuManager>>().inner().clone();
    tauri::async_runtime::spawn(async move {
        if let Some(client) = manager.client() {
            let _ = client.request("POST", "/riotclient/ux-show", None).await;
        }
    });
}

/// Hexcore's own window to the front, whatever shows inside the client (for when Hexcore is
/// leaving the client: the view turned off, or detached).
pub fn show_main_window<R: Runtime>(app: &AppHandle<R>) {
    // Its UI wakes up again (it idles while Hexcore shows inside the client).
    let _ = app.emit_to("main", "bridge://in-client", false);
    if let Some(w) = app.get_webview_window("main") {
        crate::window::save_memory(&w, false);
        let was_hidden = !w.is_visible().unwrap_or(true);
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        if was_hidden {
            // Shown after a long time hidden, the webview paints only parts of the page until
            // something moves over it. Its size changing by a pixel and back makes it paint all.
            let w = w.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_millis(150)).await;
                if let Ok(size) = w.inner_size() {
                    let _ = w.set_size(tauri::PhysicalSize::new(size.width, size.height + 1));
                    let _ = w.set_size(size);
                }
            });
        }
    }
}

pub fn setup(app: &tauri::App) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Show", true, None::<&str>)?;
    let queue = MenuItem::with_id(app, "queue", "Find match", false, None::<&str>)?;
    let lobby = MenuItem::with_id(app, "lobby", "Set up the last lobby again", false, None::<&str>)?;
    let accounts = MenuItem::with_id(app, "accounts", "Accounts", true, None::<&str>)?;
    // Named in Windows' language until the page (which may be what is broken) names it.
    let display_label = match (crate::display::turkish(), crate::display::safe_mode()) {
        (true, false) => "Ekranı onar (ekran kartı olmadan)",
        (true, true) => "Ekran kartını yeniden kullan",
        (false, false) => "Repair the display (without the graphics card)",
        (false, true) => "Use the graphics card again",
    };
    let display = MenuItem::with_id(app, "display", display_label, true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", if crate::display::turkish() { "Çıkış" } else { "Quit" }, true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&show, &sep1, &queue, &lobby, &accounts, &sep2, &display, &quit])?;
    *app.state::<TrayState>().items.lock().unwrap() = Some(Items { show, queue, lobby, accounts, display, quit });

    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("Hexcore")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_main(app),
            // Quit from the tray closes Hexcore at once, like other tray apps; the client stays
            // open and its own screens come back.
            "quit" => {
                tauri::async_runtime::spawn(leave_and_exit(app.clone()));
            }
            "display" => crate::display::toggle(app),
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

/// Called for every window event; hides instead of closing when enabled, and otherwise asks
/// first (Hexcore's quit question, like the client's).
pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event {
        if window.label() != "main" {
            return;
        }
        api.prevent_close();
        if window.state::<TrayState>().close_to_tray.load(Ordering::Relaxed) {
            let _ = window.hide();
        } else {
            request_quit(window.app_handle());
        }
    }
}

/// Asks before quitting, where Hexcore is shown: inside the client when it is up there,
/// otherwise in its own window. The answer comes back as `app_quit`.
pub fn request_quit<R: Runtime>(app: &AppHandle<R>) {
    let in_client = crate::bridge::in_client();
    if !in_client {
        show_main(app);
    }
    let _ = app.emit("quit-requested", serde_json::json!({ "inClient": in_client }));
}

/// Hexcore leaves the client's screen first (a short effect), then ends. Asked a second time
/// meanwhile, it ends at once.
async fn leave_and_exit(app: AppHandle) {
    static LEAVING: AtomicBool = AtomicBool::new(false);
    if !LEAVING.swap(true, Ordering::SeqCst) {
        crate::bridge::leave_client().await;
    }
    app.exit(0);
}

/// Quits Hexcore only. The client stays open with its own screens, and the plugin inside it
/// connects again when Hexcore starts.
#[tauri::command]
pub async fn app_quit(app: AppHandle) {
    // A moment for the answer to reach the UI that asked.
    tokio::time::sleep(std::time::Duration::from_millis(200)).await;
    leave_and_exit(app).await;
}

/// Turn close-to-tray on/off and set the fixed menu labels in the app language.
#[tauri::command]
pub fn tray_configure(state: State<'_, TrayState>, close_to_tray: bool, show_label: String, quit_label: String, accounts_label: Option<String>, display_labels: Option<(String, String)>) {
    state.close_to_tray.store(close_to_tray, Ordering::Relaxed);
    if let Some(items) = state.items.lock().unwrap().as_ref() {
        let _ = items.show.set_text(show_label);
        let _ = items.quit.set_text(quit_label);
        if let Some(label) = accounts_label {
            let _ = items.accounts.set_text(label);
        }
        if let Some((repair, again)) = display_labels {
            let _ = items.display.set_text(if crate::display::safe_mode() { again } else { repair });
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
