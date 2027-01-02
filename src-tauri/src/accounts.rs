//! Account switching without passwords.
//!
//! When you sign in to the Riot Client with "Stay signed in", it keeps the
//! session in `%LOCALAPPDATA%\Riot Games\Riot Client\Data\RiotGamesPrivateSettings.yaml`.
//! Saving an account copies that file, encrypted with Windows DPAPI (only this
//! Windows user can decrypt it), into the app's data folder. Switching closes
//! the Riot Client and League, puts the chosen file back and starts League.
//!
//! No password is ever asked for or stored, nothing is typed into the Riot
//! Client, and the game itself is never touched: switching is refused while a
//! match is running.

use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::sync::Notify;

use crate::error::{AppError, AppResult};

const RIOT_PROCESSES: &[&str] = &[
    "LeagueClientUxRender.exe",
    "LeagueClientUx.exe",
    "LeagueClient.exe",
    "Riot Client.exe",
    "RiotClientUxRender.exe",
    "RiotClientUx.exe",
    "RiotClientServices.exe",
    "RiotClientCrashHandler.exe",
];
const GAME_PROCESS: &str = "League of Legends.exe";

fn err(msg: impl Into<String>) -> AppError {
    AppError::InvalidRequest(msg.into())
}

/* ------------------------------------------------------------------ */
/* DPAPI                                                               */
/* ------------------------------------------------------------------ */

#[cfg(windows)]
mod dpapi {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    fn run(data: &[u8], protect: bool) -> Option<Vec<u8>> {
        let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
        let mut output = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
        // SAFETY: input points at live memory for the call; on success the
        // output buffer is allocated by Windows and released with LocalFree.
        let ok = unsafe {
            if protect {
                CryptProtectData(&input, std::ptr::null(), std::ptr::null(), std::ptr::null(), std::ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut output)
            } else {
                CryptUnprotectData(&input, std::ptr::null_mut(), std::ptr::null(), std::ptr::null(), std::ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut output)
            }
        };
        if ok == 0 || output.pbData.is_null() {
            return None;
        }
        // SAFETY: Windows returned cbData valid bytes at pbData.
        let out = unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec() };
        unsafe { LocalFree(output.pbData as _) };
        Some(out)
    }

    pub fn protect(data: &[u8]) -> Option<Vec<u8>> {
        run(data, true)
    }
    pub fn unprotect(data: &[u8]) -> Option<Vec<u8>> {
        run(data, false)
    }
}

#[cfg(not(windows))]
mod dpapi {
    pub fn protect(_: &[u8]) -> Option<Vec<u8>> {
        None
    }
    pub fn unprotect(_: &[u8]) -> Option<Vec<u8>> {
        None
    }
}

/* ------------------------------------------------------------------ */
/* Paths and processes                                                 */
/* ------------------------------------------------------------------ */

fn riot_data_dir() -> AppResult<PathBuf> {
    let base = std::env::var_os("LOCALAPPDATA").ok_or_else(|| err("LOCALAPPDATA is not set"))?;
    Ok(PathBuf::from(base).join("Riot Games").join("Riot Client").join("Data"))
}

fn session_file() -> AppResult<PathBuf> {
    Ok(riot_data_dir()?.join("RiotGamesPrivateSettings.yaml"))
}

/// RiotClientServices.exe, from the installer's own record.
fn riot_client_exe() -> AppResult<PathBuf> {
    let installs = PathBuf::from(std::env::var_os("ProgramData").unwrap_or_else(|| "C:\\ProgramData".into()))
        .join("Riot Games")
        .join("RiotClientInstalls.json");
    if let Ok(raw) = std::fs::read_to_string(&installs) {
        if let Ok(v) = serde_json::from_str::<Value>(&raw) {
            for key in ["rc_live", "rc_default"] {
                if let Some(p) = v.get(key).and_then(Value::as_str) {
                    let p = PathBuf::from(p);
                    if p.exists() {
                        return Ok(p);
                    }
                }
            }
        }
    }
    let fallback = PathBuf::from(r"C:\Riot Games\Riot Client\RiotClientServices.exe");
    if fallback.exists() {
        return Ok(fallback);
    }
    Err(err("RIOT_CLIENT_NOT_FOUND"))
}

/// Whether the Riot Client service is up (any instance, ours or not).
pub(crate) fn riot_services_running() -> bool {
    running(&["RiotClientServices.exe"])
}

/// The Riot Client updates itself on its first start after a Riot patch (often
/// the first start of the day), then restarts itself. That restart can fail
/// (Riot Client 143, 2026-12-02: "Failed restarting Riot Client: Failed
/// spawning executable: OS error 123" in Logs\Launcher) and it just exits, so
/// nothing opens. Call this when `child` has exited: true when it went away
/// without leaving a Riot Client behind, i.e. it should be started again.
pub(crate) fn riot_exited_early(child: &mut std::process::Child) -> bool {
    if !matches!(child.try_wait(), Ok(Some(_))) {
        return false;
    }
    // A successful self-restart starts a new process right away; give it a moment.
    std::thread::sleep(Duration::from_secs(2));
    !riot_services_running()
}

fn running(names: &[&str]) -> bool {
    let mut sys = sysinfo::System::new();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    sys.processes().values().any(|p| {
        let n = p.name().to_string_lossy();
        names.iter().any(|x| n.eq_ignore_ascii_case(x))
    })
}

fn kill_processes(names: &[&str]) {
    let mut sys = sysinfo::System::new();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    for p in sys.processes().values() {
        let n = p.name().to_string_lossy();
        if names.iter().any(|x| n.eq_ignore_ascii_case(x)) {
            let _ = p.kill();
        }
    }
}

