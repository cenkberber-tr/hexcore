//! Experimental client bridge: a WebSocket server on 127.0.0.1 that the Hexcore plugin running
//! inside the client (through Pengu Loader) connects to. Messages are JSON text both ways:
//! what the plugin sends is emitted to the webview as `bridge://message`, and the webview sends
//! to every connected plugin with `bridge_send`. Only loopback connections are served, and only
//! from the client's own page (its origin is https://127.0.0.1:<port>), Hexcore's UI in its frame, or no
//! origin at all (not a web page: browsers always say where a page is from).
use futures_util::{SinkExt, StreamExt};
use serde_json::Value;
use crate::error::{AppError, AppResult};
use std::path::PathBuf;
use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Arc, Mutex, OnceLock,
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

/// A message on its way out. `to`: the one frame it is for; the others (the client's own page with
/// the plugin among them) never see it. Without it everyone does.
#[derive(Clone)]
struct Outgoing {
    to: Option<Arc<str>>,
    text: Arc<str>,
}

impl Outgoing {
    fn new(message: &Value) -> Self {
        Self { to: message.get("to").and_then(Value::as_str).map(Arc::from), text: message.to_string().into() }
    }

    /// Whether the connection that calls itself `me` gets it.
    fn is_for(&self, me: Option<&str>) -> bool {
        self.to.is_none() || self.to.as_deref() == me
    }
}

/// Messages that may wait for one connection. Every answer and event of Hexcore's UI inside the client
/// passes here: past this the oldest are lost, and whoever asked waits for ever. With 64, one large
/// answer (the store's lists are megabytes) was enough while a page asked for the rest.
const WAITING: usize = 8192;

static OUTBOX: OnceLock<broadcast::Sender<Outgoing>> = OnceLock::new();
static CONNECTED: AtomicUsize = AtomicUsize::new(0);
static SKIN_PROTOCOL_CLIENTS: AtomicUsize = AtomicUsize::new(0);
/// The plugin that came last is another one than this Hexcore's: the client was open during an update.
static OLD_PLUGIN: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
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

fn outbox() -> &'static broadcast::Sender<Outgoing> {
    OUTBOX.get_or_init(|| broadcast::channel(WAITING).0)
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
        let Ok((stream, peer)) = listener.accept().await else {
            // Out of handles, say: not asked again at full speed.
            tokio::time::sleep(std::time::Duration::from_millis(200)).await;
            continue;
        };
        if !peer.ip().is_loopback() {
            continue;
        }
        tauri::async_runtime::spawn(serve(app.clone(), stream));
    }
}

/// Whether a page from this address may talk to Hexcore. The whole address counts: any other page on
/// this computer (another program's http://localhost:3000) must not be able to call Hexcore's commands.
fn origin_allowed(origin: Option<&str>, dev: bool) -> bool {
    let Some(o) = origin else { return true };
    // Hexcore's UI in the client's frame: served by `run_ui`, or by the dev server in development.
    if o.strip_prefix("http://127.0.0.1:") == Some(UI_PORT.to_string().as_str()) || (dev && o == "http://localhost:1420") {
        return true;
    }
    // The client's page, on a port of its own every time.
    ["https://127.0.0.1:", "https://riot:"].iter().any(|host| o.strip_prefix(host).is_some_and(|port| port.parse::<u16>().is_ok()))
}

/// Whether a "ui-hello" comes from the plugin's frame. The same page open in a browser tab of its own
/// (testing) is answered too, but the app's own window must not go blank for it.
fn in_client_frame(hello: &Value) -> bool {
    hello.get("framed").and_then(Value::as_bool) != Some(false)
}

