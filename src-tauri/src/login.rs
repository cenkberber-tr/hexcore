//! Sign in to the Riot Client with a saved username and password.
//!
//! Same method as LeagueAccounts (github.com/Tariolle/LeagueAccounts, MIT):
//! no keyboard input and no window focus. The Riot Client service is started
//! headless, its own UI (RiotClientElectron\Riot Client.exe) is started with a
//! DevTools port bound to 127.0.0.1, and `riot_renderer.js` fills Riot's
//! sign-in form through the page's own React handlers and submits it. The
//! result comes from the Riot Client's local API. Credentials are only placed
//! in the one DevTools expression that fills the form; nothing is logged.
//!
//! Endpoints (checked on this PC, 2026-11-23): GET /player-session-lifecycle/v1/session
//! (loginState, puuid), GET /riotclient/machine-id, GET /product-session/v1/host-session/id,
//! GET /riot-client-auth/v1/userinfo (preferred_username),
//! POST /product-launcher/v1/products/league_of_legends/patchlines/live.

use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio_tungstenite::tungstenite::Message;

use crate::error::{AppError, AppResult};

const RENDERER_JS: &str = include_str!("riot_renderer.js");

fn err(msg: impl Into<String>) -> AppError {
    AppError::InvalidRequest(msg.into())
}

fn command(path: &Path) -> Command {
    let mut c = Command::new(path);
    c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    c
}

fn riot_data_dir() -> AppResult<PathBuf> {
    let base = std::env::var_os("LOCALAPPDATA").ok_or_else(|| err("LOCALAPPDATA is not set"))?;
    Ok(PathBuf::from(base).join("Riot Games").join("Riot Client"))
}

/* ------------------------------------------------------------------ */
/* Riot Client local API                                               */
/* ------------------------------------------------------------------ */

struct Api {
    base: String,
    port: u16,
    pid: u32,
    password: String,
    client: reqwest::Client,
}

impl Api {
    fn read() -> Option<Api> {
        let raw = std::fs::read_to_string(riot_data_dir().ok()?.join("Config").join("lockfile")).ok()?;
        let p: Vec<&str> = raw.trim().split(':').collect();
        if p.len() < 4 {
            return None;
        }
        let port: u16 = p[2].parse().ok()?;
        Some(Api {
            base: format!("https://127.0.0.1:{port}"),
            port,
            pid: p[1].parse().ok()?,
            password: p[3].to_string(),
            client: reqwest::Client::builder()
                .danger_accept_invalid_certs(true) // local self-signed certificate
                .no_proxy()
                .timeout(Duration::from_secs(3))
                .build()
                .ok()?,
        })
    }

    async fn get(&self, path: &str) -> Option<(u16, Value)> {
        let r = self.client.get(format!("{}{path}", self.base)).basic_auth("riot", Some(&self.password)).send().await.ok()?;
        let status = r.status().as_u16();
        Some((status, r.json().await.unwrap_or(Value::Null)))
    }

    async fn post_empty(&self, path: &str) -> Option<u16> {
        let r = self
            .client
            .post(format!("{}{path}", self.base))
            .basic_auth("riot", Some(&self.password))
            .header("Content-Type", "application/json")
            .body("{}")
            .send()
            .await
            .ok()?;
        Some(r.status().as_u16())
    }

    async fn string(&self, path: &str) -> AppResult<String> {
        match self.get(path).await {
            Some((200, Value::String(s))) => Ok(s),
            _ => Err(err("RENDERER_FAILED")),
        }
    }

    /// None when the API doesn't answer yet.
    async fn signed_in(&self) -> Option<bool> {
        let (code, v) = self.get("/player-session-lifecycle/v1/session").await?;
        if code != 200 {
            return None;
        }
        if v.get("puuid").and_then(Value::as_str).is_some_and(|s| !s.is_empty()) {
            return Some(true);
        }
        (v.get("loginState").and_then(Value::as_str) == Some("PendingLoginStrategy")).then_some(false)
    }

    /// Riot's own sign-out (what the Riot Client's Sign Out does); keeps the device id.
    async fn sign_out(&self) -> bool {
        self.client
            .delete(format!("{}/player-session-lifecycle/v1/session", self.base))
            .basic_auth("riot", Some(&self.password))
            .send()
            .await
            .is_ok_and(|r| r.status().is_success())
    }

