//! The client's interface art, kept in the data folder (`data\art\`). CommunityDragon, where it comes
//! from, stalls now and then for minutes: frames, buttons and icons then went missing everywhere. The
//! art every page needs (`base_art.txt`, made by `scripts/base-art.mjs`) is fetched ahead, the rest is
//! kept once it was seen. Served as `/art/raw/<path>` and `/art/cdn/<path>` (bridge.rs); the pages ask
//! through `public/art-keeper.js`, which sends CommunityDragon's addresses here.
use std::collections::HashMap;
use std::future::Future;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime};

use tauri::{AppHandle, Manager};

const BASE: &str = include_str!("../base_art.txt");
/// Older files are asked for anew, behind what is shown.
const OLD: Duration = Duration::from_secs(7 * 86_400);
/// What the server doesn't have isn't asked for again for this long.
const GONE: Duration = Duration::from_secs(3600);
const LARGEST: u64 = 40 * 1024 * 1024;
/// Past the first, the files not used for longest go until the second is reached.
const FULL: u64 = 1024 * 1024 * 1024;
const ROOM: u64 = 800 * 1024 * 1024;

/// This many without an answer in a row: the server is away, and is left alone this long.
const AWAY: u32 = 4;
const REST: Duration = Duration::from_secs(20);

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Miss {
    /// The server hasn't it.
    Gone,
    /// The server didn't answer.
    NoAnswer,
    /// It couldn't be kept here (no room, no rights).
    NotKept,
}

/// Where a file comes from and where it is kept. Only CommunityDragon's two servers, plain names and art.
#[derive(Clone, Debug, PartialEq)]
pub struct Art {
    url: String,
    file: String,
}

pub fn wanted(target: &str) -> Option<Art> {
    let (host, path) = target.split_once('/')?;
    let plain = path.bytes().all(|c| c.is_ascii_alphanumeric() || b"_-./()".contains(&c));
    if !plain || path.is_empty() || path.len() > 220 || path.split('/').any(|p| p.is_empty() || p.chars().all(|c| c == '.') || p.ends_with('.')) {
        return None;
    }
    let ext = path.rsplit('/').next().and_then(|n| n.rsplit_once('.')).map(|(_, e)| e.to_ascii_lowercase());
    let ok = matches!(ext.as_deref(), Some("png" | "jpg" | "jpeg" | "webp" | "svg" | "webm" | "ogg" | "otf" | "ttf" | "woff" | "woff2"));
    match host {
        "raw" if ok => Some(Art { url: format!("https://raw.communitydragon.org/{path}"), file: format!("raw/{path}") }),
        // Its addresses have no endings, and one can be the beginning of another: a file needs a name of its own.
        "cdn" if ok || ext.is_none() => Some(Art { url: format!("https://cdn.communitydragon.org/{path}"), file: format!("cdn/{path}.pic") }),
        _ => None,
    }
}

/// How long a picture's server may take before the client is asked for its copy.
const PATIENCE: Duration = Duration::from_millis(1500);

/// What there is to show: the file kept here, or the client's copy.
#[derive(Debug, PartialEq)]
pub enum Shown<C> {
    Kept(PathBuf),
    Copied(C),
}

/// The download, or `copy` when it fails or takes long. It goes on by itself then, to be kept for the next time.
pub async fn or_copy<C>(download: impl Future<Output = Result<PathBuf, Miss>> + Send + 'static, copy: impl Future<Output = Option<C>>) -> Result<Shown<C>, Miss> {
    let mut download = tokio::spawn(download);
    let soon = tokio::time::timeout(PATIENCE, &mut download).await;
    if let Ok(Ok(Ok(path))) = soon {
        return Ok(Shown::Kept(path));
    }
    if let Some(copy) = copy.await {
        return Ok(Shown::Copied(copy));
    }
    let done = match soon {
        Ok(done) => done,
        Err(_) => download.await,
    };
    done.unwrap_or(Err(Miss::NoAnswer)).map(Shown::Kept)
}

/// A picture as the client has it: a file of its game data, or a skin's splash, whose file the champion's record names.
#[derive(Clone, Debug, PartialEq)]
pub enum Copy {
    File(String),
    Splash { champion: u32, skin: u64, centered: bool },
}

