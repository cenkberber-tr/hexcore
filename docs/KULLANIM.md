# Hexcore — Kullanım Kılavuzu

Hexcore, League of Legends istemcisinin yanında çalışan bir yardımcı uygulamadır. Profilini özelleştirmeni, lobi ve arkadaşlarını yönetmeni, maçlarına ve ganimetine bakmanı sağlar. İstemcinin bu bilgisayardaki kendi API'siyle, Riot Client'la, Riot'un bölgesel maç geçmişi servisiyle ve OP.GG ile U.GG ile konuşur (ayrıntılar `docs/SECURITY.md`'de); oyun belleğini ya da ağ trafiğini okumaz, kod enjekte etmez ve Vanguard ile etkileşime girmez.

## Kurulum

`Hexcore_<sürüm>_x64-setup.exe` kurulum sihirbazını çalıştır. Yalnızca senin kullanıcı hesabına kurulur ve Başlat menüsüne kısayol ekler. Kurulumdaki **Hexcore'u istemcinin içinde aç** seçeneği işaretli gelir: bunun için Windows bir kez yönetici onayı ister. İşaretini kaldırırsan Hexcore kendi penceresinde açılır; sonradan **Ayarlar → Pencere ve bağlantı**'dan değiştirebilirsin. Yeni sürümü kurmak için aynı sihirbazı tekrar çalıştırman yeterli; hazır ayarların ve ayarların korunur. Kaldırmak için **Windows Ayarları → Uygulamalar**'ı kullan.

