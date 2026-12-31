//! Tauri IPC commands exposed to the frontend.

use std::sync::Arc;

use serde_json::Value;
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::lcu::{
    client::LcuResponse,
    manager::{ConnectionStatus, LcuManager},
};

type Manager<'a> = State<'a, Arc<LcuManager>>;

#[tauri::command]
pub fn lcu_status(manager: Manager<'_>) -> ConnectionStatus {
    manager.status()
}

#[tauri::command]
pub fn lcu_reconnect(manager: Manager<'_>) {
    manager.reconnect();
}

#[tauri::command]
pub fn lcu_subscribe(manager: Manager<'_>, prefixes: Vec<String>) {
    manager.subscribe(prefixes);
}

/// Hosts the app may read static game data from. Some (Meraki, arammayhem.com)
/// send no CORS headers, so the webview can't fetch them directly.
const STATIC_DATA_HOSTS: &[&str] = &["cdn.merakianalytics.com", "arammayhem.com"];

/// Fetch a public JSON document from an allowlisted static-data host.
#[tauri::command]
pub async fn fetch_static_json(url: String) -> AppResult<Value> {
    fetch_static_json_inner(url).await
}

/// Search players on OP.GG v3 by name or Riot ID prefix (`GET /api/v3/{slug}/summoners?riot_id=...`).
/// Returns all matching accounts on that server with current Riot ID, level, PUUID, and icon.
#[tauri::command]
pub async fn opgg_v3_search(region: String, query: String) -> AppResult<Value> {
    let slug = opgg_region_slug(&region)?;
    let query = validate_riot_part(&query, 64)?;
    if query.chars().count() < 2 {
        return Ok(Value::Array(Vec::new()));
    }
    let url = format!("https://lol-api-summoner.op.gg/api/v3/{slug}/summoners");
    let body: Value = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .user_agent("Hexcore")
        .build()?
        .get(url)
        .query(&[("riot_id", query.as_str())])
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    Ok(body.get("data").cloned().unwrap_or(Value::Array(Vec::new())))
}

/// App settings (language, toggles) as a small JSON file in the data folder.
/// localStorage alone can lose the last change if the app exits before
/// WebView2 flushes it, so settings are mirrored here and read at startup.
fn settings_path(_app: &tauri::AppHandle) -> AppResult<std::path::PathBuf> {
    Ok(crate::paths::root().join("settings.json"))
}

#[tauri::command]
pub fn settings_read(app: tauri::AppHandle) -> AppResult<Option<String>> {
    let path = settings_path(&app)?;
    Ok(std::fs::read_to_string(path).ok())
}

#[tauri::command]
pub fn settings_write(app: tauri::AppHandle, json: String) -> AppResult<()> {
    // Only accept a JSON object, and keep it small.
    if json.len() > 16 * 1024 || !serde_json::from_str::<Value>(&json).map(|v| v.is_object()).unwrap_or(false) {
        return Err(AppError::InvalidRequest("settings must be a small JSON object".into()));
    }
    let path = settings_path(&app)?;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| AppError::InvalidRequest(format!("could not create config directory: {e}")))?;
    }
    // Write to a temp file and rename, so a crash never leaves half a file.
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, json).map_err(|e| AppError::InvalidRequest(format!("could not save settings: {e}")))?;
    std::fs::rename(&tmp, &path).map_err(|e| AppError::InvalidRequest(format!("could not save settings: {e}")))?;
    Ok(())
}

/// A news page of leagueoflegends.com (the patch notes list, a section or one article),
/// as the page data its own site renders from (the Next.js __NEXT_DATA__
/// JSON, props.pageProps.page). Only paths under /{locale}/news/ are read,
/// and the article HTML inside is parsed by the frontend into text, never
/// injected. Checked on 2026-12-03.
#[tauri::command]
pub async fn fetch_news_page(path: String) -> AppResult<Value> {
    if !is_news_path(&path) {
        return Err(AppError::InvalidRequest(format!("path not allowed: {path}")));
    }
    let html = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Hexcore")
        // The site adds a trailing slash by redirect; never follow one off the site.
        .redirect(reqwest::redirect::Policy::custom(|a| {
            if a.url().host_str() == Some("www.leagueoflegends.com") && a.previous().len() < 5 {
                a.follow()
            } else {
                a.stop()
            }
        }))
        .build()?
        .get(format!("https://www.leagueoflegends.com{path}"))
        .send()
        .await?
        .error_for_status()?
        .text()
        .await?;
    let start_tag = r#"<script id="__NEXT_DATA__" type="application/json">"#;
    let start = html.find(start_tag).ok_or_else(|| AppError::InvalidRequest("page data not found".into()))? + start_tag.len();
    let end = html[start..].find("</script>").ok_or_else(|| AppError::InvalidRequest("page data not found".into()))? + start;
    let data: Value = serde_json::from_str(&html[start..end]).map_err(|e| AppError::InvalidRequest(e.to_string()))?;
    Ok(data.pointer("/props/pageProps/page").cloned().unwrap_or(Value::Null))
}

/// Current Grandmaster and Challenger LP cutoffs (Solo/Duo) for every server,
/// as replays.lol's cutoff page renders them from its Next.js page data
/// (props.pageProps.cutoffData: [{ region: "TR1", challenger, grandmaster,
/// timeFetched }]). One fixed URL, no player data sent. Checked on 2026-12-07.
#[tauri::command]
pub async fn apex_cutoffs() -> AppResult<Value> {
    let html = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Hexcore")
        .redirect(reqwest::redirect::Policy::custom(|a| {
            if a.url().host_str() == Some("www.replays.lol") && a.previous().len() < 5 {
                a.follow()
            } else {
                a.stop()
            }
        }))
        .build()?
        .get("https://www.replays.lol/cutoff/EUW/challenger")
        .send()
        .await?
        .error_for_status()?
        .text()
        .await?;
    let start_tag = r#"<script id="__NEXT_DATA__" type="application/json">"#;
    let start = html.find(start_tag).ok_or_else(|| AppError::InvalidRequest("page data not found".into()))? + start_tag.len();
    let end = html[start..].find("</script>").ok_or_else(|| AppError::InvalidRequest("page data not found".into()))? + start;
    let data: Value = serde_json::from_str(&html[start..end]).map_err(|e| AppError::InvalidRequest(e.to_string()))?;
    Ok(data.pointer("/props/pageProps/cutoffData").cloned().unwrap_or(Value::Null))
}

/// "/tr-tr/news/tags/patch-notes/", a section ("/tr-tr/news/media/") or "/tr-tr/news/game-updates/<slug>/".
fn is_news_path(path: &str) -> bool {
    let parts: Vec<&str> = path.trim_end_matches('/').split('/').collect();
    let slug_ok = |s: &str| !s.is_empty() && s.len() <= 120 && s.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
    let locale_ok = |s: &str| s.len() == 5 && s.as_bytes()[2] == b'-' && s.chars().filter(|c| *c != '-').all(|c| c.is_ascii_lowercase());
    match parts.as_slice() {
        ["", locale, "news", "tags", "patch-notes"] => locale_ok(locale),
        ["", locale, "news", "media" | "esports" | "game-updates"] => locale_ok(locale),
        ["", locale, "news", "game-updates", slug] => locale_ok(locale) && slug_ok(slug),
        _ => false,
    }
}

async fn fetch_static_json_inner(url: String) -> AppResult<Value> {
    let parsed = reqwest::Url::parse(&url).map_err(|e| AppError::InvalidRequest(e.to_string()))?;
    let host = parsed.host_str().unwrap_or_default();
    if parsed.scheme() != "https" || !STATIC_DATA_HOSTS.contains(&host) {
        return Err(AppError::InvalidRequest(format!("host not allowed: {host}")));
    }
    let res = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .build()?
        .get(parsed)
        .send()
        .await?
        .error_for_status()?;
    Ok(res.json::<Value>().await?)
}

