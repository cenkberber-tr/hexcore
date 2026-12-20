//! Experimental client bridge: a WebSocket server on 127.0.0.1 that the Hexcore plugin running
//! inside the client (through Pengu Loader) connects to. Messages are JSON text both ways:
//! what the plugin sends is emitted to the webview as `bridge://message`, and the webview sends
//! to every connected plugin with `bridge_send`. Only loopback connections are served, and only
//! from the client's own page (its origin is https://127.0.0.1:<port>) or no origin at all.
use futures_util::{SinkExt, StreamExt};
use serde_json::Value;
use std::sync::{
    atomic::{AtomicUsize, Ordering},
    OnceLock,
};
use tauri::{AppHandle, Emitter, Manager};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::broadcast;
use tokio_tungstenite::tungstenite::{
    handshake::server::{ErrorResponse, Request, Response},
    http::StatusCode,
    Message,
};

/// The plugin looks for Hexcore here.
pub const PORT: u16 = 47_310;
/// Hexcore's UI for the frame inside the client is served here (see `serve_ui`).
pub const UI_PORT: u16 = 47_311;

/// The plugin took Hexcore's frame away after "leave" (see `leave_client`).
static LEFT: tokio::sync::Notify = tokio::sync::Notify::const_new();

static OUTBOX: OnceLock<broadcast::Sender<String>> = OnceLock::new();
static CONNECTED: AtomicUsize = AtomicUsize::new(0);
/// Hexcore UIs running inside the client (frames that said "ui-hello").
static UI_FRAMES: AtomicUsize = AtomicUsize::new(0);

/// Hexcore's UI is up inside the client now (its own window is put away meanwhile).
pub fn in_client() -> bool {
    UI_FRAMES.load(Ordering::SeqCst) > 0
}

/// Whether Hexcore's UI is up inside the client: the app's own (hidden) window then shows nothing
/// and asks the client for nothing, so the client isn't asked everything twice.
#[tauri::command]
pub fn bridge_in_client() -> bool {
    in_client()
}

fn outbox() -> &'static broadcast::Sender<String> {
    OUTBOX.get_or_init(|| broadcast::channel(64).0)
}

pub async fn run(app: AppHandle) {
    let listener = match TcpListener::bind(("127.0.0.1", PORT)).await {
        Ok(l) => l,
        Err(e) => {
            log::warn!("client bridge: cannot listen on {PORT}: {e}");
            return;
        }
    };
    log::info!("client bridge listening on 127.0.0.1:{PORT}");
    loop {
        let Ok((stream, peer)) = listener.accept().await else { continue };
        if !peer.ip().is_loopback() {
            continue;
        }
        tauri::async_runtime::spawn(serve(app.clone(), stream));
    }
}

fn origin_allowed(origin: Option<&str>) -> bool {
    match origin {
        None => true,
        // The client's page, and Hexcore's UI in its frame (the dev server in development).
        Some(o) => {
            o.starts_with("https://127.0.0.1:") || o.starts_with("http://127.0.0.1:") || o.starts_with("https://riot:") || o.starts_with("http://localhost:")
        }
    }
}

