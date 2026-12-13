//! Discord Rich Presence over Discord's local IPC pipe (\\.\pipe\discord-ipc-N).
//! No library: the protocol is a handshake and SET_ACTIVITY frames, each an
//! 8-byte header (opcode, length; little endian) followed by JSON.

use std::io::{Read, Write};
use std::sync::Mutex;

use serde_json::{json, Value};

use crate::error::{AppError, AppResult};

const OP_HANDSHAKE: u32 = 0;
const OP_FRAME: u32 = 1;
const OP_CLOSE: u32 = 2;

struct Conn {
    pipe: std::fs::File,
    client_id: String,
}

#[derive(Default)]
pub struct DiscordState(Mutex<Option<Conn>>);

fn err(msg: impl Into<String>) -> AppError {
    AppError::InvalidRequest(msg.into())
}

fn write_frame(pipe: &mut std::fs::File, op: u32, body: &Value) -> std::io::Result<()> {
    let data = serde_json::to_vec(body)?;
    let mut buf = Vec::with_capacity(8 + data.len());
    buf.extend_from_slice(&op.to_le_bytes());
    buf.extend_from_slice(&(data.len() as u32).to_le_bytes());
    buf.extend_from_slice(&data);
    pipe.write_all(&buf)?;
    pipe.flush()
}

fn read_frame(pipe: &mut std::fs::File) -> std::io::Result<(u32, Value)> {
    let mut head = [0u8; 8];
    pipe.read_exact(&mut head)?;
    let op = u32::from_le_bytes([head[0], head[1], head[2], head[3]]);
    let len = u32::from_le_bytes([head[4], head[5], head[6], head[7]]) as usize;
    if len > 1 << 20 {
        return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, "frame too large"));
    }
    let mut body = vec![0u8; len];
    pipe.read_exact(&mut body)?;
    Ok((op, serde_json::from_slice(&body).unwrap_or(Value::Null)))
}

fn connect(client_id: &str) -> AppResult<Conn> {
    for i in 0..10 {
        let path = format!(r"\\.\pipe\discord-ipc-{i}");
        let Ok(mut pipe) = std::fs::OpenOptions::new().read(true).write(true).open(&path) else {
            continue;
        };
        write_frame(&mut pipe, OP_HANDSHAKE, &json!({ "v": 1, "client_id": client_id })).map_err(|e| err(format!("DISCORD_IO:{e}")))?;
        let (op, body) = read_frame(&mut pipe).map_err(|e| err(format!("DISCORD_IO:{e}")))?;
        if op == OP_CLOSE || body.get("evt").and_then(Value::as_str) == Some("ERROR") {
            let msg = body.get("message").and_then(Value::as_str).unwrap_or("handshake refused").to_string();
            return Err(err(format!("DISCORD_REFUSED:{msg}")));
        }
        log::info!("discord rpc connected on {path}");
        return Ok(Conn { pipe, client_id: client_id.to_string() });
    }
    Err(err("DISCORD_NOT_RUNNING"))
}

fn send_activity(conn: &mut Conn, activity: &Value) -> std::io::Result<()> {
    let nonce = uuid::Uuid::new_v4().to_string();
    let payload = json!({
        "cmd": "SET_ACTIVITY",
        "args": { "pid": std::process::id(), "activity": activity },
        "nonce": nonce,
    });
    write_frame(&mut conn.pipe, OP_FRAME, &payload)?;
    // Discord answers every command; read it so the pipe never fills up.
    let (op, body) = read_frame(&mut conn.pipe)?;
    if op == OP_CLOSE {
        return Err(std::io::Error::new(std::io::ErrorKind::ConnectionAborted, "discord closed the connection"));
    }
    if body.get("evt").and_then(Value::as_str) == Some("ERROR") {
        log::warn!("discord rejected the activity: {body}");
    }
    Ok(())
}

fn set_activity_blocking(state: &DiscordState, client_id: String, activity: Option<Value>) -> AppResult<()> {
    let mut guard = state.0.lock().map_err(|_| err("discord state poisoned"))?;
    let Some(activity) = activity else {
        // Clearing: close the pipe, which removes the presence right away.
        if let Some(mut c) = guard.take() {
            let _ = write_frame(&mut c.pipe, OP_CLOSE, &json!({}));
        }
        return Ok(());
    };
    if client_id.trim().is_empty() || !client_id.chars().all(|c| c.is_ascii_digit()) {
        return Err(err("DISCORD_CLIENT_ID"));
    }
    if guard.as_ref().map(|c| c.client_id != client_id).unwrap_or(false) {
        *guard = None;
    }
    // One retry with a fresh connection when Discord was restarted meanwhile.
    for attempt in 0..2 {
        if guard.is_none() {
            *guard = Some(connect(&client_id)?);
        }
        match send_activity(guard.as_mut().unwrap(), &activity) {
            Ok(()) => return Ok(()),
            Err(e) => {
                *guard = None;
                if attempt == 1 {
                    return Err(err(format!("DISCORD_IO:{e}")));
                }
            }
        }
    }
    Ok(())
}

/// Show (or clear, with `activity: null`) the presence under the given Discord application.
#[tauri::command]
pub async fn discord_set_activity(app: tauri::AppHandle, client_id: String, activity: Option<Value>) -> AppResult<()> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<DiscordState>();
        set_activity_blocking(&state, client_id, activity)
    })
    .await
    .map_err(|e| err(e.to_string()))?
}

/// The display name of a Discord application (what Discord shows after
/// "Playing") and its icon URL (null when it has none: Discord then shows a "?"
/// as the game icon), from Discord's public RPC endpoint; same lookup as league-rpc.
#[tauri::command]
pub async fn discord_app_name(client_id: String) -> AppResult<Value> {
    if client_id.is_empty() || !client_id.chars().all(|c| c.is_ascii_digit()) {
        return Err(err("DISCORD_CLIENT_ID"));
    }
    let res = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(8))
        .build()?
        .get(format!("https://discord.com/api/v10/applications/{client_id}/rpc"))
        .send()
        .await?;
    if !res.status().is_success() {
        return Err(err("DISCORD_UNKNOWN_APP"));
    }
    let body: Value = res.json().await?;
    let name = body.get("name").and_then(Value::as_str).unwrap_or_default();
    let icon = body
        .get("icon")
        .and_then(Value::as_str)
        .filter(|h| !h.is_empty())
        .map(|h| format!("https://cdn.discordapp.com/app-icons/{client_id}/{h}.png?size=128"));
    Ok(json!({ "name": name, "icon": icon }))
}