/// A skin's splash in the champion's record (`/lol-game-data/assets/v1/champions/<id>.json`), also of a skin within a skin.
pub fn splash_path(record: &serde_json::Value, skin: u64, centered: bool) -> Option<&str> {
    use serde_json::Value;
    match record {
        Value::Object(o) => {
            let own = (o.get("id").and_then(Value::as_u64) == Some(skin)).then(|| o.get(if centered { "splashPath" } else { "uncenteredSplashPath" })?.as_str()).flatten();
            own.or_else(|| o.values().find_map(|v| splash_path(v, skin, centered)))
        }
        Value::Array(a) => a.iter().find_map(|v| splash_path(v, skin, centered)),
        _ => None,
    }
}

/// Where the client has the same picture in its game data: what the server mirrors from there, and the
/// cdn's champion squares, profile icons and splashes. None for the interface art, which it doesn't hand out.
pub fn in_client(target: &str) -> Option<Copy> {
    if let Some(path) = target.strip_prefix("raw/latest/plugins/rcp-be-lol-game-data/global/default/") {
        return Some(Copy::File(path.to_string()));
    }
    let parts: Vec<&str> = target.strip_prefix("cdn/latest/")?.split('/').collect();
    let number = |s: &str| s.parse::<u32>().ok();
    match parts[..] {
        ["profile-icon", icon] => Some(Copy::File(format!("v1/profile-icons/{}.jpg", number(icon)?))),
        ["champion", id, "square"] => Some(Copy::File(format!("v1/champion-icons/{}.png", number(id)?))),
        ["champion", id, "splash-art", ref rest @ ..] => {
            let champion = number(id)?;
            let (centered, rest) = if let ["centered", rest @ ..] = rest { (true, rest) } else { (false, rest) };
            let skin = match rest {
                [] => 0,
                ["skin", n] => number(n).filter(|n| *n < 1000)?,
                _ => return None,
            };
            Some(Copy::Splash { champion, skin: u64::from(champion) * 1000 + u64::from(skin), centered })
        }
        _ => None,
    }
}

/// The type by what is in the file: the cdn's addresses don't tell.
pub fn kind(path: &Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()).unwrap_or_default().to_ascii_lowercase().as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "webm" => "video/webm",
        "ogg" => "audio/ogg",
        "otf" => "font/otf",
        "ttf" => "font/ttf",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        _ => {
            use std::io::Read;
            let mut head = [0u8; 12];
            let _ = std::fs::File::open(path).and_then(|mut f| f.read(&mut head));
            match &head {
                [0x89, b'P', b'N', b'G', ..] => "image/png",
                [b'R', b'I', b'F', b'F', _, _, _, _, b'W', ..] => "image/webp",
                _ => "image/jpeg",
            }
        }
    }
}

fn http() -> &'static reqwest::Client {
    static HTTP: OnceLock<reqwest::Client> = OnceLock::new();
    HTTP.get_or_init(|| {
        reqwest::Client::builder()
            .user_agent("Hexcore")
            .connect_timeout(Duration::from_secs(4))
            .read_timeout(Duration::from_secs(6))
            .timeout(Duration::from_secs(90))
            .redirect(reqwest::redirect::Policy::custom(|a| {
                let ours = a.url().scheme() == "https" && a.url().host_str().is_some_and(|h| h.ends_with(".communitydragon.org"));
                if ours && a.previous().len() < 4 { a.follow() } else { a.stop() }
            }))
            .build()
            .unwrap_or_default()
    })
}

async fn download(url: &str, to: &Path) -> Result<(), Miss> {
    let no_answer = |e: reqwest::Error| {
        log::debug!("art: {url}: {e}");
        Miss::NoAnswer
    };
    let res = http().get(url).send().await.map_err(no_answer)?;
    if matches!(res.status().as_u16(), 403 | 404 | 410) {
        return Err(Miss::Gone);
    }
    let page = res.headers().get("content-type").and_then(|v| v.to_str().ok()).is_some_and(|t| t.starts_with("text/html"));
    if res.status().as_u16() != 200 || page || res.content_length().is_some_and(|n| n > LARGEST) {
        return Err(Miss::NoAnswer);
    }
    let bytes = res.bytes().await.map_err(no_answer)?;
    if bytes.is_empty() {
        return Err(Miss::NoAnswer);
    }
    // Under another name first: half a file is never taken for a whole one.
    let part = to.with_file_name(format!("{}.{}.part", to.file_name().unwrap_or_default().to_string_lossy(), uuid::Uuid::new_v4().simple()));
    let write = || -> std::io::Result<()> {
        std::fs::create_dir_all(to.parent().unwrap_or(to))?;
        std::fs::write(&part, &bytes)?;
        std::fs::rename(&part, to)
    };
    write().map_err(|e| {
        log::warn!("art: not kept: {e}");
        let _ = std::fs::remove_file(&part);
        Miss::NotKept
    })
}

