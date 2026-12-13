//! The personal Mythic Shop of the account the Riot Client is signed in to,
//! read without starting League. Same steps the League client takes when it
//! signs in, tested on TR on 2026-11-26:
//!
//!  1. POST /rso-auth/v2/authorizations { clientId: "lol", … } on the Riot
//!     Client's local API: an access token for League (works when League has
//!     never been started for this sign-in).
//!  2. POST https://entitlements.auth.riotgames.com/api/token/v1 and
//!     GET https://auth.riotgames.com/userinfo (Accept: application/jwt).
//!  3. POST {player_platform_edge}/login-queue/v2/login/products/lol/regions/{platform}
//!     → a LOGIN token.
//!  4. POST {player_platform_edge}/session-external/v1/session/create → League
//!     session token. Creating it signs out any League client already signed in
//!     to this account ("logged in elsewhere"), so callers only use this for
//!     accounts nobody is playing on.
//!  5. GET {league_edge}/shoppe/v1/products/{LoL product}/stores → the same
//!     { data: [stores…] } the League client's /lol-shoppefront/v1/stores serves.
//!
//! With the same session token, the rest of an account snapshot comes from the
//! endpoints the League client itself calls (taken from its logs and checked
//! against the client's own lists on TR, 2026-11-29: same 188 champions, same
//! 91 skins, same wallet and ranked queues):
//!
//!  - {league_edge}/summoner-ledge/v1/regions/{platform}/summoners/puuid/{puuid}
//!    → level, profileIconId, accountId
//!  - {league_edge}/leagues-ledge/v2/rankedStats/puuid/{puuid} → { queues: [...] }
//!    (rank is called "rank" here, "division" in the client)
//!  - {league_edge}/lolinventoryservice-ledge/v1/inventories/simple?puuid&location
//!    &accountId&inventoryTypes=CHAMPION&inventoryTypes=CHAMPION_SKIN
//!    → { data: { items: { CHAMPION: [ids], CHAMPION_SKIN: [ids] } } }
//!  - {league_edge}/lolinventoryservice-ledge/v1/walletsbalances?…&currencyTypes=…
//!    → { data: { balances: { RP, lol_blue_essence, lol_mythic_essence } } }
//!  - {league_edge}/loot/v2/player/{puuid}/loot → [{ lootName, refId, count,
//!    lootItemType, lootCategory }] (the loot list without names or pictures;
//!    with count > 0 it matched the client's /lol-loot/v1/player-loot item for item)
//!  - {league_edge}/loot/v2/player/{puuid}/loot/definitions → every loot item's
//!    displayCategories. The client builds its crafting page from these and
//!    lists only CHEST, CHAMPION, SKIN, ETERNALS, EMOTE, WARDSKIN and
//!    SUMMONERICON (/lol-loot/v1/player-display-categories). Items it has no
//!    definition for (old mastery tokens, MATERIAL_240) never show there, so
//!    they're dropped here too (checked 2026-11-29). About 3 MB, so it's read
//!    once per region and kept for an hour.
//!
//! Those five are optional: a failure leaves that part out (the caller keeps
//! what was saved before), and the shop alone still counts as a success.
//!
//! Both edge URLs come from the Riot Client's config for the signed-in account
//! (lol.client_settings.league_edge / player_platform_edge), so every region
//! uses its own servers. Tokens stay in this function and are never logged.

use std::collections::HashMap;
use std::sync::{Arc, LazyLock, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};

/// League of Legends' product id in Riot's platform (the same in every region;
/// see keystone.rewards.capProductIdToPlayerPlatformProductId).
const LOL_PRODUCT: &str = "d1c2664a-5938-4c41-8d1b-61fd51052c22";