#[tauri::command]
pub async fn lcu_request(
    manager: Manager<'_>,
    method: String,
    path: String,
    body: Option<Value>,
) -> AppResult<LcuResponse> {
    let client = manager.client().ok_or(AppError::NotConnected)?;
    client.request(&method, &path, body).await
}

/// What the game itself reports about the running match (Live Client Data API,
/// https://127.0.0.1:2999, only up while a game runs), trimmed to what Discord
/// Rich Presence shows. None when no game is running.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveGame {
    game_mode: String,
    /// Seconds since the match started (the in-game clock).
    game_time: f64,
    kills: i64,
    deaths: i64,
    assists: i64,
    creep_score: i64,
    level: i64,
    /// Skin number for the champion (0 = default), as the game reports it.
    skin_num: i64,
}

#[tauri::command]
pub async fn live_game() -> AppResult<Option<LiveGame>> {
    let client = reqwest::Client::builder()
        .danger_accept_invalid_certs(true) // the game's self-signed certificate, 127.0.0.1 only
        .no_proxy()
        .timeout(std::time::Duration::from_secs(3))
        .build()?;
    let Ok(res) = client.get("https://127.0.0.1:2999/liveclientdata/allgamedata").send().await else {
        return Ok(None); // no game running
    };
    if !res.status().is_success() {
        return Ok(None); // loading screen answers 404 for a while
    }
    let data: Value = res.json().await?;
    let int = |v: &Value, k: &str| v.get(k).and_then(Value::as_f64).unwrap_or(0.0) as i64;
    let active = data.get("activePlayer").cloned().unwrap_or(Value::Null);
    let riot_id = active.get("riotId").and_then(Value::as_str).unwrap_or_default();
    let me = data
        .get("allPlayers")
        .and_then(Value::as_array)
        .and_then(|all| all.iter().find(|p| p.get("riotId").and_then(Value::as_str) == Some(riot_id)))
        .cloned()
        .unwrap_or(Value::Null);
    let scores = me.get("scores").cloned().unwrap_or(Value::Null);
    let game = data.get("gameData").cloned().unwrap_or(Value::Null);
    Ok(Some(LiveGame {
        game_mode: game.get("gameMode").and_then(Value::as_str).unwrap_or_default().to_string(),
        game_time: game.get("gameTime").and_then(Value::as_f64).unwrap_or(0.0),
        kills: int(&scores, "kills"),
        deaths: int(&scores, "deaths"),
        assists: int(&scores, "assists"),
        creep_score: int(&scores, "creepScore"),
        level: int(&active, "level"),
        skin_num: int(&me, "skinID"),
    }))
}

/// Map an LCU region/platform code (e.g. "TR", "TR1", "EUW", "NA1", "KR") to
/// Riot's official SGP Match History host (`*.pp.sgp.pvp.net`).
fn sgp_match_history_host(region: &str) -> Option<&'static str> {
    match region.trim().to_ascii_uppercase().as_str() {
        "TR" | "TR1" | "EUW" | "EUW1" | "EUN" | "EUN1" | "EUNE" | "RU" | "ME" | "ME1" => {
            Some("https://euc1-red.pp.sgp.pvp.net")
        }
        "NA" | "NA1" | "BR" | "BR1" | "LA1" | "LAN" | "LA2" | "LAS" | "PBE" | "PBE1" => {
            Some("https://usw2-red.pp.sgp.pvp.net")
        }
        "KR" | "JP" | "JP1" => Some("https://apne1-red.pp.sgp.pvp.net"),
        "OC" | "OC1" | "OCE" | "SG" | "SG2" | "TW" | "TW2" | "VN" | "VN2" | "TH" | "TH2" | "PH" | "PH2" => {
            Some("https://apse1-red.pp.sgp.pvp.net")
        }
        _ => None,
    }
}

fn is_valid_puuid(s: &str) -> bool {
    let t = s.trim();
    t.len() >= 10 && t.len() <= 128 && t.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// What a page of match history is asked with: the region's address and the client's own token.
pub struct HistoryDoor {
    base: &'static str,
    token: String,
    since: std::time::Instant,
}
/// A live game's ten seasons are hundreds of pages in a row: the client isn't asked for both before each.
const DOOR_KEPT: std::time::Duration = std::time::Duration::from_secs(60);

async fn history_door(lcu: &crate::lcu::client::LcuClient, anew: bool) -> AppResult<std::sync::Arc<HistoryDoor>> {
    // One asks, the others wait for its answer. Kept with the connection: another sign-in has another one.
    let mut kept = lcu.history.lock().await;
    if let Some(door) = kept.as_ref().filter(|d| !anew && d.since.elapsed() < DOOR_KEPT) {
        return Ok(door.clone());
    }
    // It wants the entitlements' accessToken, not the league session's.
    let (ent, reg) = tokio::try_join!(lcu.request("GET", "/entitlements/v1/token", None), lcu.request("GET", "/riotclient/region-locale", None))?;
    let token = ent.body.get("accessToken").and_then(Value::as_str).filter(|s| !s.is_empty()).ok_or_else(|| AppError::InvalidRequest("missing entitlements access token".into()))?.to_string();
    let region = reg.body.get("region").and_then(Value::as_str).unwrap_or_default();
    let base = sgp_match_history_host(region).ok_or_else(|| AppError::InvalidRequest(format!("unsupported SGP region: {region}")))?;
    let door = std::sync::Arc::new(HistoryDoor { base, token, since: std::time::Instant::now() });
    *kept = Some(door.clone());
    Ok(door)
}

/// One for all pages, so they share a connection.
fn history_http() -> &'static reqwest::Client {
    static HTTP: std::sync::OnceLock<reqwest::Client> = std::sync::OnceLock::new();
    HTTP.get_or_init(|| reqwest::Client::builder().timeout(std::time::Duration::from_secs(20)).build().unwrap_or_default())
}

/// Query Riot's regional SGP match history summary for a player, returning up
/// to 100 games per page across all modes (including ARAM: Mayhem, Arena, etc.)
/// beyond the LCU's 20-game cap. Uses the running client's own entitlements
/// accessToken (`GET /entitlements/v1/token`), which never leaves Rust.
#[tauri::command]
pub async fn sgp_match_history(manager: Manager<'_>, puuid: String, start_index: u32, count: u32) -> AppResult<Value> {
    let puuid = puuid.trim();
    if !is_valid_puuid(puuid) {
        return Err(AppError::InvalidRequest("invalid puuid".into()));
    }
    let count = count.clamp(1, 100);
    let lcu = manager.client().ok_or(AppError::NotConnected)?;

    let path = format!("/match-history-query/v1/products/lol/player/{puuid}/SUMMARY");
    let began = std::time::Instant::now();
    let ask = |door: std::sync::Arc<HistoryDoor>| {
        let request = history_http()
            .get(format!("{}{path}", door.base))
            .bearer_auth(&door.token)
            // 100 games are some 12 MB as they are.
            .header(reqwest::header::ACCEPT_ENCODING, "gzip")
            .query(&[("startIndex", start_index.to_string()), ("count", count.to_string())]);
        request.send()
    };
    let mut answer = ask(history_door(&lcu, false).await?).await?;
    if matches!(answer.status().as_u16(), 401 | 403) {
        // The kept token ran out meanwhile.
        answer = ask(history_door(&lcu, true).await?).await?;
    }
    let answer = answer.error_for_status()?;
    let packed = answer.headers().get(reqwest::header::CONTENT_ENCODING).is_some_and(|v| v.as_bytes().eq_ignore_ascii_case(b"gzip"));
    let bytes = answer.bytes().await?;
    // Unpacking and reading megabytes: not on the threads that answer everything else.
    tauri::async_runtime::spawn_blocking(move || {
        let sent = bytes.len();
        let text = if packed { unpack(&bytes)? } else { bytes.to_vec() };
        log::debug!("SGP history {start_index}+{count}: {} KB sent, {} KB of text ({}ms)", sent / 1024, text.len() / 1024, began.elapsed().as_millis());
        let body: Value = serde_json::from_slice(&text).map_err(|e| AppError::InvalidRequest(format!("match history: {e}")))?;
        Ok(trim_sgp_page(body))
    })
    .await
    .map_err(|e| AppError::InvalidRequest(format!("match history: {e}")))?
}