async fn serve(app: AppHandle, stream: TcpStream) {
    let check = |req: &Request, res: Response| -> Result<Response, ErrorResponse> {
        let origin = req.headers().get("origin").and_then(|v| v.to_str().ok());
        if origin_allowed(origin, tauri::is_dev()) {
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
    // What the frame calls itself: answers name it.
    let mut me: Option<String> = None;
    let mut skin_protocol_ready = false;
    loop {
        tokio::select! {
            msg = rx.next() => match msg {
                Some(Ok(Message::Text(text))) => {
                    if let Ok(v) = serde_json::from_str::<Value>(&text) {
                        if v.get("type").and_then(Value::as_str) == Some("bridge-ready") {
                            let old = v.get("build").and_then(Value::as_str) != Some(crate::pengu::plugin_build().as_str());
                            OLD_PLUGIN.store(old, Ordering::SeqCst);
                            if old {
                                log::info!("client bridge: the client still runs an older plugin; its window reloads when it is free");
                            }
                        }
                        // "open": the plugin's Hexcore button brings the window forward.
                        match v.get("type").and_then(Value::as_str) {
                            Some("bridge-ready") if v.get("skinSelectionProtocol").and_then(Value::as_u64) == Some(2) => {
                                if !skin_protocol_ready {
                                    skin_protocol_ready = true;
                                    SKIN_PROTOCOL_CLIENTS.fetch_add(1, Ordering::SeqCst);
                                }
                                log::info!("client bridge: skin selection protocol 2 ready");
                            }
                            Some("skin-selection-ack") => log::info!("client bridge: skin request acknowledged"),
                            Some("skin-selection-result") => {
                                log::info!("client bridge: skin selection result received");
                                if let Some(diagnostic) = v.get("diagnostic") {
                                    if diagnostic.get("mode").and_then(Value::as_str) == Some("rose-skin-monitor") {
                                        log::info!("client bridge: skin handed to Rose's skin-name monitor");
                                    } else {
                                        log::warn!("client bridge: skin tile lookup: {}", diagnostic);
                                    }
                                }
                            }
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
                            // What of the client is still drawn under or over Hexcore (looked at when a part blinks).
                            Some("screens-log") => {
                                let screens = v.get("screens").and_then(Value::as_str).unwrap_or_default();
                                log::info!("client screens: {}", screens.chars().take(2000).collect::<String>());
                                continue;
                            }
                            // Hexcore's UI is up inside the client: the app's own window (the
                            // sign-in screen) steps back to the tray.
                            Some("ui-hello") if me.is_none() => {
                                me = v.get("from").and_then(Value::as_str).map(str::to_string);
                                if in_client_frame(&v) {
                                    is_ui = true;
                                    UI_FRAMES.fetch_add(1, Ordering::SeqCst);
                                    if let Some(w) = app.get_webview_window("main") {
                                        let _ = w.hide();
                                        crate::window::save_memory(&w, true);
                                    }
                                    let _ = app.emit_to("main", "bridge://in-client", true);
                                }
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
                Ok(m) if !m.is_for(me.as_deref()) => {}
                Ok(m) => if tx.send(Message::Text(m.text.to_string())).await.is_err() { break },
                Err(broadcast::error::RecvError::Lagged(n)) => log::warn!("client bridge: {n} messages lost, a connection can't keep up"),
                Err(_) => break,
            },
        }
    }
    let n = CONNECTED.fetch_sub(1, Ordering::SeqCst) - 1;
    if skin_protocol_ready {
        SKIN_PROTOCOL_CLIENTS.fetch_sub(1, Ordering::SeqCst);
    }
    let _ = app.emit("bridge://status", n);
    if is_ui && UI_FRAMES.fetch_sub(1, Ordering::SeqCst) == 1 {
        // The last frame went. The client reloading its UI brings one back; the client closing
        // (or the plugin no longer loading) does not: then the window returns, with the sign-in
        // screen when the client is gone.
        let manager = app.state::<std::sync::Arc<crate::lcu::manager::LcuManager>>().inner().clone();
        // The client can also close its windows while a game runs (its own setting): nothing comes up
        // over the game then, and the UI is back with the client after it.
        'wait: loop {
            for _ in 0..45 {
                tokio::time::sleep(std::time::Duration::from_secs(1)).await;
                if UI_FRAMES.load(Ordering::SeqCst) > 0 {
                    return;
                }
                if manager.status().state == crate::lcu::manager::ConnState::Disconnected {
                    break 'wait;
                }
            }
            if !tauri::async_runtime::spawn_blocking(crate::accounts::game_running).await.unwrap_or(false) {
                break;
            }
        }
        crate::tray::show_main(&app);
    }
}

/// Sends a JSON message to every connected plugin.
#[tauri::command]
pub fn bridge_send(message: Value) -> usize {
    if message.get("type").and_then(Value::as_str) == Some("client-action")
        && message.get("action").and_then(|a| a.get("type")).and_then(Value::as_str) == Some("select-skin")
    {
        log::info!("client bridge: forwarding skin selection request to Pengu");
    }
    let _ = outbox().send(Outgoing::new(&message));
    CONNECTED.load(Ordering::SeqCst)
}

/// How many client plugins are connected now.
#[tauri::command]
pub fn bridge_status() -> usize {
    CONNECTED.load(Ordering::SeqCst)
}

/// Whether a connected Pengu plugin supports the acknowledged skin-selection flow.
#[tauri::command]
pub fn bridge_skin_ready() -> bool {
    SKIN_PROTOCOL_CLIENTS.load(Ordering::SeqCst) > 0
}

/// Whether the client runs an older plugin than the one in its folder: only its window's restart loads that.
#[tauri::command]
pub fn bridge_plugin_old() -> bool {
    OLD_PLUGIN.load(Ordering::SeqCst)
}

/* ------------------------------------------------------------------ */
/* Settings › Client and data › Show Hexcore inside the client         */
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
    let _ = outbox().send(Outgoing::new(&message));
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
        let Ok((stream, peer)) = listener.accept().await else {
            // Out of handles, say: not asked again at full speed.
            tokio::time::sleep(std::time::Duration::from_millis(200)).await;
            continue;
        };
        if !peer.ip().is_loopback() {
            continue;
        }
        tauri::async_runtime::spawn(serve_ui(app.clone(), stream));
    }
}

/// Videos the UI asked to play (see `highlight_url`): only these files are served, each under an
/// address nobody else can guess.
static VIDEOS: Mutex<Vec<(String, PathBuf)>> = Mutex::new(Vec::new());

/// The address a recorded highlight plays from. The client can't stream its own files to Hexcore,
/// so they are read from the disk; the file's place comes from the client, never from the UI.
#[tauri::command]
pub async fn highlight_url(manager: tauri::State<'_, std::sync::Arc<crate::lcu::manager::LcuManager>>, id: u64) -> AppResult<String> {
    let client = manager.client().ok_or(AppError::NotConnected)?;
    let list = client.request("GET", "/lol-highlights/v1/highlights", None).await?.body;
    let path = list
        .as_array()
        .and_then(|l| l.iter().find(|h| h["id"].as_u64() == Some(id)))
        .and_then(|h| h["filepath"].as_str())
        .map(PathBuf::from)
        .filter(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("webm")) && p.is_file())
        .ok_or_else(|| AppError::InvalidRequest("no such highlight".into()))?;
    let mut videos = VIDEOS.lock().unwrap_or_else(|e| e.into_inner());
    let token = match videos.iter().find(|(_, p)| *p == path) {
        Some((t, _)) => t.clone(),
        None => {
            let t = uuid::Uuid::new_v4().simple().to_string();
            videos.push((t.clone(), path));
            t
        }
    };
    Ok(format!("http://127.0.0.1:{UI_PORT}/highlight/{token}"))
}

/// The first and last byte a `Range` header asks for (`bytes=5-`, `bytes=5-9`, `bytes=-5`);
/// `None` when it can't be met.
fn byte_range(range: &str, len: u64) -> Option<(u64, u64)> {
    let (from, to) = range.trim().strip_prefix("bytes=")?.split_once('-')?;
    let last = len.checked_sub(1)?;
    let (start, end) = match (from.parse::<u64>().ok(), to.parse::<u64>().ok()) {
        (Some(a), Some(b)) => (a, b.min(last)),
        (Some(a), None) if to.is_empty() => (a, last),
        (None, Some(n)) if from.is_empty() && n > 0 => (len.saturating_sub(n), last),
        _ => return None,
    };
    (start <= end).then_some((start, end))
}

/// The client's path and the type of a picture asked for as `/client/<path>`: only jpg and png of its
/// game data, by plain names. Everything else the client answers stays out of reach here.
fn client_picture(target: &str) -> Option<(String, &'static str)> {
    let name = target.strip_prefix("/client/")?;
    let plain = name.bytes().all(|c| c.is_ascii_alphanumeric() || b"_-./".contains(&c));
    if !plain || name.starts_with('/') || name.contains("..") || name.contains("//") {
        return None;
    }
    let kind = match name.rsplit_once('.')?.1.to_ascii_lowercase().as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "png" => "image/png",
        _ => return None,
    };
    Some((format!("/lol-game-data/assets/{name}"), kind))
}

/// A picture of CommunityDragon's out of the client's own files, whole; `None` without the client or
/// where it hasn't it.
async fn client_copy(app: &AppHandle, name: &str) -> Option<(Vec<u8>, &'static str)> {
    use crate::art::Copy;
    let client = app.state::<std::sync::Arc<crate::lcu::manager::LcuManager>>().client()?;
    let file = match crate::art::in_client(name)? {
        Copy::File(file) => file,
        Copy::Splash { champion, skin, centered } => {
            let record = client.request("GET", &format!("/lol-game-data/assets/v1/champions/{champion}.json"), None).await.ok()?;
            crate::art::splash_path(&record.body, skin, centered)?.strip_prefix("/lol-game-data/assets/")?.to_string()
        }
    };
    let (path, kind) = client_picture(&format!("/client/{file}"))?;
    Some((client.picture(&path).await.ok().flatten()?, kind))
}

/// The app's own pages, which may also draw what is served here onto a canvas.
fn own_page(origin: &str) -> bool {
    origin == "http://tauri.localhost" || (tauri::is_dev() && origin == "http://localhost:1420")
}

/// Sends a video or picture, whole or the part asked for (seeking needs parts).
async fn serve_file(stream: &mut TcpStream, path: PathBuf, kind: &str, range: Option<&str>, origin: Option<&str>, cache: &str) -> std::io::Result<()> {
    use std::io::{Read, Seek, SeekFrom};
    use tokio::io::AsyncWriteExt;
    let mut file = std::fs::File::open(path)?;
    let len = file.metadata()?.len();
    let (status, start, end) = match range {
        None => ("200 OK", 0, len.saturating_sub(1)),
        Some(r) => match byte_range(r, len) {
            Some((a, b)) => ("206 Partial Content", a, b),
            None => {
                let head = format!("HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */{len}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                return stream.write_all(head.as_bytes()).await;
            }
        },
    };
    let mut left = if len == 0 { 0 } else { end - start + 1 };
    let mut head = format!("HTTP/1.1 {status}\r\nContent-Type: {kind}\r\nContent-Length: {left}\r\nAccept-Ranges: bytes\r\nX-Content-Type-Options: nosniff\r\nCache-Control: {cache}\r\nConnection: close\r\n");
    if let Some(page) = origin.filter(|o| own_page(o)) {
        head += &format!("Access-Control-Allow-Origin: {page}\r\nVary: Origin\r\n");
    }
    if range.is_some() {
        head += &format!("Content-Range: bytes {start}-{end}/{len}\r\n");
    }
    head += "\r\n";
    stream.write_all(head.as_bytes()).await?;
    file.seek(SeekFrom::Start(start))?;
    let mut chunk = vec![0u8; 256 * 1024];
    while left > 0 {
        let want = left.min(chunk.len() as u64) as usize;
        let n = file.read(&mut chunk[..want])?;
        if n == 0 {
            break;
        }
        stream.write_all(&chunk[..n]).await?;
        left -= n as u64;
    }
    Ok(())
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
    let headers: Vec<(&str, &str)> = lines.filter_map(|l| l.split_once(':')).collect();
    let header = |name: &str| headers.iter().find(|(k, _)| k.trim().eq_ignore_ascii_case(name)).map(|(_, v)| v.trim());
    let host = header("host").unwrap_or_default().to_ascii_lowercase();
    let host_ok = host == format!("127.0.0.1:{UI_PORT}") || host == format!("localhost:{UI_PORT}");

    if let Some(token) = target.strip_prefix("/highlight/").filter(|_| method == "GET" && host_ok) {
        let path = VIDEOS.lock().unwrap_or_else(|e| e.into_inner()).iter().find(|(t, _)| t == token).map(|(_, p)| p.clone());
        if let Some(path) = path {
            // A player that has seen enough hangs up: not an error.
            let _ = serve_file(&mut stream, path, "video/webm", header("range"), None, "no-store").await;
            let _ = stream.shutdown().await;
            return;
        }
    }
    if let Some((path, kind)) = target.strip_prefix("/own/").filter(|_| method == "GET" && host_ok).and_then(crate::own_media::served) {
        let _ = serve_file(&mut stream, path, kind, header("range"), header("origin"), "no-store").await;
        let _ = stream.shutdown().await;
        return;
    }

    // CommunityDragon's art out of the data folder. 501: not something to be had here, the page asks itself.
    if let Some(rest) = target.strip_prefix("/art/").filter(|_| method == "GET" && host_ok) {
        let (name, query) = rest.split_once('?').unwrap_or((rest, ""));
        let part = query.strip_prefix("bytes=").map(|p| format!("bytes={p}"));
        let allow = header("origin").filter(|o| own_page(o)).map(|o| format!("Access-Control-Allow-Origin: {o}\r\nVary: Origin\r\n")).unwrap_or_default();
        let status = match crate::art::wanted(name) {
            None => "501 Not Implemented",
            Some(art) => match crate::art::or_copy(crate::art::file(art), client_copy(&app, name)).await {
                Ok(crate::art::Shown::Kept(path)) => {
                    let kind = crate::art::kind(&path);
                    let _ = serve_file(&mut stream, path, kind, part.as_deref().or(header("range")), header("origin"), "max-age=86400").await;
                    let _ = stream.shutdown().await;
                    return;
                }
                Ok(crate::art::Shown::Copied((body, kind))) => {
                    let head = format!("HTTP/1.1 200 OK\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nX-Content-Type-Options: nosniff\r\nCache-Control: max-age=3600\r\n{allow}Connection: close\r\n\r\n", body.len());
                    let _ = stream.write_all(&[head.as_bytes(), &body].concat()).await;
                    let _ = stream.shutdown().await;
                    return;
                }
                Err(crate::art::Miss::Gone) => "404 Not Found",
                Err(crate::art::Miss::NoAnswer) => "504 Gateway Timeout",
                Err(crate::art::Miss::NotKept) => "501 Not Implemented",
            },
        };
        let _ = stream.write_all(format!("HTTP/1.1 {status}\r\nContent-Length: 0\r\nCache-Control: no-store\r\n{allow}Connection: close\r\n\r\n").as_bytes()).await;
        let _ = stream.shutdown().await;
        return;
    }

    // Pictures out of the client's own files, without the internet. Not there, or no client: 404, and
    // the UI takes it from CommunityDragon.
    if let Some((path, kind)) = client_picture(target).filter(|_| method == "GET" && host_ok) {
        let client = app.state::<std::sync::Arc<crate::lcu::manager::LcuManager>>().client();
        let picture = match client {
            Some(c) => c.picture(&path).await.ok().flatten(),
            None => None,
        };
        let (status, cache) = if picture.is_some() { ("200 OK", "max-age=3600") } else { ("404 Not Found", "no-store") };
        let body = picture.unwrap_or_default();
        let head = format!("HTTP/1.1 {status}\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nX-Content-Type-Options: nosniff\r\nCache-Control: {cache}\r\nConnection: close\r\n\r\n", body.len());
        let _ = stream.write_all(&[head.as_bytes(), &body].concat()).await;
        let _ = stream.shutdown().await;
        return;
    }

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

#[cfg(test)]
mod tests {
    use super::{byte_range, client_picture, in_client_frame, origin_allowed, Outgoing};
    use serde_json::json;

    #[test]
    fn an_answer_goes_to_the_frame_that_asked() {
        let answer = Outgoing::new(&json!({ "type": "result", "to": "a", "value": 1 }));
        assert!(answer.is_for(Some("a")));
        assert!(!answer.is_for(Some("b")) && !answer.is_for(None));
        let news = Outgoing::new(&json!({ "type": "leave" }));
        assert!(news.is_for(Some("a")) && news.is_for(None));
    }

    #[test]
    fn only_the_client_and_our_own_page_come_in() {
        for good in [None, Some("https://127.0.0.1:50279"), Some("https://riot:50279"), Some("http://127.0.0.1:47311")] {
            assert!(origin_allowed(good, false), "{good:?}");
        }
        for bad in [
            "https://evil.example", "null", "", "http://localhost:3000", "http://127.0.0.1:8080", "http://localhost:47311.evil.example",
            "http://127.0.0.1:47311.evil.example", "https://127.0.0.1:50279.evil.example", "https://127.0.0.1", "https://riot:", "http://localhost:14200",
        ] {
            assert!(!origin_allowed(Some(bad), false) && !origin_allowed(Some(bad), true), "{bad}");
        }
        // The dev server's page only in development.
        assert!(origin_allowed(Some("http://localhost:1420"), true));
        assert!(!origin_allowed(Some("http://localhost:1420"), false));
    }

    #[test]
    fn a_page_in_a_browser_tab_is_not_the_view_in_the_client() {
        assert!(in_client_frame(&json!({ "type": "ui-hello", "framed": true })));
        assert!(in_client_frame(&json!({ "type": "ui-hello" })));
        assert!(!in_client_frame(&json!({ "type": "ui-hello", "framed": false })));
    }

    #[test]
    fn only_game_pictures_come_from_the_client() {
        assert_eq!(client_picture("/client/ASSETS/Characters/Lux/lux_splash_tile_7.jpg"), Some(("/lol-game-data/assets/ASSETS/Characters/Lux/lux_splash_tile_7.jpg".into(), "image/jpeg")));
        assert_eq!(client_picture("/client/v1/a.PNG").map(|p| p.1), Some("image/png"));
        for bad in ["/client/../../lol-summoner/v1/a.jpg", "/client/v1/skins.json", "/client//a.jpg", "/client/a%2e%2e/b.jpg", "/client/a.jpg?x=1", "/client/a@b.jpg", "/client/", "/own/a.jpg"] {
            assert_eq!(client_picture(bad), None, "{bad}");
        }
    }

    #[test]
    fn ranges() {
        assert_eq!(byte_range("bytes=0-", 10), Some((0, 9)));
        assert_eq!(byte_range("bytes=2-4", 10), Some((2, 4)));
        assert_eq!(byte_range("bytes=2-99", 10), Some((2, 9)));
        assert_eq!(byte_range("bytes=-3", 10), Some((7, 9)));
        for bad in ["bytes=10-", "bytes=5-2", "bytes=-", "bytes=a-", "items=0-1", "bytes=-0"] {
            assert_eq!(byte_range(bad, 10), None, "{bad}");
        }
        assert_eq!(byte_range("bytes=0-", 0), None);
    }
}