fn err(code: &str) -> AppError {
    AppError::InvalidRequest(code.to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HeadlessShop {
    pub puuid: String,
    pub game_name: String,
    pub tag_line: String,
    pub platform_id: String,
    /// GET …/shoppe/…/stores as served ({ data: [...] }).
    pub stores: Value,
    /// summoner-ledge summoner (level, profileIconId…), when it answered.
    pub summoner: Option<Value>,
    /// leagues-ledge rankedStats ({ queues: [...] }).
    pub ranked: Option<Value>,
    /// Owned champion and skin ids ({ CHAMPION: [...], CHAMPION_SKIN: [...] }).
    pub inventory: Option<Value>,
    /// Wallet balances ({ RP, lol_blue_essence, lol_mythic_essence }).
    pub wallet: Option<Value>,
    /// Hextech loot ([{ lootName, count, lootItemType, … }]).
    pub loot: Option<Value>,
}

/// The crafting page's categories, as the client lists them.
const LOOT_CATEGORIES: [&str; 7] = ["CHEST", "CHAMPION", "SKIN", "ETERNALS", "EMOTE", "WARDSKIN", "SUMMONERICON"];

/// lootName → displayCategories per platform, with when it was read.
type LootCategories = HashMap<String, String>;
static LOOT_DEFS: LazyLock<Mutex<HashMap<String, (Instant, Arc<LootCategories>)>>> = LazyLock::new(Default::default);

async fn loot_categories(web: &reqwest::Client, league_edge: &str, platform: &str, puuid: &str, session: &str) -> Option<Arc<LootCategories>> {
    if let Some((at, defs)) = LOOT_DEFS.lock().ok()?.get(platform) {
        if at.elapsed() < Duration::from_secs(3600) {
            return Some(defs.clone());
        }
    }
    let url = format!("{league_edge}/loot/v2/player/{puuid}/loot/definitions?lastLootItemUpdate=0&lastRecipeUpdate=0&lastQueryUpdate=0");
    let v = soft_get(web, &url, session).await?;
    let items = v.pointer("/lootItemList/lootItems")?.as_array()?;
    let defs: LootCategories = items
        .iter()
        .filter_map(|d| Some((d.get("lootName")?.as_str()?.to_string(), d.get("displayCategories").and_then(Value::as_str).unwrap_or_default().to_string())))
        .collect();
    if defs.is_empty() {
        return None;
    }
    let defs = Arc::new(defs);
    LOOT_DEFS.lock().ok()?.insert(platform.to_string(), (Instant::now(), defs.clone()));
    Some(defs)
}

/// Only what the client's crafting page shows: currencies and keys (the line on
/// top) and items whose definition is in one of its categories.
fn crafting_page_only(loot: Value, defs: &LootCategories) -> Value {
    let Value::Array(items) = loot else { return loot };
    Value::Array(
        items
            .into_iter()
            .filter(|x| {
                let name = x.get("lootName").and_then(Value::as_str).unwrap_or_default();
                x.get("lootItemType").and_then(Value::as_str) == Some("CURRENCY")
                    || name == "MATERIAL_key"
                    || defs.get(name).is_some_and(|c| LOOT_CATEGORIES.contains(&c.as_str()))
            })
            .collect(),
    )
}

/// GET a JSON value on the game servers with the League session; None on any failure.
async fn soft_get(web: &reqwest::Client, url: &str, session: &str) -> Option<Value> {
    let res = web.get(url).bearer_auth(session).send().await.ok()?.error_for_status().ok()?;
    res.json().await.ok()
}

/// An https URL on Riot's game servers, from the Riot Client's config.
fn edge_url(v: &Value, key: &str) -> AppResult<String> {
    let url = v.get(key).and_then(Value::as_str).unwrap_or_default().trim_end_matches('/').to_string();
    let parsed = reqwest::Url::parse(&url).map_err(|_| err("SHOP_REGION_UNKNOWN"))?;
    let host_ok = parsed.host_str().is_some_and(|h| h.ends_with(".pvp.net") && h.len() > ".pvp.net".len());
    let clean = parsed.scheme() == "https"
        && parsed.username().is_empty()
        && parsed.password().is_none()
        && matches!(parsed.path(), "" | "/")
        && parsed.query().is_none()
        && parsed.fragment().is_none();
    if !host_ok || !clean {
        return Err(err("SHOP_REGION_UNKNOWN"));
    }
    Ok(url)
}

#[tauri::command]
pub async fn mythic_shop_headless() -> AppResult<HeadlessShop> {
    let (port, password) = crate::riotclient::lockfile()?;
    let local = reqwest::Client::builder()
        .danger_accept_invalid_certs(true) // the Riot Client's self-signed certificate, 127.0.0.1 only
        .no_proxy()
        .timeout(std::time::Duration::from_secs(10))
        .build()?;
    let rc = |path: &str| format!("https://127.0.0.1:{port}{path}");

    // Who is signed in, and on which platform.
    let auth: Value = local.get(rc("/rso-auth/v1/authorization")).basic_auth("riot", Some(&password)).send().await?.json().await?;
    let puuid = auth.get("subject").and_then(Value::as_str).filter(|s| !s.is_empty()).ok_or_else(|| err("NOT_SIGNED_IN"))?.to_string();
    let platform = auth.get("currentPlatformId").and_then(Value::as_str).filter(|s| !s.is_empty()).ok_or_else(|| err("NOT_SIGNED_IN"))?.to_string();
    let alias: Value = local.get(rc("/player-account/aliases/v1/active")).basic_auth("riot", Some(&password)).send().await?.json().await.unwrap_or(Value::Null);

    // 1. League's access token.
    let authz: Value = local
        .post(rc("/rso-auth/v2/authorizations"))
        .basic_auth("riot", Some(&password))
        .json(&json!({
            "clientId": "lol",
            "trustLevels": ["always_trusted"],
            "scope": ["openid", "offline_access", "lol", "ban", "account", "lol_region", "summoner"],
            "claims": [],
        }))
        .send()
        .await?
        .json()
        .await?;
    if authz.get("type").and_then(Value::as_str) != Some("authorized") {
        return Err(err("SHOP_AUTH_FAILED"));
    }
    let access = authz.pointer("/authorization/accessToken/token").and_then(Value::as_str).ok_or_else(|| err("SHOP_AUTH_FAILED"))?.to_string();

    // Region servers for this account.
    let edge_cfg: Value = local.get(rc("/client-config/v2/namespace/lol.client_settings.league_edge")).basic_auth("riot", Some(&password)).send().await?.json().await?;
    let pp_cfg: Value = local.get(rc("/client-config/v2/namespace/lol.client_settings.player_platform_edge")).basic_auth("riot", Some(&password)).send().await?.json().await?;
    let league_edge = edge_url(&edge_cfg, "lol.client_settings.league_edge.url")?;
    let platform_edge = edge_url(&pp_cfg, "lol.client_settings.player_platform_edge.url")?;

    let web = reqwest::Client::builder().timeout(std::time::Duration::from_secs(20)).build()?;

    // 2. Entitlements and the signed userinfo.
    let ent: Value = web
        .post("https://entitlements.auth.riotgames.com/api/token/v1")
        .bearer_auth(&access)
        .json(&json!({}))
        .send()
        .await?
        .error_for_status()
        .map_err(|_| err("SHOP_AUTH_FAILED"))?
        .json()
        .await?;
    let entitlements = ent.get("entitlements_token").and_then(Value::as_str).ok_or_else(|| err("SHOP_AUTH_FAILED"))?.to_string();
    let userinfo = web
        .get("https://auth.riotgames.com/userinfo")
        .bearer_auth(&access)
        .header("Accept", "application/jwt")
        .send()
        .await?
        .error_for_status()
        .map_err(|_| err("SHOP_AUTH_FAILED"))?
        .text()
        .await?;

    // 3. Login queue.
    let queue: Value = web
        .post(format!("{platform_edge}/login-queue/v2/login/products/lol/regions/{platform}"))
        .bearer_auth(&access)
        .json(&json!({ "clientName": "lcu", "entitlements": entitlements, "userinfo": userinfo }))
        .send()
        .await?
        .error_for_status()
        .map_err(|_| err("SHOP_LOGIN_QUEUE"))?
        .json()
        .await?;
    if queue.get("type").and_then(Value::as_str) != Some("LOGIN") {
        // "QUEUE" when the servers are busy: the League client would wait here.
        return Err(err("SHOP_LOGIN_QUEUE"));
    }
    let queue_token = queue.get("token").and_then(Value::as_str).ok_or_else(|| err("SHOP_LOGIN_QUEUE"))?.to_string();

    // 4. League session.
    let session: Value = web
        .post(format!("{platform_edge}/session-external/v1/session/create"))
        .bearer_auth(&queue_token)
        .json(&json!({ "claims": { "cname": "lcu" }, "product": "lol", "puuid": puuid, "region": platform }))
        .send()
        .await?
        .error_for_status()
        .map_err(|_| err("SHOP_SESSION_FAILED"))?
        .json()
        .await?;
    let session = session.as_str().ok_or_else(|| err("SHOP_SESSION_FAILED"))?.to_string();

    // 5. The shop.
    let stores: Value = web
        .get(format!("{league_edge}/shoppe/v1/products/{LOL_PRODUCT}/stores"))
        .bearer_auth(&session)
        .send()
        .await?
        .error_for_status()
        .map_err(|_| err("SHOP_READ_FAILED"))?
        .json()
        .await?;
    if !stores.get("data").is_some_and(Value::is_array) {
        return Err(err("SHOP_READ_FAILED"));
    }

    // 6. The rest of the snapshot, each part optional.
    let summoner = soft_get(&web, &format!("{league_edge}/summoner-ledge/v1/regions/{platform}/summoners/puuid/{puuid}"), &session).await;
    let ranked = soft_get(&web, &format!("{league_edge}/leagues-ledge/v2/rankedStats/puuid/{puuid}"), &session)
        .await
        .filter(|v| v.get("queues").is_some_and(Value::is_array));
    let loot = match soft_get(&web, &format!("{league_edge}/loot/v2/player/{puuid}/loot"), &session).await.filter(Value::is_array) {
        // Without the definitions the list is kept whole (the app still drops mastery tokens).
        Some(loot) => match loot_categories(&web, &league_edge, &platform, &puuid, &session).await {
            Some(defs) => Some(crafting_page_only(loot, &defs)),
            None => Some(loot),
        },
        None => None,
    };
    let account_id = summoner.as_ref().and_then(|s| s.get("accountId")).and_then(Value::as_u64);
    let (inventory, wallet) = match account_id {
        Some(account_id) => {
            // "lolriot.aws-euc1-prod.tr1" in the League client's own requests: the
            // platform edge's region and the platform.
            let edge_region = platform_edge.trim_start_matches("https://").split('.').next().unwrap_or_default().trim_end_matches("-red");
            let location = format!("lolriot.aws-{edge_region}-prod.{}", platform.to_lowercase());
            let q = format!("puuid={puuid}&location={location}&accountId={account_id}");
            let inventory = soft_get(&web, &format!("{league_edge}/lolinventoryservice-ledge/v1/inventories/simple?{q}&inventoryTypes=CHAMPION&inventoryTypes=CHAMPION_SKIN"), &session)
                .await
                .and_then(|v| v.pointer("/data/items").cloned())
                .filter(Value::is_object);
            let wallet = soft_get(&web, &format!("{league_edge}/lolinventoryservice-ledge/v1/walletsbalances?{q}&currencyTypes=RP&currencyTypes=lol_blue_essence&currencyTypes=lol_mythic_essence"), &session)
                .await
                .and_then(|v| v.pointer("/data/balances").cloned())
                .filter(Value::is_object);
            (inventory, wallet)
        }
        None => (None, None),
    };
    log::info!(
        "read the account without League ({platform}): shop, summoner {}, ranked {}, inventory {}, wallet {}, loot {}",
        summoner.is_some(),
        ranked.is_some(),
        inventory.is_some(),
        wallet.is_some(),
        loot.is_some()
    );

    let text = |k: &str| alias.get(k).and_then(Value::as_str).unwrap_or_default().to_string();
    Ok(HeadlessShop { puuid, game_name: text("game_name"), tag_line: text("tag_line"), platform_id: platform, stores, summoner, ranked, inventory, wallet, loot })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_only_what_the_crafting_page_shows() {
        // Definitions as the server sent them on 2026-11-29: tokens and MATERIAL_240 have none.
        let defs: LootCategories = [("CHAMPION_122", "CHAMPION"), ("CHEST_generic", "CHEST"), ("MATERIAL_clashtickets", ""), ("MATERIAL_key", "")]
            .into_iter()
            .map(|(a, b)| (a.to_string(), b.to_string()))
            .collect();
        let loot = json!([
            { "lootName": "CHAMPION_122", "lootItemType": "CHAMPION", "count": 1 },
            { "lootName": "CHEST_generic", "lootItemType": "CHEST", "count": 3 },
            { "lootName": "CHAMPION_TOKEN_6", "lootItemType": "CHAMPION_TOKEN", "refId": "157", "count": 2 },
            { "lootName": "MATERIAL_240", "lootItemType": "MATERIAL", "count": 35 },
            { "lootName": "MATERIAL_clashtickets", "lootItemType": "MATERIAL", "count": 2 },
            { "lootName": "MATERIAL_key", "lootItemType": "MATERIAL", "count": 3 },
            { "lootName": "CURRENCY_champion", "lootItemType": "CURRENCY", "count": 486 }
        ]);
        let kept: Vec<_> = crafting_page_only(loot, &defs).as_array().unwrap().iter().map(|x| x["lootName"].as_str().unwrap().to_string()).collect();
        assert_eq!(kept, ["CHAMPION_122", "CHEST_generic", "MATERIAL_key", "CURRENCY_champion"]);
    }
}