async fn serve(app: AppHandle, stream: TcpStream) {
    let check = |req: &Request, res: Response| -> Result<Response, ErrorResponse> {
        let origin = req.headers().get("origin").and_then(|v| v.to_str().ok());
        if origin_allowed(origin) {
            Ok(res)
        } else {
            let mut r = ErrorResponse::new(None);
            *r.status_mut() = StatusCode::FORBIDDEN;
            Err(r)
        }
    };
    let Ok(ws) = tokio_tungstenite::accept_hdr_async(stream, check).await else { return };
    let (mut tx, mut rx) = ws.split();
    let mut outgoing = outbox().subscribe();
    let n = CONNECTED.fetch_add(1, Ordering::SeqCst) + 1;
    let _ = app.emit("bridge://status", n);
    let mut is_ui = false;
    loop {
        tokio::select! {
            msg = rx.next() => match msg {
                Some(Ok(Message::Text(text))) => {
                    if let Ok(v) = serde_json::from_str::<Value>(&text) {
                        // "open": the plugin's Hexcore button brings the window forward.
                        match v.get("type").and_then(Value::as_str) {
                            Some("left") => {
                                LEFT.notify_one();
                                continue;
                            }
                            Some("open") => crate::tray::show_main(&app),
                            // The in-client view is turned off: the plugin's greeting goes
                            // unanswered, so it opens no frame.
                            Some("hello") if !frame_enabled() => continue,
                            // Development only: when each sound was asked for and started.
                            Some("sound-log") => {
                                log::debug!("sound: {text}");
                                continue;
                            }
                            // Hexcore's UI is up inside the client: the app's own window (the
                            // sign-in screen) steps back to the tray.
                            Some("ui-hello") if !is_ui => {
                                is_ui = true;
                                UI_FRAMES.fetch_add(1, Ordering::SeqCst);
                                if let Some(w) = app.get_webview_window("main") {
                                    let _ = w.hide();
                                }
                                let _ = app.emit_to("main", "bridge://in-client", true);
                            }
                            _ => {}
                        }
                        let _ = app.emit("bridge://message", v);
                    }
                }
                Some(Ok(Message::Ping(p))) => { let _ = tx.send(Message::Pong(p)).await; }
                Some(Ok(_)) => {}
                _ => break,
            },
            out = outgoing.recv() => match out {
                Ok(text) => if tx.send(Message::Text(text)).await.is_err() { break },
                Err(broadcast::error::RecvError::Lagged(_)) => {}
                Err(_) => break,
            },
        }
    }
    let n = CONNECTED.fetch_sub(1, Ordering::SeqCst) - 1;
    let _ = app.emit("bridge://status", n);
    if is_ui && UI_FRAMES.fetch_sub(1, Ordering::SeqCst) == 1 {
        // The last frame went. The client reloading its UI brings one back; the client closing
        // (or the plugin no longer loading) does not: then the window returns, with the sign-in
        // screen when the client is gone.
        let manager = app.state::<std::sync::Arc<crate::lcu::manager::LcuManager>>().inner().clone();
        for _ in 0..45 {
            tokio::time::sleep(std::time::Duration::from_secs(1)).await;
            if UI_FRAMES.load(Ordering::SeqCst) > 0 {
                return;
            }
            if manager.status().state == crate::lcu::manager::ConnState::Disconnected {
                break;
            }
        }
        crate::tray::show_main(&app);
    }
}

/// Sends a JSON message to every connected plugin.
#[tauri::command]
pub fn bridge_send(message: Value) -> usize {
    let _ = outbox().send(message.to_string());
    CONNECTED.load(Ordering::SeqCst)
}

/// How many client plugins are connected now.
#[tauri::command]
pub fn bridge_status() -> usize {
    CONNECTED.load(Ordering::SeqCst)
}

/* ------------------------------------------------------------------ */
/* Settings › Client › Show Hexcore inside the client                  */
/* ------------------------------------------------------------------ */

/// A file in the data folder says the in-client view is off: the engine and the UI inside the
/// client read the same answer from here.
fn frame_off_flag() -> std::path::PathBuf {
    crate::paths::root().join("client-view-off")
}

pub fn frame_enabled() -> bool {
    !frame_off_flag().exists()
}

/// Sends a message to every plugin and frame connected.
pub fn broadcast(message: Value) {
    let _ = outbox().send(message.to_string());
}

/// Before Hexcore quits: its UI inside the client plays its way out and the plugin takes it away.
/// Waits for that, but never long.
pub async fn leave_client() {
    if !in_client() {
        return;
    }
    broadcast(serde_json::json!({ "type": "leave" }));
    let _ = tokio::time::timeout(std::time::Duration::from_millis(3600), LEFT.notified()).await;
}

/// Plugins and frames connected now.
pub fn connected() -> usize {
    CONNECTED.load(Ordering::SeqCst)
}

/// Whether the view inside the client is wanted but not up yet.
#[tauri::command]
pub fn client_view_missing() -> bool {
    frame_enabled() && !in_client()
}

/// Turns Hexcore's view inside the client on or off; off, the app's own window comes back.
#[tauri::command]
pub fn client_view_set(app: AppHandle, on: bool) -> Result<(), String> {
    let flag = frame_off_flag();
    if on {
        if flag.exists() {
            std::fs::remove_file(&flag).map_err(|e| e.to_string())?;
        }
    } else {
        std::fs::write(&flag, b"").map_err(|e| e.to_string())?;
    }
    broadcast(serde_json::json!({ "type": if on { "view-on" } else { "view-off" } }));
    if !on {
        crate::tray::show_main_window(&app);
    }
    Ok(())
}