/// How often Hexcore closed the Riot Client: one it closed itself is not started again.
static CLOSED: AtomicU64 = AtomicU64::new(0);

/// The client or a game is open.
pub(crate) fn client_open() -> bool {
    running(&["LeagueClientUxRender.exe", "LeagueClientUx.exe", "LeagueClient.exe", GAME_PROCESS])
}

pub(crate) fn game_running() -> bool {
    running(&[GAME_PROCESS])
}

pub(crate) fn close_riot() -> AppResult<()> {
    if game_running() {
        return Err(err("GAME_RUNNING"));
    }
    CLOSED.fetch_add(1, Ordering::SeqCst);
    if !running(RIOT_PROCESSES) {
        return Ok(()); // nothing to close, nothing to wait for
    }
    kill_processes(RIOT_PROCESSES);
    // Wait until they're gone, so the session file isn't rewritten on exit.
    for i in 1..=100 {
        // One that was only just starting can come up after the first round.
        if i % 15 == 0 {
            kill_processes(RIOT_PROCESSES);
        }
        if !running(RIOT_PROCESSES) {
            std::thread::sleep(Duration::from_millis(500));
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    Err(err("RIOT_STILL_RUNNING"))
}

pub(crate) fn launch_riot(league: bool) -> AppResult<()> {
    if league {
        // League started before Vanguard fails to sign in; make sure it is up first.
        crate::vanguard::ready_for_launch();
    }
    let exe = riot_client_exe()?;
    let spawn = move || {
        let mut cmd = Command::new(&exe);
        if league {
            cmd.args(["--launch-product=league_of_legends", "--launch-patchline=live"]);
        }
        cmd.spawn()
    };
    let closed = CLOSED.load(Ordering::SeqCst);
    let mut child = spawn().map_err(|e| err(format!("could not start the Riot Client: {e}")))?;
    // Watch the first minute: if it exits after updating itself without
    // coming back (see riot_exited_early), start it once more.
    std::thread::spawn(move || {
        let start = std::time::Instant::now();
        while start.elapsed() < Duration::from_secs(60) {
            std::thread::sleep(Duration::from_millis(500));
            if riot_exited_early(&mut child) {
                // Signed out, or on to another account, meanwhile.
                if CLOSED.load(Ordering::SeqCst) != closed {
                    return;
                }
                log::info!("Riot Client exited while starting (self-update); starting it again");
                let _ = spawn();
                return;
            }
            if matches!(child.try_wait(), Ok(Some(_))) {
                return; // it handed over to another Riot Client process
            }
        }
    });
    Ok(())
}

/// League client processes (the Riot Client is not one of them).
const LEAGUE_PROCESSES: &[&str] = &["LeagueClientUxRender.exe", "LeagueClientUx.exe", "LeagueClient.exe"];

/* ------------------------------------------------------------------ */
/* Storage                                                             */
/* ------------------------------------------------------------------ */

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    /// Empty until the account has been signed in once while the app was open.
    #[serde(default)]
    pub puuid: String,
    #[serde(default)]
    pub game_name: String,
    #[serde(default)]
    pub tag_line: String,
    #[serde(default)]
    pub label: String,
    /// Riot sign-in name for accounts added by hand (the password is stored separately, encrypted).
    #[serde(default)]
    pub username: String,
    /// Filled in by accounts_list, never stored.
    #[serde(default, skip_deserializing)]
    pub has_password: bool,
    #[serde(default, skip_deserializing)]
    pub has_session: bool,
    #[serde(default)]
    pub region: String,
    pub saved_at: u64,
    /// Last known look at this account (rank, wallet, collection, shop), written by the frontend.
    #[serde(default)]
    pub snapshot: Option<Value>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountIdentity {
    pub puuid: String,
    pub game_name: String,
    pub tag_line: String,
    #[serde(default)]
    pub region: String,
}

fn store_dir(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    let _ = app;
    crate::paths::sub("accounts").map_err(|e| err(format!("could not create the accounts folder: {e}")))
}

fn read_index(app: &tauri::AppHandle) -> AppResult<Vec<Account>> {
    read_list(&store_dir(app)?.join("accounts.json"))
}

/// The list in the file; empty only when there is none yet. One that can't be read just now is an
/// error: taken as empty, the next save would write over every account. One that makes no sense is
/// kept beside it, so nothing in it is lost.
fn read_list(path: &std::path::Path) -> AppResult<Vec<Account>> {
    let raw = match std::fs::read_to_string(path) {
        Ok(raw) => raw,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(err(format!("could not read the accounts: {e}"))),
    };
    serde_json::from_str(&raw).or_else(|e| {
        let kept = path.with_file_name(format!("accounts.broken-{}.json", now()));
        log::error!("the accounts file makes no sense ({e}); kept as {}", kept.display());
        std::fs::rename(path, &kept).map_err(|e| err(format!("could not read the accounts: {e}")))?;
        Ok(Vec::new())
    })
}

/// Every name the saved accounts go by, for a problem report to leave out.
pub fn known_names(app: &tauri::AppHandle) -> AppResult<Vec<String>> {
    Ok(read_index(app)?
        .into_iter()
        .flat_map(|a| [format!("{}#{}", a.game_name, a.tag_line), a.game_name, a.label, a.username])
        .collect())
}

fn write_index(app: &tauri::AppHandle, list: &[Account]) -> AppResult<()> {
    let path = store_dir(app)?.join("accounts.json");
    let tmp = path.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(list).map_err(|e| err(e.to_string()))?;
    std::fs::write(&tmp, json).map_err(|e| err(format!("could not save accounts: {e}")))?;
    std::fs::rename(&tmp, &path).map_err(|e| err(format!("could not save accounts: {e}")))?;
    Ok(())
}

fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/* ------------------------------------------------------------------ */
/* Commands                                                            */
/* ------------------------------------------------------------------ */

#[tauri::command]
pub fn accounts_list(app: tauri::AppHandle) -> AppResult<Vec<Account>> {
    let dir = store_dir(&app)?;
    let mut list = read_index(&app)?;
    for a in &mut list {
        a.has_password = dir.join(format!("{}.pw", a.id)).exists();
        a.has_session = dir.join(format!("{}.session", a.id)).exists();
    }
    Ok(list)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManualAccount {
    #[serde(default)]
    pub label: String,
    pub username: String,
    /// Empty when editing means "keep the saved password".
    #[serde(default)]
    pub password: String,
    #[serde(default)]
    pub game_name: String,
    #[serde(default)]
    pub tag_line: String,
}

fn clip(s: &str, n: usize) -> String {
    s.trim().chars().take(n).collect()
}

/// Add an account by hand (sign-in name + password), or update one when `id` is given.
#[tauri::command]
pub fn accounts_save_manual(app: tauri::AppHandle, id: Option<String>, account: ManualAccount) -> AppResult<Account> {
    let username = clip(&account.username, 64);
    if username.is_empty() {
        return Err(err("USERNAME_REQUIRED"));
    }
    if account.password.len() > 256 {
        return Err(err("password too long"));
    }
    let mut list = read_index(&app)?;
    let dir = store_dir(&app)?;
    let index = match &id {
        Some(id) => {
            let idx = list.iter().position(|a| &a.id == id).ok_or_else(|| err("unknown account"))?;
            if list.iter().enumerate().any(|(i, a)| i != idx && a.username.eq_ignore_ascii_case(&username)) {
                return Err(err("DUPLICATE_USERNAME"));
            }
            Some(idx)
        }
        None => {
            if list.iter().any(|a| a.username.eq_ignore_ascii_case(&username)) {
                return Err(err("DUPLICATE_USERNAME"));
            }
            None
        }
    };
    if index.is_none() && account.password.is_empty() {
        return Err(err("PASSWORD_REQUIRED"));
    }
    let id = index.map(|i| list[i].id.clone()).unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    if !account.password.is_empty() {
        let sealed = dpapi::protect(account.password.as_bytes()).ok_or_else(|| err("could not encrypt the password"))?;
        std::fs::write(dir.join(format!("{id}.pw")), sealed).map_err(|e| err(format!("could not save the password: {e}")))?;
    }
    let mut a = match index {
        Some(i) => list[i].clone(),
        None => Account {
            id: id.clone(),
            puuid: String::new(),
            game_name: String::new(),
            tag_line: String::new(),
            label: String::new(),
            username: String::new(),
            has_password: false,
            has_session: false,
            region: String::new(),
            saved_at: now(),
            snapshot: None,
        },
    };
    a.username = username;
    a.label = clip(&account.label, 40);
    a.has_password = dir.join(format!("{id}.pw")).exists();
    // The Riot ID typed here is only a hint; the real one replaces it after the first sign-in.
    if a.puuid.is_empty() || !account.game_name.trim().is_empty() {
        a.game_name = clip(&account.game_name, 16);
        a.tag_line = clip(&account.tag_line.trim_start_matches('#'), 5);
    }
    match index {
        Some(i) => list[i] = a.clone(),
        None => list.push(a.clone()),
    }
    write_index(&app, &list)?;
    log::info!("account saved by hand");
    a.has_password = dir.join(format!("{id}.pw")).exists();
    a.has_session = dir.join(format!("{id}.session")).exists();
    Ok(a)
}

/* ------------------------------------------------------------------ */
/* One sign-in at a time                                               */
/* ------------------------------------------------------------------ */

// Two at once (a second press on the way, a press in each of Hexcore's windows) each closed the
// Riot Client the other had just started, and both stood still (2026-12-29). The newest one counts:
// the one before it lets go, and the new one begins once it has.
static ASKED: AtomicU64 = AtomicU64::new(0);
static NEWER: Notify = Notify::const_new();
static TURN: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

struct Turn {
    mine: u64,
    _held: tokio::sync::MutexGuard<'static, ()>,
}

impl Turn {
    async fn take() -> Self {
        let mine = ASKED.fetch_add(1, Ordering::SeqCst) + 1;
        NEWER.notify_waiters();
        Self { mine, _held: TURN.lock().await }
    }

    fn current(&self) -> bool {
        ASKED.load(Ordering::SeqCst) == self.mine
    }

    /// `work`, unless another sign-in (or Cancel) comes first.
    async fn unless_newer<T>(&self, work: impl std::future::Future<Output = AppResult<T>>) -> AppResult<T> {
        let newer = NEWER.notified();
        tokio::pin!(newer);
        // Listens from here on, so one asked for between the check and the wait isn't missed.
        newer.as_mut().enable();
        if !self.current() {
            return Err(err("LOGIN_REPLACED"));
        }
        tokio::select! {
            r = work => r,
            _ = newer => Err(err("LOGIN_REPLACED")),
        }
    }
}

/// The Riot Client and League closed, on a thread of its own.
async fn close_all() -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(close_riot).await.map_err(|e| err(e.to_string()))?
}

/// Closes what runs and signs in. What fails before Riot was asked (its client didn't start, its window
/// or form didn't come) is tried once more from the start; a refusal never is, as too many are punished.
async fn sign_in_fresh(turn: &Turn, username: &str, password: &str, verification_timeout: Option<Duration>, launch: bool) -> AppResult<()> {
    let services = riot_client_exe()?;
    // Already signed in to it, only League isn't open: nothing to close or to fill in.
    if launch && !running(LEAGUE_PROCESSES) && turn.unless_newer(async { Ok(crate::login::launch_if_signed_in(username).await) }).await? {
        return Ok(());
    }
    for last in [false, true] {
        // The Riot Client's data file is left alone: it carries the device id Riot uses to recognise this PC.
        close_all().await?;
        let r = turn.unless_newer(crate::login::sign_in(services.clone(), username.to_string(), password.to_string(), verification_timeout, launch, last)).await;
        match r {
            Err(e) if !last && crate::login::worth_another_try(&e) => log::warn!("sign-in: {e}; once more from the start"),
            r => return r,
        }
    }
    unreachable!("the last try returns")
}

/// "Cancel" while an account is being signed in to: it lets go, and what it had opened is closed.
#[tauri::command]
pub async fn accounts_cancel_login() -> AppResult<()> {
    let _turn = Turn::take().await;
    log::info!("sign-in cancelled");
    close_all().await
}

/// Sign in to a saved account: restore its "Stay signed in" session when there is
/// one, otherwise sign out and type its username and password into the Riot Client.
#[tauri::command]
pub async fn accounts_login(app: tauri::AppHandle, id: String, verification_timeout_secs: Option<u64>, launch_league: Option<bool>) -> AppResult<()> {
    let launch = launch_league.unwrap_or(true);
    if !valid_id(&id) {
        return Err(err("invalid account id"));
    }
    let limit = verification_timeout_secs.map(std::time::Duration::from_secs);
    let turn = Turn::take().await;
    let dir = store_dir(&app)?;
    if dir.join(format!("{id}.session")).exists() && dir.join(format!("{id}.pw")).exists() {
        // Prefer the password when both exist: a saved session can expire silently.
        return login_with_password(&turn, &app, &id, limit, launch).await;
    }
    if dir.join(format!("{id}.session")).exists() && launch {
        return switch_session(app, id).await;
    }
    login_with_password(&turn, &app, &id, limit, launch).await
}

/// The sign-in screen's form: sign in with a username and password typed there, without saving
/// them (saving first is the form's "Remember me", through accounts_save_manual + accounts_login).
/// Same path as a saved account's password sign-in.
#[tauri::command]
pub async fn accounts_login_typed(username: String, password: String) -> AppResult<()> {
    let username = clip(username.trim(), 64);
    if username.is_empty() || password.is_empty() || password.len() > 256 {
        return Err(err("invalid credentials"));
    }
    let turn = Turn::take().await;
    sign_in_fresh(&turn, &username, &password, None, true).await?;
    log::info!("signed in with typed credentials");
    Ok(())
}

async fn login_with_password(turn: &Turn, app: &tauri::AppHandle, id: &str, verification_timeout: Option<std::time::Duration>, launch: bool) -> AppResult<()> {
    let list = read_index(app)?;
    let account = list.iter().find(|a| a.id == id).ok_or_else(|| err("unknown account"))?;
    let sealed = std::fs::read(store_dir(app)?.join(format!("{id}.pw"))).map_err(|_| err("PASSWORD_MISSING"))?;
    let password = String::from_utf8(dpapi::unprotect(&sealed).ok_or_else(|| err("SESSION_UNREADABLE"))?).map_err(|_| err("SESSION_UNREADABLE"))?;
    let username = account.username.clone();
    sign_in_fresh(turn, &username, &password, verification_timeout, launch).await?;
    log::info!("signed in with saved credentials");
    Ok(())
}

/// After signing in to a hand-added account, attach its real Riot ID and PUUID
/// (and its session, when "Stay signed in" was used). Another entry for the same
/// PUUID is merged into this one.
#[tauri::command]
pub fn accounts_link(app: tauri::AppHandle, id: String, identity: AccountIdentity) -> AppResult<()> {
    if !valid_id(&id) || identity.puuid.is_empty() {
        return Err(err("invalid account"));
    }
    let dir = store_dir(&app)?;
    let mut list = read_index(&app)?;
    let i = list.iter().position(|a| a.id == id).ok_or_else(|| err("unknown account"))?;
    if let Some(j) = list.iter().position(|a| a.id != id && a.puuid == identity.puuid) {
        let other = list.remove(j);
        let i = list.iter().position(|a| a.id == id).unwrap_or(i);
        if list[i].snapshot.is_none() {
            list[i].snapshot = other.snapshot.clone();
        }
        if list[i].label.is_empty() {
            list[i].label = other.label.clone();
        }
        let _ = std::fs::remove_file(dir.join(format!("{}.session", other.id)));
        let _ = std::fs::remove_file(dir.join(format!("{}.pw", other.id)));
    }
    let i = list.iter().position(|a| a.id == id).ok_or_else(|| err("unknown account"))?;
    list[i].puuid = identity.puuid;
    list[i].game_name = identity.game_name;
    list[i].tag_line = identity.tag_line;
    if !identity.region.is_empty() {
        list[i].region = identity.region;
    }
    if accounts_session_remembered()? {
        if let Ok(raw) = std::fs::read(session_file()?) {
            if let Some(sealed) = dpapi::protect(&raw) {
                let _ = std::fs::write(dir.join(format!("{id}.session")), sealed);
            }
        }
    }
    write_index(&app, &list)
}

/// Whether the Riot Client currently holds a "Stay signed in" session that can be saved.
#[tauri::command]
pub fn accounts_session_remembered() -> AppResult<bool> {
    let raw = std::fs::read_to_string(session_file()?).unwrap_or_default();
    Ok(raw.contains("\"ssid\"") || raw.contains("name: ssid"))
}

/// Save the Riot Client's current session for the signed-in account.
#[tauri::command]
pub fn accounts_save_current(app: tauri::AppHandle, identity: AccountIdentity) -> AppResult<Account> {
    if identity.puuid.is_empty() {
        return Err(err("NOT_SIGNED_IN"));
    }
    if !accounts_session_remembered()? {
        return Err(err("NOT_REMEMBERED"));
    }
    let raw = std::fs::read(session_file()?).map_err(|e| err(format!("could not read the Riot Client session: {e}")))?;
    let sealed = dpapi::protect(&raw).ok_or_else(|| err("could not encrypt the session"))?;

    let mut list = read_index(&app)?;
    let existing = list.iter().position(|a| a.puuid == identity.puuid);
    let id = existing.map(|i| list[i].id.clone()).unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let dir = store_dir(&app)?;
    std::fs::write(dir.join(format!("{id}.session")), sealed).map_err(|e| err(format!("could not save the session: {e}")))?;

    let account = Account {
        id: id.clone(),
        puuid: identity.puuid,
        game_name: identity.game_name,
        tag_line: identity.tag_line,
        label: existing.map(|i| list[i].label.clone()).unwrap_or_default(),
        username: existing.map(|i| list[i].username.clone()).unwrap_or_default(),
        has_password: dir.join(format!("{id}.pw")).exists(),
        has_session: true,
        region: identity.region,
        saved_at: now(),
        snapshot: existing.and_then(|i| list[i].snapshot.clone()),
    };
    match existing {
        Some(i) => list[i] = account.clone(),
        None => list.push(account.clone()),
    }
    write_index(&app, &list)?;
    log::info!("account session saved");
    Ok(account)
}

/// Close the Riot Client and League, restore the chosen session and start League.
#[tauri::command]
pub async fn accounts_switch(app: tauri::AppHandle, id: String) -> AppResult<()> {
    let _turn = Turn::take().await;
    switch_session(app, id).await
}

async fn switch_session(app: tauri::AppHandle, id: String) -> AppResult<()> {
    if !valid_id(&id) {
        return Err(err("invalid account id"));
    }
    let sealed = std::fs::read(store_dir(&app)?.join(format!("{id}.session"))).map_err(|_| err("SESSION_MISSING"))?;
    let raw = dpapi::unprotect(&sealed).ok_or_else(|| err("SESSION_UNREADABLE"))?;
    tauri::async_runtime::spawn_blocking(move || -> AppResult<()> {
        close_riot()?;
        let path = session_file()?;
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir).map_err(|e| err(e.to_string()))?;
        }
        std::fs::write(&path, raw).map_err(|e| err(format!("could not restore the session: {e}")))?;
        launch_riot(true)
    })
    .await
    .map_err(|e| err(e.to_string()))??;
    log::info!("switched account");
    Ok(())
}

