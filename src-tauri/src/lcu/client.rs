//! HTTP client for the LCU REST API.

use std::time::{Duration, Instant};

use reqwest::{header, Method};
use serde::Serialize;
use serde_json::Value;

use super::lockfile::Credentials;
use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LcuResponse {
    pub status: u16,
    pub body: Value,
    pub elapsed_ms: u64,
}

#[derive(Clone)]
pub struct LcuClient {
    http: reqwest::Client,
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
            .no_proxy()
            .build()?;
        Ok(Self { http, creds })
    }

    pub async fn request(&self, method: &str, path: &str, body: Option<Value>) -> AppResult<LcuResponse> {
        let method = parse_method(method)?;
        validate_path(path)?;

        let url = format!("{}{}", self.creds.base_url(), path);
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

    pub async fn healthy(&self) -> bool {
        matches!(self.request("GET", "/riotclient/region-locale", None).await, Ok(r) if r.status == 200)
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
}
