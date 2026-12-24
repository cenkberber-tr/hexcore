//! Premium codes. A code is a small note (who it is for, until when) with an Ed25519 signature, so
//! it is checked here without any server. Only the public half of the key is in Hexcore; the private
//! one is on the maintainer's computer (scripts/premium-key.mjs), and finding it there is what
//! turns the admin tools on.
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use base64::Engine;
use ed25519_dalek::{Signature, Signer, SigningKey, VerifyingKey};
use serde::Serialize;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::error::{AppError, AppResult};

const PUBLIC: &str = include_str!("../premium.pub");
const PREFIX: &str = "HEX-";
/// The first byte of the note: how the rest is laid out.
const LAYOUT: u8 = 1;
/// Layout, 4 bytes of id, 4 bytes of the last day (0: none), then the name.
const HEAD: usize = 9;
const NAME_MAX: usize = 60;
const SIGNATURE: usize = 64;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct License {
    pub id: String,
    pub name: String,
    /// The last day it counts, as days since 1970; none: for good.
    pub last_day: Option<u32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub license: Option<License>,
    pub admin: bool,
}

fn err(code: &str) -> AppError {
    AppError::InvalidRequest(code.into())
}

fn today() -> u32 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| (d.as_secs() / 86_400) as u32).unwrap_or(0)
}

fn public() -> Option<VerifyingKey> {
    let raw: [u8; 32] = STANDARD.decode(PUBLIC.trim()).ok()?.try_into().ok()?;
    VerifyingKey::from_bytes(&raw).ok()
}

/// The private half, only where it is and belongs to the public one built in.
fn private() -> Option<SigningKey> {
    let home = std::env::var_os("USERPROFILE").map(PathBuf::from)?;
    let text = std::fs::read_to_string(home.join(".tauri").join("hexcore-premium.key")).ok()?;
    let seed: [u8; 32] = STANDARD.decode(text.trim()).ok()?.try_into().ok()?;
    let key = SigningKey::from_bytes(&seed);
    (Some(key.verifying_key()) == public()).then_some(key)
}

fn write(key: &SigningKey, id: [u8; 4], last_day: Option<u32>, name: &str) -> String {
    let mut note = vec![LAYOUT];
    note.extend(id);
    note.extend(last_day.unwrap_or(0).to_be_bytes());
    note.extend(name.as_bytes());
    let signature = key.sign(&note);
    note.extend(signature.to_bytes());
    format!("{PREFIX}{}", URL_SAFE_NO_PAD.encode(note))
}

/// What a code says, when its signature is right. Spaces and line breaks from copying don't matter.
fn read(key: &VerifyingKey, code: &str) -> Option<License> {
    let clean: String = code.chars().filter(|c| !c.is_whitespace()).collect();
    let raw = URL_SAFE_NO_PAD.decode(clean.strip_prefix(PREFIX)?).ok()?;
    if raw.len() < HEAD + SIGNATURE || raw[0] != LAYOUT {
        return None;
    }
    let (note, signature) = raw.split_at(raw.len() - SIGNATURE);
    key.verify_strict(note, &Signature::from_slice(signature).ok()?).ok()?;
    let last = u32::from_be_bytes(note[5..HEAD].try_into().ok()?);
    Some(License {
        id: note[1..5].iter().map(|b| format!("{b:02X}")).collect(),
        name: String::from_utf8(note[HEAD..].to_vec()).ok()?,
        last_day: (last > 0).then_some(last),
    })
}

fn over(license: &License) -> bool {
    license.last_day.is_some_and(|d| d < today())
}

fn file() -> PathBuf {
    crate::paths::root().join("premium.txt")
}

/// The code entered here, if any (one that ran out is still told, with its last day), and whether
/// this is the maintainer's computer.
#[tauri::command]
pub fn premium_status() -> Status {
    let license = std::fs::read_to_string(file()).ok().and_then(|code| read(&public()?, &code));
    Status { license, admin: private().is_some() }
}

#[tauri::command]
pub fn premium_redeem(code: String) -> AppResult<License> {
    let license = public().and_then(|key| read(&key, &code)).ok_or_else(|| err("PREMIUM_BAD_CODE"))?;
    if over(&license) {
        return Err(err("PREMIUM_CODE_OVER"));
    }
    std::fs::write(file(), code.trim()).map_err(|e| AppError::InvalidRequest(e.to_string()))?;
    Ok(license)
}

#[tauri::command]
pub fn premium_remove() -> AppResult<()> {
    match std::fs::remove_file(file()) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(AppError::InvalidRequest(e.to_string())),
        _ => Ok(()),
    }
}

/// Admin: a new code for someone, for `days` from today or for good.
#[tauri::command]
pub fn premium_create(name: String, days: Option<u32>) -> AppResult<String> {
    let key = private().ok_or_else(|| err("PREMIUM_NO_KEY"))?;
    let name = name.trim();
    if name.is_empty() || name.len() > NAME_MAX || days == Some(0) {
        return Err(err("PREMIUM_BAD_NAME"));
    }
    let id = uuid::Uuid::new_v4().as_bytes()[..4].try_into().unwrap_or_default();
    Ok(write(&key, id, days.map(|d| today().saturating_add(d)), name))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn key() -> SigningKey {
        SigningKey::from_bytes(&[7; 32])
    }

    #[test]
    fn a_code_says_what_was_written() {
        let code = write(&key(), [1, 2, 0xab, 0xff], Some(30_000), "Çağrı");
        let got = read(&key().verifying_key(), &format!(" {}\n{} ", &code[..20], &code[20..])).unwrap();
        assert_eq!(got, License { id: "0102ABFF".into(), name: "Çağrı".into(), last_day: Some(30_000) });
        assert!(!over(&got));
        assert_eq!(read(&key().verifying_key(), &write(&key(), [0; 4], None, "x")).unwrap().last_day, None);
    }

    #[test]
    fn a_changed_or_foreign_code_is_refused() {
        let code = write(&key(), [0; 4], Some(1), "x");
        assert!(over(&read(&key().verifying_key(), &code).unwrap()));
        let mut raw = URL_SAFE_NO_PAD.decode(&code[PREFIX.len()..]).unwrap();
        // One more day on the last day's bytes.
        raw[8] += 1;
        assert_eq!(read(&key().verifying_key(), &format!("{PREFIX}{}", URL_SAFE_NO_PAD.encode(raw))), None);
        assert_eq!(read(&SigningKey::from_bytes(&[8; 32]).verifying_key(), &code), None);
        for bad in ["", "HEX-", "HEX-abc", "hello"] {
            assert_eq!(read(&key().verifying_key(), bad), None);
        }
    }

    #[test]
    fn the_public_half_is_a_key() {
        assert!(public().is_some());
    }
}