    async fn username(&self) -> Option<String> {
        let (_, v) = self.get("/riot-client-auth/v1/userinfo").await?;
        v.get("preferred_username").and_then(Value::as_str).map(str::to_string)
    }

    async fn put_json(&self, path: &str, body: &Value) -> Option<u16> {
        let r = self.client.put(format!("{}{path}", self.base)).basic_auth("riot", Some(&self.password)).json(body).send().await.ok()?;
        Some(r.status().as_u16())
    }

    /// League platform of the signed-in account ("TR1", "EUW1"…), from Riot's own user info.
    async fn account_platform(&self) -> Option<String> {
        let (code, mut v) = self.get("/riot-client-auth/v1/userinfo").await?;
        if code != 200 {
            return None;
        }
        // Some Riot Client versions wrap the claims as a JSON string.
        if let Some(s) = v.get("userInfo").and_then(Value::as_str) {
            v = serde_json::from_str(s).ok()?;
        }
        let active_region = v.get("lol_region").and_then(Value::as_array).and_then(|list| {
            list.iter().find(|r| r.get("active").and_then(Value::as_bool) == Some(true)).or_else(|| list.first())
        });
        let platform = [v.pointer("/lol/cpid"), v.pointer("/lol/pid"), active_region.and_then(|r| r.get("cpid")), v.get("original_platform_id")]
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .find(|s| !s.is_empty())
            .map(str::to_ascii_uppercase);
        platform
    }
}

/// The names the Riot Client may use for a League platform's region, most likely first.
/// Riot Client 144 (Dec 2026) keeps its own list, and it isn't one format: it took "EUW" and
/// "TR1" but turned "EUW1" and "TR" into "NA" (checked by writing each and reading it back).
/// So both forms are offered and the one the client keeps wins.
fn region_candidates(platform: &str) -> Vec<String> {
    let short = match platform {
        "EUW1" => "EUW",
        "EUN1" => "EUNE",
        "NA1" => "NA",
        "TR1" => "TR",
        "RU1" => "RU",
        "JP1" => "JP",
        "BR1" => "BR",
        other => other.trim_end_matches(|c: char| c.is_ascii_digit()),
    };
    let mut out = vec![platform.to_string()];
    if !short.is_empty() && !short.eq_ignore_ascii_case(platform) {
        out.push(short.to_string());
    }
    out
}

/// The Riot Client starts League in the region it has on file (`--region=…`),
/// which its own window updates after signing in. This sign-in closes that
/// window first, so after switching to an account from another region (TR → EUW)
/// League would try the old region and fail with "An unexpected error occurred
/// while signing in" (ID_TOKEN_INVALID_FORMAT in the League client log). Set the
/// account's region before launching, the same way the Riot Client does.
///
/// A value the client doesn't know is stored as "NA" without an error (201), and League then
/// starts on NA with no session. So each candidate is read back, and the first one that stays
/// is kept; if none does, the old value is put back.
async fn match_region(api: &Api) {
    let Some(platform) = api.account_platform().await else {
        log::warn!("account region unknown, League keeps the Riot Client's region");
        return;
    };
    let candidates = region_candidates(&platform);
    let Some((200, current)) = api.get("/riotclient/region-locale").await else { return };
    let have = current.get("region").and_then(Value::as_str).unwrap_or("").to_string();
    if candidates.iter().any(|c| c.eq_ignore_ascii_case(&have)) {
        return;
    }
    for want in &candidates {
        let mut body = current.clone();
        body["region"] = json!(want);
        body["webRegion"] = json!(want);
        let code = api.put_json("/riotclient/region-locale", &body).await;
        // Let the Riot Client apply it, then see what it kept.
        tokio::time::sleep(Duration::from_millis(800)).await;
        let kept = match api.get("/riotclient/region-locale").await {
            Some((200, v)) => v.get("region").and_then(Value::as_str).unwrap_or("").to_string(),
            _ => String::new(),
        };
        if kept.eq_ignore_ascii_case(want) {
            log::info!("League region {have} -> {want} ({platform}): {code:?}");
            return;
        }
        log::info!("League region {want} not kept by the Riot Client (it stored {kept:?}); trying the next form");
    }
    // None stuck: put back what was there rather than leave the client on its fallback.
    let _ = api.put_json("/riotclient/region-locale", &current).await;
    log::warn!("League region for {platform} not accepted in any form ({candidates:?}); kept {have}");
}