/// Signs out for good ("Sign out" in the question before quitting): League quits through its own
/// API, the Riot Client signs out and closes. Hexcore's sign-in screen comes by itself once the client
/// is gone. Refused where leaving costs a dodge or leaves a game.
#[tauri::command]
pub async fn accounts_sign_out(app: tauri::AppHandle, manager: tauri::State<'_, std::sync::Arc<crate::lcu::manager::LcuManager>>) -> AppResult<()> {
    let blocking = |e: tauri::Error| err(e.to_string());
    if tauri::async_runtime::spawn_blocking(|| running(&[GAME_PROCESS])).await.map_err(blocking)? {
        return Err(err("SIGN_OUT_IN_GAME"));
    }
    let mut puuid = String::new();
    if let Some(client) = manager.client() {
        if let Ok(r) = client.request("GET", "/lol-gameflow/v1/gameflow-phase", None).await {
            if matches!(r.body.as_str(), Some("ChampSelect" | "GameStart" | "InProgress" | "Reconnect")) {
                return Err(err("SIGN_OUT_IN_GAME"));
            }
        }
        if let Ok(r) = client.request("GET", "/lol-summoner/v1/current-summoner", None).await {
            puuid = r.body.get("puuid").and_then(Value::as_str).unwrap_or_default().to_string();
        }
        // It may drop the connection while answering: that still means it is quitting.
        let _ = client.request("POST", "/process-control/v1/process/quit", None).await;
    }
    // Its own way out signs out of League; one that hangs is closed with the Riot Client below.
    tauri::async_runtime::spawn_blocking(|| {
        for _ in 0..60 {
            if !running(LEAGUE_PROCESSES) {
                return;
            }
            std::thread::sleep(Duration::from_millis(250));
        }
    })
    .await
    .map_err(blocking)?;
    // Riot's own sign-out keeps the device id, so the next sign-in needs no captcha, but it may end
    // the session everywhere. An account saved with nothing but that session (no password) keeps
    // working only if the session is dropped here, not ended.
    let dir = store_dir(&app)?;
    let only_session = !puuid.is_empty()
        && read_index(&app)?.iter().any(|a| a.puuid == puuid && dir.join(format!("{}.session", a.id)).exists() && !dir.join(format!("{}.pw", a.id)).exists());
    let ended = !only_session && crate::login::sign_out_current().await;
    tauri::async_runtime::spawn_blocking(move || -> AppResult<()> {
        close_riot()?;
        if !ended || accounts_session_remembered()? {
            let path = session_file()?;
            if path.exists() {
                std::fs::remove_file(&path).map_err(|e| err(format!("could not clear the session: {e}")))?;
            }
        }
        Ok(())
    })
    .await
    .map_err(blocking)??;
    log::info!("signed out");
    Ok(())
}

