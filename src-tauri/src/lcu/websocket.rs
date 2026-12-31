//! LCU WebSocket (WAMP 1.0) event stream.
//!
//! We subscribe to `OnJsonApiEvent` and forward only events whose URI matches
//! a subscribed prefix, so the webview isn't flooded with client chatter.

use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter};
use tokio_tungstenite::{
    connect_async_tls_with_config,
    tungstenite::{client::IntoClientRequest, http::HeaderValue, Message},
    Connector,
};

use super::{client::LcuClient, manager::LcuManager};
use crate::error::{AppError, AppResult};

const SUBSCRIBE: &str = r#"[5,"OnJsonApiEvent"]"#;
const WAMP_EVENT: u64 = 8;
/// The client's server leaves a connection hanging when it has too many: given up after this and
/// tried again, or no event would come until the client closes.
const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LcuEvent {
    pub uri: String,
    pub event_type: String,
    #[serde(default)]
    pub data: Value,
}

fn ws_err(e: impl std::fmt::Display) -> AppError {
    AppError::WebSocket(e.to_string())
}

pub fn parse_event(text: &str) -> Option<LcuEvent> {
    let v: Value = serde_json::from_str(text).ok()?;
    let arr = v.as_array()?;
    if arr.first()?.as_u64()? != WAMP_EVENT {
        return None;
    }
    serde_json::from_value(arr.get(2)?.clone()).ok()
}

/// Runs until the socket closes or errors.
pub async fn run(client: &LcuClient, manager: &LcuManager, app: &AppHandle) -> AppResult<()> {
    let url = format!("wss://127.0.0.1:{}/", client.creds.port);
    let mut req = url.into_client_request().map_err(ws_err)?;
    let mut auth = HeaderValue::from_str(&client.creds.auth_header()).map_err(ws_err)?;
    auth.set_sensitive(true);
    req.headers_mut().insert("Authorization", auth);

    let tls = native_tls::TlsConnector::builder()
        .danger_accept_invalid_certs(true)
        .danger_accept_invalid_hostnames(true)
        .build()
        .map_err(ws_err)?;

    let open = async {
        let (mut stream, _) = connect_async_tls_with_config(req, None, false, Some(Connector::NativeTls(tls))).await?;
        stream.send(Message::Text(SUBSCRIBE.into())).await?;
        Ok::<_, tokio_tungstenite::tungstenite::Error>(stream)
    };
    let mut stream = tokio::time::timeout(CONNECT_TIMEOUT, open).await.map_err(|_| ws_err("the client didn't answer"))?.map_err(ws_err)?;
    manager.set_websocket(true, app);
    log::info!("LCU websocket connected");

    while let Some(msg) = stream.next().await {
        match msg.map_err(ws_err)? {
            Message::Text(text) => {
                if let Some(event) = parse_event(&text) {
                    if manager.is_subscribed(&event.uri) {
                        let _ = app.emit("lcu://event", event);
                    }
                }
            }
            Message::Close(_) => break,
            _ => {}
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_wamp_event() {
        let raw = r#"[8,"OnJsonApiEvent",{"data":"Lobby","eventType":"Update","uri":"/lol-gameflow/v1/gameflow-phase"}]"#;
        let e = parse_event(raw).unwrap();
        assert_eq!(e.uri, "/lol-gameflow/v1/gameflow-phase");
        assert_eq!(e.event_type, "Update");
        assert_eq!(e.data, Value::String("Lobby".into()));
    }

    #[test]
    fn ignores_other_messages() {
        assert!(parse_event(r#"[0,"session",1,"server"]"#).is_none());
        assert!(parse_event("not json").is_none());
    }
}