/* ------------------------------------------------------------------ */
/* DevTools                                                            */
/* ------------------------------------------------------------------ */

type Socket = tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>;

struct Cdp {
    ws: Socket,
    seq: u64,
}

impl Cdp {
    async fn eval(&mut self, expression: &str) -> AppResult<Value> {
        self.seq += 1;
        let id = self.seq;
        let msg = json!({"id": id, "method": "Runtime.evaluate", "params": {"expression": expression, "returnByValue": true, "awaitPromise": true}});
        self.ws.send(Message::Text(msg.to_string().into())).await.map_err(|_| err("RENDERER_FAILED"))?;
        let deadline = Instant::now() + Duration::from_secs(15);
        while Instant::now() < deadline {
            let next = tokio::time::timeout(Duration::from_millis(500), self.ws.next()).await;
            let Ok(Some(Ok(Message::Text(text)))) = next else { continue };
            let Ok(v) = serde_json::from_str::<Value>(&text) else { continue };
            if v.get("id").and_then(Value::as_u64) != Some(id) {
                continue; // an event
            }
            if v.get("error").is_some() || v.pointer("/result/exceptionDetails").is_some() {
                return Err(err("RENDERER_FAILED"));
            }
            return Ok(v.pointer("/result/result/value").cloned().unwrap_or(Value::Null));
        }
        Err(err("RENDERER_FAILED"))
    }

    async fn close_browser(&mut self) {
        let _ = self.ws.send(Message::Text(json!({"id": 0, "method": "Browser.close"}).to_string().into())).await;
    }
}

/// The debug-enabled Riot Client window, plus what's needed to reopen a normal one.
struct Renderer {
    child: Child,
    ux: PathBuf,
    args: Vec<String>,
}