/// Sign out locally so a different account can sign in: closes the Riot Client,
/// removes its saved session (saved accounts keep their own copy) and opens the sign-in screen;
/// League starts once the new account has signed in.
#[tauri::command]
pub async fn accounts_sign_in_new() -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(|| -> AppResult<()> {
        close_riot()?;
        let path = session_file()?;
        if path.exists() {
            std::fs::remove_file(&path).map_err(|e| err(format!("could not clear the session: {e}")))?;
        }
        // Ask League to start after sign-in, so the new account can be saved right away.
        launch_riot(true)
    })
    .await
    .map_err(|e| err(e.to_string()))??;
    Ok(())
}

#[tauri::command]
pub fn accounts_remove(app: tauri::AppHandle, id: String) -> AppResult<()> {
    if !valid_id(&id) {
        return Err(err("invalid account id"));
    }
    let mut list = read_index(&app)?;
    list.retain(|a| a.id != id);
    let _ = std::fs::remove_file(store_dir(&app)?.join(format!("{id}.session")));
    let _ = std::fs::remove_file(store_dir(&app)?.join(format!("{id}.pw")));
    write_index(&app, &list)
}

#[tauri::command]
pub fn accounts_set_label(app: tauri::AppHandle, id: String, label: String) -> AppResult<()> {
    let mut list = read_index(&app)?;
    let a = list.iter_mut().find(|a| a.id == id).ok_or_else(|| err("unknown account"))?;
    a.label = label.chars().take(40).collect();
    write_index(&app, &list)
}

