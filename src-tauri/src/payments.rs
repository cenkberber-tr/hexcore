//! Buying RP and redeeming codes, as the client does it: the client hands out the address of
//! Riot's own payment page for the signed-in account (`POST /payments/v1/pmc-start-url`) and shows
//! it in a window of 1058×596. Hexcore does the same in a window of its own.
//!
//! What is typed there goes to Riot (and the bank) only. The window has no access to Hexcore: no
//! capability names its label. It keeps nothing on disk (a private profile), and the address,
//! which carries the session, is neither logged nor given to the frontend.

use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Arc;

use serde_json::{json, Value};
use tauri::webview::NewWindowResponse;
use tauri::{Manager as _, Url, WebviewUrl, WebviewWindowBuilder};

use crate::error::{AppError, AppResult};
use crate::lcu::manager::LcuManager;

/// Each window gets a label of its own: a closing one keeps its label a moment longer.
const LABEL: &str = "payments-";
static OPENED: AtomicU32 = AtomicU32::new(0);
/// The client's payment window.
const SIZE: (f64, f64) = (1058.0, 596.0);

fn bad(what: impl Into<String>) -> AppError {
    AppError::InvalidRequest(what.into())
}

/// The client's request for the page. The client adds the account's token itself.
fn request_body(codes: bool, locale: &str, level: i64, sessions: bool) -> Value {
    json!({
        "isPrepaid": codes,
        "localeId": locale,
        "summonerLevel": level,
        "usePmcSessions": sessions,
        "openedFrom": "navigation",
        "game": "lol",
    })
}

/// Only Riot's own pages may open first; the client marks the codes page in the address too.
fn start_url(raw: &str, codes: bool) -> Option<Url> {
    let mut url = Url::parse(raw).ok()?;
    let riot = url.host_str().is_some_and(|h| h.ends_with(".riotgames.com"));
    if url.scheme() != "https" || !riot {
        return None;
    }
    if codes && !url.query_pairs().any(|(k, _)| k == "prepaid") {
        url.query_pairs_mut().append_pair("prepaid", "true");
    }
    Some(url)
}

/// Opens Riot's payment page: buying RP, or redeeming a code.
#[tauri::command]
pub async fn payments_open(app: tauri::AppHandle, manager: tauri::State<'_, Arc<LcuManager>>, codes: bool, title: String) -> AppResult<()> {
    let lcu = manager.client().ok_or(AppError::NotConnected)?;
    let locale = lcu.request("GET", "/riotclient/region-locale", None).await?.body;
    let locale = locale.get("locale").and_then(Value::as_str).unwrap_or("en_US").to_string();
    let me = lcu.request("GET", "/lol-summoner/v1/current-summoner", None).await?.body;
    let level = me.get("summonerLevel").and_then(Value::as_i64).unwrap_or(1);
    let config = lcu.request("GET", "/lol-platform-config/v1/namespaces/LcuPayments", None).await?.body;
    let sessions = config.get("PmcSessionsEnabled").and_then(Value::as_bool).unwrap_or(true);

    let answer = lcu.request("POST", "/payments/v1/pmc-start-url", Some(request_body(codes, &locale, level, sessions))).await?;
    if !(200..300).contains(&answer.status) {
        return Err(bad(format!("payments page: {}", answer.status)));
    }
    let url = answer
        .body
        .get("url")
        .and_then(Value::as_str)
        .and_then(|u| start_url(u, codes))
        .ok_or_else(|| bad("payments page: no address"))?;

    // One at a time: a session that is open already is for another page, or another account.
    for (label, old) in app.webview_windows() {
        if label.starts_with(LABEL) {
            let _ = old.destroy();
        }
    }
    let label = format!("{LABEL}{}", OPENED.fetch_add(1, Ordering::Relaxed));
    let fail = |e: tauri::Error| bad(e.to_string());
    let w = WebviewWindowBuilder::new(&app, label, WebviewUrl::External(url))
        .title(title)
        .inner_size(SIZE.0, SIZE.1)
        .center()
        .incognito(true)
        .data_directory(crate::paths::root().join("webview-payments"))
        // Banks and payment services are on other sites, but never without encryption.
        .on_navigation(|u| matches!(u.scheme(), "https" | "about"))
        // Their sign-in pop-ups open as they would in a browser.
        .on_new_window(|_, _| NewWindowResponse::Allow)
        .build()
        .map_err(fail)?;
    // Lifted over the client, which has the focus when Hexcore runs inside it.
    let _ = w.set_always_on_top(true);
    let _ = w.set_focus();
    let _ = w.set_always_on_top(false);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_riots_pages_open() {
        assert!(start_url("https://edge.rgl.pmc.pay.riotgames.com/start?t=1", false).is_some());
        assert!(start_url("http://edge.rgl.pmc.pay.riotgames.com/start", false).is_none());
        assert!(start_url("https://riotgames.com.example.net/start", false).is_none());
        assert!(start_url("https://evilriotgames.com/start", false).is_none());
        assert!(start_url("not an address", false).is_none());
    }

    #[test]
    fn codes_are_marked_once() {
        let q = |raw, codes| start_url(raw, codes).unwrap().query().map(str::to_string);
        assert_eq!(q("https://a.riotgames.com/s?t=1", true).as_deref(), Some("t=1&prepaid=true"));
        assert_eq!(q("https://a.riotgames.com/s?prepaid=true", true).as_deref(), Some("prepaid=true"));
        assert_eq!(q("https://a.riotgames.com/s?t=1", false).as_deref(), Some("t=1"));
    }
}