/// The most a page may unpack to: far above 100 games.
const MAX_PAGE: u64 = 128 * 1024 * 1024;

fn unpack(gzip: &[u8]) -> AppResult<Vec<u8>> {
    use std::io::Read;
    let mut out = Vec::new();
    flate2::read::MultiGzDecoder::new(gzip)
        .take(MAX_PAGE)
        .read_to_end(&mut out)
        .map_err(|e| AppError::InvalidRequest(format!("match history: {e}")))?;
    Ok(out)
}

/// Game fields the app reads from an SGP match (`parseSgpEntry` in matchAnalytics.ts).
const SGP_GAME_KEYS: &[&str] = &[
    "gameId", "gameCreation", "gameDuration", "gameMode", "gameType", "gameVersion", "queueId", "mapId", "platformId",
];
/// Player fields the app reads. Keep in step with `SgpParticipant` in matchAnalytics.ts.
const SGP_PARTICIPANT_KEYS: &[&str] = &[
    "participantId", "puuid", "riotIdGameName", "riotIdTagline", "summonerName", "profileIcon", "teamId", "championId",
    "spell1Id", "spell2Id", "win", "kills", "deaths", "assists", "totalMinionsKilled", "neutralMinionsKilled",
    "goldEarned", "totalDamageDealtToChampions", "visionScore", "champLevel", "item0", "item1", "item2", "item3",
    "item4", "item5", "item6", "teamPosition", "individualPosition", "damageDealtToTurrets", "turretTakedowns",
    "firstBloodKill", "doubleKills", "tripleKills", "quadraKills", "pentaKills", "gameEndedInSurrender",
    "playerAugment1", "playerAugment2", "playerAugment3", "playerAugment4", "playerAugment5", "playerAugment6",
];

fn pick(src: &serde_json::Map<String, Value>, keys: &[&str]) -> serde_json::Map<String, Value> {
    keys.iter().filter_map(|k| src.get(*k).map(|v| ((*k).to_string(), v.clone()))).collect()
}

/// Runes as the app reads them: stat shards, and each style with its picked perks.
fn trim_perks(perks: &Value) -> Value {
    let mut out = serde_json::Map::new();
    if let Some(sp) = perks.get("statPerks").and_then(Value::as_object) {
        out.insert("statPerks".into(), Value::Object(pick(sp, &["offense", "flex", "defense"])));
    }
    if let Some(styles) = perks.get("styles").and_then(Value::as_array) {
        let styles = styles
            .iter()
            .map(|st| {
                let mut s = serde_json::Map::new();
                if let Some(v) = st.get("style") {
                    s.insert("style".into(), v.clone());
                }
                if let Some(sel) = st.get("selections").and_then(Value::as_array) {
                    let sel = sel.iter().map(|x| serde_json::json!({ "perk": x.get("perk").cloned().unwrap_or(Value::Null) }));
                    s.insert("selections".into(), Value::Array(sel.collect()));
                }
                Value::Object(s)
            })
            .collect();
        out.insert("styles".into(), Value::Array(styles));
    }
    Value::Object(out)
}

/// SGP pages carry every field of every player (~12 MB for 100 games); the window
/// parses whatever it gets on its UI thread, which froze the page for up to a second.
/// Only what the app reads is kept (about a tenth of it).
fn trim_sgp_page(body: Value) -> Value {
    let Some(games) = body.get("games").and_then(Value::as_array) else {
        return body;
    };
    let games: Vec<Value> = games
        .iter()
        .map(|g| {
            let Some(j) = g.get("json").and_then(Value::as_object) else {
                return serde_json::json!({});
            };
            let mut game = pick(j, SGP_GAME_KEYS);
            if let Some(parts) = j.get("participants").and_then(Value::as_array) {
                let parts = parts
                    .iter()
                    .filter_map(Value::as_object)
                    .map(|p| {
                        let mut kept = pick(p, SGP_PARTICIPANT_KEYS);
                        if let Some(perks) = p.get("perks") {
                            kept.insert("perks".into(), trim_perks(perks));
                        }
                        Value::Object(kept)
                    })
                    .collect();
                game.insert("participants".into(), Value::Array(parts));
            }
            serde_json::json!({ "json": Value::Object(game) })
        })
        .collect();
    serde_json::json!({ "games": games })
}

#[cfg(test)]
mod sgp_trim_tests {
    use super::*;

    #[test]
    fn keeps_only_what_the_app_reads() {
        let page = serde_json::json!({
            "games": [{
                "metadata": { "huge": [1, 2, 3] },
                "json": {
                    "gameId": 7, "queueId": 450, "endOfGameResult": "x", "teams": [{}],
                    "participants": [{
                        "puuid": "p", "kills": 3, "challenges": { "a": 1 }, "missions": {},
                        "perks": { "statPerks": { "offense": 1, "flex": 2, "defense": 3 },
                                   "styles": [{ "style": 8000, "description": "d", "selections": [{ "perk": 8005, "var1": 9 }] }] }
                    }]
                }
            }]
        });
        let out = trim_sgp_page(page);
        let g = &out["games"][0]["json"];
        assert_eq!(g["gameId"], 7);
        assert!(g.get("teams").is_none() && g.get("endOfGameResult").is_none());
        assert!(out["games"][0].get("metadata").is_none());
        let p = &g["participants"][0];
        assert_eq!(p["kills"], 3);
        assert!(p.get("challenges").is_none() && p.get("missions").is_none());
        assert_eq!(p["perks"]["styles"][0]["style"], 8000);
        assert_eq!(p["perks"]["styles"][0]["selections"][0]["perk"], 8005);
        assert!(p["perks"]["styles"][0]["selections"][0].get("var1").is_none());
        assert_eq!(p["perks"]["statPerks"]["flex"], 2);
    }

    #[test]
    fn unpacks_what_comes_packed() {
        use std::io::Write;
        let mut gz = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::default());
        gz.write_all(b"{\"games\":[]}").unwrap();
        assert_eq!(unpack(&gz.finish().unwrap()).unwrap(), b"{\"games\":[]}");
        assert!(unpack(b"not gzip").is_err());
    }

    #[test]
    fn leaves_other_shapes_alone() {
        let v = serde_json::json!({ "error": "x" });
        assert_eq!(trim_sgp_page(v.clone()), v);
    }
}

const UGG_REGIONS: &[&str] = &[
    "tr1", "euw1", "eun1", "na1", "kr", "jp1", "br1", "la1", "la2", "oc1", "ru", "me1", "sg2",
    "tw2", "vn2", "ph2", "th2",
];

const OPGG_REGIONS: &[&str] = &[
    "TR", "EUW", "EUNE", "NA", "KR", "JP", "BR", "LAN", "LAS", "OCE", "RU", "ME", "SG", "TW", "VN",
    "PH", "TH",
];

