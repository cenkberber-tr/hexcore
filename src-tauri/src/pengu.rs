//! Hexcore inside the client: Pengu Loader (MIT, `src-tauri/pengu/`) is built into Hexcore.
//! Attaching installs it with Hexcore's plugin in the data folder and hooks it into the client's
//! start (Windows' Image File Execution Options, which needs administrator approval: Windows
//! asks). A Pengu that is already hooked in (another app's, e.g. Rose's) is used as it is: only
//! our plugin goes into its `plugins` folder. Detaching undoes the hook and removes the plugin.
//! Pengu loads plugins from the `plugins` folder next to its core.dll.
use std::path::{Path, PathBuf};
use tauri::AppHandle;

/// Where Pengu hooks into the client's start.
const IFEO_KEY: &str = r"HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\LeagueClientUx.exe";
/// Our plugin's folder inside Pengu's `plugins`.
const PLUGIN_DIR: &str = "hexcore-bridge";
const CORE: &[u8] = include_bytes!("../pengu/core.dll");
const CORE_VERSION: &str = include_str!("../pengu/version");
const LICENSE: &str = include_str!("../pengu/LICENSE");
const PLUGIN_SOURCE: &str = include_str!("../../pengu/hexcore-bridge/index.js");

/// Our own Pengu, in the data folder (always writable, where Pengu keeps its datastore too).
fn bundled_dir() -> PathBuf {
    crate::paths::root().join("pengu")
}

/// The user was asked once (first start) or chose in Settings: no more first-start question.
fn asked_flag() -> PathBuf {
    crate::paths::root().join("client-attach-asked")
}

fn mark_asked() {
    let _ = std::fs::write(asked_flag(), b"");
}

