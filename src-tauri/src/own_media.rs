//! The player's own photos and videos for Hexcore's backdrops. A chosen file is copied into the
//! data folder (`media\`), so it keeps working when the original is moved or deleted; removing it
//! deletes only that copy. The UI never names a path: the file dialog is opened here, and the files
//! are served to it by `bridge::run_ui` under their ids (random, see `served`).
//!
//! Each one has a still picture (`<id>.still.jpg`) that the UI draws when it is added: for the list,
//! and for a video while it loads or with Reduce motion.
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use base64::Engine;
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

const MAX_BYTES: u64 = 1024 * 1024 * 1024;
const MAX_STILL: usize = 8 * 1024 * 1024;
/// Extension, content type. What the webview can show; whether it can play a given video is found
/// out by the UI (some .mp4 and .mov files are in a format it can't).
const TYPES: &[(&str, &str)] = &[
    ("jpg", "image/jpeg"),
    ("jpeg", "image/jpeg"),
    ("png", "image/png"),
    ("webp", "image/webp"),
    ("gif", "image/gif"),
    ("avif", "image/avif"),
    ("bmp", "image/bmp"),
    ("mp4", "video/mp4"),
    ("m4v", "video/mp4"),
    ("mov", "video/mp4"),
    ("webm", "video/webm"),
];

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OwnMedia {
    pub id: String,
    /// The original file's name, without its extension.
    pub name: String,
    pub ext: String,
    pub video: bool,
    /// The still picture has been made.
    #[serde(default)]
    pub still: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Refused {
    name: String,
    /// "type", "size" or "copy".
    reason: &'static str,
}

#[derive(Serialize, Default)]
pub struct Added {
    added: Vec<OwnMedia>,
    refused: Vec<Refused>,
}

/// One change to the list at a time.
static INDEX: Mutex<()> = Mutex::new(());

fn err(msg: impl Into<String>) -> AppError {
    AppError::InvalidRequest(msg.into())
}

fn dir() -> AppResult<PathBuf> {
    crate::paths::sub("media").map_err(|e| err(e.to_string()))
}

fn mime(ext: &str) -> Option<&'static str> {
    TYPES.iter().find(|(e, _)| e.eq_ignore_ascii_case(ext)).map(|(_, m)| *m)
}

fn valid_id(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|b| b.is_ascii_hexdigit())
}

fn file_of(dir: &Path, m: &OwnMedia) -> PathBuf {
    dir.join(format!("{}.{}", m.id, m.ext))
}

fn still_of(dir: &Path, id: &str) -> PathBuf {
    dir.join(format!("{id}.still.jpg"))
}

/// What the list file names and is really there (and could have been written by us).
fn read(dir: &Path) -> Vec<OwnMedia> {
    let list: Vec<OwnMedia> = std::fs::read_to_string(dir.join("index.json")).ok().and_then(|raw| serde_json::from_str(&raw).ok()).unwrap_or_default();
    list.into_iter().filter(|m| valid_id(&m.id) && mime(&m.ext).is_some() && file_of(dir, m).is_file()).collect()
}

fn write(dir: &Path, list: &[OwnMedia]) -> AppResult<()> {
    let raw = serde_json::to_string_pretty(list).map_err(|e| err(e.to_string()))?;
    // Whole or not at all: a half-written list would lose every file in it.
    let part = dir.join("index.json.part");
    std::fs::write(&part, raw).and_then(|_| std::fs::rename(&part, dir.join("index.json"))).map_err(|e| err(e.to_string()))
}

fn add_file(dir: &Path, path: &Path) -> Result<OwnMedia, Refused> {
    let name: String = path.file_stem().map(|s| s.to_string_lossy().chars().take(80).collect()).unwrap_or_default();
    let refuse = |reason| Refused { name: name.clone(), reason };
    let ext = path.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
    let kind = mime(&ext).ok_or_else(|| refuse("type"))?;
    let size = std::fs::metadata(path).map_err(|_| refuse("copy"))?.len();
    if size > MAX_BYTES {
        return Err(refuse("size"));
    }
    let item = OwnMedia { id: uuid::Uuid::new_v4().simple().to_string(), name: name.clone(), ext, video: kind.starts_with("video/"), still: false };
    let to = file_of(dir, &item);
    if let Err(e) = std::fs::copy(path, &to) {
        log::warn!("own media: not copied: {e}");
        let _ = std::fs::remove_file(&to);
        return Err(refuse("copy"));
    }
    Ok(item)
}