fn validate_riot_part(s: &str, max_len: usize) -> AppResult<String> {
    let trimmed = s.trim();
    if trimmed.is_empty() || trimmed.chars().count() > max_len || trimmed.chars().any(char::is_control) {
        return Err(AppError::InvalidRequest("invalid Riot ID parameter".into()));
    }
    Ok(trimmed.to_string())
}

fn is_valid_ugg_region(r: &str) -> bool {
    UGG_REGIONS.contains(&r)
}

fn is_valid_opgg_region(r: &str) -> bool {
    OPGG_REGIONS.contains(&r)
}

async fn ugg_graphql(query: &str, variables: Value) -> AppResult<Value> {
    let payload = serde_json::json!({
        "query": query,
        "variables": variables,
    });
    let res = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .user_agent("Hexcore")
        .build()?
        .post("https://u.gg/api")
        .json(&payload)
        .send()
        .await?
        .error_for_status()?;
    let body: Value = res.json().await?;
    if let Some(data) = body.get("data").filter(|v| !v.is_null()) {
        return Ok(data.clone());
    }
    if let Some(msg) = body
        .get("errors")
        .and_then(Value::as_array)
        .and_then(|arr| arr.first())
        .and_then(|e| e.get("message"))
        .and_then(Value::as_str)
    {
        return Err(AppError::InvalidRequest(format!("U.GG error: {msg}")));
    }
    Ok(Value::Null)
}

/// U.GG's number of a year's season: 25 was 2025, 26 is 2026. A year that makes no sense counts as 2026.
fn ugg_season(year: u32) -> u32 {
    if (2025..2100).contains(&year) { year - 2000 } else { 26 }
}

/// Query public player profile, current ranks, and historic season ranks from U.GG GraphQL.
/// `season_year`: the year whose season is played now (`src/lib/season.ts`).
#[tauri::command]
pub async fn ugg_profile(region_id: String, game_name: String, tag_line: String, season_year: u32) -> AppResult<Value> {
    let region_id = region_id.trim().to_ascii_lowercase();
    if !is_valid_ugg_region(&region_id) {
        return Err(AppError::InvalidRequest(format!("unsupported U.GG region: {region_id}")));
    }
    let game_name = validate_riot_part(&game_name, 64)?;
    let tag_line = validate_riot_part(&tag_line, 16)?;

    const QUERY: &str = r#"
query ProfileLookup($regionId: String!, $riotUserName: String!, $riotTagLine: String!) {
  profileInit(regionId: $regionId, riotUserName: $riotUserName, riotTagLine: $riotTagLine) {
    playerInfo { iconId summonerLevel riotUserName riotTagLine regionId }
  }
  getHistoricRanks(regionId: $regionId, riotUserName: $riotUserName, riotTagLine: $riotTagLine) {
    season queueId tier rank lp
  }
  ranksCurrent: fetchProfileRanks(regionId: $regionId, riotUserName: $riotUserName, riotTagLine: $riotTagLine, seasonId: CURRENT_SEASON) {
    rankScores { queueType tier rank lp wins losses }
  }
  ranksPrev: fetchProfileRanks(regionId: $regionId, riotUserName: $riotUserName, riotTagLine: $riotTagLine, seasonId: PREVIOUS_SEASON) {
    rankScores { queueType tier rank lp wins losses }
  }
}
"#;
    let season = ugg_season(season_year);
    let query = QUERY.replace("CURRENT_SEASON", &season.to_string()).replace("PREVIOUS_SEASON", &(season - 1).to_string());
    ugg_graphql(
        &query,
        serde_json::json!({
            "regionId": region_id,
            "riotUserName": game_name,
            "riotTagLine": tag_line,
        }),
    )
    .await
}

/// Query paginated match summaries (plus optional duo encounter filter) from U.GG GraphQL.
#[tauri::command]
pub async fn ugg_matches(
    region_id: String,
    game_name: String,
    tag_line: String,
    page: u32,
    duo_game_name: Option<String>,
    duo_tag_line: Option<String>,
) -> AppResult<Value> {
    let region_id = region_id.trim().to_ascii_lowercase();
    if !is_valid_ugg_region(&region_id) {
        return Err(AppError::InvalidRequest(format!("unsupported U.GG region: {region_id}")));
    }
    let game_name = validate_riot_part(&game_name, 64)?;
    let tag_line = validate_riot_part(&tag_line, 16)?;
    let page = page.clamp(1, 250);

    let duo_name = match duo_game_name.filter(|s| !s.trim().is_empty()) {
        Some(s) => Some(validate_riot_part(&s, 64)?),
        None => None,
    };
    let duo_tag = match duo_tag_line.filter(|s| !s.trim().is_empty()) {
        Some(s) => Some(validate_riot_part(&s, 16)?),
        None => None,
    };

    const QUERY: &str = r#"
query PlayerMatches(
  $regionId: String!,
  $riotUserName: String!,
  $riotTagLine: String!,
  $seasonIds: [Int],
  $page: Int,
  $duoRiotUserName: String,
  $duoRiotTagLine: String
) {
  fetchPlayerMatchSummaries(
    regionId: $regionId,
    riotUserName: $riotUserName,
    riotTagLine: $riotTagLine,
    seasonIds: $seasonIds,
    page: $page,
    queueType: [],
    role: [],
    championId: [],
    duoRiotUserName: $duoRiotUserName,
    duoRiotTagLine: $duoRiotTagLine
  ) {
    totalNumMatches
    finishedMatchSummaries
    matchSummaries {
      matchId version matchCreationTime matchDuration queueType championId level role win
      kills deaths assists cs jungleCs gold damage visionScore killParticipation
      items summonerSpells primaryStyle subStyle runes augments
      lpInfo { lp promotedTo { tier rank } }
      teamA { championId riotUserName riotTagLine }
      teamB { championId riotUserName riotTagLine }
    }
  }
}
"#;
    let data = ugg_graphql(
        QUERY,
        serde_json::json!({
            "regionId": region_id,
            "riotUserName": game_name,
            "riotTagLine": tag_line,
            "seasonIds": [20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35],
            "page": page,
            "duoRiotUserName": duo_name,
            "duoRiotTagLine": duo_tag,
        }),
    )
    .await?;
    Ok(data.get("fetchPlayerMatchSummaries").cloned().unwrap_or(Value::Null))
}

fn is_valid_match_id(s: &str) -> bool {
    !s.is_empty() && s.len() <= 20 && s.bytes().all(|b| b.is_ascii_digit())
}

fn is_valid_ugg_version(s: &str) -> bool {
    !s.is_empty() && s.len() <= 16 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'.')
}

/// Query full 10-player post-game stats for a specific U.GG match.
#[tauri::command]
pub async fn ugg_match_detail(
    region_id: String,
    match_id: String,
    game_name: String,
    tag_line: String,
    version: String,
) -> AppResult<Value> {
    let region_id = region_id.trim().to_ascii_lowercase();
    if !is_valid_ugg_region(&region_id) {
        return Err(AppError::InvalidRequest(format!("unsupported U.GG region: {region_id}")));
    }
    let match_id = match_id.trim();
    if !is_valid_match_id(match_id) {
        return Err(AppError::InvalidRequest("invalid matchId".into()));
    }
    let version = version.trim();
    if !is_valid_ugg_version(version) {
        return Err(AppError::InvalidRequest("invalid U.GG version".into()));
    }
    let game_name = validate_riot_part(&game_name, 64)?;
    let tag_line = validate_riot_part(&tag_line, 16)?;

    const QUERY: &str = r#"
query MatchDetail($matchId: String!, $regionId: String!, $riotUserName: String!, $riotTagLine: String!, $version: String!) {
  match(matchId: $matchId, regionId: $regionId, riotUserName: $riotUserName, riotTagLine: $riotTagLine, version: $version) {
    winningTeam
    historicalData {
      primaryStyle subStyle runes statShards skillPath
      itemPath { itemId timestamp type }
      postGameData {
        riotUserName riotTagLine championId teamId kills deaths assists
        cs jungleCs gold damage visionScore level items summonerSpells
        keystone subStyle role
      }
    }
  }
}
"#;
    let data = ugg_graphql(
        QUERY,
        serde_json::json!({
            "matchId": match_id,
            "regionId": region_id,
            "riotUserName": game_name,
            "riotTagLine": tag_line,
            "version": version,
        }),
    )
    .await?;
    Ok(data.get("match").cloned().unwrap_or(Value::Null))
}