/// Store the latest look at a saved account (matched by PUUID). Unsaved accounts are ignored.
#[tauri::command]
pub fn accounts_set_snapshot(app: tauri::AppHandle, puuid: String, snapshot: Value) -> AppResult<bool> {
    if serde_json::to_string(&snapshot).map(|s| s.len()).unwrap_or(usize::MAX) > 2 * 1024 * 1024 {
        return Err(err("snapshot too large"));
    }
    let mut list = read_index(&app)?;
    let Some(a) = list.iter_mut().find(|a| a.puuid == puuid) else { return Ok(false) };
    a.snapshot = Some(snapshot);
    write_index(&app, &list)?;
    Ok(true)
}

/* ------------------------------------------------------------------ */
/* Order, export and import                                            */
/* ------------------------------------------------------------------ */

/// Save the order the user dragged the accounts into.
#[tauri::command]
pub fn accounts_reorder(app: tauri::AppHandle, ids: Vec<String>) -> AppResult<()> {
    let mut list = read_index(&app)?;
    let rank = |id: &str| ids.iter().position(|x| x == id).unwrap_or(usize::MAX);
    list.sort_by_key(|a| rank(&a.id));
    write_index(&app, &list)
}

const EXPORT_FORMAT: &str = "hexcore-accounts";
const KDF_ROUNDS: u32 = 600_000;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportedAccount {
    label: String,
    username: String,
    #[serde(default)]
    password: String,
    #[serde(default)]
    game_name: String,
    #[serde(default)]
    tag_line: String,
    #[serde(default)]
    region: String,
}

