//! The farewell version: one page (src/farewell/) that says Hexcore is over and removes it from the
//! computer after ten seconds, as the update window said before it was installed. Nothing of the app runs: no client connection, no
//! bridge, no tray. Built with the feature `farewell` (scripts/release.mjs --farewell).
use std::path::PathBuf;
use std::process::Command;

use serde::Serialize;
use tauri::Manager;
use tauri_plugin_log::{Target, TargetKind};

use crate::error::{AppError, AppResult};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    client_open: bool,
    own_files: usize,
}

fn own_files() -> PathBuf {
    crate::paths::root().join("media")
}

#[tauri::command(async)]
fn farewell_status() -> Status {
    Status { client_open: crate::accounts::client_open(), own_files: std::fs::read_dir(own_files()).map_or(0, |d| d.flatten().count()) }
}

#[tauri::command(async)]
fn farewell_open_files() -> AppResult<()> {
    Command::new("explorer").arg(own_files()).spawn().map(|_| ()).map_err(|e| AppError::InvalidRequest(e.to_string()))
}

/// Hands over to the setup window next to the app, then closes: a running program can't be deleted.
/// `data`: what the player saved goes too.
#[tauri::command(async)]
fn farewell_remove(app: tauri::AppHandle, data: bool) -> AppResult<()> {
    let fail = |e: std::io::Error| AppError::InvalidRequest(e.to_string());
    let dir = std::env::current_exe().map_err(fail)?.parent().map(PathBuf::from).unwrap_or_default();
    Command::new(dir.join("hexcore-setup.exe")).arg(if data { "--farewell" } else { "--farewell-keep" }).spawn().map_err(fail)?;
    log::info!("farewell: the setup window removes Hexcore");
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(300));
        app.exit(0);
    });
    Ok(())
}

pub fn run(context: tauri::Context) {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .clear_targets()
                .target(Target::new(TargetKind::Folder { path: crate::paths::log_dir(), file_name: None }))
                .build(),
        )
        .manage(crate::window::WindowStateStore::default())
        .setup(|app| {
            crate::paths::init(app.handle());
            // It has nothing to do at every start of Windows.
            crate::startup::stop_own();
            if let Err(e) = crate::window::create_main(app) {
                log::error!("no window: {e}");
                crate::display::webview_broken();
                return Err(e.into());
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![farewell_status, farewell_open_files, farewell_remove, crate::display::ui_report])
        .run(context)
        .expect("error while running Hexcore");
}
