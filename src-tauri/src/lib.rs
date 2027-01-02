mod accounts;
mod art;
mod bridge;
mod commands;
mod discord;
mod display;
mod drawing;
mod error;
mod farewell;
mod lcu;
mod login;
mod mythic;
mod file_dialog;
mod own_media;
mod paths;
mod payments;
mod pengu;
mod redact;
mod report;
mod riotclient;
mod rose;
mod startup;
mod storefront;
mod tray;
mod vanguard;
mod window;

use std::sync::Arc;

use lcu::manager::LcuManager;
use tauri_plugin_log::{Target, TargetKind};

/// Bring the existing Hexcore to the front (used when a second copy is launched): inside the
/// client when it shows there, its own window otherwise.
fn focus_main(app: &tauri::AppHandle) {
    tray::show_main(app);
}

pub fn run() {
    // Called by the installer: no window, the answer is the exit code.
    if let Some(code) = pengu::run_setup() {
        std::process::exit(code);
    }
    report::log_crashes();
    let context = tauri::generate_context!();
    if cfg!(feature = "farewell") {
        return farewell::run(context);
    }
    let manager = Arc::new(LcuManager::new());

    tauri::Builder::default()
        // Must be registered first: a second launch exits and focuses this window,
        // so two copies never hold two LCU connections.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| focus_main(app)))
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(if cfg!(debug_assertions) { log::LevelFilter::Debug } else { log::LevelFilter::Info })
                .max_file_size(2_000_000)
                // Logs go to datalogs next to the app, not %LOCALAPPDATA%.
                .clear_targets()
                .target(Target::new(TargetKind::Folder { path: paths::log_dir(), file_name: None }))
                .target(Target::new(TargetKind::Stdout))
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .manage(manager.clone())
        .manage(tray::TrayState::default())
        .manage(discord::DiscordState::default())
        .manage(window::WindowStateStore::default())
        .on_window_event(|w, e| {
            window::track(w, e);
            tray::on_window_event(w, e);
        })
        .setup(move |app| {
            // Pick the data folder before anything (the webview included) touches the disk.
            paths::init(app.handle());
            // The window opens at its size from settings, where it was last time.
            display::watch(app.handle());
            if let Err(e) = window::create_main(app) {
                log::error!("no window: {e}");
                display::webview_broken();
                return Err(e.into());
            }
            tray::setup(app)?;
            // Start with Windows: move the old Run value to the Startup folder, keep the shortcut current.
            std::thread::spawn(startup::sync_on_launch);
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(manager.run(handle));
            // Experimental: the Hexcore plugin inside the client (Pengu Loader) talks to us here.
            tauri::async_runtime::spawn(bridge::run(app.handle().clone()));
            tauri::async_runtime::spawn(bridge::run_ui(app.handle().clone()));
            tauri::async_runtime::spawn(art::keep_base(app.handle().clone()));
            tauri::async_runtime::spawn(rose::run(app.handle().clone()));
            tauri::async_runtime::spawn(drawing::watch(app.handle().clone()));
            // The plugin in the client follows this version of Hexcore. If its file changed
            // while League was already open, ask the UI to reload the client when it is safe.
            let app_handle = app.handle().clone();
            std::thread::spawn(move || {
                if let Some(dir) = pengu::refresh() {
                    log::info!("pengu: updated the client plugin in {}; waiting for a safe reload", dir.display());
                    std::thread::sleep(std::time::Duration::from_secs(2));
                    let _ = tauri::Emitter::emit(&app_handle, "pengu://moved", ());
                }
            });
            tauri::async_runtime::spawn(pengu::watch(app.handle().clone()));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            bridge::bridge_send,
            rose::rose_status,
            rose::rose_send,
            rose::rose_start,
            rose::rose_install,
            rose::rose_icon,
            bridge::bridge_status,
            bridge::bridge_skin_ready,
            bridge::bridge_plugin_old,
            bridge::bridge_in_client,
            drawing::client_draw_report,
            pengu::client_integration_status,
            pengu::client_integration_dismiss,
            pengu::client_integration_attach,
            pengu::client_integration_detach,
            bridge::client_view_set,
            bridge::client_view_missing,
            tray::app_quit,
            window::client_window_drag,
            bridge::client_ui_url,
            bridge::highlight_url,
            commands::lcu_status,
            commands::lcu_reconnect,
            commands::lcu_subscribe,
            commands::lcu_request,
            commands::fetch_static_json,
            commands::fetch_news_page,
            commands::apex_cutoffs,
            commands::opgg_v3_search,
            mythic::mythic_shop_headless,
            startup::startup_enabled,
            startup::startup_set,
            commands::live_game,
            commands::sgp_match_history,
            storefront::store_history,
            storefront::store_refund,
            commands::ugg_profile,
            commands::ugg_matches,
            commands::ugg_match_detail,
            commands::ugg_refresh_profile,
            commands::opgg_mcp_call,
            commands::opgg_champion_leaderboard,
            commands::opgg_champion_average,
            commands::opgg_lane_meta,
            commands::opgg_champion_counters,
            commands::opgg_champion_synergies,
            commands::opgg_matchup_guide,
            commands::opgg_champion_build,
            commands::opgg_v3_profile,
            commands::opgg_v3_games,
            commands::opgg_live_game,
            commands::opgg_v3_renew,
            commands::opgg_v3_by_puuid,
            commands::opgg_v3_summary,
            commands::settings_read,
            commands::settings_write,
            tray::tray_configure,
            tray::tray_update,
            window::window_reset,
            window::window_set_size,
            window::window_sizes,
            window::window_set_on_top,
            window::window_bring_to_front,
            window::app_memory_mb,
            payments::payments_open,
            paths::log_tail,
            report::problem_report,
            window::window_match_client,
            paths::data_dirs,
            file_dialog::app_in_front,
            file_dialog::file_dialog_front,
            file_dialog::folder_pick,
            file_dialog::json_file_open,
            file_dialog::json_file_save,
            file_dialog::picture_save,
            file_dialog::text_file_save,
            own_media::own_media_list,
            own_media::own_media_add,
            own_media::own_media_still,
            own_media::own_media_remove,
            art::art_size,
            art::art_clear,
            display::ui_report,
            discord::discord_set_activity,
            discord::discord_app_name,
            accounts::accounts_list,
            accounts::accounts_session_remembered,
            accounts::accounts_save_current,
            accounts::accounts_switch,
            accounts::accounts_sign_in_new,
            accounts::accounts_sign_out,
            accounts::accounts_remove,
            accounts::accounts_set_label,
            accounts::accounts_set_snapshot,
            accounts::accounts_save_manual,
            accounts::accounts_login,
            accounts::accounts_cancel_login,
            accounts::accounts_login_typed,
            accounts::accounts_link,
            accounts::accounts_reorder,
            accounts::accounts_export,
            accounts::accounts_import,
            accounts::accounts_import_inspect,
            vanguard::vanguard_status,
            vanguard::vanguard_repair,
            riotclient::riot_alias_info,
            riotclient::riot_signed_in_username,
            riotclient::riot_alias_lookup,
            riotclient::riot_champ_select_participants,
        ])
        .build(context)
        .expect("error while running Hexcore")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                window::persist(app);
            }
        });
}
