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

fn hidden(mut c: std::process::Command) -> std::process::Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    c
}

/// The folder of the Pengu hooked into the client's start, if one is (its `core.dll`).
/// Reading the key needs no administrator rights.
fn hooked_dir() -> Option<PathBuf> {
    let out = hidden(std::process::Command::new("reg.exe")).args(["query", IFEO_KEY, "/v", "Debugger"]).output().ok()?;
    let text = String::from_utf8_lossy(&out.stdout);
    let value = text.lines().find(|l| l.contains("Debugger"))?.split("REG_SZ").nth(1)?.trim().to_string();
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

fn write_if_changed(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if std::fs::read(path).is_ok_and(|old| old == bytes) {
        return Ok(());
    }
    std::fs::write(path, bytes)
}

/// `own`: the Pengu is ours, so the plugin hides Pengu's own notices; another app's stay.
fn put_plugin(dir: &Path, own: bool) -> std::io::Result<()> {
    let plugin = dir.join("plugins").join(PLUGIN_DIR);
    std::fs::create_dir_all(&plugin)?;
    let source = if own {
        PLUGIN_SOURCE.replacen("const OWN_PENGU = false;", "const OWN_PENGU = true;", 1)
    } else {
        PLUGIN_SOURCE.to_string()
    };
    write_if_changed(&plugin.join("index.js"), source.as_bytes())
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
pub fn refresh() {
    let Some(dir) = hooked_dir() else { return };
    if same_dir(&dir, &bundled_dir()) {
        let _ = install_bundled();
    } else if dir.join("plugins").join(PLUGIN_DIR).is_dir() {
        let _ = put_plugin(&dir, false);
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
        if plugin.is_dir() {
            std::fs::remove_dir_all(&plugin).map_err(|e| e.to_string())?;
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
            Some(dir) => {
                let _ = std::fs::remove_dir_all(dir.join("plugins").join(PLUGIN_DIR));
                Ok(())
            }
            None => Ok(()),
        },
        _ => return None,
    };
    Some(if done.is_ok() { 0 } else { 1 })
}