/// Version 1: always encrypted. Version 2 adds plain files (`encrypted: false`,
/// accounts in the clear under `accounts`), with or without passwords.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportFile {
    format: String,
    version: u32,
    #[serde(default = "yes")]
    encrypted: bool,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    kdf: String,
    #[serde(default, skip_serializing_if = "is_zero")]
    iterations: u32,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    salt: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    nonce: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    data: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    accounts: Option<Vec<ExportedAccount>>,
}

fn yes() -> bool {
    true
}
fn is_zero(n: &u32) -> bool {
    *n == 0
}

fn export_key(passphrase: &str, salt: &[u8], rounds: u32) -> [u8; 32] {
    let mut key = [0u8; 32];
    pbkdf2::pbkdf2_hmac::<sha2::Sha256>(passphrase.as_bytes(), salt, rounds, &mut key);
    key
}

/// Write every account (sign-in name, password, label, Riot ID) to a file
/// encrypted with AES-256-GCM under a key derived from the user's passphrase
/// (PBKDF2-SHA256, 600 000 rounds). Saved sessions aren't exported: they only
/// work on this PC.
#[tauri::command]
pub async fn accounts_export(app: tauri::AppHandle, path: String, passphrase: Option<String>, include_passwords: Option<bool>) -> AppResult<usize> {
    tauri::async_runtime::spawn_blocking(move || accounts_export_sync(app, path, passphrase, include_passwords))
        .await
        .map_err(|e| err(e.to_string()))?
}

