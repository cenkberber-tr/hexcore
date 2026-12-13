# Hexcore — Kullanım Kılavuzu

Hexcore, League of Legends istemcisinin yanında çalışan bir yardımcı uygulamadır. Profilini özelleştirmeni, lobi ve arkadaşlarını yönetmeni, maçlarına ve ganimetine bakmanı sağlar. Yalnızca istemcinin kendi yerel API'sini (LCU) kullanır; oyun belleğine dokunmaz, kod enjekte etmez ve Vanguard ile etkileşime girmez.

## Kurulum

`Hexcore_<sürüm>_x64-setup.exe` kurulum sihirbazını çalıştır. Yönetici izni istemez; yalnızca senin kullanıcı hesabına kurulur ve Başlat menüsüne kısayol ekler. Yeni sürümü kurmak için aynı sihirbazı tekrar çalıştırman yeterli; hazır ayarların ve ayarların korunur. Kaldırmak için **Windows Ayarları → Uygulamalar**'ı kullan.

Windows 10 veya 11 ve Microsoft Edge WebView2 gerekir (Windows 11'de hazır gelir; Windows 10'da kurulum sihirbazı eksikse indirir).

## İlk açılış

1. League of Legends'ı başlat ve giriş yap.
2. Hexcore'u aç. İstemciyi kendiliğinden bulur; üst çubukta **Bağlı** yazısı görünür.
3. İstemci kapalıysa uygulama bekler ve istemci açılınca otomatik bağlanır.

Dil **Ayarlar → Dil** bölümünden değiştirilir. "Sistem varsayılanı" Windows dilini izler.

**Ayarlar → Uygulama** bölümünden şunları yapabilirsin:
- Uygulamayı Windows ile birlikte başlatabilirsin.
- İstemcinin otomatik algılanmasını kapatabilirsin.
- Şampiyon verisi önbelleğini temizleyebilirsin (hazır ayarlar ve ayarlar silinmez).
- Veri ve günlük klasörlerini açabilirsin.

Uygulama tek kopya çalışır: tekrar açmaya çalışırsan mevcut pencere öne gelir. Pencereler ve paneller **Esc** ile kapanır.

## Modüller

Sol menü bölümlere ayrılmıştır: **Genel** (Ana Sayfa, Hesaplar), **Koleksiyon** (Profil Stüdyosu, Ganimet Yöneticisi, Mağaza), **Oyna** (Lobi Kur, Şampiyon Seçimi, Arkadaşlar, Rün Sayfaları) ve **İstatistikler** (Maç Geçmişi, Profil Özeti, Şampiyon Bilgileri); en altta Discord, Gelişmiş ve Ayarlar. Sıralamayı **Ayarlar → Menü düzeni**'nden değiştirebilir, sayfaları başka bölüme taşıyabilir veya gizleyebilirsin.

### Ana Sayfa
Profil arka planın, simgen, seviyen, dereceli derecelerin, son maçların ve istemci durumu.
- Adının yanındaki kalemle Riot ID'ni değiştirebilirsin. Değişiklikten sonra Riot ID **90 gün** boyunca tekrar değiştirilemez; uygulama bunu söyleyip onayını ister.
- Son maçlardan birine tıklarsan Maç Geçmişi'nde o maç açılır.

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
- Bir simge veya arka planın üzerine gelip yıldıza tıklarsan favorilerine eklenir. Listenin altındaki **{n} tane daha göster** bir sayfa ekler, **Tümünü göster** kalanların hepsini açar.
- Alttaki **Sıfırla**, Profil Stüdyosu'ndaki her şeyi (simge, arka plan, durum, iddialar, unvan, çerçeve ve sancak taslakları) mevcut profiline döndürür.

### Lobi Kur
Lobi oluştur, oyuncuları ve pozisyonları gör, çevrimiçi arkadaşlarını tek tek veya **Hepsini davet et** ile davet et, sıraya gir veya sıradan çık.
- **Özel oyun:** istemcinin sunduğu her özel modu (Sihirdar Vadisi kapalı/sıralı seçim, hepsi rastgele, turnuva çekilişi, ARAM ve diğerleri, Antrenman Modu) lobi adı, şifre, takım boyutu ve izleyici ayarıyla kur. Lobide mavi ve kırmızı takımı görür, bot ekleyip çıkarabilir ve **Oyunu başlat** ile başlatabilirsin. Takım değiştirmek veya izleyici olmak için istemciyi kullan; istemci bunu başka uygulamalardan kabul etmiyor.
- Şampiyon seçimindeyken **Ayrıl** düğmesi şampiyon seçimini bozar. Riot'un olağan cezası uygulanır (sıra kilidi, derecelide LP kaybı); uygulama bunu söyleyip onay ister. İstemcinin çıkışa izin vermediği modlarda (örneğin ARAM) League kapatılır ve seçim bitince yeniden açılabilir.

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
Son maçların için kazanma oranı, KDA, dakika başı CS, ortalama hasar ve görüş. Sıra, şampiyon ve sonuca göre filtrelenir; bir maça tıklayınca iki takımın 10 oyuncusu; sihirdar büyüleri, ana rün, ikincil yol ve eşyalarıyla birlikte açılır. Bir oyuncu adına sağ tıklayıp profilini açabilirsin. İstemci yalnızca son 20 maçı verir; daha eskisi istemciden alınamıyor.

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
| "League istemcisi algılanmadı" | İstemcinin açık ve giriş yapılmış olduğundan emin ol, sonra **Şimdi dene**. |
| Görseller yüklenmiyor | İnternet bağlantını kontrol et; görseller CommunityDragon ve Data Dragon'dan gelir. |
| Bir değişiklik uygulanmadı | Bildirim merkezindeki hata mesajına bak. İstemci bazı değişiklikleri reddedebilir (ör. sahip olunmayan simge). |
| Bir modül hata verdi | Diğer modüller etkilenmez; **Modülü yeniden yükle**'ye bas. |