/// Request U.GG to refresh a player's cached profile & recent matches.
#[tauri::command]
pub async fn ugg_refresh_profile(region_id: String, game_name: String, tag_line: String) -> AppResult<bool> {
    let region_id = region_id.trim().to_ascii_lowercase();
    if !is_valid_ugg_region(&region_id) {
        return Err(AppError::InvalidRequest(format!("unsupported U.GG region: {region_id}")));
    }
    let game_name = validate_riot_part(&game_name, 64)?;
    let tag_line = validate_riot_part(&tag_line, 16)?;

    const QUERY: &str = r#"
query Refresh($regionId: String!, $riotUserName: String!, $riotTagLine: String!) {
  updatePlayerProfile(regionId: $regionId, riotUserName: $riotUserName, riotTagLine: $riotTagLine) {
    success errorReason
  }
}
"#;
    let data = ugg_graphql(
        QUERY,
        serde_json::json!({
            "regionId": region_id,
            "riotUserName": game_name,
            "riotTagLine": tag_line,
        }),
    )
    .await?;
    Ok(data
        .pointer("/updatePlayerProfile/success")
        .and_then(Value::as_bool)
        .unwrap_or(false))
}

fn is_valid_iso_timestamp(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 40
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b':' | b'+' | b'.'))
}

fn opgg_region_slug(region: &str) -> AppResult<String> {
    let upper = region.trim().to_ascii_uppercase();
    if !is_valid_opgg_region(&upper) {
        return Err(AppError::InvalidRequest(format!("unsupported OP.GG region: {region}")));
    }
    Ok(upper.to_ascii_lowercase())
}

fn opgg_http_client() -> AppResult<reqwest::Client> {
    let mut headers = reqwest::header::HeaderMap::new();
    headers.insert(
        reqwest::header::ACCEPT,
        reqwest::header::HeaderValue::from_static("application/json, text/plain, */*"),
    );
    Ok(reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
        .default_headers(headers)
        .build()?)
}

/// Riot IDs alike but for their case and spaces, as `sameName` in externalProfile.ts: letters such as
/// Ç and Ü have a case too, and "ı" and "i" count as one.
fn same_name(a: &str, b: &str) -> bool {
    let plain = |x: &str| x.split_whitespace().collect::<String>().to_uppercase();
    plain(a) == plain(b)
}

/// Look up a player on OP.GG's v3 summoner JSON API and return their summary object
/// (includes puuid, live profile_image_url, level, updated_at, renewable_at, league_stats, previous_seasons).
#[tauri::command]
pub async fn opgg_v3_profile(region: String, game_name: String, tag_line: String) -> AppResult<Value> {
    let slug = opgg_region_slug(&region)?;
    let game_name = validate_riot_part(&game_name, 64)?;
    let tag_line = validate_riot_part(&tag_line, 16)?;
    let client = opgg_http_client()?;

    let riot_id = format!("{game_name}#{tag_line}");
    let search_url = format!("https://lol-api-summoner.op.gg/api/v3/{slug}/summoners");
    let search_res: Value = client
        .get(search_url)
        .query(&[("riot_id", riot_id.as_str())])
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    let list = search_res
        .get("data")
        .and_then(Value::as_array)
        .ok_or_else(|| AppError::InvalidRequest("player not found on OP.GG".into()))?;
    let entry = list
        .iter()
        .find(|item| {
            let gn = item.get("game_name").and_then(Value::as_str).unwrap_or_default();
            let tl = item.get("tagline").and_then(Value::as_str).unwrap_or_default();
            same_name(gn, &game_name) && same_name(tl, &tag_line)
        })
        .or_else(|| list.first())
        .cloned()
        .ok_or_else(|| AppError::InvalidRequest("player not found on OP.GG".into()))?;

    let puuid = entry
        .get("puuid")
        .and_then(Value::as_str)
        .filter(|p| is_valid_puuid(p))
        .ok_or_else(|| AppError::InvalidRequest("missing PUUID on OP.GG".into()))?;

    let summary_url = format!("https://lol-api-summoner.op.gg/api/v3/{slug}/summoners/{puuid}/summary");
    if let Ok(resp) = client.get(summary_url).send().await {
        if let Ok(ok) = resp.error_for_status() {
            if let Ok(sum_json) = ok.json::<Value>().await {
                if let Some(s) = sum_json.pointer("/data/summoner").filter(|v| v.is_object()) {
                    return Ok(s.clone());
                }
            }
        }
    }
    Ok(entry)
}

/// Fetch paginated full 10-player matches from OP.GG v3 (`limit` 1..=20, optional `ended_at` cursor).
#[tauri::command]
pub async fn opgg_v3_games(
    region: String,
    puuid: String,
    limit: Option<u32>,
    ended_at: Option<String>,
) -> AppResult<Value> {
    let slug = opgg_region_slug(&region)?;
    let puuid = puuid.trim();
    if !is_valid_puuid(puuid) {
        return Err(AppError::InvalidRequest("invalid puuid".into()));
    }
    let limit = limit.unwrap_or(20).clamp(1, 20);
    let mut cursor = ended_at
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    if let Some(ref ts) = cursor {
        if !is_valid_iso_timestamp(ts) {
            return Err(AppError::InvalidRequest("invalid ended_at timestamp".into()));
        }
    }

    let client = opgg_http_client()?;
    let url = format!("https://lol-api-summoner.op.gg/api/v3/{slug}/summoners/{puuid}/games");

    for _attempt in 0..3 {
        let mut query: Vec<(&str, String)> = vec![
            ("limit", limit.to_string()),
            ("hl", "tr_TR".to_string()),
        ];
        if let Some(ref ts) = cursor {
            query.push(("ended_at", ts.clone()));
        }
        let body: Value = client
            .get(&url)
            .query(&query)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        let data = body.get("data").cloned().unwrap_or(Value::Array(Vec::new()));
        let non_empty = data.as_array().map(|a| !a.is_empty()).unwrap_or(false);
        if non_empty {
            return Ok(data);
        }
        let next_ts = body
            .pointer("/meta/last_game_created_at")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty() && is_valid_iso_timestamp(s))
            .map(ToString::to_string);
        match next_ts {
            Some(ts) if cursor.as_deref() != Some(ts.as_str()) => {
                cursor = Some(ts);
            }
            _ => return Ok(data),
        }
    }
    Ok(Value::Array(Vec::new()))
}

/// Player fields of OP.GG's live game the app reads (`fromOpgg` in liveGame.ts); the answer also carries
/// pros' real names and careers, which are left out here.
const LIVE_SUMMONER_KEYS: &[&str] = &["game_name", "tagline", "profile_image_url", "level"];
const LIVE_STAT_KEYS: &[&str] = &["play", "win", "kill", "death", "assist"];

