//! The client's interface art, kept in the data folder (`data\art\`). CommunityDragon, where it comes
//! from, stalls now and then for minutes: frames, buttons and icons then went missing everywhere. The
//! art every page needs (`base_art.txt`, made by `scripts/base-art.mjs`) is fetched ahead, the rest is
//! kept once it was seen. Served as `/art/raw/<path>` and `/art/cdn/<path>` (bridge.rs); the pages ask
//! through `public/art-keeper.js`, which sends CommunityDragon's addresses here.
use std::collections::HashMap;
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