Hexcore, Riot Games tarafından onaylanmamıştır ve Riot Games'in ya da League of Legends'ın üretiminde veya yönetiminde resmi olarak yer alan kişilerin görüşlerini yansıtmaz.

## 1.2.0 ile gelenler

- **Mağaza:** İstemcinin mağazası, ağır mağaza penceresi açılmadan: kategoriler, indirimler (yüzdesiyle), İhtişamlı Mağaza, arama, sıralama ve birden fazla ürünü tek seferde alan sepet. Mavi Öz Yardımcısı artık Mağaza'nın içinde ve şampiyonları toplu açabiliyor.
- **Şampiyon seçimi:** Otomatik yasaklama ve seçme düzeltildi ve her ayar değişikliğine anında tepki veriyor; seçimin, seçim belirleme aşamasında takıma gösteriliyor. Yeni: ilk tercihin yasaklanırsa şampiyon seçimini boz, şampiyon seçimi sohbetine otomatik mesaj. **Şampiyon seçimini boz** her modda çalışır; istemcinin izin vermediği modlarda (örneğin ARAM) League kapatılır ve seçim bitince yeniden açılabilir.
- **"Classic" içerikler** (Classic Vadi şampiyonları ve kostümleri) hiçbir yerde gösterilmez.
- **Profil:** Sahip olmadığın unvan ve iddia simgelerini sohbet ve profil kartında gösterebilirsin.
- **Arkadaşlar:** Gelen oyun davetlerini otomatik kabul et veya reddet.
- **Hesaplar:** Göz düğmesiyle hesap bilgilerini gizle; bir hesabın İhtişamlı mağazasını tek tıkla Mağaza'da aç.
- **Menü:** Yeni düzen; **Ayarlar → Menü düzeni**'nden sürükleyip bırakarak değiştirilebilir. Kostüm Koleksiyonu artık Ganimet Yöneticisi'nde, Eğitim bölümleri Lobi Kur → Alıştırma'da.

## 1.1.0 ile gelenler

- **Güncellemeler:** Uygulama açılırken yeni sürüm olup olmadığına bakar (Ayarlar › Uygulama'dan kapatılabilir). Yeni sürüm varsa başlık çubuğunda bir düğme çıkar; kurmak her zaman onay ister, güncellemenin imzası doğrulanır.
- **Hesaplar:** **Hesap ekle** ile hesaplarını takma ad (isteğe bağlı), giriş adı, şifre ve isteğe bağlı Riot ID ile teker teker ekle. **Giriş yap** dediğinde Riot Client ve League kapanır, Riot Client arka planda kendi giriş formunu doldurarak giriş yapar ve League açılır. Şifreler Windows ile şifrelenir; yalnızca bu bilgisayardaki Windows kullanıcın okuyabilir. Riot doğrulama kodu ya da captcha isterse Riot Client penceresi açılır, onu sen tamamlarsın. İlk girişten sonra hesabın Riot ID'si, derecesi, bakiyesi, şampiyon ve kostümleri ve İhtişamlı mağazası kartında görünür. Kartları soldaki tutamaktan sürükleyerek sıralayabilirsin. **Dışa aktar** hesapları senin belirlediğin bir şifreyle şifrelenmiş bir dosyaya yazar, **İçe aktar** bu dosyayı geri yükler. **Tüm içerikleri yenile** kayıtlı hesapların derecesini, bakiyesini, koleksiyonunu, ganimetini ve İhtişamlı mağazasını istemciyi açmadan doğrudan Riot'tan okur; hesap başına 10–20 saniye sürer. Şifresi kayıtlı olmayan hesaplar atlanır.
- **Oyuncu arama:** Yazmaya başladığında arkadaşların, son aramaların, kayıtlı hesapların ve yazdığın adı taşıyan tüm Riot ID'ler önerilir; Tab ile tamamlanır.
- **Özel oyun:** Lobi Kur sayfasında ayrı **Özel Oyun Kur** başlığı altında. Önce harita, sonra mod seçilir; Antrenman Modu her zaman listededir.
- **Geri gitme:** Başlık çubuğundaki geri düğmesi, farenin geri tuşu veya Alt+← ile önceki sayfaya ya da açtığın maça/oyuncuya dönebilirsin.
- **Şampiyon seçimi:** Kendi şampiyonun için ipuçları ve rakipte seçilen şampiyonlara karşı Riot'un ipuçları gösterilir.