type Turn = Arc<tokio::sync::Mutex<()>>;
#[derive(Default)]
struct Asked {
    running: HashMap<String, Turn>,
    gone: HashMap<String, Instant>,
    /// Requests without an answer in a row, and when the last one was.
    silent: u32,
    silent_at: Option<Instant>,
}

impl Asked {
    /// The server is away: a browser opens six connections here at most, and six that wait for it
    /// would hold up the pictures that are ready.
    fn away(&self) -> bool {
        self.silent >= AWAY && self.silent_at.is_some_and(|t| t.elapsed() < REST)
    }

    fn heard(&mut self, done: &Result<(), Miss>) {
        if *done == Err(Miss::NoAnswer) {
            self.silent += 1;
            self.silent_at = Some(Instant::now());
        } else {
            self.silent = 0;
        }
    }
}
static ASKED: Mutex<Option<Asked>> = Mutex::new(None);
fn asked<T>(work: impl FnOnce(&mut Asked) -> T) -> T {
    work(ASKED.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_with(Asked::default))
}

/// Downloads a file; those who want the same one meanwhile wait for it. `anew`: even if it is there.
async fn fetch(art: &Art, to: &Path, anew: bool) -> Result<(), Miss> {
    if asked(|a| a.gone.get(&art.url).is_some_and(|t| t.elapsed() < GONE)) {
        return Err(Miss::Gone);
    }
    let before = SystemTime::now();
    let turn = asked(|a| a.running.entry(art.url.clone()).or_default().clone());
    let mine = turn.lock().await;
    let fresh = std::fs::metadata(to).is_ok_and(|m| !anew || m.modified().is_ok_and(|t| t >= before));
    let done = if fresh {
        Ok(())
    } else if asked(|a| a.away()) {
        Err(Miss::NoAnswer)
    } else {
        let done = download(&art.url, to).await;
        asked(|a| a.heard(&done));
        done
    };
    drop(mine);
    asked(|a| {
        // The last one out: this copy and the map's.
        if Arc::strong_count(&turn) <= 2 {
            a.running.remove(&art.url);
        }
        if done == Err(Miss::Gone) {
            a.gone.insert(art.url.clone(), Instant::now());
        }
    });
    done
}

fn folder() -> PathBuf {
    crate::paths::root().join("art")
}

/// The file for an address, downloaded if it isn't here.
pub async fn file(art: Art) -> Result<PathBuf, Miss> {
    let path = folder().join(&art.file);
    match std::fs::metadata(&path) {
        Ok(m) if m.is_file() => {
            if m.modified().ok().and_then(|t| t.elapsed().ok()).is_some_and(|age| age > OLD) {
                let to = path.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = fetch(&art, &to, true).await;
                });
            }
        }
        _ => fetch(&art, &path, false).await?,
    }
    Ok(path)
}

/* ---- Ahead of time ---- */

const START_AFTER: Duration = Duration::from_secs(20);
const TRY_AGAIN: Duration = Duration::from_secs(300);

/// From a match found to the end of the game the connection is the game's.
async fn playing(app: &AppHandle) -> bool {
    let Some(client) = app.state::<Arc<crate::lcu::manager::LcuManager>>().client() else { return false };
    let Ok(r) = client.request("GET", "/lol-gameflow/v1/gameflow-phase", None).await else { return false };
    r.body.as_str().is_some_and(|p| matches!(p, "ReadyCheck" | "ChampSelect" | "GameStart" | "InProgress" | "Reconnect"))
}

