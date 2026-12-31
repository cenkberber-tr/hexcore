//! HTTP client for the LCU REST API.

use std::sync::Arc;
use std::time::{Duration, Instant};

use reqwest::{header, Method};
use serde::Serialize;
use serde_json::Value;
use tokio::sync::Semaphore;

use super::lockfile::Credentials;
use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LcuResponse {
    pub status: u16,
    pub body: Value,
    pub elapsed_ms: u64,
}

/// Connections Hexcore has open to the client at most, and so requests on their way at once; the
/// rest wait their turn. The client's server takes about 60 connections in all and leaves every
/// further one hanging, its own window's included. The pages ask for dozens of things at once after
/// a sign-in: without a limit Hexcore alone held up to 58, for as long as it kept them open.
const MAX_CONNECTIONS: usize = 12;

#[derive(Clone)]
pub struct LcuClient {
    http: reqwest::Client,
    base: String,
    /// One permit per request on its way; shared by the clones.
    turns: Arc<Semaphore>,
    /// The same for pictures, which take a turn too: some turns are always left for the rest.
    pictures: Arc<Semaphore>,
    /// How Riot's match history is asked (commands.rs), shared by the clones.
    pub history: Arc<tokio::sync::Mutex<Option<Arc<crate::commands::HistoryDoor>>>>,
    pub creds: Credentials,
}

impl LcuClient {
    pub fn new(creds: Credentials) -> AppResult<Self> {
        let mut headers = header::HeaderMap::new();
        let mut auth = header::HeaderValue::from_str(&creds.auth_header())
            .map_err(|e| AppError::Lockfile(e.to_string()))?;
        auth.set_sensitive(true);
        headers.insert(header::AUTHORIZATION, auth);
        headers.insert(header::ACCEPT, header::HeaderValue::from_static("application/json"));

        // The LCU serves a self-signed Riot certificate on 127.0.0.1 only.
        let http = reqwest::Client::builder()
            .danger_accept_invalid_certs(true)
            .default_headers(headers)
            .timeout(Duration::from_secs(10))
            .connect_timeout(Duration::from_secs(3))
            .pool_max_idle_per_host(MAX_CONNECTIONS)
            .pool_idle_timeout(Duration::from_secs(30))
            .no_proxy()
            .build()?;
        Ok(Self { http, base: creds.base_url(), turns: Arc::new(Semaphore::new(MAX_CONNECTIONS)), pictures: Arc::new(Semaphore::new(MAX_CONNECTIONS / 2)), history: Arc::default(), creds })
    }

    pub async fn request(&self, method: &str, path: &str, body: Option<Value>) -> AppResult<LcuResponse> {
        // Held until the answer is read. Never closed, so waiting for one can't fail.
        let _turn = self.turns.acquire().await.ok();
        self.send(method, path, body).await
    }

    /// A picture from the client's own files; `None` when it has none there.
    pub async fn picture(&self, path: &str) -> AppResult<Option<Vec<u8>>> {
        validate_path(path)?;
        // Asked for "image/*", the client refuses (406).
        let _picture = self.pictures.acquire().await.ok();
        let _turn = self.turns.acquire().await.ok();
        let res = self.http.get(format!("{}{}", self.base, path)).header(header::ACCEPT, "*/*").send().await?;
        let is_picture = res.headers().get(header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).is_some_and(|v| v.starts_with("image/"));
        if !res.status().is_success() || !is_picture {
            return Ok(None);
        }
        Ok(Some(res.bytes().await?.to_vec()))
    }

    async fn send(&self, method: &str, path: &str, body: Option<Value>) -> AppResult<LcuResponse> {
        let method = parse_method(method)?;
        validate_path(path)?;

        let url = format!("{}{}", self.base, path);
        let started = Instant::now();
        let mut req = self.http.request(method.clone(), url);
        if let Some(b) = body.filter(|b| !b.is_null()) {
            req = req.json(&b);
        }
        let res = req.send().await?;
        let status = res.status().as_u16();
        let text = res.text().await?;
        let elapsed_ms = started.elapsed().as_millis() as u64;

        // Log method, path, status and timing only: never headers, bodies or the
        // query string (it can carry other players' Riot IDs).
        let logged_path = path.split('?').next().unwrap_or(path);
        log::debug!("LCU {method} {logged_path} -> {status} ({elapsed_ms}ms)");

        let body = if text.is_empty() {
            Value::Null
        } else {
            serde_json::from_str(&text).unwrap_or(Value::String(text))
        };
        Ok(LcuResponse { status, body, elapsed_ms })
    }

    /// Doesn't wait its turn: slow requests must not make the client look closed.
    pub async fn healthy(&self) -> bool {
        matches!(self.send("GET", "/riotclient/region-locale", None).await, Ok(r) if r.status == 200)
    }
}

fn parse_method(m: &str) -> AppResult<Method> {
    match m.to_ascii_uppercase().as_str() {
        "GET" => Ok(Method::GET),
        "POST" => Ok(Method::POST),
        "PUT" => Ok(Method::PUT),
        "PATCH" => Ok(Method::PATCH),
        "DELETE" => Ok(Method::DELETE),
        other => Err(AppError::InvalidRequest(format!("unsupported method {other}"))),
    }
}

/// Only relative LCU paths are allowed so the frontend can never redirect the
/// authenticated client to another host.
fn validate_path(path: &str) -> AppResult<()> {
    let ok = path.starts_with('/')
        && !path.starts_with("//")
        && !path.contains('\\')
        && !path.chars().any(|c| c.is_control() || c == ' ' || c == '@');
    if ok {
        Ok(())
    } else {
        Err(AppError::InvalidRequest("path must be a relative LCU path such as /lol-summoner/v1/current-summoner".into()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn path_validation() {
        assert!(validate_path("/lol-summoner/v1/current-summoner").is_ok());
        assert!(validate_path("/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0").is_ok());
        assert!(validate_path("//evil.com/x").is_err());
        assert!(validate_path("https://evil.com").is_err());
        assert!(validate_path("@evil.com/").is_err());
        assert!(validate_path("/a b").is_err());
        assert!(validate_path("/x@evil.com").is_err());
    }

    #[test]
    fn method_parsing() {
        assert!(parse_method("get").is_ok());
        assert!(parse_method("TRACE").is_err());
    }

    /// Fifty requests at once, as after a sign-in: all are answered, over a few connections.
    #[tokio::test]
    async fn a_burst_stays_within_the_limit() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use tokio::io::{AsyncReadExt, AsyncWriteExt};

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let opened = Arc::new(AtomicUsize::new(0));
        let count = opened.clone();
        tokio::spawn(async move {
            while let Ok((mut stream, _)) = listener.accept().await {
                count.fetch_add(1, Ordering::SeqCst);
                tokio::spawn(async move {
                    let mut buf = [0u8; 4096];
                    while matches!(stream.read(&mut buf).await, Ok(n) if n > 0) {
                        tokio::time::sleep(Duration::from_millis(20)).await;
                        let _ = stream.write_all(b"HTTP/1.1 200 OK\r\ncontent-length: 2\r\n\r\n{}").await;
                    }
                });
            }
        });

        let mut client = LcuClient::new(super::super::lockfile::parse("LeagueClient:1:2:x:https").unwrap()).unwrap();
        client.base = base;
        let answers = futures_util::future::join_all((0..50).map(|_| client.request("GET", "/x", None))).await;
        assert!(answers.iter().all(|a| matches!(a, Ok(r) if r.status == 200)));
        assert!(opened.load(Ordering::SeqCst) <= MAX_CONNECTIONS, "{} connections", opened.load(Ordering::SeqCst));
    }
}