impl Renderer {
    /// Close the debug window; with `reopen`, start the normal Riot Client window instead.
    async fn finish(mut self, cdp: Option<&mut Cdp>, reopen: bool) {
        if let Some(c) = cdp {
            c.close_browser().await;
        }
        let start = Instant::now();
        while start.elapsed() < Duration::from_secs(3) {
            if matches!(self.child.try_wait(), Ok(Some(_))) {
                break;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        let _ = self.child.kill();
        if reopen {
            let _ = command(&self.ux).args(&self.args).spawn();
        }
    }
}

fn free_port() -> AppResult<u16> {
    let l = std::net::TcpListener::bind(("127.0.0.1", 0)).map_err(|_| err("RENDERER_FAILED"))?;
    Ok(l.local_addr().map_err(|_| err("RENDERER_FAILED"))?.port())
}

async fn wait_for_page(port: u16, child: &mut Child) -> AppResult<String> {
    let http = reqwest::Client::builder().no_proxy().timeout(Duration::from_secs(2)).build()?;
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(30) {
        if matches!(child.try_wait(), Ok(Some(_))) {
            return Err(err("RENDERER_FAILED"));
        }
        if let Ok(r) = http.get(format!("http://127.0.0.1:{port}/json/list")).send().await {
            if let Ok(list) = r.json::<Value>().await {
                let url = list.as_array().into_iter().flatten().find(|t| t["type"] == "page" && t["title"] == "Riot Client").and_then(|t| t["webSocketDebuggerUrl"].as_str());
                // Only a local debugger URL on the port we chose.
                if let Some(u) = url.filter(|u| u.starts_with(&format!("ws://127.0.0.1:{port}/devtools/page/"))) {
                    return Ok(u.to_string());
                }
            }
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    Err(err("RENDERER_FAILED"))
}

/* ------------------------------------------------------------------ */
/* Sign-in                                                             */
/* ------------------------------------------------------------------ */

/// Sign in, then start League unless `launch` is false (the shop-only refresh
/// reads what it needs from the Riot Client). The caller has already closed the
/// Riot Client and League, so the client comes up signed out.
pub async fn sign_in(services: PathBuf, username: String, password: String, verification_timeout: Option<Duration>, launch: bool) -> AppResult<()> {
    // 1. Headless Riot Client service, then wait until it reports "signed out".
    //    A remembered session may sign it straight in: if that's this account,
    //    just start League; if it's another one, sign out through Riot's own API
    //    (like the client's Sign Out). The Riot Client's data files are never
    //    deleted: they hold the device id (tdid) that tells Riot this PC is
    //    known, and losing it on every sign-in made Riot ask for a captcha.
    let spawn = || command(&services).arg("--headless").spawn().map_err(|e| err(format!("could not start the Riot Client: {e}")));
    let mut child = spawn()?;
    // The process we started, while we still watch it (see restarts below).
    let mut watching = true;
    let mut exited_at: Option<Instant> = None;
    let mut restarts = 0;
    let mut start = Instant::now();
    let mut signed_out_at: Option<Instant> = None;
    let api = loop {
        if start.elapsed() > Duration::from_secs(60) {
            return Err(err("RIOT_CLIENT_TIMEOUT"));
        }
        tokio::time::sleep(Duration::from_millis(300)).await;
        // On its first start after a Riot patch the client updates itself and
        // restarts; that restart can fail and it just exits (see
        // accounts::riot_exited_early). Start it again, twice at most, with a
        // fresh minute to come up.
        if watching && exited_at.is_none() && matches!(child.try_wait(), Ok(Some(_))) {
            exited_at = Some(Instant::now());
        }
        // A successful self-restart starts a new process right away; give it a moment.
        if exited_at.is_some_and(|at| at.elapsed() > Duration::from_secs(2)) {
            exited_at = None;
            let alive = tokio::task::spawn_blocking(crate::accounts::riot_services_running).await.unwrap_or(true);
            if alive || restarts >= 2 {
                watching = false; // it handed over to another process (or we gave up restarting)
            } else {
                restarts += 1;
                log::info!("Riot Client exited while starting (self-update); starting it again");
                child = spawn()?;
                start = Instant::now();
                continue;
            }
        }
        let Some(api) = Api::read() else { continue };
        match api.signed_in().await {
            Some(false) => break api,
            Some(true) => {
                if api.username().await.is_some_and(|n| n.eq_ignore_ascii_case(&username)) {
                    if launch {
                        match launch_league(&api).await {
                            Launch::Started => {}
                            Launch::NeedsUpdate => {
                                // Bring up the Riot Client's own window, where its Update button is.
                                let _ = api.post_empty("/riotclient/launch-ux").await;
                                return Err(err("LEAGUE_NEEDS_UPDATE"));
                            }
                            Launch::Failed => return Err(err("LEAGUE_LAUNCH_FAILED")),
                        }
                    }
                    return Ok(());
                }
                match signed_out_at {
                    None => {
                        if !api.sign_out().await {
                            return Err(err("STILL_SIGNED_IN"));
                        }
                        signed_out_at = Some(Instant::now());
                    }
                    Some(at) if at.elapsed() > Duration::from_secs(15) => return Err(err("STILL_SIGNED_IN")),
                    Some(_) => {}
                }
            }
            None => {}
        }
    };

    // 2. Riot's own UI, with a DevTools port on 127.0.0.1.
    let machine = api.string("/riotclient/machine-id").await?;
    let session = api.string("/product-session/v1/host-session/id").await?;
    let root = services.parent().ok_or_else(|| err("RIOT_CLIENT_NOT_FOUND"))?;
    let ux = root.join("RiotClientElectron").join("Riot Client.exe");
    if !ux.exists() {
        return Err(err("RIOT_CLIENT_NOT_FOUND"));
    }
    let data = riot_data_dir()?;
    let args: Vec<String> = vec![
        format!("--app-port={}", api.port),
        format!("--remoting-auth-token={}", api.password),
        format!("--app-pid={}", api.pid),
        format!("--machine-id={machine}"),
        format!("--session-id={session}"),
        format!("--app-root={}", root.display()),
        format!("--user-data-root={}", data.display()),
        format!("--log-dir={}", data.join("Logs").join("Riot Client UX Logs").display()),
        "--crashpad-environment=prod".into(),
        "--enable-hardware-acceleration".into(),
    ];
    let port = free_port()?;
    let mut debug_args = args.clone();
    debug_args.extend(["--allow-chrome-dev-tools".into(), "--remote-debugging-address=127.0.0.1".into(), format!("--remote-debugging-port={port}")]);
    let child = command(&ux).args(&debug_args).spawn().map_err(|_| err("RENDERER_FAILED"))?;
    let mut renderer = Renderer { child, ux, args };

    match fill_and_wait(&api, port, &mut renderer, &username, password, verification_timeout).await {
        Ok(mut cdp) => {
            // 3. Signed in: close the debug window and start League (if asked).
            renderer.finish(Some(&mut cdp), false).await;
            let started = if launch { launch_league(&api).await } else { Launch::Started };
            if started != Launch::Started {
                // League didn't start: show the normal Riot Client so nothing is hidden (and its
                // Update button is there when League needs one).
                let _ = command(&ux_path(&services)).args(&rebuild_args(&api, &machine, &session, root, &data)).spawn();
            }
            if started == Launch::NeedsUpdate {
                return Err(err("LEAGUE_NEEDS_UPDATE"));
            }
            Ok(())
        }
        Err((e, mut cdp)) => {
            renderer.finish(cdp.as_mut(), true).await;
            Err(e)
        }
    }
}

fn ux_path(services: &Path) -> PathBuf {
    services.parent().map(|r| r.join("RiotClientElectron").join("Riot Client.exe")).unwrap_or_default()
}

fn rebuild_args(api: &Api, machine: &str, session: &str, root: &Path, data: &Path) -> Vec<String> {
    vec![
        format!("--app-port={}", api.port),
        format!("--remoting-auth-token={}", api.password),
        format!("--app-pid={}", api.pid),
        format!("--machine-id={machine}"),
        format!("--session-id={session}"),
        format!("--app-root={}", root.display()),
        format!("--user-data-root={}", data.display()),
        format!("--log-dir={}", data.join("Logs").join("Riot Client UX Logs").display()),
        "--crashpad-environment=prod".into(),
        "--enable-hardware-acceleration".into(),
    ]
}

async fn fill_and_wait(
    api: &Api,
    port: u16,
    renderer: &mut Renderer,
    username: &str,
    password: String,
    verification_timeout: Option<Duration>,
) -> Result<Cdp, (AppError, Option<Cdp>)> {
    let url = wait_for_page(port, &mut renderer.child).await.map_err(|e| (e, None))?;
    let (ws, _) = tokio_tungstenite::connect_async(url.as_str()).await.map_err(|_| (err("RENDERER_FAILED"), None))?;
    let mut cdp = Cdp { ws, seq: 0 };
    macro_rules! tryc {
        ($e:expr) => {
            match $e {
                Ok(v) => v,
                Err(e) => return Err((e, Some(cdp))),
            }
        };
    }
    if tryc!(cdp.eval(RENDERER_JS).await) != Value::Bool(true) {
        return Err((err("RENDERER_FAILED"), Some(cdp)));
    }
    let start = Instant::now();
    while tryc!(cdp.eval("globalThis.__hexcoreLogin.ready()").await) != Value::Bool(true) {
        if start.elapsed() > Duration::from_secs(30) {
            let page = cdp.eval("globalThis.__hexcoreLogin.diag()").await.unwrap_or_default();
            log::warn!("sign-in: the form never became ready: {page}");
            return Err((err("RENDERER_FAILED"), Some(cdp)));
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    // Let Riot's own sign-in setup settle before filling.
    tokio::time::sleep(Duration::from_millis(1500)).await;
    let mut expression = format!("globalThis.__hexcoreLogin.fill(...{})", json!([username, password]));
    drop(password);
    let filled = cdp.eval(&expression).await;
    expression.clear();
    let filled = tryc!(filled);
    if filled != Value::Bool(true) {
        // The helper says why (a reason code, never a value): logged to find what the Riot Client changed.
        let page = cdp.eval("globalThis.__hexcoreLogin.diag()").await.unwrap_or_default();
        log::warn!("sign-in: could not fill the form ({filled}); page: {page}");
        return Err((err("RENDERER_FAILED"), Some(cdp)));
    }
    if tryc!(cdp.eval("globalThis.__hexcoreLogin.submit()").await) != Value::Bool(true) {
        log::warn!("sign-in: no form to submit");
        return Err((err("RENDERER_FAILED"), Some(cdp)));
    }

    // Wait for the result. A verification code or captcha shows the window and keeps waiting.
    let start = Instant::now();
    let mut shown: Option<Instant> = None;
    loop {
        if start.elapsed() > Duration::from_secs(300) {
            return Err((err("LOGIN_TIMEOUT"), Some(cdp)));
        }
        // A captcha or code that isn't answered in time (used by "refresh all": move on).
        if let (Some(at), Some(limit)) = (shown, verification_timeout) {
            if at.elapsed() > limit {
                return Err((err("VERIFICATION_TIMEOUT"), Some(cdp)));
            }
        }
        if api.signed_in().await == Some(true) {
            if let Some(name) = api.username().await {
                return if name.eq_ignore_ascii_case(username) { Ok(cdp) } else { Err((err("ACCOUNT_MISMATCH"), Some(cdp))) };
            }
        }
        let status = tryc!(cdp.eval("globalThis.__hexcoreLogin.status()").await);
        match status.as_str().unwrap_or("") {
            "captcha_rejected" => return Err((err("CAPTCHA_REJECTED"), Some(cdp))),
            "rate_limited" => return Err((err("RATE_LIMITED"), Some(cdp))),
            "rejected" | "changed" => return Err((err("LOGIN_FAILED:rejected"), Some(cdp))),
            "verification" if shown.is_none() => {
                let _ = cdp.eval("globalThis.__hexcoreLogin.showVerification()").await;
                shown = Some(Instant::now());
            }
            _ => {}
        }
        tokio::time::sleep(Duration::from_millis(300)).await;
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Launch {
    Started,
    /// The Riot Client holds League back until its update is installed.
    NeedsUpdate,
    Failed,
}

/// Where the Riot Client records League's update state for the live patchline.
fn league_update_status_file() -> PathBuf {
    PathBuf::from(std::env::var_os("ProgramData").unwrap_or_else(|| r"C:\ProgramData".into()))
        .join("Riot Games")
        .join("Metadata")
        .join("league_of_legends.live")
        .join("league_of_legends.live.update-status.json")
}

/// Whether a League update must be installed before it can start, as the Riot Client last wrote
/// it ({"status":{"updateAvailable":…,"updateRequired":…}}). League's automatic patching is off by
/// default, so after a patch (or a switch to a server on a newer build) the Riot Client waits for
/// the player to press Update.
fn update_required(raw: &str) -> bool {
    serde_json::from_str::<Value>(raw)
        .ok()
        .and_then(|v| v.pointer("/status/updateRequired").and_then(Value::as_bool))
        .unwrap_or(false)
}

fn league_update_required() -> bool {
    std::fs::read_to_string(league_update_status_file()).is_ok_and(|raw| update_required(&raw))
}

/// Ask the Riot Client to start League; retries while it's busy or patching.
async fn launch_league(api: &Api) -> Launch {
    match_region(api).await;
    let _ = tokio::task::spawn_blocking(crate::vanguard::ensure_running).await;
    for _ in 0..40 {
        if league_update_required() {
            return Launch::NeedsUpdate;
        }
        match api.post_empty("/product-launcher/v1/products/league_of_legends/patchlines/live").await {
            // 423: already launching.
            Some(code) if (200..300).contains(&code) || code == 423 => {
                // The Riot Client may accept the launch and then find the update (a server switch
                // checks the new build): give its status file a moment to say so.
                for _ in 0..6 {
                    tokio::time::sleep(Duration::from_millis(500)).await;
                    if league_update_required() {
                        return Launch::NeedsUpdate;
                    }
                }
                return Launch::Started;
            }
            _ => tokio::time::sleep(Duration::from_secs(1)).await,
        }
    }
    if league_update_required() { Launch::NeedsUpdate } else { Launch::Failed }
}

#[cfg(test)]
mod update_tests {
    use super::update_required;

    #[test]
    fn reads_the_riot_client_update_status() {
        assert!(update_required(r#"{"productSessionId":"x","status":{"updateAvailable":true,"updateRequired":true}}"#));
        assert!(!update_required(r#"{"productSessionId":"x","status":{"updateAvailable":false,"updateRequired":false}}"#));
        assert!(!update_required(r#"{"status":{"updateAvailable":true}}"#));
        assert!(!update_required("not json"));
    }
}

#[cfg(test)]
mod region_tests {
    use super::region_candidates;

    #[test]
    fn offers_platform_id_then_short_name() {
        assert_eq!(region_candidates("EUW1"), vec!["EUW1", "EUW"]);
        assert_eq!(region_candidates("TR1"), vec!["TR1", "TR"]);
        assert_eq!(region_candidates("EUN1"), vec!["EUN1", "EUNE"]);
        // Unknown platforms: the digits dropped as the second guess.
        assert_eq!(region_candidates("ME1"), vec!["ME1", "ME"]);
        // Already short: offered once.
        assert_eq!(region_candidates("KR"), vec!["KR"]);
    }
}