fn accounts_export_sync(app: tauri::AppHandle, path: String, passphrase: Option<String>, include_passwords: Option<bool>) -> AppResult<usize> {
    use aes_gcm::aead::{Aead, AeadCore, KeyInit, OsRng};
    use base64::Engine;
    let passphrase = passphrase.filter(|p| !p.is_empty());
    if let Some(p) = &passphrase {
        if p.chars().count() < 6 {
            return Err(err("PASSPHRASE_TOO_SHORT"));
        }
    }
    let with_passwords = passphrase.is_some() || include_passwords.unwrap_or(false);
    let dir = store_dir(&app)?;
    let list = read_index(&app)?;
    let mut out = Vec::new();
    for a in &list {
        let password = if with_passwords {
            std::fs::read(dir.join(format!("{}.pw", a.id)))
                .ok()
                .and_then(|s| dpapi::unprotect(&s))
                .and_then(|b| String::from_utf8(b).ok())
                .unwrap_or_default()
        } else {
            String::new()
        };
        if a.username.is_empty() {
            continue; // session-only accounts can't be moved
        }
        out.push(ExportedAccount {
            label: a.label.clone(),
            username: a.username.clone(),
            password,
            game_name: a.game_name.clone(),
            tag_line: a.tag_line.clone(),
            region: a.region.clone(),
        });
    }
    let count = out.len();
    let Some(passphrase) = passphrase else {
        let file = ExportFile {
            format: EXPORT_FORMAT.into(),
            version: 2,
            encrypted: false,
            kdf: String::new(),
            iterations: 0,
            salt: String::new(),
            nonce: String::new(),
            data: String::new(),
            accounts: Some(out),
        };
        std::fs::write(&path, serde_json::to_string_pretty(&file).map_err(|e| err(e.to_string()))?).map_err(|e| err(format!("could not write the file: {e}")))?;
        log::info!("exported {count} accounts without encryption (passwords: {with_passwords})");
        return Ok(count);
    };
    let plain = serde_json::to_vec(&out).map_err(|e| err(e.to_string()))?;
    let mut salt = [0u8; 16];
    getrandom_fill(&mut salt)?;
    let key = export_key(&passphrase, &salt, KDF_ROUNDS);
    let cipher = aes_gcm::Aes256Gcm::new_from_slice(&key).map_err(|_| err("encryption failed"))?;
    let nonce = aes_gcm::Aes256Gcm::generate_nonce(&mut OsRng);
    let data = cipher.encrypt(&nonce, plain.as_ref()).map_err(|_| err("encryption failed"))?;
    let b64 = base64::engine::general_purpose::STANDARD;
    let file = ExportFile {
        format: EXPORT_FORMAT.into(),
        version: 1,
        encrypted: true,
        kdf: "pbkdf2-sha256".into(),
        iterations: KDF_ROUNDS,
        salt: b64.encode(salt),
        nonce: b64.encode(nonce),
        data: b64.encode(data),
        accounts: None,
    };
    std::fs::write(&path, serde_json::to_string_pretty(&file).map_err(|e| err(e.to_string()))?).map_err(|e| err(format!("could not write the file: {e}")))?;
    log::info!("exported {count} accounts");
    Ok(count)
}

/// An export file's contents. Another program's file with the same layout is taken too: its format
/// is named "<program>-accounts", and what is inside decides.
fn parse_export(raw: &str) -> AppResult<ExportFile> {
    let bad = || err("NOT_AN_EXPORT");
    let file: ExportFile = serde_json::from_str(raw.trim_start_matches('\u{feff}')).map_err(|_| bad())?;
    let program = file.format.strip_suffix("-accounts").unwrap_or_default();
    let whole = if file.encrypted { !file.data.is_empty() } else { file.accounts.is_some() };
    if program.is_empty() || !matches!(file.version, 1 | 2) || !whole {
        return Err(bad());
    }
    Ok(file)
}

fn read_export(path: &str) -> AppResult<ExportFile> {
    parse_export(&std::fs::read_to_string(path).map_err(|e| err(format!("could not read the file: {e}")))?)
}

/// Whether an export file needs a passphrase (so the import dialog can ask only when it does).
#[tauri::command]
pub fn accounts_import_inspect(path: String) -> AppResult<bool> {
    Ok(read_export(&path)?.encrypted)
}

fn getrandom_fill(buf: &mut [u8]) -> AppResult<()> {
    use aes_gcm::aead::rand_core::RngCore;
    aes_gcm::aead::OsRng.try_fill_bytes(buf).map_err(|_| err("no randomness available"))
}

#[derive(Serialize)]
pub struct ImportResult {
    added: usize,
    updated: usize,
}

/// Read an export file. Accounts are matched by sign-in name: existing ones get
/// the imported password and label, new ones are added.
#[tauri::command]
pub async fn accounts_import(app: tauri::AppHandle, path: String, passphrase: Option<String>) -> AppResult<ImportResult> {
    tauri::async_runtime::spawn_blocking(move || {
        let file = read_export(&path)?;
        let items = if file.encrypted {
            let passphrase = passphrase.filter(|p| !p.is_empty()).ok_or_else(|| err("PASSPHRASE_REQUIRED"))?;
            decrypt_export(&file, &passphrase)?
        } else {
            file.accounts.ok_or_else(|| err("NOT_AN_EXPORT"))?
        };
        import_items(&app, items)
    })
    .await
    .map_err(|e| err(e.to_string()))?
}

fn decrypt_export(file: &ExportFile, passphrase: &str) -> AppResult<Vec<ExportedAccount>> {
    use aes_gcm::aead::{Aead, KeyInit};
    use base64::Engine;
    if file.kdf != "pbkdf2-sha256" || file.iterations < 100_000 || file.iterations > 2_000_000 {
        return Err(err("NOT_AN_EXPORT"));
    }
    let b64 = base64::engine::general_purpose::STANDARD;
    let salt = b64.decode(&file.salt).map_err(|_| err("NOT_AN_EXPORT"))?;
    let nonce = b64.decode(&file.nonce).map_err(|_| err("NOT_AN_EXPORT"))?;
    let data = b64.decode(&file.data).map_err(|_| err("NOT_AN_EXPORT"))?;
    if nonce.len() != 12 {
        return Err(err("NOT_AN_EXPORT"));
    }
    let key = export_key(passphrase, &salt, file.iterations);
    let cipher = aes_gcm::Aes256Gcm::new_from_slice(&key).map_err(|_| err("WRONG_PASSPHRASE"))?;
    let plain = cipher.decrypt(aes_gcm::Nonce::from_slice(&nonce), data.as_ref()).map_err(|_| err("WRONG_PASSPHRASE"))?;
    serde_json::from_slice(&plain).map_err(|_| err("NOT_AN_EXPORT"))
}