/// The file behind `/own/<id>` or `/own/<id>/still`, and its content type.
pub fn served(target: &str) -> Option<(PathBuf, &'static str)> {
    let (id, still) = match target.strip_suffix("/still") {
        Some(id) => (id, true),
        None => (target, false),
    };
    if !valid_id(id) {
        return None;
    }
    let dir = dir().ok()?;
    let item = read(&dir).into_iter().find(|m| m.id == id)?;
    if still {
        return Some((still_of(&dir, id), "image/jpeg"));
    }
    Some((file_of(&dir, &item), mime(&item.ext)?))
}

#[tauri::command]
pub fn own_media_list() -> AppResult<Vec<OwnMedia>> {
    Ok(read(&dir()?))
}

/// Lets the player choose files and copies them in. `label` names the file types in the dialog.
#[tauri::command]
pub async fn own_media_add(app: tauri::AppHandle, label: String) -> AppResult<Added> {
    tauri::async_runtime::spawn_blocking(move || -> AppResult<Added> {
        let exts: Vec<&str> = TYPES.iter().map(|(e, _)| *e).collect();
        let mut out = Added::default();
        let Some(files) = crate::file_dialog::builder(&app).and_then(|d| d.add_filter(label, &exts).blocking_pick_files()) else { return Ok(out) };
        let dir = dir()?;
        for file in files {
            let Ok(path) = file.into_path() else { continue };
            match add_file(&dir, &path) {
                Ok(item) => out.added.push(item),
                Err(no) => out.refused.push(no),
            }
        }
        let _one = INDEX.lock().unwrap_or_else(|e| e.into_inner());
        let mut list = read(&dir);
        list.extend(out.added.iter().cloned());
        write(&dir, &list)?;
        Ok(out)
    })
    .await
    .map_err(|e| err(e.to_string()))?
}

/// Keeps the still picture (JPEG, base64) the UI made of a file.
#[tauri::command]
pub fn own_media_still(id: String, jpeg: String) -> AppResult<()> {
    let raw = base64::engine::general_purpose::STANDARD.decode(jpeg).map_err(|_| err("not a picture"))?;
    if raw.len() > MAX_STILL || !raw.starts_with(&[0xff, 0xd8, 0xff]) {
        return Err(err("not a picture"));
    }
    let dir = dir()?;
    let _one = INDEX.lock().unwrap_or_else(|e| e.into_inner());
    let mut list = read(&dir);
    let item = list.iter_mut().find(|m| m.id == id).ok_or_else(|| err("no such file"))?;
    std::fs::write(still_of(&dir, &id), raw).map_err(|e| err(e.to_string()))?;
    item.still = true;
    write(&dir, &list)
}

/// Deletes Hexcore's copy; the player's own file stays where it is.
#[tauri::command]
pub fn own_media_remove(id: String) -> AppResult<()> {
    let dir = dir()?;
    let _one = INDEX.lock().unwrap_or_else(|e| e.into_inner());
    let mut list = read(&dir);
    let i = list.iter().position(|m| m.id == id).ok_or_else(|| err("no such file"))?;
    let item = list.remove(i);
    write(&dir, &list)?;
    let _ = std::fs::remove_file(still_of(&dir, &item.id));
    std::fs::remove_file(file_of(&dir, &item)).map_err(|e| err(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copies_what_can_be_shown_and_lists_what_is_there() {
        let dir = std::env::temp_dir().join(format!("hexcore-media-{}", uuid::Uuid::new_v4().simple()));
        std::fs::create_dir_all(&dir).unwrap();
        let photo = dir.join("My photo.PNG");
        std::fs::write(&photo, b"x").unwrap();
        let a = add_file(&dir, &photo).ok().unwrap();
        assert_eq!((a.name.as_str(), a.ext.as_str(), a.video), ("My photo", "png", false));
        std::fs::write(dir.join("notes.txt"), b"x").unwrap();
        assert_eq!(add_file(&dir, &dir.join("notes.txt")).err().unwrap().reason, "type");
        assert_eq!(add_file(&dir, &dir.join("gone.mp4")).err().unwrap().reason, "copy");
        write(&dir, &[a.clone()]).unwrap();
        assert_eq!(read(&dir), vec![a.clone()]);
        // A name in the list that leads elsewhere, or whose file is gone, is left out.
        write(&dir, &[OwnMedia { id: "../../secret".into(), ..a.clone() }]).unwrap();
        assert!(read(&dir).is_empty());
        write(&dir, &[a.clone()]).unwrap();
        std::fs::remove_file(file_of(&dir, &a)).unwrap();
        assert!(read(&dir).is_empty());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