/// Fetches what isn't here yet of the art every page needs, a few files at a time.
pub async fn keep_base(app: AppHandle) {
    use futures_util::StreamExt;
    tokio::time::sleep(START_AFTER).await;
    let _ = tauri::async_runtime::spawn_blocking(make_room).await;
    loop {
        let missing: Vec<Art> = BASE.lines().filter_map(|l| wanted(&format!("raw/latest/{l}"))).filter(|a| !folder().join(&a.file).is_file()).collect();
        if missing.is_empty() {
            return;
        }
        let (mut silent, mut kept, mut unanswered) = (0, 0, 0);
        for few in missing.chunks(12) {
            if silent >= AWAY || playing(&app).await {
                unanswered += 1;
                break;
            }
            let mut done = futures_util::stream::iter(few.iter().cloned().map(file)).buffer_unordered(3);
            while let Some(r) = done.next().await {
                match r {
                    Err(Miss::NoAnswer) => (silent, unanswered) = (silent + 1, unanswered + 1),
                    // Nowhere to keep it: no use going on.
                    Err(Miss::NotKept) => return,
                    r => (silent, kept) = (0, kept + u32::from(r.is_ok())),
                }
            }
        }
        log::info!("art: {kept} of {} missing files kept", missing.len());
        if unanswered == 0 {
            return;
        }
        tokio::time::sleep(TRY_AGAIN).await;
    }
}

/* ---- What it takes up ---- */

fn all_files(dir: &Path, out: &mut Vec<(PathBuf, u64, SystemTime)>) {
    for f in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        // Never through a link to somewhere else.
        let Ok(kind) = f.file_type() else { continue };
        if kind.is_dir() {
            all_files(&f.path(), out);
        } else if let Ok(m) = f.metadata().map_err(|_| ()).and_then(|m| if kind.is_file() { Ok(m) } else { Err(()) }) {
            out.push((f.path(), m.len(), m.modified().unwrap_or(SystemTime::UNIX_EPOCH)));
        }
    }
}

fn make_room() {
    let mut files = Vec::new();
    all_files(&folder(), &mut files);
    // Left by a download that was cut off.
    files.retain(|(p, _, _)| p.extension().is_none_or(|e| e != "part") || std::fs::remove_file(p).is_err());
    let mut size: u64 = files.iter().map(|f| f.1).sum();
    if size <= FULL {
        return;
    }
    files.sort_by_key(|f| f.2);
    for (path, len, _) in files {
        if size <= ROOM {
            break;
        }
        if std::fs::remove_file(path).is_ok() {
            size -= len;
        }
    }
}

/// How much art is kept, in bytes.
#[tauri::command]
pub async fn art_size() -> u64 {
    tauri::async_runtime::spawn_blocking(|| {
        let mut files = Vec::new();
        all_files(&folder(), &mut files);
        files.iter().map(|f| f.1).sum()
    })
    .await
    .unwrap_or(0)
}