fn trim_live_game(data: &Value) -> Value {
    let object = |v: Option<&Value>, keys: &[&str]| v.and_then(Value::as_object).map_or(Value::Null, |o| Value::Object(pick(o, keys)));
    let tier = |v: Option<&Value>| object(v, &["tier", "division", "lp"]);
    let Some(game) = data.as_object() else {
        return Value::Null;
    };
    let mut out = pick(game, &["game_id", "created_at", "game_map", "game_type", "queue_id"]);
    let list = |key: &str| game.get(key).and_then(Value::as_array).cloned().unwrap_or_default();
    let teams = list("teams").iter().map(|t| serde_json::json!({ "key": t.get("key"), "banned_champions": t.get("banned_champions") })).collect();
    out.insert("teams".into(), Value::Array(teams));
    let players = list("participants")
        .iter()
        .map(|p| {
            let summoner = p.get("summoner");
            let leagues: Vec<Value> = summoner
                .and_then(|s| s.get("league_stats"))
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .map(|l| serde_json::json!({ "game_type": l.get("game_type"), "win": l.get("win"), "lose": l.get("lose"), "tier_info": tier(l.get("tier_info")) }))
                .collect();
            let last = summoner.and_then(|s| s.pointer("/previous_seasons/0/tier_info"));
            serde_json::json!({
                "team_key": p.get("team_key"),
                "champion_id": p.get("champion_id"),
                "position": p.get("position"),
                "spells": p.get("spells"),
                "rune_build": object(p.get("rune_build"), &["primary_rune_ids", "secondary_page_id"]),
                "most_champion_stat": object(p.get("most_champion_stat"), LIVE_STAT_KEYS),
                "champion_mastery": object(p.get("champion_mastery"), &["level", "points"]),
                "season_kda": object(p.get("season_kda"), LIVE_STAT_KEYS),
                "summoner": object(summoner, LIVE_SUMMONER_KEYS),
                "league_stats": leagues,
                "last_season": tier(last),
            })
        })
        .collect();
    out.insert("participants".into(), Value::Array(players));
    Value::Object(out)
}

/// The game a player is in now, from OP.GG v3 (`GET .../spectates/{puuid}`); null when they aren't in one.
#[tauri::command]
pub async fn opgg_live_game(region: String, puuid: String) -> AppResult<Value> {
    let slug = opgg_region_slug(&region)?;
    let puuid = puuid.trim();
    if !is_valid_puuid(puuid) {
        return Err(AppError::InvalidRequest("invalid puuid".into()));
    }
    let url = format!("https://lol-api-summoner.op.gg/api/v3/{slug}/spectates/{puuid}");
    let answer = opgg_http_client()?.get(url).send().await?;
    if answer.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(Value::Null);
    }
    let body: Value = answer.error_for_status()?.json().await?;
    Ok(body.get("data").map_or(Value::Null, trim_live_game))
}

#[cfg(test)]
mod live_game_tests {
    use super::*;

    #[test]
    fn names_with_letters_beyond_ascii() {
        assert!(super::same_name("Çılgın Gül", "çılgıngül"));
        assert!(super::same_name("IŞIK", "ışık"));
        assert!(!super::same_name("Gül", "Gul"));
    }

    #[test]
    fn keeps_what_the_panel_reads_and_no_real_names() {
        let out = trim_live_game(&serde_json::json!({
            "game_id": "g", "queue_id": 420, "record_status": "NONE",
            "teams": [{ "key": "BLUE", "banned_champions": [1, null], "average_tier_info": {} }],
            "participants": [{
                "team_key": "BLUE", "champion_id": 236, "spells": [4, 3], "most_champion_stat": { "play": 43, "win": 20, "op_score": 1 }, "champion_mastery": null,
                "summoner": {
                    "game_name": "A", "tagline": "TR1", "level": 5, "player": { "real_name": "Someone" },
                    "league_stats": [{ "game_type": "SOLORANKED", "win": 2, "lose": 1, "tier_info": { "tier": "GOLD", "division": 2, "lp": 7, "tier_image_url": "x" } }],
                    "previous_seasons": [{ "season_id": 31, "tier_info": { "tier": "SILVER", "division": 1, "lp": null } }]
                }
            }]
        }));
        let p = &out["participants"][0];
        assert_eq!(p["summoner"]["game_name"], "A");
        assert_eq!(p["league_stats"][0]["tier_info"], serde_json::json!({ "tier": "GOLD", "division": 2, "lp": 7 }));
        assert_eq!(p["last_season"]["tier"], "SILVER");
        assert_eq!(p["most_champion_stat"], serde_json::json!({ "play": 43, "win": 20 }));
        assert!(p["champion_mastery"].is_null());
        assert!(!out.to_string().contains("Someone") && out.get("record_status").is_none());
        assert!(trim_live_game(&Value::Null).is_null());
    }
}

/// Trigger a live Riot sync on OP.GG v3 (`POST .../renewal`) for a player's PUUID.
#[tauri::command]
pub async fn opgg_v3_renew(region: String, puuid: String) -> AppResult<Value> {
    let slug = opgg_region_slug(&region)?;
    let puuid = puuid.trim();
    if !is_valid_puuid(puuid) {
        return Err(AppError::InvalidRequest("invalid puuid".into()));
    }
    let url = format!("https://lol-api-summoner.op.gg/api/v3/{slug}/summoners/{puuid}/renewal");
    let body: Value = opgg_http_client()?
        .post(url)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    Ok(body.get("data").cloned().unwrap_or(Value::Null))
}

/// Resolve a player's current live Riot ID and icon by PUUID on OP.GG v3.
#[tauri::command]
pub async fn opgg_v3_by_puuid(region: String, puuid: String) -> AppResult<Value> {
    let slug = opgg_region_slug(&region)?;
    let puuid = puuid.trim();
    if !is_valid_puuid(puuid) {
        return Err(AppError::InvalidRequest("invalid puuid".into()));
    }
    let url = format!("https://lol-api-summoner.op.gg/api/v3/{slug}/summoners/{puuid}");
    let body: Value = opgg_http_client()?
        .get(url)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    Ok(body.get("data").cloned().unwrap_or(Value::Null))
}

/// Fetch full-season summoner summary and champion stats (`data.summoner.most_champions`) from OP.GG v3.
/// Optional `game_type` filters by `"SOLORANKED"`, `"FLEXRANKED"`, `"ARAM"`, `"NORMAL"`, or `"RANKED"`.
#[tauri::command]
pub async fn opgg_v3_summary(region: String, puuid: String, game_type: Option<String>) -> AppResult<Value> {
    let slug = opgg_region_slug(&region)?;
    let puuid = puuid.trim();
    if !is_valid_puuid(puuid) {
        return Err(AppError::InvalidRequest("invalid puuid".into()));
    }
    let gt = match game_type.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(v) => {
            let up = v.to_ascii_uppercase();
            match up.as_str() {
                "SOLORANKED" | "FLEXRANKED" | "ARAM" | "NORMAL" | "RANKED" => Some(up),
                _ => return Err(AppError::InvalidRequest("invalid game_type".into())),
            }
        }
        None => None,
    };
    let url = format!("https://lol-api-summoner.op.gg/api/v3/{slug}/summoners/{puuid}/summary");
    let mut req = opgg_http_client()?.get(url);
    if let Some(ref g) = gt {
        req = req.query(&[("game_type", g.as_str())]);
    }
    let body: Value = req.send().await?.error_for_status()?.json().await?;
    Ok(body.get("data").cloned().unwrap_or(Value::Null))
}

