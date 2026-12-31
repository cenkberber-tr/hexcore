//! The problem report ("Report a problem"): what it says about this computer and the end of the
//! log, cleaned by redact.rs. Nothing is sent from here: the page shows it, and the player puts it
//! on GitHub or in a file.
use serde::Serialize;

use crate::error::AppResult;
use crate::redact::{self, Known};

/// How many of the log's last lines go in.
const LINES: usize = 300;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    version: &'static str,
    windows: String,
    webview: String,
    /// The crash the report is about, cleaned.
    error: Option<String>,
    log: Vec<String>,
    /// Lines about Rose, automation and trolls that are not in `log`.
    left_out: usize,
}

/// `names`: what the signed-in player is called. `private`: also the lines about Rose, automation
/// and trolls.
#[tauri::command]
pub async fn problem_report(app: tauri::AppHandle, names: Vec<String>, private: bool, error: Option<String>) -> AppResult<Report> {
    tauri::async_runtime::spawn_blocking(move || {
        // No report when the names can't be read: they could then stand in it.
        let mut players = crate::accounts::known_names(&app)?;
        players.extend(names);
        let users: Vec<String> = ["USERNAME", "COMPUTERNAME"].iter().filter_map(|v| std::env::var(v).ok()).collect();
        let known = Known::new(users.iter().map(String::as_str), players.iter().map(String::as_str));
        let (log, left_out) = redact::log(&crate::paths::log_tail(LINES), &known, private);
        Ok(Report {
            version: env!("CARGO_PKG_VERSION"),
            windows: [sysinfo::System::long_os_version(), sysinfo::System::kernel_version()].into_iter().flatten().collect::<Vec<_>>().join(", "),
            webview: tauri::webview_version().unwrap_or_else(|_| "?".into()),
            error: error.map(|e| known.clean(&e)),
            log,
            left_out,
        })
    })
    .await
    .map_err(|e| crate::error::AppError::InvalidRequest(e.to_string()))?
}

/// A crash ends Hexcore at once: what and where goes into the log first.
pub fn log_crashes() {
    let before = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        log::error!("crash: {}", info.to_string().replace('\n', " | "));
        log::logger().flush();
        before(info);
    }));
}
