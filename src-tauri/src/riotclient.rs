//! Read-only Riot ID facts from the Riot Client's local API (its own lockfile
//! under %LOCALAPPDATA%\Riot Games\Riot Client\Config). Tested on 2026-11-23:
//!  - GET  /player-account/aliases/v1/active      → { game_name, tag_line, created_datetime }
//!  - POST /player-account/aliases/v1/eligibility → { eligibleAfter, isSuccess, errorCode, … }
//!    (body {} — it only checks, it never changes the Riot ID)
//!  - GET  /chat/v5/participants             → champion-select chat members (opt-in reveal)
//! Only these calls are made; the lockfile password never leaves Rust.

use serde::Serialize;
use serde_json::Value;

use crate::error::{AppError, AppResult};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AliasInfo {
    /// When the current Riot ID was set (ms since epoch).
    pub created_at: Option<u64>,
    /// Earliest time a new change is allowed (ms since epoch).
    pub eligible_after: Option<u64>,
    pub error_code: Option<String>,
    pub error_message: Option<String>,
}

pub(crate) fn lockfile() -> AppResult<(u16, String)> {
    let base = std::env::var_os("LOCALAPPDATA").ok_or_else(|| AppError::InvalidRequest("LOCALAPPDATA is not set".into()))?;
    let path = std::path::PathBuf::from(base).join("Riot Games").join("Riot Client").join("Config").join("lockfile");
    let raw = std::fs::read_to_string(path).map_err(|_| AppError::NotConnected)?;
    let parts: Vec<&str> = raw.trim().split(':').collect();
    if parts.len() < 4 {
        return Err(AppError::Lockfile("unexpected Riot Client lockfile".into()));
    }
    let port = parts[2].parse().map_err(|_| AppError::Lockfile("bad port".into()))?;
    Ok((port, parts[3].to_string()))
}

fn local_client(timeout_secs: u64) -> AppResult<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .danger_accept_invalid_certs(true) // local self-signed certificate, 127.0.0.1 only
        .no_proxy()
        .timeout(std::time::Duration::from_secs(timeout_secs))
        .build()?)
}

#[tauri::command]
pub async fn riot_alias_info() -> AppResult<AliasInfo> {
    let (port, password) = lockfile()?;
    let client = local_client(8)?;
    let base = format!("https://127.0.0.1:{port}/player-account/aliases/v1");
    let active: Value = client.get(format!("{base}/active")).basic_auth("riot", Some(&password)).send().await?.json().await.unwrap_or(Value::Null);
    let elig: Value = client
        .post(format!("{base}/eligibility"))
        .basic_auth("riot", Some(&password))
        .json(&serde_json::json!({}))
        .send()
        .await?
        .json()
        .await
        .unwrap_or(Value::Null);
    let text = |v: &Value, k: &str| v.get(k).and_then(Value::as_str).filter(|s| !s.is_empty() && *s != "no_error").map(str::to_string);
    Ok(AliasInfo {
        created_at: active.get("created_datetime").and_then(Value::as_u64),
        eligible_after: elig.get("eligibleAfter").and_then(Value::as_u64),
        error_code: text(&elig, "errorCode"),
        error_message: text(&elig, "errorMessage"),
    })
}


/// Sign-in name of the account the Riot Client is signed in to
/// (GET /riot-client-auth/v1/userinfo → preferred_username), used to match
/// hand-added accounts to the signed-in one.
#[tauri::command]
pub async fn riot_signed_in_username() -> AppResult<Option<String>> {
    let (port, password) = lockfile()?;
    let client = local_client(5)?;
    let v: Value = client
        .get(format!("https://127.0.0.1:{port}/riot-client-auth/v1/userinfo"))
        .basic_auth("riot", Some(&password))
        .send()
        .await?
        .json()
        .await
        .unwrap_or(Value::Null);
    Ok(v.get("preferred_username").and_then(Value::as_str).map(str::to_string))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AliasHit {
    pub game_name: String,
    pub tag_line: String,
    pub puuid: String,
}

/// Riot IDs with exactly this game name, for Player Lookup suggestions
/// (GET /player-account/aliases/v1/lookup?gameName=…&tagLine=…, Riot Client
/// local API). Tested 2026-11-26:
///  - the name is matched exactly, ignoring case and accents ("Ahmet" finds "Ahmęt"); no prefix search;
///  - `tagLine` is an exact match too (no prefix), and narrows the list to that one tag;
///  - without a tag the list is sorted by tag and cut at 500, so for common names
///    numeric tags fill it and lettered ones ("TR1") never show up. Callers ask
///    again with the server's default tag for that.
#[tauri::command]
pub async fn riot_alias_lookup(game_name: String, tag_line: Option<String>) -> AppResult<Vec<AliasHit>> {
    let name: String = game_name.trim().chars().take(16).collect();
    if name.chars().count() < 2 {
        return Ok(Vec::new());
    }
    let tag: String = tag_line.unwrap_or_default().trim().chars().take(5).collect();
    let mut query = vec![("gameName", name.as_str())];
    if !tag.is_empty() {
        query.push(("tagLine", tag.as_str()));
    }
    let (port, password) = lockfile()?;
    let client = local_client(6)?;
    let list: Value = client
        .get(format!("https://127.0.0.1:{port}/player-account/aliases/v1/lookup"))
        .query(&query)
        .basic_auth("riot", Some(&password))
        .send()
        .await?
        .json()
        .await
        .unwrap_or(Value::Null);
    Ok(list
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|e| {
            let a = e.get("alias")?;
            Some(AliasHit {
                game_name: a.get("game_name")?.as_str()?.trim().to_string(),
                tag_line: a.get("tag_line")?.as_str()?.trim().to_string(),
                puuid: e.get("puuid").and_then(Value::as_str).unwrap_or_default().to_string(),
            })
        })
        .filter(|h| !h.tag_line.is_empty())
        .collect())
}

/// One player in the champion-select chat room.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatParticipant {
    pub game_name: String,
    pub tag_line: String,
    pub puuid: String,
}

/// The players in your team's champion-select chat, with their Riot IDs, even
/// in queues where the League client hides them (GET /chat/v5/participants on
/// the Riot Client; rooms whose cid contains "champ-select"). Same approach as
/// KBotExt. Tested 2026-11-26: the endpoint answers outside champion select too,
/// listing other rooms, which are filtered out here.
#[tauri::command]
pub async fn riot_champ_select_participants() -> AppResult<Vec<ChatParticipant>> {
    let (port, password) = lockfile()?;
    let client = local_client(5)?;
    let body: Value = client
        .get(format!("https://127.0.0.1:{port}/chat/v5/participants"))
        .basic_auth("riot", Some(&password))
        .send()
        .await?
        .json()
        .await?;
    let text = |v: &Value, k: &str| v.get(k).and_then(Value::as_str).unwrap_or_default().to_string();
    let mut out: Vec<ChatParticipant> = Vec::new();
    for p in body.get("participants").and_then(Value::as_array).into_iter().flatten() {
        if !text(p, "cid").contains("champ-select") {
            continue;
        }
        let item = ChatParticipant { game_name: text(p, "game_name"), tag_line: text(p, "game_tag"), puuid: text(p, "puuid") };
        if item.game_name.is_empty() || out.iter().any(|o| o.puuid == item.puuid) {
            continue;
        }
        out.push(item);
    }
    Ok(out)
}