/// Call OP.GG's official public MCP server (`https://mcp-api.op.gg/mcp`) for
/// allowlisted summoner profile or match history tools.
#[tauri::command]
pub async fn opgg_mcp_call(
    tool: String,
    region: String,
    game_name: String,
    tag_line: String,
    limit: Option<u32>,
) -> AppResult<String> {
    if tool != "lol_get_summoner_profile" && tool != "lol_list_summoner_matches" {
        return Err(AppError::InvalidRequest(format!("OP.GG MCP tool not allowed: {tool}")));
    }
    let region = region.trim().to_ascii_uppercase();
    if !is_valid_opgg_region(&region) {
        return Err(AppError::InvalidRequest(format!("unsupported OP.GG region: {region}")));
    }
    let game_name = validate_riot_part(&game_name, 64)?;
    let tag_line = validate_riot_part(&tag_line, 16)?;

    let mut arguments = serde_json::json!({
        "game_name": game_name,
        "tag_line": tag_line,
        "region": region,
        "lang": "tr_TR",
    });
    if tool == "lol_list_summoner_matches" {
        if let Some(obj) = arguments.as_object_mut() {
            obj.insert("limit".into(), serde_json::json!(limit.unwrap_or(20).clamp(1, 20)));
        }
    }

    mcp_tools_call(&tool, arguments).await
}

/// The top Master+ players of one champion on a server, from OP.GG's public MCP server
/// (`lol_list_champion_leaderboard`): rank, Riot ID, icon, level, ranked queues and their games
/// on the champion. `champion` is OP.GG's UPPER_SNAKE_CASE name ("MISS_FORTUNE").
#[tauri::command]
pub async fn opgg_champion_leaderboard(region: String, champion: String) -> AppResult<String> {
    let region = region.trim().to_ascii_uppercase();
    if !is_valid_opgg_region(&region) {
        return Err(AppError::InvalidRequest(format!("unsupported OP.GG region: {region}")));
    }
    let champion = champion.trim().to_ascii_uppercase();
    if !is_valid_mcp_champion(&champion) {
        return Err(AppError::InvalidRequest("invalid champion name".into()));
    }
    let arguments = serde_json::json!({
        "region": region,
        "champion": champion,
        "desired_output_fields": [
            "leaderboard[].rank",
            "leaderboard[].summoner.{game_name,tagline,level,profile_image_url,puuid}",
            "leaderboard[].summoner.league_stats[].tier_info.{tier,division,lp}",
            "leaderboard[].summoner.league_stats[].{game_type,win,lose}",
            "leaderboard[].most_champion_stat.{play,win,kill,death,assist}",
        ],
    });
    mcp_tools_call("lol_list_champion_leaderboard", arguments).await
}

/// A champion's ranked averages over every lane (win rate, KDA, games), from OP.GG's public MCP
/// server (`lol_get_champion_analysis`; it wants a lane, but the averages cover all of them).
#[tauri::command]
pub async fn opgg_champion_average(champion: String) -> AppResult<String> {
    let champion = champion.trim().to_ascii_uppercase();
    if !is_valid_mcp_champion(&champion) {
        return Err(AppError::InvalidRequest("invalid champion name".into()));
    }
    let arguments = serde_json::json!({
        "game_mode": "ranked",
        "champion": champion,
        "position": "mid",
        "desired_output_fields": ["data.summary.average_stats.{win_rate,kda,play}"],
    });
    mcp_tools_call("lol_get_champion_analysis", arguments).await
}

/// The lanes OP.GG's MCP tools take.
fn is_valid_mcp_position(position: &str) -> bool {
    matches!(position, "top" | "jungle" | "mid" | "adc" | "support")
}

/// Champion Select advisor: this patch's ranked tier list for one lane (tier, win/pick rate, how
/// often the champion plays there), from OP.GG's public MCP server (`lol_list_lane_meta_champions`).
#[tauri::command]
pub async fn opgg_lane_meta(position: String) -> AppResult<String> {
    if !is_valid_mcp_position(&position) {
        return Err(AppError::InvalidRequest("invalid position".into()));
    }
    let field = format!("data.positions.{position}[].{{champion,is_rip,play,win_rate,pick_rate,role_rate,tier,rank}}");
    let arguments = serde_json::json!({ "position": position, "desired_output_fields": [field] });
    mcp_tools_call("lol_list_lane_meta_champions", arguments).await
}

/// Champion Select advisor: the champions that beat `champion` in `position` (and those it beats),
/// head to head this patch, from OP.GG's public MCP server (`lol_get_champion_analysis`).
#[tauri::command]
pub async fn opgg_champion_counters(champion: String, position: String) -> AppResult<String> {
    let champion = champion.trim().to_ascii_uppercase();
    if !is_valid_mcp_champion(&champion) || !is_valid_mcp_position(&position) {
        return Err(AppError::InvalidRequest("invalid champion or position".into()));
    }
    let arguments = serde_json::json!({
        "game_mode": "ranked",
        "champion": champion,
        "position": position,
        "desired_output_fields": [
            "data.weak_counters[].{champion_id,champion_name,play,win_rate}",
            "data.strong_counters[].{champion_id,champion_name,play,win_rate}",
        ],
    });
    mcp_tools_call("lol_get_champion_analysis", arguments).await
}

/// Champion Select advisor: which champions in `synergy_position` win most alongside `champion`
/// in `my_position`, from OP.GG's public MCP server (`lol_get_champion_synergies`).
#[tauri::command]
pub async fn opgg_champion_synergies(champion: String, my_position: String, synergy_position: String) -> AppResult<String> {
    let champion = champion.trim().to_ascii_uppercase();
    if !is_valid_mcp_champion(&champion) || !is_valid_mcp_position(&my_position) || !is_valid_mcp_position(&synergy_position) {
        return Err(AppError::InvalidRequest("invalid champion or position".into()));
    }
    let arguments = serde_json::json!({
        "champion": champion,
        "my_position": my_position,
        "synergy_position": synergy_position,
        "desired_output_fields": ["data.synergies[].{synergy_champion_id,synergy_champion_name,play,win_rate}"],
    });
    mcp_tools_call("lol_get_champion_synergies", arguments).await
}

/// The languages the app asks OP.GG's MCP for.
fn is_valid_mcp_lang(lang: &str) -> bool {
    matches!(lang, "tr_TR" | "en_US")
}

/// Champion Select: one lane matchup (your champion against the lane opponent) with this patch's
/// rune pages, items, skill order, spells, lane advantage and a tip, from OP.GG's public MCP
/// server (`lol_get_lane_matchup_guide`).
#[tauri::command]
pub async fn opgg_matchup_guide(champion: String, opponent: String, position: String, lang: String) -> AppResult<String> {
    let champion = champion.trim().to_ascii_uppercase();
    let opponent = opponent.trim().to_ascii_uppercase();
    if !is_valid_mcp_champion(&champion) || !is_valid_mcp_champion(&opponent) || !is_valid_mcp_position(&position) || !is_valid_mcp_lang(&lang) {
        return Err(AppError::InvalidRequest("invalid matchup".into()));
    }
    let arguments = serde_json::json!({
        "lang": lang,
        "position": position,
        "my_champion": champion,
        "opponent_champion": opponent,
    });
    mcp_tools_call("lol_get_lane_matchup_guide", arguments).await
}