/// The `Debugger` value of the client's start, read straight from the registry (no administrator
/// rights, no process: the watcher reads it every few seconds).
fn hook_value() -> Option<String> {
    use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ};
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let key = wide(IFEO_KEY.trim_start_matches(r"HKLM\"));
    let name = wide("Debugger");
    let mut buf = vec![0u16; 1024];
    let mut len = (buf.len() * 2) as u32;
    let r = unsafe { RegGetValueW(HKEY_LOCAL_MACHINE, key.as_ptr(), name.as_ptr(), RRF_RT_REG_SZ, std::ptr::null_mut(), buf.as_mut_ptr().cast(), &mut len) };
    if r != 0 {
        return None;
    }
    let chars = (len as usize / 2).saturating_sub(1).min(buf.len());
    Some(String::from_utf16_lossy(&buf[..chars]))
}

/// The folder of the Pengu hooked into the client's start, if one is (its `core.dll`).
fn hooked_dir() -> Option<PathBuf> {
    let value = hook_value()?;
    let end = value.to_ascii_lowercase().find("core.dll")?;
    // `rundll32 "C:\...\core.dll", #6000`: the folder is what comes before core.dll in quotes.
    let before = &value[..end];
    let start = before.rfind('"').or_else(|| before.rfind(' ')).map_or(0, |i| i + 1);
    let dir = PathBuf::from(&before[start..]);
    dir.is_dir().then_some(dir)
}

fn same_dir(a: &Path, b: &Path) -> bool {
    match (a.canonicalize(), b.canonicalize()) {
        (Ok(a), Ok(b)) => a == b,
        _ => false,
    }
}

/// A Pengu in the data folder of another installed Hexcore (a test build beside the real one): not
/// ours to touch when this one is removed.
fn another_hexcores(dir: &Path) -> bool {
    !same_dir(dir, &bundled_dir()) && dir.ends_with("data/pengu") && dir.ancestors().nth(2).is_some_and(|d| d.join("hexcore.exe").is_file())
}

fn write_if_changed(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if std::fs::read(path).is_ok_and(|old| old == bytes) {
        return Ok(());
    }
    std::fs::write(path, bytes)
}

/// Names the plugin of this Hexcore, by its text (FNV-1a).
pub fn plugin_build() -> String {
    let hash = PLUGIN_SOURCE.bytes().fold(0xcbf2_9ce4_8422_2325u64, |h, b| (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3));
    format!("{hash:016x}")
}

/// The plugin as it goes into a Pengu. `own`: that one is ours, so the plugin hides Pengu's own notices; another app's stay.
fn plugin_source(own: bool) -> String {
    let named = PLUGIN_SOURCE.replacen("const BUILD = \"\";", &format!("const BUILD = \"{}\";", plugin_build()), 1);
    if own {
        named.replacen("const OWN_PENGU = false;", "const OWN_PENGU = true;", 1)
    } else {
        named
    }
}

fn put_plugin(dir: &Path, own: bool) -> std::io::Result<()> {
    let plugin = dir.join("plugins").join(PLUGIN_DIR);
    std::fs::create_dir_all(&plugin)?;
    write_if_changed(&plugin.join("index.js"), plugin_source(own).as_bytes())
}

fn plugin_is_current(dir: &Path, own: bool) -> bool {
    let path = dir.join("plugins").join(PLUGIN_DIR).join("index.js");
    std::fs::read(path).is_ok_and(|current| current == plugin_source(own).as_bytes())
}

/// Takes our plugin out of a Pengu; true when it is gone. File by file with plain calls:
/// `remove_dir_all` opens what it deletes in a way that refuses reparse points, and failed so in
/// Rose's folder (os error 4395). It is only tried for what is left.
fn remove_plugin(plugin: &Path) -> bool {
    for entry in std::fs::read_dir(plugin).into_iter().flatten().flatten() {
        let _ = std::fs::remove_file(entry.path());
    }
    if std::fs::remove_dir(plugin).is_err() && plugin.is_dir() {
        if let Err(e) = std::fs::remove_dir_all(plugin) {
            log::warn!("pengu: the plugin's folder {} stays: {e}", plugin.display());
        }
    }
    !plugin.is_dir()
}

/// Puts our Pengu and plugin in the data folder (or brings them up to this version).
fn install_bundled() -> Result<PathBuf, String> {
    let dir = bundled_dir();
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let core = dir.join("core.dll");
    // A running client keeps core.dll open: an older one is replaced the next time it isn't.
    if let Err(e) = write_if_changed(&core, CORE) {
        if !core.is_file() {
            return Err(e.to_string());
        }
    }
    let _ = write_if_changed(&dir.join("version"), CORE_VERSION.as_bytes());
    let _ = write_if_changed(&dir.join("LICENSE"), LICENSE.as_bytes());
    put_plugin(&dir, true).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// At start: the plugin (and our own Pengu) follow this version of Hexcore.
pub fn refresh() -> Option<PathBuf> {
    let dir = hooked_dir()?;
    let own = same_dir(&dir, &bundled_dir());
    let was_current = plugin_is_current(&dir, own);
    let updated = if own {
        install_bundled().is_ok()
    } else if dir.join("plugins").join(PLUGIN_DIR).is_dir() {
        put_plugin(&dir, false).is_ok()
    } else {
        false
    };
    (updated && !was_current && plugin_is_current(&dir, own)).then_some(dir)
}

/// Follows the client's Pengu while Hexcore runs. Another app can hook its own Pengu in over the
/// one Hexcore's plugin is in: Rose does when it starts, and restarts the client's window for it.
/// Hexcore then puts its plugin into the new Pengu and tells the UI (`pengu://moved`), which
/// restarts the client's window when no game is on, so Hexcore comes back inside it. A hook taken
/// away altogether is told too (`pengu://lost`): hooking ours back needs Windows' approval.
pub async fn watch(app: AppHandle) {
    use tauri::Emitter;
    let has_plugin = |d: &Path| d.join("plugins").join(PLUGIN_DIR).is_dir();
    let mut last = hooked_dir();
    loop {
        tokio::time::sleep(std::time::Duration::from_secs(4)).await;
        let now = hooked_dir();
        let moved = match (&last, &now) {
            (Some(a), Some(b)) => !same_dir(a, b),
            _ => last.is_some() != now.is_some(),
        };
        if moved {
            let wanted = last.as_deref().is_some_and(has_plugin);
            match &now {
                // Rose can take over Pengu while keeping our plugin directory from an earlier
                // run. Its presence alone does not mean it contains this build: keep the
                // plugin source in sync whenever the hook moves, then let the UI restart the
                // client outside an active game so Pengu loads the new file.
                // One hooked in where there was none (Rose started later) is renewed too, if our plugin
                // is in it already.
                Some(dir) if wanted || has_plugin(dir) => {
                    let own = same_dir(dir, &bundled_dir());
                    match put_plugin(dir, own) {
                        Ok(()) => {
                            log::info!("pengu: hook moved to {}; plugin synced there", dir.display());
                            let _ = app.emit("pengu://moved", ());
                        }
                        Err(e) => log::warn!("pengu: cannot put the plugin into {}: {e}", dir.display()),
                    }
                }
                None if wanted => {
                    log::info!("pengu: hook taken away");
                    let _ = app.emit("pengu://lost", ());
                }
                _ => {}
            }
        }
        last = now;
    }
}

/// Runs reg.exe as administrator (Windows asks the user).
async fn reg_elevated(args: String) -> Result<(), String> {
    let ok = tauri::async_runtime::spawn_blocking(move || run_elevated("reg.exe", &args)).await.map_err(|e| e.to_string())?;
    ok.then_some(()).ok_or_else(|| "DETACH_NOT_APPROVED".into())
}

/// Runs a program of Windows' own as administrator, out of sight; true when it was approved and
/// succeeded.
fn run_elevated(program: &str, args: &str) -> bool {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject, INFINITE};
    use windows_sys::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW};
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let system = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
    let (verb, file, args) = (wide("runas"), wide(&format!(r"{system}\System32\{program}")), wide(args));
    unsafe {
        let mut info: SHELLEXECUTEINFOW = std::mem::zeroed();
        info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
        info.fMask = SEE_MASK_NOCLOSEPROCESS;
        info.lpVerb = verb.as_ptr();
        info.lpFile = file.as_ptr();
        info.lpParameters = args.as_ptr();
        // nShow 0: hidden.
        if ShellExecuteExW(&mut info) == 0 || info.hProcess.is_null() {
            return false;
        }
        WaitForSingleObject(info.hProcess, INFINITE);
        let mut code = 1u32;
        GetExitCodeProcess(info.hProcess, &mut code);
        CloseHandle(info.hProcess);
        code == 0
    }
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClientIntegration {
    /// A Pengu is hooked into the client's start.
    loader: bool,
    /// Our plugin is in that Pengu's plugins folder.
    plugin: bool,
    /// The hooked Pengu is Hexcore's own.
    own: bool,
    /// Hexcore's UI is shown inside the client.
    view: bool,
    /// Plugins and frames connected now.
    connected: usize,
    /// The first-start question was answered (or Settings was used).
    asked: bool,
}

#[tauri::command]
pub fn client_integration_status() -> ClientIntegration {
    let dir = hooked_dir();
    ClientIntegration {
        plugin: dir.as_ref().is_some_and(|d| d.join("plugins").join(PLUGIN_DIR).is_dir()),
        own: dir.as_ref().is_some_and(|d| same_dir(d, &bundled_dir())),
        loader: dir.is_some(),
        view: crate::bridge::frame_enabled(),
        connected: crate::bridge::connected(),
        asked: asked_flag().exists(),
    }
}

/// The first-start question was answered with "Not now".
#[tauri::command]
pub fn client_integration_dismiss() {
    mark_asked();
}

/// Attaches Hexcore to the client. With a Pengu already hooked in, only our plugin is added to
/// it; otherwise our own Pengu is installed and hooked in (Windows asks for administrator
/// approval). Pengu loads when the client's window process starts: the UI restarts that one
/// (src/lib/clientIntegration.ts).
#[tauri::command]
pub async fn client_integration_attach() -> Result<(), String> {
    mark_asked();
    if let Some(dir) = hooked_dir() {
        return put_plugin(&dir, same_dir(&dir, &bundled_dir())).map_err(|e| e.to_string());
    }
    let dir = install_bundled()?;
    let core = dir.join("core.dll");
    // reg.exe's /d value: rundll32 "<folder>\core.dll", #6000 (Pengu's own entry).
    reg_elevated(format!("add \"{IFEO_KEY}\" /v Debugger /t REG_SZ /d \"rundll32 \\\"{}\\\", #6000\" /f", core.display())).await?;
    if hooked_dir().is_none() {
        return Err("DETACH_NOT_APPROVED".into());
    }
    Ok(())
}

/// Detaches Hexcore from the client: Pengu is unhooked from the client's start (Windows asks
/// for administrator approval), our plugin is removed, and the running client drops the view
/// and button at once. Hexcore goes back to its own window.
#[tauri::command]
pub async fn client_integration_detach(app: AppHandle) -> Result<(), String> {
    mark_asked();
    detach().await?;
    crate::bridge::broadcast(serde_json::json!({ "type": "detach" }));
    crate::tray::show_main_window(&app);
    Ok(())
}

async fn detach() -> Result<(), String> {
    let dir = hooked_dir();
    if dir.is_some() {
        // Only a Pengu hook is removed (hooked_dir checked it is Pengu's), never another one.
        reg_elevated(format!("delete \"{IFEO_KEY}\" /v Debugger /f")).await?;
        if hooked_dir().is_some() {
            return Err("DETACH_NOT_APPROVED".into());
        }
    }
    if let Some(plugin) = dir.map(|d| d.join("plugins").join(PLUGIN_DIR)) {
        // Without the hook a plugin left behind does nothing: Hexcore is detached all the same.
        if plugin.is_dir() {
            remove_plugin(&plugin);
        }
    }
    Ok(())
}

/// The installer's side (src-tauri/installer/): it starts Hexcore with one of these and reads the
/// exit code, 0 when it went through. `None`: an ordinary start.
///
/// * `--setup-attach`: Hexcore opens inside the client (Windows asks once).
/// * `--setup-no-attach`: unticked there, so the first start doesn't attach either.
/// * `--setup-remove`: before the files go. Our own Pengu is unhooked (Windows asks): left
///   behind, the client could not start without it. Another app's only loses our plugin.
pub fn run_setup() -> Option<i32> {
    let arg = std::env::args().nth(1)?;
    let done = match arg.as_str() {
        "--setup-attach" => tauri::async_runtime::block_on(client_integration_attach()),
        "--setup-no-attach" => {
            mark_asked();
            Ok(())
        }
        "--setup-remove" => match hooked_dir() {
            Some(dir) if same_dir(&dir, &bundled_dir()) => tauri::async_runtime::block_on(detach()),
            Some(dir) if another_hexcores(&dir) => Ok(()),
            Some(dir) => {
                remove_plugin(&dir.join("plugins").join(PLUGIN_DIR));
                Ok(())
            }
            None => Ok(()),
        },
        _ => return None,
    };
    Some(if done.is_ok() { 0 } else { 1 })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_plugin_carries_its_build() {
        for own in [false, true] {
            let source = plugin_source(own);
            assert!(source.contains(&format!("const BUILD = \"{}\";", plugin_build())));
            assert!(source.contains(&format!("const OWN_PENGU = {own};")));
        }
        assert!(PLUGIN_SOURCE.contains("build: BUILD"));
    }

    #[test]
    fn another_hexcores_pengu_is_left_alone() {
        let root = std::env::temp_dir().join(format!("hexcore-other-test-{}", std::process::id()));
        let pengu = root.join("data").join("pengu");
        std::fs::create_dir_all(&pengu).unwrap();
        assert!(!another_hexcores(&pengu), "no Hexcore beside it");
        std::fs::write(root.join("hexcore.exe"), b"").unwrap();
        assert!(another_hexcores(&pengu));
        assert!(!another_hexcores(&root.join("pengu")), "another app's Pengu");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_plugin_is_taken_out_whole() {
        let pengu = std::env::temp_dir().join(format!("hexcore-pengu-test-{}", std::process::id()));
        put_plugin(&pengu, false).unwrap();
        let plugin = pengu.join("plugins").join(PLUGIN_DIR);
        std::fs::create_dir_all(plugin.join("deeper")).unwrap();
        std::fs::write(plugin.join("deeper").join("x"), b"x").unwrap();
        assert!(remove_plugin(&plugin));
        assert!(pengu.join("plugins").is_dir());
        assert!(remove_plugin(&plugin), "gone already is fine");
        let _ = std::fs::remove_dir_all(&pengu);
    }
}
