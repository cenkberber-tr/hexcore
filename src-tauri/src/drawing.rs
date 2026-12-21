//! The client's browser can draw only so much at once (512 MB of layers in a page). Past that it
//! leaves pieces of the page out, and says so in `debug.log` in the client's folder. While
//! Hexcore's UI is inside the client, that line is watched for: the UI is told
//! (src/host/drawGuard.ts), which has everything drawn again and reports what was on screen.
use std::io::{Read, Seek, SeekFrom};
use std::path::PathBuf;
use std::time::Duration;

use tauri::{AppHandle, Emitter};

const EVERY: Duration = Duration::from_secs(2);
const LINE: &[u8] = b"tile memory limits exceeded";

/// How often the line is in what was added to the file since `at`, which moves on to its end.
fn added(file: &mut (impl Read + Seek), at: &mut u64) -> std::io::Result<usize> {
    let end = file.seek(SeekFrom::End(0))?;
    // A new client starts the file over.
    let from = if end < *at { 0 } else { *at };
    file.seek(SeekFrom::Start(from))?;
    let mut text = Vec::new();
    file.take((end - from).min(1 << 20)).read_to_end(&mut text)?;
    *at = end;
    Ok(text.windows(LINE.len()).filter(|w| *w == LINE).count())
}

pub async fn watch(app: AppHandle) {
    let mut log: Option<PathBuf> = None;
    let mut at = 0;
    loop {
        tokio::time::sleep(EVERY).await;
        if !crate::bridge::in_client() {
            log = None;
            continue;
        }
        let Some(path) = &log else {
            // What is in it already is about an earlier page.
            log = tauri::async_runtime::spawn_blocking(crate::lcu::lockfile::client_dir).await.ok().flatten().map(|d| d.join("debug.log"));
            at = log.as_ref().and_then(|p| std::fs::metadata(p).ok()).map_or(0, |m| m.len());
            continue;
        };
        let Ok(mut file) = std::fs::File::open(path) else { continue };
        if let Ok(n @ 1..) = added(&mut file, &mut at) {
            log::warn!("the client's browser left parts of the page out ({n} times)");
            let _ = app.emit("client://draw-full", n);
        }
    }
}

/// What was on screen then, for the log.
#[tauri::command]
pub fn client_draw_report(report: String) {
    log::warn!("on screen then: {}", report.chars().filter(|c| !c.is_control()).take(1500).collect::<String>());
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn counts_only_what_is_new() {
        let line = "[1221/1:ERROR:tile_manager.cc(826)] WARNING: tile memory limits exceeded, some content may not draw\n";
        let mut at = 0;
        let mut file = Cursor::new(line.repeat(2).into_bytes());
        assert_eq!(added(&mut file, &mut at).unwrap(), 2);
        assert_eq!(added(&mut file, &mut at).unwrap(), 0);
        // Started over by a new client.
        let mut file = Cursor::new(format!("x\n{line}").into_bytes());
        assert_eq!(added(&mut file, &mut at).unwrap(), 1);
    }
}