/// Champion Select: a champion's most played runes and items this patch for a lane (Summoner's
/// Rift) or ARAM, before the lane opponent is known, from OP.GG's public MCP server
/// (`lol_get_champion_analysis`).
#[tauri::command]
pub async fn opgg_champion_build(champion: String, position: String, game_mode: String, lang: String) -> AppResult<String> {
    let champion = champion.trim().to_ascii_uppercase();
    if !is_valid_mcp_champion(&champion) || !is_valid_mcp_position(&position) || !matches!(game_mode.as_str(), "ranked" | "aram") || !is_valid_mcp_lang(&lang) {
        return Err(AppError::InvalidRequest("invalid champion build request".into()));
    }
    let arguments = serde_json::json!({
        "game_mode": game_mode,
        "champion": champion,
        "position": position,
        "lang": lang,
        "desired_output_fields": [
            "data.runes.{primary_page_id,primary_rune_ids[],secondary_page_id,secondary_rune_ids[],stat_mod_ids[],play,win,pick_rate}",
            "data.core_items.{ids[],play,win,pick_rate}",
            "data.boots.{ids[],play,win,pick_rate}",
            "data.starter_items.{ids[],play,win,pick_rate}",
            "data.last_items[].{ids[],play,win,pick_rate}",
            "data.skills.{order[],play,win,pick_rate}",
            "data.summoner_spells.{ids[],play,win,pick_rate}",
        ],
    });
    mcp_tools_call("lol_get_champion_analysis", arguments).await
}

/// "MISS_FORTUNE": letters and underscores only, as OP.GG's MCP names champions.
fn is_valid_mcp_champion(name: &str) -> bool {
    !name.is_empty() && name.len() <= 32 && name.chars().all(|c| c.is_ascii_uppercase() || c == '_')
}

/// One tools/call to OP.GG's MCP server; the tool's text result.
async fn mcp_tools_call(tool: &str, arguments: Value) -> AppResult<String> {
    let payload = serde_json::json!({
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": {
            "name": tool,
            "arguments": arguments,
        }
    });

    let res = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(18))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
        .build()?
        .post("https://mcp-api.op.gg/mcp")
        .header("Accept", "application/json, text/event-stream")
        .json(&payload)
        .send()
        .await?
        .error_for_status()?;

    let raw_body = res.text().await?;
    let body: Value = match serde_json::from_str::<Value>(&raw_body) {
        Ok(v) => v,
        Err(_) => {
            // MCP HTTP transport may stream SSE (`data: {...}\n\n`) chunks.
            let mut found: Option<Value> = None;
            for line in raw_body.lines() {
                let trimmed = line.trim();
                if let Some(rest) = trimmed.strip_prefix("data:") {
                    let json_str = rest.trim();
                    if json_str.is_empty() || json_str == "[DONE]" {
                        continue;
                    }
                    if let Ok(v) = serde_json::from_str::<Value>(json_str) {
                        if v.get("result").is_some() || v.get("error").is_some() {
                            found = Some(v);
                            break;
                        }
                        if found.is_none() {
                            found = Some(v);
                        }
                    }
                }
            }
            found.ok_or_else(|| AppError::InvalidRequest("invalid OP.GG MCP response".into()))?
        }
    };
    if let Some(msg) = body.get("error").and_then(|e| e.get("message")).and_then(Value::as_str) {
        return Err(AppError::InvalidRequest(format!("OP.GG MCP error: {msg}")));
    }
    let text = body
        .pointer("/result/content/0/text")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    if text.trim().is_empty() {
        return Err(AppError::InvalidRequest("empty OP.GG MCP response".into()));
    }
    Ok(text)
}

#[cfg(test)]
mod news_tests {
    use super::{
        is_news_path, is_valid_iso_timestamp, is_valid_match_id, is_valid_opgg_region,
        is_valid_puuid, is_valid_ugg_region, is_valid_ugg_version, sgp_match_history_host,
        validate_riot_part,
    };

    #[test]
    fn mcp_champion_names() {
        assert!(super::is_valid_mcp_champion("MISS_FORTUNE"));
        assert!(super::is_valid_mcp_champion("DRAVEN"));
        assert!(!super::is_valid_mcp_champion("draven"));
        assert!(!super::is_valid_mcp_champion("A\"},{"));
        assert!(!super::is_valid_mcp_champion(""));
    }

    #[test]
    fn only_news_pages() {
        assert!(is_news_path("/tr-tr/news/tags/patch-notes/"));
        assert!(is_news_path("/en-us/news/game-updates/league-of-legends-patch-26-23-notes"));
        assert!(is_news_path("/tr-tr/news/media/"));
        assert!(is_news_path("/en-gb/news/esports/"));
        assert!(!is_news_path("/tr-tr/news/dev/"));
        assert!(!is_news_path("/tr-tr/news/media/some-article/"));
        assert!(!is_news_path("/tr-tr/news/game-updates/../../x"));
        assert!(!is_news_path("//evil.com/tr-tr/news/tags/patch-notes"));
        assert!(!is_news_path("/tr-tr/champions/ahri/"));
        assert!(!is_news_path("/tr-tr/news/game-updates/a?b=c"));
        assert!(!is_news_path("/TR-TR/news/tags/patch-notes"));
    }

    #[test]
    fn maps_sgp_regions() {
        assert_eq!(sgp_match_history_host("TR"), Some("https://euc1-red.pp.sgp.pvp.net"));
        assert_eq!(sgp_match_history_host("TR1"), Some("https://euc1-red.pp.sgp.pvp.net"));
        assert_eq!(sgp_match_history_host("EUW"), Some("https://euc1-red.pp.sgp.pvp.net"));
        assert_eq!(sgp_match_history_host("NA1"), Some("https://usw2-red.pp.sgp.pvp.net"));
        assert_eq!(sgp_match_history_host("KR"), Some("https://apne1-red.pp.sgp.pvp.net"));
        assert_eq!(sgp_match_history_host("OC1"), Some("https://apse1-red.pp.sgp.pvp.net"));
        assert_eq!(sgp_match_history_host("UNKNOWN"), None);
    }

    #[test]
    fn validates_external_regions() {
        assert!(is_valid_ugg_region("tr1"));
        assert!(is_valid_ugg_region("euw1"));
        assert!(!is_valid_ugg_region("TR1"));
        assert!(!is_valid_ugg_region("invalid"));

        assert!(is_valid_opgg_region("TR"));
        assert!(is_valid_opgg_region("EUNE"));
        assert!(!is_valid_opgg_region("tr"));
        assert!(!is_valid_opgg_region("XX"));

        assert_eq!(validate_riot_part("  Accelerate ", 64).ok().as_deref(), Some("Accelerate"));
        assert!(validate_riot_part("", 64).is_err());
        assert!(validate_riot_part("bad\nline", 64).is_err());

        assert!(is_valid_match_id("1759142023"));
        assert!(!is_valid_match_id(""));
        assert!(!is_valid_match_id("123abc"));
        assert!(is_valid_ugg_version("16_22"));
        assert!(is_valid_ugg_version("16.22.1"));
        assert!(!is_valid_ugg_version(""));
        assert!(!is_valid_ugg_version("16_22;drop"));

        assert!(is_valid_puuid("Jtj1ZsRTdIT1_nXRv1rPa2G4VOiUMvu8oYUEGpaHxsHQEkgC77iONVyhOoyUyUe1lw4fL9-CYNHHoA"));
        assert!(!is_valid_puuid("short"));
        assert!(!is_valid_puuid("bad/puuid/here"));

        assert!(is_valid_iso_timestamp("2026-11-16T04:00:52+09:00"));
        assert!(!is_valid_iso_timestamp(""));
        assert!(!is_valid_iso_timestamp("2026-11-16?foo=bar"));
    }
}

#[cfg(test)]
mod ugg_season_tests {
    use super::ugg_season;

    #[test]
    fn follows_the_year() {
        assert_eq!([2025, 2026, 2027, 0, 9999].map(ugg_season), [25, 26, 27, 26, 26]);
    }
}
