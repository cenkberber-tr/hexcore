//! Locates the running League client and reads its lockfile.
//!
//! The lockfile lives next to `LeagueClient.exe` and has the form
//! `LeagueClient:<pid>:<port>:<password>:<protocol>`.

use std::path::{Path, PathBuf};

use base64::{engine::general_purpose::STANDARD, Engine};
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

use crate::error::{AppError, AppResult};

const PROCESS_NAMES: [&str; 2] = ["LeagueClientUx.exe", "LeagueClient.exe"];

const FALLBACK_DIRS: [&str; 3] = [
    r"C:\Riot Games\League of Legends",
    r"C:\Program Files\Riot Games\League of Legends",
    r"D:\Riot Games\League of Legends",
];

#[derive(Clone)]
pub struct Credentials {
    pub pid: u32,
    pub port: u16,
    password: String,
}

// Never print the password, even in debug logs.
impl std::fmt::Debug for Credentials {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Credentials")
            .field("pid", &self.pid)
            .field("port", &self.port)
            .finish_non_exhaustive()
    }
}

impl Credentials {
    pub fn base_url(&self) -> String {
        format!("https://127.0.0.1:{}", self.port)
    }

    pub fn auth_header(&self) -> String {
        format!("Basic {}", STANDARD.encode(format!("riot:{}", self.password)))
    }
}

pub fn parse(contents: &str) -> AppResult<Credentials> {
    let parts: Vec<&str> = contents.trim().split(':').collect();
    if parts.len() < 5 {
        return Err(AppError::Lockfile("unexpected format".into()));
    }
    let pid = parts[1].parse().map_err(|_| AppError::Lockfile("bad pid".into()))?;
    let port = parts[2].parse().map_err(|_| AppError::Lockfile("bad port".into()))?;
    Ok(Credentials { pid, port, password: parts[3].to_string() })
}

/// Install directories of currently running client processes.
fn running_client_dirs() -> Vec<PathBuf> {
    let mut sys = System::new();
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing().with_exe(UpdateKind::OnlyIfNotSet),
    );
    let mut dirs = Vec::new();
    for process in sys.processes().values() {
        let name = process.name().to_string_lossy();
        if PROCESS_NAMES.iter().any(|n| name.eq_ignore_ascii_case(n)) {
            if let Some(dir) = process.exe().and_then(Path::parent) {
                if !dirs.iter().any(|d: &PathBuf| d == dir) {
                    dirs.push(dir.to_path_buf());
                }
            }
        }
    }
    dirs
}

/// The running client's folder.
pub fn client_dir() -> Option<PathBuf> {
    running_client_dirs().into_iter().next()
}

pub enum Detection {
    NotRunning,
    NoLockfile,
    Invalid(AppError),
    Found(Credentials),
}

/// Find the running client and parse its lockfile.
pub fn detect() -> Detection {
    let mut candidates = running_client_dirs();
    if candidates.is_empty() {
        return Detection::NotRunning;
    }
    candidates.extend(FALLBACK_DIRS.iter().map(PathBuf::from));

    for dir in candidates {
        if let Ok(contents) = std::fs::read_to_string(dir.join("lockfile")) {
            return match parse(&contents) {
                Ok(c) => Detection::Found(c),
                Err(e) => Detection::Invalid(e),
            };
        }
    }
    Detection::NoLockfile
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_lockfile() {
        let c = parse("LeagueClient:1234:56789:s3cr3t:https").unwrap();
        assert_eq!(c.pid, 1234);
        assert_eq!(c.port, 56789);
        assert_eq!(c.base_url(), "https://127.0.0.1:56789");
        assert_eq!(c.auth_header(), format!("Basic {}", STANDARD.encode("riot:s3cr3t")));
        assert!(!format!("{c:?}").contains("s3cr3t"));
    }

    #[test]
    fn rejects_garbage() {
        assert!(parse("nope").is_err());
        assert!(parse("a:b:c:d:e").is_err());
    }
}
