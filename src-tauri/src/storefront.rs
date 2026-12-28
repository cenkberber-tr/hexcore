//! The Store's purchase history and refunds: what the client's own Store page asks of Riot's
//! storefront, with the signed-in account's token. The token never leaves Rust.

use std::sync::Arc;
use std::time::Duration;

use reqwest::Url;
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::lcu::manager::LcuManager;

type Manager<'a> = tauri::State<'a, Arc<LcuManager>>;

fn bad(text: impl Into<String>) -> AppError {
    AppError::InvalidRequest(text.into())
}

/// Only Riot's own store may be given the token.
fn store_url(raw: &str, path: &str) -> Option<Url> {
    let url = Url::parse(raw).ok()?;
    let riot = url.host_str().is_some_and(|h| h.ends_with(".pvp.net") || h.ends_with(".riotgames.com"));
    if url.scheme() != "https" || !riot {
        return None;
    }
    url.join(path).ok()
}

struct Store {
    base: String,
    token: String,
    locale: String,
    account: Value,
}

async fn store(manager: &LcuManager) -> AppResult<Store> {
    let lcu = manager.client().ok_or(AppError::NotConnected)?;
    let base = lcu.request("GET", "/lol-store/v1/getStoreUrl", None).await?.body;
    let token = lcu.request("GET", "/lol-rso-auth/v1/authorization/access-token", None).await?.body;
    let locale = lcu.request("GET", "/riotclient/region-locale", None).await?.body;
    let me = lcu.request("GET", "/lol-summoner/v1/current-summoner", None).await?.body;
    Ok(Store {
        base: base.as_str().ok_or_else(|| bad("the store has no address"))?.to_string(),
        token: token.get("token").and_then(Value::as_str).filter(|t| !t.is_empty()).ok_or_else(|| bad("missing store token"))?.to_string(),
        locale: locale.get("locale").and_then(Value::as_str).unwrap_or("en_US").to_string(),
        account: me.get("accountId").cloned().unwrap_or(Value::Null),
    })
}

/// The answer's body; a refusal gives the store's own words (its error codes).
async fn answer(request: reqwest::RequestBuilder) -> AppResult<Value> {
    let answer = request.header(reqwest::header::ACCEPT, "application/json").send().await?;
    let status = answer.status();
    let text = answer.text().await?;
    if !status.is_success() {
        let said: String = text.chars().take(300).collect();
        return Err(bad(format!("store {}: {said}", status.as_u16())));
    }
    if text.trim().is_empty() {
        return Ok(Value::Null);
    }
    serde_json::from_str(&text).map_err(|e| bad(format!("store: {e}")))
}

fn web() -> AppResult<reqwest::Client> {
    Ok(reqwest::Client::builder().timeout(Duration::from_secs(20)).build()?)
}

/// What the account bought, newest first, and how many refunds it has left.
#[tauri::command]
pub async fn store_history(manager: Manager<'_>) -> AppResult<Value> {
    let store = store(&manager).await?;
    let url = store_url(&store.base, "/storefront/v2/transactions").ok_or_else(|| bad("unexpected store address"))?;
    answer(web()?.get(url).query(&[("language", &store.locale)]).bearer_auth(&store.token)).await
}

/// Gives one purchase back. Called only from the refund question's own button.
#[tauri::command]
pub async fn store_refund(manager: Manager<'_>, transaction_id: Value, inventory_type: String) -> AppResult<Value> {
    if !(transaction_id.is_string() || transaction_id.is_number()) || inventory_type.is_empty() {
        return Err(bad("no purchase to refund"));
    }
    let store = store(&manager).await?;
    let url = store_url(&store.base, "/storefront/v3/refund").ok_or_else(|| bad("unexpected store address"))?;
    let body = json!({
        "accountId": store.account,
        "transactionId": transaction_id,
        "inventoryType": inventory_type,
        "language": store.locale,
    });
    answer(web()?.post(url).json(&body).bearer_auth(&store.token)).await
}

#[cfg(test)]
mod tests {
    use super::store_url;

    #[test]
    fn the_token_goes_to_riot_only() {
        assert_eq!(store_url("https://tr-red.lol.sgp.pvp.net", "/storefront/v3/refund").unwrap().as_str(), "https://tr-red.lol.sgp.pvp.net/storefront/v3/refund");
        assert!(store_url("http://tr-red.lol.sgp.pvp.net", "/x").is_none());
        assert!(store_url("https://pvp.net.example.com", "/x").is_none());
        assert!(store_url("https://evilpvp.net", "/x").is_none());
    }
}
