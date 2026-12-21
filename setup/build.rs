fn main() {
    println!("cargo:rerun-if-changed=../src-tauri/icons/icon.ico");
    println!("cargo:rerun-if-env-changed=HEXCORE_VERSION");
    let mut res = winresource::WindowsResource::new();
    res.set_icon("../src-tauri/icons/icon.ico");
    res.set("ProductName", "Hexcore");
    res.set("FileDescription", "Hexcore Setup");
    if let Ok(v) = std::env::var("HEXCORE_VERSION") {
        res.set("ProductVersion", &v);
        res.set("FileVersion", &v);
    }
    // Asks for no administrator rights (a program called "setup" would otherwise), sharp on every screen.
    res.set_manifest(
        r#"<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
<dependency><dependentAssembly><assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*"/></dependentAssembly></dependency>
<trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security></trustInfo>
<application xmlns="urn:schemas-microsoft-com:asm.v3"><windowsSettings><dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2</dpiAwareness><longPathAware xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">true</longPathAware></windowsSettings></application>
</assembly>"#,
    );
    res.compile().expect("resources");
}