/* ------------------------------------------------------------------ */
/* Hexcore's UI for the client's frame                                 */
/* ------------------------------------------------------------------ */

// The client's page can't open the app's own asset scheme, so the same built-in files are served
// over plain HTTP on loopback: GET only, only for 127.0.0.1/localhost as the host (no other site
// can reach it through a DNS trick), unknown paths answer with index.html like the app's router.

/// The address of the UI the plugin opens; `None` in development, where the dev server (with hot
/// reload) is used instead, unless HEXCORE_SERVE_UI is set to try the served one.
#[tauri::command]
pub fn client_ui_url() -> Option<String> {
    (!tauri::is_dev() || std::env::var_os("HEXCORE_SERVE_UI").is_some()).then(|| format!("http://127.0.0.1:{UI_PORT}/"))
}

pub async fn run_ui(app: AppHandle) {
    let listener = match TcpListener::bind(("127.0.0.1", UI_PORT)).await {
        Ok(l) => l,
        Err(e) => {
            log::warn!("client UI: cannot listen on {UI_PORT}: {e}");
            return;
        }
    };
    loop {
        let Ok((stream, peer)) = listener.accept().await else { continue };
        if !peer.ip().is_loopback() {
            continue;
        }
        tauri::async_runtime::spawn(serve_ui(app.clone(), stream));
    }
}

async fn serve_ui(app: AppHandle, mut stream: TcpStream) {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let mut buf = Vec::with_capacity(2048);
    let mut chunk = [0u8; 2048];
    // The request head only; bodies are not accepted.
    while !buf.windows(4).any(|w| w == b"\r\n\r\n") {
        match tokio::time::timeout(std::time::Duration::from_secs(5), stream.read(&mut chunk)).await {
            Ok(Ok(n)) if n > 0 && buf.len() + n <= 16 * 1024 => buf.extend_from_slice(&chunk[..n]),
            _ => return,
        }
    }
    let head = String::from_utf8_lossy(&buf);
    let mut lines = head.split("\r\n");
    let mut first = lines.next().unwrap_or_default().split(' ');
    let (method, target) = (first.next().unwrap_or_default(), first.next().unwrap_or("/"));
    let host = lines
        .filter_map(|l| l.split_once(':'))
        .find(|(k, _)| k.trim().eq_ignore_ascii_case("host"))
        .map(|(_, v)| v.trim().to_ascii_lowercase())
        .unwrap_or_default();
    let host_ok = host == format!("127.0.0.1:{UI_PORT}") || host == format!("localhost:{UI_PORT}");

    let respond = |status: &str, kind: &str, extra: String, body: &[u8]| {
        let mut out = format!(
            "HTTP/1.1 {status}\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n{extra}\r\n",
            body.len()
        )
        .into_bytes();
        out.extend_from_slice(body);
        out
    };
    let out = if method != "GET" {
        respond("405 Method Not Allowed", "text/plain", String::new(), b"")
    } else if !host_ok {
        respond("403 Forbidden", "text/plain", String::new(), b"")
    } else {
        let path = target.split(['?', '#']).next().unwrap_or("/");
        let path = if path == "/" { "/index.html" } else { path };
        let resolver = app.asset_resolver();
        // Files with an extension are files; anything else is a page of the app.
        let asset = resolver.get(path.to_string()).or_else(|| {
            let is_file = path.rsplit('/').next().is_some_and(|name| name.contains('.'));
            (!is_file).then(|| resolver.get("/index.html".into())).flatten()
        });
        match asset {
            Some(a) => {
                let mut extra = String::new();
                if a.mime_type().starts_with("text/html") {
                    // The app's own policy, plus the bridge the frame talks to Hexcore through.
                    if let Some(csp) = a.csp_header() {
                        extra += &format!("Content-Security-Policy: {}\r\n", csp.replacen("connect-src", &format!("connect-src ws://127.0.0.1:{PORT}"), 1));
                    }
                    extra += "Cache-Control: no-cache\r\n";
                } else {
                    extra += "Cache-Control: public, max-age=31536000, immutable\r\n";
                }
                respond("200 OK", a.mime_type(), extra, a.bytes())
            }
            None => respond("404 Not Found", "text/plain", String::new(), b""),
        }
    };
    let _ = stream.write_all(&out).await;
    let _ = stream.shutdown().await;
}
