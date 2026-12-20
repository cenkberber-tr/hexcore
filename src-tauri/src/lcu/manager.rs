//! Connection manager: detects the client, keeps the HTTP client and the
//! WebSocket alive, and reconnects when the client restarts.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, RwLock};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tokio::sync::Notify;

use super::{
    client::LcuClient,
    lockfile::{self, Detection},
    websocket,
};

const DETECT_INTERVAL: Duration = Duration::from_secs(3);
const WS_RETRY_INTERVAL: Duration = Duration::from_secs(2);

/// URI prefixes forwarded to the frontend by default.
const DEFAULT_SUBSCRIPTIONS: &[&str] = &[
    "/lol-gameflow/v1/gameflow-phase",
    "/lol-gameflow/v1/session",
    "/lol-summoner/v1/current-summoner",
    "/lol-ranked/v1/current-ranked-stats",
    "/lol-chat/v1/me",
    "/lol-lobby/v2/lobby",
    "/lol-lobby/v2/received-invitations",
    "/lol-champ-select/v1/session",
    "/lol-matchmaking/v1/ready-check",
    "/lol-chat/v1/friends",
    "/lol-chat/v1/friend-counts",
    "/lol-chat/v2/friend-requests",
    "/lol-chat/v1/conversations",
    "/lol-login/v1/session",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ConnState {
    Disconnected,
    Connecting,
    Connected,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ConnectionStatus {
    pub state: ConnState,
    pub port: Option<u16>,
    pub pid: Option<u32>,
    pub websocket: bool,
    pub message: Option<String>,
}

impl ConnectionStatus {
    fn disconnected(message: &str) -> Self {
        Self { state: ConnState::Disconnected, port: None, pid: None, websocket: false, message: Some(message.into()) }
    }
}

pub struct LcuManager {
    status: RwLock<ConnectionStatus>,
    client: RwLock<Option<LcuClient>>,
    subscriptions: RwLock<Vec<String>>,
    wake: Notify,
    auto_detect: AtomicBool,
    force_detect: AtomicBool,
}

impl LcuManager {
    pub fn new() -> Self {
        Self {
            status: RwLock::new(ConnectionStatus::disconnected("Searching for the client…")),
            client: RwLock::new(None),
            subscriptions: RwLock::new(DEFAULT_SUBSCRIPTIONS.iter().map(|s| s.to_string()).collect()),
            wake: Notify::new(),
            auto_detect: AtomicBool::new(true),
            force_detect: AtomicBool::new(false),
        }
    }

    pub fn set_auto_detect(&self, enabled: bool) {
        self.auto_detect.store(enabled, Ordering::Relaxed);
        self.wake();
    }

    pub fn status(&self) -> ConnectionStatus {
        self.status.read().expect("status lock").clone()
    }

    pub fn client(&self) -> Option<LcuClient> {
        self.client.read().expect("client lock").clone()
    }

    pub fn wake(&self) {
        self.wake.notify_one();
    }

    pub fn reconnect(&self) {
        self.force_detect.store(true, Ordering::Relaxed);
        self.wake();
    }

    pub fn subscribe(&self, prefixes: Vec<String>) {
        let mut subs = self.subscriptions.write().expect("subs lock");
        for p in prefixes {
            if p.starts_with('/') && !subs.contains(&p) {
                subs.push(p);
            }
        }
    }

    pub fn is_subscribed(&self, uri: &str) -> bool {
        self.subscriptions.read().expect("subs lock").iter().any(|p| uri.starts_with(p.as_str()))
    }

    fn set_status(&self, next: ConnectionStatus, app: &AppHandle) {
        let changed = {
            let mut cur = self.status.write().expect("status lock");
            let changed = *cur != next;
            *cur = next.clone();
            changed
        };
        if changed {
            log::info!("LCU status: {:?} ({})", next.state, next.message.as_deref().unwrap_or(""));
            let _ = app.emit("lcu://status", next);
        }
    }

    pub fn set_websocket(&self, on: bool, app: &AppHandle) {
        let mut next = self.status();
        next.websocket = on;
        self.set_status(next, app);
    }

    async fn idle(&self, d: Duration) {
        tokio::select! {
            _ = tokio::time::sleep(d) => {}
            _ = self.wake.notified() => {}
        }
    }

    /// Main supervision loop; runs for the lifetime of the app.
    pub async fn run(self: Arc<Self>, app: AppHandle) {
        loop {
            if !self.auto_detect.load(Ordering::Relaxed) && !self.force_detect.swap(false, Ordering::Relaxed) {
                self.set_status(ConnectionStatus::disconnected("Automatic detection is off"), &app);
                // Sleep until a command changes the setting or asks to reconnect.
                self.wake.notified().await;
                continue;
            }

            let detected = tokio::task::spawn_blocking(lockfile::detect)
                .await
                .unwrap_or(Detection::NotRunning);
            let creds = match detected {
                Detection::Found(c) => c,
                Detection::NotRunning => {
                    self.set_status(ConnectionStatus::disconnected("The client is not running"), &app);
                    self.idle(DETECT_INTERVAL).await;
                    continue;
                }
                Detection::NoLockfile => {
                    self.set_status(
                        ConnectionStatus {
                            state: ConnState::Connecting,
                            port: None,
                            pid: None,
                            websocket: false,
                            message: Some("Client found, waiting for lockfile…".into()),
                        },
                        &app,
                    );
                    self.idle(DETECT_INTERVAL).await;
                    continue;
                }
                Detection::Invalid(e) => {
                    self.set_status(ConnectionStatus::disconnected(&e.to_string()), &app);
                    self.idle(DETECT_INTERVAL).await;
                    continue;
                }
            };

            let client = match LcuClient::new(creds.clone()) {
                Ok(c) => c,
                Err(e) => {
                    self.set_status(ConnectionStatus::disconnected(&e.to_string()), &app);
                    self.idle(DETECT_INTERVAL).await;
                    continue;
                }
            };

            if !client.healthy().await {
                self.set_status(
                    ConnectionStatus {
                        state: ConnState::Connecting,
                        port: Some(creds.port),
                        pid: Some(creds.pid),
                        websocket: false,
                        message: Some("Client is starting…".into()),
                    },
                    &app,
                );
                self.idle(Duration::from_secs(2)).await;
                continue;
            }

            *self.client.write().expect("client lock") = Some(client.clone());
            self.set_status(
                ConnectionStatus {
                    state: ConnState::Connected,
                    port: Some(creds.port),
                    pid: Some(creds.pid),
                    websocket: false,
                    message: None,
                },
                &app,
            );

            // Session: keep the event stream up while the REST API answers.
            loop {
                if let Err(e) = websocket::run(&client, &self, &app).await {
                    log::warn!("{e}");
                }
                self.set_websocket(false, &app);
                if !client.healthy().await {
                    break;
                }
                tokio::time::sleep(WS_RETRY_INTERVAL).await;
            }

            *self.client.write().expect("client lock") = None;
            self.set_status(ConnectionStatus::disconnected("Client closed"), &app);
            self.idle(DETECT_INTERVAL).await;
        }
    }
}
