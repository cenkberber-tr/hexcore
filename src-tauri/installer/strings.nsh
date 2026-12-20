; What our own pages say. The rest comes from NSIS and Tauri.
!macro HxString name en tr
  LangString ${name} ${LANG_ENGLISH} "${en}"
  LangString ${name} ${LANG_TURKISH} "${tr}"
!macroend
!insertmacro HxString hxWelcomeTitle "Welcome to Hexcore" "Hexcore'a hoş geldin"
!insertmacro HxString hxWelcomeText "Hexcore is the light companion for the League of Legends client: the same layout, faster, with extras of its own.$\r$\n$\r$\nThis sets up everything it needs, so it is ready the first time it opens.$\r$\n$\r$\nClick Next to continue." "Hexcore, League of Legends istemcisinin hafif yol arkadaşı: aynı düzen, daha hızlı ve kendine özgü eklerle.$\r$\n$\r$\nKurulum gereken her şeyi hazırlar; Hexcore ilk açılışta kullanıma hazır olur.$\r$\n$\r$\nDevam etmek için İleri'ye tıkla."
!insertmacro HxString hxFinishTitle "Hexcore is ready" "Hexcore hazır"
!insertmacro HxString hxFinishText "Hexcore is installed on this computer." "Hexcore bu bilgisayara kuruldu."
!insertmacro HxString hxRun "Open Hexcore" "Hexcore'u aç"
!insertmacro HxString attachTitle "Hexcore inside the client" "İstemcinin içinde Hexcore"
!insertmacro HxString attachSubtitle "Where Hexcore opens." "Hexcore'un nerede açılacağı."
!insertmacro HxString attachText "Hexcore can open inside the client, in the client's own window. Its own window then only shows to sign in while the client is closed." "Hexcore istemcinin içinde, istemcinin kendi penceresinde açılabilir. Kendi penceresi de yalnızca istemci kapalıyken giriş için görünür."
!insertmacro HxString attachCheck "Open Hexcore inside the client (recommended)" "Hexcore'u istemcinin içinde aç (önerilen)"
!insertmacro HxString attachNote "Windows asks for administrator approval once. Pengu Loader, which does this, changes the client in a way Riot does not approve: use it at your own risk. You can turn it off any time in Hexcore's settings." "Windows bir kez yönetici onayı ister. Bunu sağlayan Pengu Loader, istemciyi Riot'un onaylamadığı bir şekilde değiştirir: kullanım riski sana aittir. İstediğin zaman Hexcore'un ayarlarından kapatabilirsin."
!insertmacro HxString attaching "Attaching Hexcore to the client..." "Hexcore istemciye bağlanıyor..."
!insertmacro HxString attached "Hexcore is attached to the client." "Hexcore istemciye bağlandı."
!insertmacro HxString attachFailed "Hexcore could not attach to the client, so it opens in its own window. You can attach it later in Settings › Window and connection." "Hexcore istemciye bağlanamadı, kendi penceresinde açılacak. Daha sonra Ayarlar › Pencere ve bağlantı bölümünden bağlayabilirsin."
!insertmacro HxString removeFailed "Hexcore is still attached to the client: Windows did not approve the change. The files the client needs are kept, so it goes on working. Uninstall again to remove them." "Hexcore hâlâ istemciye bağlı: Windows değişikliği onaylamadı. İstemci çalışmaya devam etsin diye gereken dosyalar bırakıldı. Onları da silmek için yeniden kaldır."
