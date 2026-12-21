//! What the window says, in the language of Windows.
use std::sync::OnceLock;

/// "?" in the texts is where the caller puts the version.
pub fn tr() -> bool {
    static TR: OnceLock<bool> = OnceLock::new();
    *TR.get_or_init(|| unsafe { windows_sys::Win32::Globalization::GetUserDefaultUILanguage() } & 0x3ff == 0x1f)
}

macro_rules! words {
    ($($name:ident: $en:literal, $turkish:literal;)*) => { $(pub fn $name() -> &'static str { if tr() { $turkish } else { $en } })* };
}

words! {
    window: "Hexcore Setup", "Hexcore Kurulumu";
    beta: "BETA", "BETA";
    lead: "The light companion for the League of Legends client: the same layout, faster, with extras of its own.", "League of Legends istemcisinin hafif yol arkadaşı: aynı düzen, daha hızlı ve kendine özgü eklerle.";
    lead_over: "Version ? is installed. This one goes over it: your accounts and settings stay.", "? sürümü kurulu. Bu sürüm onun üzerine kurulur, hesapların ve ayarların korunur.";
    folder: "FOLDER", "KLASÖR";
    change: "Change", "Değiştir";
    pick: "Choose where Hexcore is installed.", "Hexcore'un kurulacağı yeri seç.";
    inside: "Open inside the client (recommended)", "İstemcinin içinde aç (önerilen)";
    inside_note: "Windows asks for administrator approval once. Pengu Loader, which does this, changes the client in a way Riot does not approve: use it at your own risk.", "Windows bir kez yönetici onayı ister. Bunu sağlayan Pengu Loader, istemciyi Riot'un onaylamadığı bir şekilde değiştirir: kullanım riski sana aittir.";
    desktop: "Desktop shortcut", "Masaüstü kısayolu";
    install: "INSTALL", "KUR";
    update: "UPDATE", "GÜNCELLE";
    installing: "Installing Hexcore", "Hexcore kuruluyor";
    updating: "Updating Hexcore", "Hexcore güncelleniyor";
    copying: "Copying files…", "Dosyalar kopyalanıyor…";
    webview: "Preparing the Windows component that shows the screens…", "Ekranları gösteren Windows bileşeni hazırlanıyor…";
    attaching: "Attaching to the client. Windows may ask for approval.", "İstemciye bağlanıyor. Windows onay isteyebilir.";
    almost: "Almost done…", "Neredeyse bitti…";
    ready: "Hexcore is ready", "Hexcore hazır";
    ready_text: "It opens inside the client. While the client is closed, its own window opens so you can sign in.", "İstemcinin içinde açılır. İstemci kapalıyken giriş yapabilmen için kendi penceresi açılır.";
    ready_own: "It opens in its own window. You can attach it to the client in Settings › Window and connection.", "Kendi penceresinde açılır. Ayarlar › Pencere ve bağlantı bölümünden istemciye bağlayabilirsin.";
    not_attached: "Hexcore could not attach to the client, so it opens in its own window. You can attach it later in Settings › Window and connection.", "Hexcore istemciye bağlanamadı, kendi penceresinde açılacak. Daha sonra Ayarlar › Pencere ve bağlantı bölümünden bağlayabilirsin.";
    open: "OPEN HEXCORE", "HEXCORE'U AÇ";
    close: "CLOSE", "KAPAT";
    failed: "Setup could not finish", "Kurulum tamamlanamadı";
    failed_text: "Hexcore's files could not be written. Close Hexcore if it is open, check the folder and try again.", "Hexcore'un dosyaları yazılamadı. Hexcore açıksa kapat, klasörü kontrol et ve yeniden dene.";
    retry: "TRY AGAIN", "YENİDEN DENE";
    remove_title: "Uninstall Hexcore", "Hexcore'u kaldır";
    remove_text: "Hexcore is taken out of the client and removed from this computer.", "Hexcore istemciden ayrılır ve bu bilgisayardan kaldırılır.";
    remove_data: "Delete saved accounts and settings too", "Kayıtlı hesapları ve ayarları da sil";
    remove_note: "Left unticked, they are here again if you install Hexcore later.", "İşaretlemezsen, Hexcore'u yeniden kurduğunda yerlerinde olurlar.";
    remove: "UNINSTALL", "KALDIR";
    cancel: "CANCEL", "VAZGEÇ";
    removing: "Uninstalling Hexcore", "Hexcore kaldırılıyor";
    removing_text: "If Hexcore is attached to the client, Windows asks for approval.", "Hexcore istemciye bağlıysa Windows onay ister.";
    remove_failed: "Some of Hexcore's files could not be removed. Close Hexcore if it is open and try again.", "Hexcore'un bazı dosyaları silinemedi. Hexcore açıksa kapat ve yeniden dene.";
    removed: "Hexcore is uninstalled", "Hexcore kaldırıldı";
    removed_text: "The client opens with its own screens again.", "İstemci yeniden kendi ekranlarıyla açılır.";
    kept: "Hexcore is still attached to the client", "Hexcore hâlâ istemciye bağlı";
    kept_text: "Windows did not approve the change, so nothing was removed. Try again and approve it.", "Windows değişikliği onaylamadı, bu yüzden hiçbir şey kaldırılmadı. Yeniden dene ve onayla.";
}