/// Takes all of it away; it is fetched again when needed.
#[tauri::command]
pub async fn art_clear() {
    let _ = tauri::async_runtime::spawn_blocking(|| std::fs::remove_dir_all(folder())).await;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_plain_art_of_the_two_servers_is_wanted() {
        let a = wanted("raw/latest/plugins/rcp-fe-lol-champ-select/global/default/video/pin_intro(fixed).webm").unwrap();
        assert_eq!(a.url, "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-champ-select/global/default/video/pin_intro(fixed).webm");
        // One address is the beginning of another: both have a file.
        assert_eq!(wanted("cdn/latest/champion/498/splash-art").unwrap().file, "cdn/latest/champion/498/splash-art.pic");
        assert_eq!(wanted("cdn/latest/champion/498/splash-art/skin/3").unwrap().file, "cdn/latest/champion/498/splash-art/skin/3.pic");
        for bad in ["raw/latest/a.json", "raw/latest/a", "raw/../a.png", "raw/latest/../../a.png", "raw//a.png", "raw/a%2f.png", "raw/c:/a.png", "raw/a\\b.png", "raw/a./b.png", "raw/.../b.png", "evil.example/a.png", "raw/", "a.png", "raw/a.png?x"] {
            assert_eq!(wanted(bad), None, "{bad}");
        }
    }

    #[test]
    fn the_client_has_the_game_pictures_too() {
        let file = |f: &str| Some(Copy::File(f.into()));
        let splash = |skin, centered| Some(Copy::Splash { champion: 82, skin, centered });
        assert_eq!(in_client("raw/latest/plugins/rcp-be-lol-game-data/global/default/assets/ux/cherry/a_small.png"), file("assets/ux/cherry/a_small.png"));
        assert_eq!(in_client("cdn/latest/champion/82/splash-art/centered/skin/3"), splash(82003, true));
        assert_eq!(in_client("cdn/latest/champion/82/splash-art/centered"), splash(82000, true));
        assert_eq!(in_client("cdn/latest/champion/82/splash-art/skin/3"), splash(82003, false));
        assert_eq!(in_client("cdn/latest/champion/82/square"), file("v1/champion-icons/82.png"));
        assert_eq!(in_client("cdn/latest/profile-icon/29"), file("v1/profile-icons/29.jpg"));
        for no in ["raw/latest/plugins/rcp-fe-lol-postgame/global/default/a.png", "cdn/latest/champion/x/square", "cdn/latest/champion/82/splash-art/centered/skin/x", "cdn/latest/champion/82/tile"] {
            assert_eq!(in_client(no), None, "{no}");
        }
    }

    #[tokio::test]
    async fn the_clients_copy_stands_in_for_a_download_that_fails_or_takes_long() {
        let path = PathBuf::from("a");
        let (quick, slow) = (path.clone(), path.clone());
        assert_eq!(or_copy(async { Ok(quick) }, async { Some(1) }).await, Ok(Shown::Kept(path.clone())));
        assert_eq!(or_copy(async { Err(Miss::Gone) }, async { Some(1) }).await, Ok(Shown::Copied(1)));
        assert_eq!(or_copy(async { Err(Miss::Gone) }, async { None::<u8> }).await, Err(Miss::Gone));
        assert_eq!(or_copy(std::future::pending(), async { Some(1) }).await, Ok(Shown::Copied(1)));
        // The client hasn't it either: the download is waited for.
        let late = async {
            tokio::time::sleep(PATIENCE + Duration::from_millis(100)).await;
            Ok(slow)
        };
        assert_eq!(or_copy(late, async { None::<u8> }).await, Ok(Shown::Kept(path)));
    }

    #[test]
    fn a_splash_is_found_in_the_champions_record() {
        let record = serde_json::json!({ "id": 82, "skins": [
            { "id": 82000, "splashPath": "a", "uncenteredSplashPath": "b" },
            { "id": 82001, "splashPath": null, "questSkinInfo": { "tiers": [{ "id": 82002, "splashPath": "c" }] } },
        ] });
        assert_eq!((splash_path(&record, 82000, true), splash_path(&record, 82000, false)), (Some("a"), Some("b")));
        assert_eq!((splash_path(&record, 82002, true), splash_path(&record, 82001, true)), (Some("c"), None));
    }

    #[test]
    fn the_list_of_base_art_can_be_asked_for() {
        assert!(BASE.lines().count() > 500);
        for l in BASE.lines() {
            assert!(wanted(&format!("raw/latest/{l}")).is_some(), "{l}");
        }
    }

    #[test]
    fn a_server_that_does_not_answer_is_left_alone_for_a_while() {
        let mut a = Asked::default();
        for _ in 0..AWAY {
            assert!(!a.away());
            a.heard(&Err(Miss::NoAnswer));
        }
        assert!(a.away());
        a.silent_at = Instant::now().checked_sub(REST);
        assert!(!a.away());
        // Not there is an answer, too.
        a.heard(&Err(Miss::Gone));
        assert_eq!(a.silent, 0);
    }

    #[test]
    fn a_file_without_an_ending_is_told_by_its_content() {
        let f = std::env::temp_dir().join(format!("hexcore-{}.pic", uuid::Uuid::new_v4().simple()));
        std::fs::write(&f, b"\x89PNG\r\n\x1a\n0000").unwrap();
        assert_eq!(kind(&f), "image/png");
        std::fs::remove_file(f).unwrap();
    }

    /// Asks the real servers: `cargo test --lib art -- --ignored`.
    #[tokio::test]
    #[ignore]
    async fn a_file_is_kept_whole_and_one_that_is_not_there_is_gone() {
        let dir = std::env::temp_dir().join(format!("hexcore-art-{}", uuid::Uuid::new_v4().simple()));
        let a = wanted("raw/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ready-check-main-frame.png").unwrap();
        let to = dir.join(&a.file);
        let (x, y) = tokio::join!(fetch(&a, &to, false), fetch(&a, &to, false));
        assert_eq!((x, y), (Ok(()), Ok(())));
        assert!(std::fs::metadata(&to).unwrap().len() > 50_000);
        assert_eq!(kind(&to), "image/png");
        let no = wanted("raw/latest/plugins/no-such.png").unwrap();
        assert_eq!(fetch(&no, &dir.join("x.png"), false).await, Err(Miss::Gone));
        assert!(asked(|a| a.running.is_empty() && a.gone.len() == 1));
        std::fs::remove_dir_all(dir).unwrap();
    }
}