fn import_items(app: &tauri::AppHandle, items: Vec<ExportedAccount>) -> AppResult<ImportResult> {
    let dir = store_dir(app)?;
    let mut list = read_index(app)?;
    let (mut added, mut updated) = (0, 0);
    for item in items {
        let username = clip(&item.username, 64);
        if username.is_empty() {
            continue;
        }
        if item.password.len() > 256 {
            return Err(err("password too long"));
        }
        let existing = list.iter().position(|a| a.username.eq_ignore_ascii_case(&username));
        let id = existing.map(|i| list[i].id.clone()).unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
        if !item.password.is_empty() {
            let sealed = dpapi::protect(item.password.as_bytes()).ok_or_else(|| err("could not encrypt the password"))?;
            std::fs::write(dir.join(format!("{id}.pw")), sealed).map_err(|e| err(format!("could not save the password: {e}")))?;
        }
        let mut a = match existing {
            Some(i) => list[i].clone(),
            None => Account {
                id: id.clone(),
                puuid: String::new(),
                game_name: String::new(),
                tag_line: String::new(),
                label: String::new(),
                username: String::new(),
                has_password: false,
                has_session: false,
                region: String::new(),
                saved_at: now(),
                snapshot: None,
            },
        };
        a.username = username;
        a.label = clip(&item.label, 40);
        if a.puuid.is_empty() || !item.game_name.trim().is_empty() {
            a.game_name = clip(&item.game_name, 16);
            a.tag_line = clip(item.tag_line.trim_start_matches('#'), 5);
        }
        let region = clip(&item.region, 16);
        if !region.is_empty() && a.region.is_empty() {
            a.region = region;
        }
        a.has_password = dir.join(format!("{id}.pw")).exists();
        match existing {
            Some(i) => {
                list[i] = a;
                updated += 1;
            }
            None => {
                list.push(a);
                added += 1;
            }
        }
    }
    write_index(app, &list)?;
    log::info!("imported accounts: {added} added, {updated} updated");
    Ok(ImportResult { added, updated })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn plain(format: &str) -> String {
        format!(r#"{{"format":"{format}","version":2,"encrypted":false,"accounts":[{{"label":"Main","username":"someone","password":"x"}}]}}"#)
    }

    #[test]
    fn imports_our_files_and_others_with_the_same_layout() {
        for format in [EXPORT_FORMAT, "another-app-accounts"] {
            let file = parse_export(&plain(format)).ok().expect(format);
            assert_eq!(file.accounts.unwrap()[0].username, "someone");
        }
    }

    #[test]
    fn opens_another_programs_encrypted_file() {
        use aes_gcm::aead::{Aead, KeyInit};
        use base64::Engine;
        let b64 = base64::engine::general_purpose::STANDARD;
        let (salt, nonce) = ([7u8; 16], [9u8; 12]);
        let cipher = aes_gcm::Aes256Gcm::new_from_slice(&export_key("secret1", &salt, 100_000)).unwrap();
        let data = cipher.encrypt(aes_gcm::Nonce::from_slice(&nonce), br#"[{"label":"","username":"someone"}]"#.as_ref()).unwrap();
        let raw = format!(
            r#"{{"format":"another-app-accounts","version":1,"kdf":"pbkdf2-sha256","iterations":100000,"salt":"{}","nonce":"{}","data":"{}"}}"#,
            b64.encode(salt), b64.encode(nonce), b64.encode(data)
        );
        let file = parse_export(&raw).ok().unwrap();
        assert_eq!(decrypt_export(&file, "secret1").ok().unwrap()[0].username, "someone");
        assert!(decrypt_export(&file, "wrong").is_err());
    }

    #[test]
    fn never_takes_an_unreadable_list_for_an_empty_one() {
        let dir = std::env::temp_dir().join(format!("hexcore-accounts-{}", uuid::Uuid::new_v4().simple()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("accounts.json");
        assert!(read_list(&path).unwrap().is_empty());
        std::fs::write(&path, r#"[{"id":"a","savedAt":1}]"#).unwrap();
        assert_eq!(read_list(&path).unwrap()[0].id, "a");
        // Broken: set aside, not lost.
        std::fs::write(&path, "[{").unwrap();
        assert!(read_list(&path).unwrap().is_empty() && !path.exists());
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1);
        // There, but it can't be read (a folder in its place).
        std::fs::create_dir(&path).unwrap();
        assert!(read_list(&path).is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn refuses_everything_else() {
        for raw in [plain("something-else"), plain("-accounts"), plain("hexcore-accounts").replace("\"version\":2", "\"version\":9"), r#"{"format":"hexcore-accounts","version":2,"encrypted":false}"#.into(), "[]".into()] {
            assert!(parse_export(&raw).is_err(), "{raw}");
        }
    }
}

#[cfg(test)]
mod turn_tests {
    use super::*;

    /// The one before lets go for a newer one, which then has its turn; both never run together.
    #[tokio::test]
    async fn the_newest_sign_in_counts() {
        let first = tokio::spawn(async {
            let turn = Turn::take().await;
            turn.unless_newer(async { tokio::time::sleep(Duration::from_secs(30)).await; Ok(()) }).await
        });
        tokio::time::sleep(Duration::from_millis(50)).await;
        let turn = tokio::time::timeout(Duration::from_secs(2), Turn::take()).await.expect("the first let go");
        assert!(first.await.unwrap().is_err_and(|e| e.to_string().contains("LOGIN_REPLACED")));
        assert!(turn.unless_newer(async { Ok(1) }).await.is_ok());
    }
}