Windows 10 veya 11 ve Microsoft Edge WebView2 gerekir (Windows 11'de hazır gelir; eksikse kurulum sihirbazı yükler).

Hexcore'un ekranı boş kalırsa yaklaşık 40 saniye bekle: ekran kartı olmadan yeniden başlayıp kendini onarır. Aynı onarım tepsi simgesinin menüsünde de var.

## İlk açılış

1. Hexcore'u aç. İstemci kapalıysa eski istemcinin giriş ekranına benzeyen bir ekran açılır: arkada istemcinin eski giriş ekranları (2009-2021), hareketli kostümler, şampiyon tanıtımları, Dünya Şampiyonası videoları ve video öyküler döner (sağ alttaki çarktan neyin oynayacağını seçebilir, video arayabilir ve sesi açabilirsin; "Otomatik değiştir" kapalıyken seçtiğin video kalır), solda giriş paneli durur (kenarındaki tutamaçla gizlenir, başlığındaki oklarla sağa geçer; ikisi de hatırlanır). Eski giriş ekranları 720p oynar, çarktaki "En yüksek video kalitesi" açıkken YouTube'daki en yüksek kalitede.
2. Panelden kullanıcı adı ve şifreyle giriş yapabilir (**Hesabı kaydet** hesabı kaydedilen hesaplara ekler), kayıtlı bir hesaba **Hızlı giriş** ile tek tıkla girebilir (listeyi altındaki okla gizleyebilirsin) ya da **Kaydedilen hesaplar** ile tüm hesaplarını açabilirsin.
3. İstemci zaten açıksa Hexcore onu kendiliğinden bulur. İstemci giriş yapıp yüklenince ekran kalkar ve sayfalar dolar.

Ayarlar sağ üstteki çarktan açılır. Aradığını bulmak için soldaki **Ayarlarda ara** kutusuna yaz: sonuca tıklayınca o ayara gider. Başlıca bölümler:
- **Genel:** dil ("Sistem varsayılanı" Windows dilini izler), Windows ile başlatma, kapatınca tepsiye küçültme ve güncellemeler.
- **Pencere ve bağlantı:** Hexcore'u istemcinin içinde gösterme, istemciden ayırma, istemcinin otomatik algılanması ve pencere boyutu.
- **Performans ve veriler:** önbelleği temizleme (hazır ayarlar ve ayarlar silinmez), veri ve günlük klasörleri.
- **Şampiyon seçimi:** otomatik kabul gibi seçenekler ve ARAM'da karşı bekleme süresi dolmadan tıkladığın kartı alma.

Uygulama tek kopya çalışır: tekrar açmaya çalışırsan mevcut pencere öne gelir. Pencereler ve paneller **Esc** ile kapanır.

## Modüller

Hexcore, istemcinin düzenini birebir izler; menüler istemcide nerede ise orada:
- **Oyna:** Lobi Kur ve Şampiyon Seçimi.
- **LoL:** Yama Özeti, istemcinin etkinlik sayfaları ve Yama Notları.
- **Araçlar:** Senaryo Oluşturucu, Discord durumu, Şampiyon Bilgileri, Eşya Bilgileri ve Gelişmiş.
- Sağdaki simge sekmeleri: **Oyuncu Arama**, **Koleksiyon** (Koleksiyon, Rünler, Eşyalar), **Ganimet** (Üretim, İhtişamlı Mağaza), **Mağaza** ve **Sana Özel**.
- **Profil** sağ üstteki oyuncu kartından açılır: Genel Bakış, İddialar, Maç Geçmişi, Dereceli ve Özelleştir.
- **Davranış Durumu** paneli, kartındaki takdir simgesinden veya profilindeki Takdir bölümünden açılır: takdir seviyen, aktif cezaların ve ödüllerin. Üstteki beş işaretin üzerine gelince her seviyenin ne getirdiğini görürsün.
- Sağ sütunda arkadaşlar ve sohbet; altta görevler, sesli sohbet, Discord ve sürüm.
- Sağ üstteki hesap düğmesi **Hesaplar** penceresini, çark **Ayarlar**'ı açar.

Aşağıdaki bölümler özellikleri anlatır; bazı başlıklar eski sayfa adlarını taşır (Profil Stüdyosu artık Profil › Özelleştir, Ganimet Yöneticisi Ganimet › Üretim, Maç Geçmişi Profil › Maç Geçmişi; Profil Özeti Araçlar altında).

### Eşya setleri (Koleksiyon › Eşyalar)
Oyun içi mağazada görünen özel eşya setlerin, istemcideki ekranla aynı düzende.
- Eşyaları bloklara sürükle ya da sağ tıkla; blokları taşı, adlandır, sil. **Kaydet**'e basana kadar istemciye bir şey yazılmaz.
- Setleri panoya veya dosyaya aktarabilir, başkasınınkini yükleyebilirsin.
- **Bana Set Öner:** şampiyon, harita ve koridor seç; Hexcore bu yamanın en başarılı eşyalarından hazır bir set oluşturup düzenleyicide açar.

### Yama Özeti (LoL)
En çok oynadığın ve favorilediğin şampiyonlarla kullandığın eşyalara bir yamada ne olduğunu gösterir.
- Güçlendi / zayıfladı işareti resmî yama notlarındaki sayılardan çıkarılır; notun kendisi kartta yazar.
- Sağ üstten eski yamaları seçebilir, **Tüm notlar** ile Yama Notları'na geçebilirsin.

### Profil › Genel Bakış
Profil arka planın, simgen, seviyen ve dereceli derecelerin.
- Adının yanındaki kalemle Riot ID'ni değiştirebilirsin. Değişiklikten sonra Riot ID **90 gün** boyunca tekrar değiştirilemez; uygulama bunu söyleyip onayını ister.

### Profil Stüdyosu
Soldaki **profil kartı** yaptığın her seçimi canlı gösterir: simge, çerçeve (dereceli kanatları veya seviye halkası), arka plan, durum mesajı, iddialar ve unvan.
- Oyundaki **tüm** simgeler (5.000+) ve **tüm** kostümler arasından seç, **canlı önizlemede** gör, sonra **İstemciye uygula**. **Sahip olunan** filtresi yalnızca kendi koleksiyonunu gösterir; sahip olmadıkların kilit işaretiyle görünür.
- Simgeleri ad, açıklama veya ID ile ara (ör. "pentakill", "ARAM").
- **Sahip olmadığın kostüm** arka plan olarak normal şekilde uygulanır.
- **Sahip olmadığın simge** Riot tarafından profile izin verilmez. Bunun yerine sohbette, arkadaş listesinde ve profil kartında görünür; profil sayfan mevcut simgende kalır. Riot bu simgeyi kaydetmediği için tekrar giriş yaptığında istemci onu kaldırır. **"Her girişten sonra bu simgeyi yeniden uygula"** kutusunu işaretlersen Hexcore açık olduğu sürece simgeyi otomatik olarak geri koyar.
- **Durum:** durum mesajı (karakter sınırı yok) ve çevrimiçi durumun (Çevrimiçi, Uzakta, Mobil, Çevrimdışı görün). "Bu durum mesajını hazır ayarlara ekle" kutusu, Özel Profil'e kaydettiğin ayarlara mesajın dahil edilip edilmeyeceğini belirler.
- **İddialar:** profilinde görünen 3 iddia simgesini ve unvanını seç ("Unvan yok" ile kaldırabilirsin).
- **Çerçeve ve Sancak:**
  - Profil çerçevesi: dereceli çerçevesi, seviye çerçevesi veya **Boş çerçeve (deneysel)**. Boş çerçeve yalnızca geçen sezonu derecesiz bitirdiysen çalışır.
  - Lobi sancağı: **Göster** profilinde ve lobilerde simgenin arkasındaki sancağı gösterir, **Gizle** kaldırır. Diğer oyuncular değişikliği hemen görür; istemci ise kendi çerçeveni ve sancağını ancak penceresi yeniden yüklenince günceller. Bunun için **İstemci penceresini yeniden yükle** düğmesi var (oturumun açık kalır).
  - Sancak bayrağı (liste uzunsa kendi içinde kayar) ve sohbet kartında görünen derece. **Sıfırla** gerçek dereceni geri getirir.

  - **Profil kartı puanları:** arkadaşlarının sohbette ve profil kartında gördüğü ustalık skorunu, iddia puanını ve iddia seviyesini değiştir. **Sıfırla** gerçek değerlerini geri koyar.

  > Sohbet derecesi ve profil kartı puanları yalnızca arkadaşlarının sohbet ve profil kartında gördüğünü değiştirir; gerçek derecen ve puanların değişmez ve istemci yeniden başlayınca sıfırlanır.
- **Geçmiş:** her uygulamadan önceki profilini saklar; tek tıkla karta geri yükleyebilirsin. **Tümünü temizle** listeyi boşaltır.
- **Özel Profil:** soldaki kartı hazır ayar olarak kaydet (simge, arka plan, çerçeve, iddialar, unvan ve isteğe bağlı durum mesajı). Bir ayara tıklayınca karta yüklenir; **İstemciye uygula** ile uygularsın. **Dışa aktar** hepsini panoya JSON olarak kopyalar; **İçe aktar** ile geri yüklersin.
- Arka planları renge göre sıralayıp süzebilir, yalnızca hareketli kostümleri gösterebilirsin.
- Bir simge veya arka planın üzerine gelip yıldıza tıklarsan favorilerine eklenir. Listenin altındaki **{n} tane daha göster** bir sayfa ekler, **Tümünü göster** kalanların hepsini açar.
- Alttaki **Sıfırla**, Profil Stüdyosu'ndaki her şeyi (simge, arka plan, durum, iddialar, unvan, çerçeve ve sancak taslakları) mevcut profiline döndürür.

### Lobi Kur
Lobi oluştur, oyuncuları ve pozisyonları gör, çevrimiçi arkadaşlarını tek tek veya **Hepsini davet et** ile davet et, sıraya gir veya sıradan çık.
- **Özel oyun:** istemcinin sunduğu her özel modu (Sihirdar Vadisi kapalı/sıralı seçim, hepsi rastgele, turnuva çekilişi, ARAM ve diğerleri, Antrenman Modu) lobi adı, şifre, takım boyutu ve izleyici ayarıyla kur. Lobide mavi ve kırmızı takımı görür, bot ekleyip çıkarabilir ve **Oyunu başlat** ile başlatabilirsin. Takım değiştirmek veya izleyici olmak için istemciyi kullan; istemci bunu başka uygulamalardan kabul etmiyor.
- Şampiyon seçimindeyken **Ayrıl** düğmesi şampiyon seçimini bozar. Riot'un olağan cezası uygulanır (sıra kilidi, derecelide LP kaybı); uygulama bunu söyleyip onay ister. İstemcinin çıkışa izin vermediği modlarda (örneğin ARAM: Kargaşa) istemci, oturum kapatılarak düzgünce kapatılır (bu şampiyon seçimini bitirir) ve yeniden açılır.

### Şampiyon Seçimi
Seçimler, ön seçimler, yasaklar ve sayaç canlı görünür; OP.GG ve U.GG bağlantıları içerir. **Şampiyon seçimini boz** onay ister.

**Otomasyon** (hepsi varsayılan kapalı): otomatik yasaklama, otomatik seçme ve kilitleme, büyü seçimi. Riot bu tür otomasyonu yasaklamaz ama hoş da karşılamaz; açmadan önce uyarıyı oku.

### Rün Sayfaları
Rün sayfalarını gör, düzenle, yeni sayfa oluştur, sil ve etkin sayfayı değiştir. Bir rünün ne yaptığını görmek için üzerine gel. Yeni sayfa yalnızca boş rün sayfası yuvan varsa oluşturulabilir.

**Otomatik rünler** (Şampiyon Seçimi › Otomasyon, varsayılan kapalı): şampiyonunu kilitledikten sonra istemcinin şampiyonun ve rolün için önerdiği rünleri "Hexcore" adlı sayfaya yazar. Kendi sayfalarının üzerine asla yazmaz; boş yuva yoksa bunu söyler.

### Arkadaşlar
Gruplar, arama, filtreler (çevrimiçi, oynuyor, tümü, çevrimdışı), derece ve oynadığı şampiyon.
- Bir arkadaşı silmek için üzerine gelip sil düğmesine bas (onay ister).
- **Tüm arkadaşları sil**, yanlışlıkla basılmasın diye arkadaş sayını yazmanı ister ve ilerlemeyi gösterir.
- Gelen istekleri reddedebilir, gönderdiğin istekleri iptal edebilirsin.
- **Notlar:** bir arkadaşın üzerine gelip not simgesine tıklayarak not ekle veya düzenle. Not, adının altında görünür ve aramada da kullanılır.
- **Klasörler:** **Yeni klasör** ile klasör oluştur; klasör başlığındaki kalem ve çöp kutusuyla yeniden adlandır veya sil (içindeki arkadaşlar Genel'e taşınır, kimse silinmez). Bir arkadaşın üzerine gelince çıkan listeden onu başka bir klasöre taşıyabilirsin. Değişiklikler istemcide hemen görünür.

> Silinen bir arkadaşı geri eklemek için yeni bir arkadaşlık isteği göndermen gerekir.

### Maç Geçmişi
Profil › Maç Geçmişi istemcideki gibi son 20 oyununu gösterir. Bir maça tıklayınca ayrıntıları açılır: altın grafiği, dakika dakika görevler ve katletmeler, harita, skor tablosu, istatistikler, grafikler ve rünler. Sağdaki bir şampiyona tıklarsan yalnızca onunla oynadıkların listelenir.

Profil › İddialar istemcideki gibi kategorileri, mihenk taşlarını ve grupları gösterir. Seviye simgelerinden birine tıklayınca iddialar aşamaya göre sıralanır. Sol alttaki beş iddia seviye atlamaya en yakın olanlardır. Sağ üstteki harita simgeleri yalnızca o haritanın iddialarını bırakır. Şampiyon, kostüm veya eşya toplatan bir iddiaya tıklayınca neyin eksik olduğu açılır.

Maç ayrıntılarındaki büyüteç, maçı Araçlar › Profil Özeti'nde açar. Orada son maçlarının kazanma oranı, KDA'sı, dakika başı CS'i, ortalama hasarı ve görüşü de var. Sıra, şampiyon ve sonuca göre filtrelenir; bir maça tıklayınca iki takımın 10 oyuncusu; sihirdar büyüleri, ana rün, ikincil yol ve eşyalarıyla birlikte açılır. Bir oyuncu adına sağ tıklayıp profilini açabilirsin. İstemci yalnızca son 20 maçı verir; daha eskisi istemciden alınamıyor.

### Profil Özeti
Riot ID (`Ad#ETİKET`) ile oyuncu ara: derece, son maçlar ve şampiyon istatistikleri. İstemci üzerinden çalıştığı için yalnızca istemcinin bölgesindeki oyuncuları kapsar.

### Şampiyonlar
Data Dragon'dan tüm şampiyonlar: rol ve zorluk filtresi, tüm kostümler ve ID'leri. İstemci bağlıysa sahip olduğun kostümler işaretlenir. İstemci kapalıyken de çalışır.
- **Yetenekler:** her yeteneğin açıklaması, güncel bekleme süresi, bedeli ve menzili (oyun verisinden), seviye başına hasar/iyileştirme/kalkan değerleri ve oranları (Meraki Analytics; bazı ifadeler İngilizce kalabilir).
- **Temel istatistikler:** can, mana, saldırı gücü, saldırı hızı, zırh, büyü direnci, hareket hızı ve menzil. Kaydırıcıyla 1–18. seviyedeki değerleri görebilirsin.
- **Hikaye özeti.**
- Üstteki çubuklar Riot'un 0–10 arası puanlarıdır: Fiziksel hasar (AD), Büyü hasarı (AP), Dayanıklılık ve Zorluk.

### Gelişmiş
İstemci sürümü, bölge, dil, bağlantı durumu; API testi; istemci arayüzünü yeniden başlatma ve istemciyi kapatma (onay ister). **API Konsolu** geliştiriciler içindir: GET istekleri salt okunurdur, diğer istekler her seferinde onay ister.

### Ganimet Yöneticisi
Mavi, turuncu ve ihtişamlı öz bakiyen, koleksiyon sayıların ve ganimetin kategorilere göre. **Tümü** görünümünde her kategori (sandıklar ve anahtarlar, şampiyonlar, kostümler…) kendi başlığı altında listelenir. Bir eşya seçince neye dönüştürülebileceği, maliyeti ve kazancı görünür.

- **Sandık açma:** bir sandığa tıklayıp **Aç** ile aç; birden fazlaysa **Hepsini aç** ile hepsini birden aç. Çıkan eşyalar ayrı bir pencerede gösterilir.
- **Yeniden döndürme:** **Seç** moduna geç, tam olarak 3 kostüm parçası ya da 3 şampiyon parçası seç ve **Yeniden döndür**'e bas.

### Kostüm Koleksiyonu (Ganimet Yöneticisi → Kostümler)
Toplam ve şampiyon başına sahip olduğun kostümler, eksikler ve son edindiklerin (tarihleriyle). Şampiyona tıklayınca tüm kostümleri açılır; sahip olmadıkların soluk görünür.

### Mağaza
İstemcinin mağazası, ağır mağaza penceresi açılmadan: İndirimde, Şampiyonlar, Kostümler, Renkler, Sihirdar simgeleri, Totem görünümleri, İfadeler, Ebediler ve İhtişamlı Mağaza (öne çıkanlar ile hesabına özel günlük, haftalık ve iki haftalık ürünler). Arama, para birimi ve sıralama (en yeni, fiyat, isim A–Z / Z–A) seçenekleri var. Birden fazla ürünü sepete ekleyip tek seferde alabilirsin; onaydan önce toplam tutar ve kalan bakiyen gösterilir. Mağaza alımları geri alınamaz.

Hesaplar'da bir hesabın **İhtişamlı mağaza** sekmesindeki **Mağazada aç** düğmesi, o hesabın İhtişamlı Mağazasını açar. Hesap açık değilse önce ona giriş yapmayı önerir ve giriş bitince yönlendirir.

### Mavi Öz Yardımcısı (Mağaza içinde)
Mavi Öz bakiyen, sahip olmadığın şampiyonlar ve fiyatları (parçan varsa parçayla açma bedeli) ve zaten sahip olduğun şampiyonların parçalarının değeri. Şampiyonları seçip buradan açabilirsin; parçan daha ucuzsa parça kullanılır.

> Öze dönüştürme ve diğer üretim işlemleri **geri alınamaz**. Uygulama her işlemden önce ne harcanacağını ve ne kazanılacağını gösterip onay ister.

## Verilerin nerede saklanır?

Hazır ayarlar, favoriler, profil geçmişi, ayarlar ve kayıtlı hesaplar yalnızca bu bilgisayarda, uygulamanın kurulduğu klasördeki `data` klasöründe tutulur; AppData'ya veya başka bir yere bir şey yazılmaz. Hiçbir sunucuya gönderilmez. Güncellemeler bu klasöre dokunmaz; kaldırırken "Uygulama verilerini sil" işaretlenirse o da silinir. Uygulama günlükleri `data\logs` klasöründedir ve parola ya da oturum bilgisi içermez. Kayıtlı parolalar ve oturumlar Windows hesabına bağlı olarak şifrelenir; klasör başka bir bilgisayara kopyalanırsa onlar açılamaz.

## Sorun giderme

| Sorun | Çözüm |
|---|---|
| İstemci algılanmadı | İstemcinin açık olduğundan emin ol; Hexcore onu birkaç saniye içinde kendiliğinden bulur. Ayarlar'da otomatik algılama kapalıysa aç. |
| Görseller yüklenmiyor | İnternet bağlantını kontrol et; görseller CommunityDragon ve Data Dragon'dan gelir. |
| Bir değişiklik uygulanmadı | Bildirim merkezindeki hata mesajına bak. İstemci bazı değişiklikleri reddedebilir (ör. sahip olunmayan simge). |
| Bir modül hata verdi | Diğer modüller etkilenmez; **Modülü yeniden yükle**'ye bas. |

Hexcore, Riot Games tarafından onaylanmamıştır ve Riot Games'in ya da League of Legends'ın üretiminde veya yönetiminde resmi olarak yer alan kişilerin görüşlerini yansıtmaz.

## Sürüm notları

Her sürümün yenilikleri uygulamada, sosyal sütunun altındaki sürüm numarasına tıklayınca açılan pencerede yazar. Uygulama açılırken yeni sürüm olup olmadığına bakar (Ayarlar → Genel'den kapatılabilir); yeni sürüm varsa kurmadan önce onayını ister ve güncellemenin imzası doğrulanır.
