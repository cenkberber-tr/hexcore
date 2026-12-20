fn main() {
    // The icons are embedded in the exe (window, taskbar, installer): rebuild when they change,
    // or an old build keeps showing the previous icon.
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build()
}
