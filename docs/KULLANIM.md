# Hexcore — Kullanım Kılavuzu

Hexcore, League of Legends istemcisinin yanında çalışan bir yardımcı uygulamadır. Profilini özelleştirmeni, lobi ve arkadaşlarını yönetmeni, maçlarına ve ganimetine bakmanı sağlar. İstemcinin bu bilgisayardaki kendi API'siyle, Riot Client'la, Riot'un bölgesel maç geçmişi servisiyle ve OP.GG ile U.GG ile konuşur (ayrıntılar `docs/SECURITY.md`'de); oyun belleğini ya da ağ trafiğini okumaz, kod enjekte etmez ve Vanguard ile etkileşime girmez.

## Kurulum

`Hexcore_<sürüm>_x64-setup.exe` dosyasını çalıştır, **Kur**'a tıkla. Yalnızca senin kullanıcı hesabına kurulur ve Başlat menüsüne kısayol ekler. Kurulumdaki **İstemcinin içinde aç** seçeneği işaretli gelir: bunun için Windows bir kez yönetici onayı ister. İşaretini kaldırırsan Hexcore kendi penceresinde açılır; sonradan **Ayarlar → İstemci ve veriler**'dan değiştirebilirsin. Yeni sürümü kurmak için kurulum dosyasını çalıştırman yeterli; hazır ayarların ve ayarların korunur. Kaldırmak için **Windows Ayarları → Uygulamalar**'ı kullan.

Windows 10 veya 11 ve Microsoft Edge WebView2 gerekir (Windows 11'de hazır gelir; eksikse kurulum yükler).

Hexcore'un ekranı boş kalırsa yaklaşık 40 saniye bekle: ekran kartı olmadan yeniden başlayıp kendini onarır. Aynı onarım tepsi simgesinin menüsünde de var.

## İlk açılış

1. Hexcore'u aç. İstemci kapalıysa eski istemcinin giriş ekranına benzeyen bir ekran açılır: arkada istemcinin eski giriş ekranları (2009-2021), hareketli kostümler, şampiyon tanıtımları, Dünya Şampiyonası videoları ve video öyküler döner (sağ alttaki çarktan neyin oynayacağını seçebilir ve video arayabilir, yanındaki ses simgesinden sesi açıp ayarlayabilirsin; "Otomatik değiştir" kapalıyken seçtiğin video kalır; "Fotoğraf veya video ekle" ile kendi dosyalarını da koyabilir, "Yalnızca benimkileri göster" ile yalnız onları oynatabilirsin. Hexcore dosyanın bir kopyasını saklar, listeden kaldırınca yalnızca o kopya silinir), solda giriş paneli durur (kenarındaki tutamaçla gizlenir, başlığındaki oklarla sağa geçer; ikisi de hatırlanır). Eski giriş ekranları 720p oynar, çarktaki "En yüksek video kalitesi" açıkken YouTube'daki en yüksek kalitede.
2. Panelden kullanıcı adı ve şifreyle giriş yapabilir (**Hesabı kaydet** hesabı kaydedilen hesaplara ekler), kayıtlı bir hesaba **Hızlı giriş** ile tek tıkla girebilir (listeyi altındaki okla gizleyebilirsin) ya da **Kaydedilen hesaplar** ile tüm hesaplarını açabilirsin.
3. İstemci zaten açıksa Hexcore onu kendiliğinden bulur. İstemci giriş yapıp yüklenince ekran kalkar ve sayfalar dolar.

Ayarlar sağ üstteki çarktan açılır. Üstteki bölümler (İstemci, Oyun İçi) istemcinin kendi ayarlarıdır ve istemcide de değişir. Sol alttaki **Hexcore** başlığında Hexcore'un çalışmasıyla ilgili iki sayfa vardır:
- **Genel:** dil ("Sistem varsayılanı" Windows dilini izler), Windows ile başlatma, kapatınca tepsiye küçültme, hareketi azaltma ve (Hexcore kendi penceresindeyken) pencere boyutu.
- **İstemci ve veriler:** Hexcore'u istemciye bağlama veya istemciden ayırma (tek düğme), önbellek modu, Profil Analizi'nde açtığın son kaç profilin saklanacağı, saklanan verileri temizleme (hazır ayarlar ve ayarlar silinmez), veri ve günlük klasörleri, güncellemeler.

Hexcore'a ait diğer her şey **Hexcore Ayarları**'ndadır (aşağıda). Aradığını bulmak için **Ayarlarda ara** kutusuna yaz: sonuca tıklayınca Hexcore Ayarları'nda da olsa o ayara gider.

Uygulama tek kopya çalışır: tekrar açmaya çalışırsan mevcut pencere öne gelir. Pencereler ve paneller **Esc** ile kapanır.

## Modüller

Hexcore, istemcinin düzenini birebir izler; menüler istemcide nerede ise orada:
- **Oyna:** doğrudan lobi oluşturma. Şampiyon seçimi başlayınca kendi ekranı açılır.
- **LoL:** Yama Özeti, istemcinin etkinlik sayfaları ve Yama Notları.
- **Araçlar:** Profil Analizi, Senaryo Oluşturucu, Hexcore Ayarları, Şampiyon Bilgileri, Eşya Bilgileri ve Gelişmiş.
- Sağdaki simge sekmeleri: **Koleksiyon** (Koleksiyon, Rünler, Eşyalar), **Ganimet** (Zanaatkârlık, Sunak, İhtişamlı Mağaza), **Mağaza** ve **Sana Özel**.
- **Profil** sağ üstteki oyuncu kartından açılır: Genel Bakış, İddialar, Maç Geçmişi, Dereceli, Önemli Anlar ve Özelleştir.
- **Davranış Durumu** paneli, kartındaki takdir simgesinden veya profilindeki Takdir bölümünden açılır: takdir seviyen, aktif cezaların ve ödüllerin. Üstteki beş işaretin üzerine gelince her seviyenin ne getirdiğini görürsün.
- Sağ sütunda arkadaşlar ve sohbet; altta görevler (istemcinin Hedefler penceresi), sesli sohbet, Discord ve sürüm.
- Sağ üstteki hesap düğmesi **Hesaplar** penceresini, çark **Ayarlar**'ı açar.

Aşağıdaki bölümler özellikleri anlatır; bazı başlıklar eski sayfa adlarını taşır (Profil Stüdyosu artık Profil › Özelleştir, Ganimet Yöneticisi Ganimet › Üretim, Maç Geçmişi Profil › Maç Geçmişi; Profil Analizi Araçlar altında).

### Hexcore Ayarları (Araçlar)

- **Genel Bakış:** sayfa burada açılır. Otomasyon ve Discord'un durumu, en çok kullanılan sekiz anahtar ve temalar. Soldaki menüde her bölümün altında şu anki durumu yazar.
- **Görünüm:** hazır temalar ya da kendi rengin, sayfaların arkasındaki görsel (kendi fotoğrafın veya videon, karartmasıyla), istemcinin kendi arka planları, 4K kostüm görselleri, açılış sesleri ve açılışta oynayacak kendi videon.
- **Otomasyon:** otomatik seçenekler, otomasyon profilleri, koridora göre listeler ve zamanlayıcılar. Bir profile mod seçersen o modda lobi kurulunca kendiliğinden o profile geçilir.
- **Şampiyon seçimi:** seçim başlayınca sayfayı açma, ARAM'da bekleme süresi dolmadan tıkladığın kartı alma, gizli takım arkadaşları, oyun sürerken canlı oyun paneli.
- **Sosyal:** Discord durumu, gelen davetler, bildirimler, hesap bilgisini gizleme, arkadaş satırı renkleri.
- **Troll:** arkadaşlarına küçük şakalar yaparsın (aynı mesaj, papağan, davet yağmuru…). **Önce dene** hiçbir şey göndermeden şakanın nasıl görüneceğini gösterir. Bir şakada en fazla 20 mesaj veya 10 davet gider. **Şaka ayarları** kutusundan bu sayıları azaltabilir, bekleme sürelerini değiştirebilirsin (en az: mesajlar arası 0,25, davetler arası 0,5 saniye). Arkadaşın "dur" veya "yeter" yazarsa veya çevrimdışı olursa şaka biter. Arkadaşına sağ tıklayıp **Trolle** diyerek de bu bölümü açabilirsin. Riot bunları spam sayabilir; sorumluluk sende.
- **Hesaplar:** her hesabın kendi teması ve otomasyon profili.
- **Yedekleme:** Hexcore ayarlarını dosyaya kaydetme ve istediğin bölümleri geri yükleme. Hesaplar, şifreler ve sohbetler dosyaya girmez.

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
Profil arka planın, simgen, seviyen ve dereceli derecelerin. Arama kutusunun yanındaki dişli arka plan seçiciyi açar; oradaki **Hep en çok oynadığım şampiyon** açıkken arka plan son 20 oyununa göre kendiliğinden değişir (elle bir arka plan seçince kapanır). Derecenin üstündeki soru işareti **Dereceli nedir?** penceresini açar.
- Adının yanındaki kalemle Riot ID'ni değiştirebilirsin. Değişiklikten sonra Riot ID **90 gün** boyunca tekrar değiştirilemez; uygulama bunu söyleyip onayını ister.

- **Kimliğini Kişiselleştir**: sancağındaki simgeye, unvana, sembollere veya sancağın kendisine tıklayınca istemcideki pencere açılır. Simgeler, Çerçeveler, Semboller, Unvanlar ve Sancaklar sekmelerinde seçtiklerin soldaki sancakta hemen görünür, pencereyi kapatınca kaydedilir. **Değişiklikleri geri al** seçimleri siler; bir sembolü yuvasından çıkarmak için yuvaya sağ tıkla. Sahip olmadığın simgeler ve diğer seçenekler Profil Stüdyosu'nda.
- Arka plan seçicide kostümleri aşama, set veya şampiyona göre başlıklar altında dizebilirsin.

### Profil › Dereceli
Kendi liginle açılır: kümeler, ligdeki yerin ve kümendeki oyuncular (Riot yalnızca kendi kümeni gösterir). Soldaki menüden sunucunun Ustalık, Üstatlık ve Şampiyonluk sıralamalarına geçilir. Arama kutusuna `Ad#ETİKET` yazıp Enter'a basınca oyuncu bulunduğu aşamada gösterilir; **Beni bul** kendi satırına götürür. Bir satıra sağ tıklayınca menüsü açılır.

### Profil › Önemli Anlar
Oyun tekrarlarından kaydettiğin klipler: izle, yeniden adlandır, klasöründe göster veya sil. Silmek dosyayı da siler.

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
- **Neden sıraya giremiyorum:** düğmenin üstündeki satır nedeni ve ilgili oyuncuyu yazar; ceza varsa düğmede geri sayar. Diğer uyarılar yanındaki simgelerdedir.
- **Gruptaki oyuncular:** üzerine gelince kartı, sağ tıklayınca menüsü açılır (profil, grup sahipliği, davet yetkisi, atma, engelleme).
- **Davet:** arama kutusuna `Ad#ETİKET` yazarak arkadaşın olmayanları da davet edebilirsin.
- **Mod seçimi:** kilitli modun üzerine gelince nedeni, adının yanındaki simgelerde ne kazandırdığı görünür.
- **Özele Katıl:** açık özel oyunları listeler; arar, süzer, şifre sorar. Göz düğmesi izleyici olarak katar, **Turnuva kodu** kodla katılır.
- **Özel oyun:** istemcinin sunduğu her özel modu (Sihirdar Vadisi kapalı/sıralı seçim, hepsi rastgele, turnuva çekilişi, ARAM ve diğerleri, Antrenman Modu) lobi adı, şifre, takım boyutu ve izleyici ayarıyla kur. Lobide mavi ve kırmızı takımı görür, bot ekleyip çıkarabilir ve **Oyunu başlat** ile başlatabilirsin. **Katıl** ile takım değiştirir, **İzle** ile izleyici olursun (oyunda başka bir oyuncu varsa). Aynı bot iki kez seçilince veya rolüne uymayınca uyarır.
- Şampiyon seçimindeyken **Ayrıl** düğmesi şampiyon seçimini bozar. Riot'un olağan cezası uygulanır (sıra kilidi, derecelide LP kaybı); uygulama bunu söyleyip onay ister. İstemcinin çıkışa izin vermediği modlarda (örneğin ARAM: Kargaşa) istemci, oturum kapatılarak düzgünce kapatılır (bu şampiyon seçimini bitirir) ve kapalı kalır; Hexcore'un giriş ekranı gelir.

### Şampiyon Seçimi
Seçimler, ön seçimler, yasaklar ve sayaç canlı görünür. **Şampiyon seçimini boz** onay ister. Bir şampiyonun üzerinde bekleyince kartı açılır; sağ tıkla koridora göre favori seçersin. Yazmaya başlayınca arama yapılır, oklarla gezilir, Enter seçer ama yasaklamaz ve kilitlemez.

**Otomasyon** (Hexcore Ayarları › Otomasyon ve şampiyon seçimindeki Hexcore araçları; hepsi varsayılan kapalı): maçı kabul etme, yasaklama, seçme ve kilitleme, büyüler, rünler, eşya seti ve sohbet mesajı. Riot bu tür otomasyonu yasaklamaz ama hoş da karşılamaz; açmadan önce uyarıyı oku.

**Zamanlayıcılar** (Hexcore Ayarları › Otomasyon, sen başlatana kadar kapalı):
- **Sırayı başlat:** süre dolunca içinde olduğun lobinin sırasını başlatır.
- **Lobi kur:** süre dolunca seçtiğin modda lobi kurar, konumlarını ayarlar ve istersen sırayı başlatır.
- Aynı anda biri çalışır. Geri sayım her sayfada arkadaş listesinin üstünde görünür; çarpıyla iptal edilir.
- Şampiyon seçimi ya da oyun başlarsa, istemci veya Hexcore kapanırsa ya da bilgisayar uykudayken süre geçerse zamanlayıcı iptal olur.

### Rün Sayfaları
Rün sayfalarını gör, düzenle, yeni sayfa oluştur, sil ve etkin sayfayı değiştir. Bir rünün ne yaptığını görmek için üzerine gel. Yeni sayfa yalnızca boş rün sayfası yuvan varsa oluşturulabilir.

**Otomatik rünler** (Hexcore Ayarları › Otomasyon, varsayılan kapalı): şampiyonuna, koridor rakibine ve iki takımın seçimlerine en uygun rünleri, bulunamazsa istemcinin önerdiklerini boş yuva gerektirmeyen geçici "Hexcore" sayfasına yazar. Kendi sayfalarının üzerine asla yazmaz. Yeni şampiyonlar göründükçe rünler güncellenir; kendin bir sayfa seçersen ona dokunmaz. Rün penceresindeki "Bu seçim için" sekmesi en fazla üç sayfa gösterir (meta, rakibine karşı, iki takıma göre) ve nedenini yazar.

### Arkadaşlar
Gruplar, arama, filtreler (çevrimiçi, oynuyor, tümü, çevrimdışı), derece ve oynadığı şampiyon.
- Bir arkadaşı silmek için üzerine gelip sil düğmesine bas (onay ister).
- **Tüm arkadaşları sil**, yanlışlıkla basılmasın diye arkadaş sayını yazmanı ister ve ilerlemeyi gösterir.
- Gelen istekleri reddedebilir, gönderdiğin istekleri iptal edebilirsin.
- **Notlar:** bir arkadaşın üzerine gelip not simgesine tıklayarak not ekle veya düzenle. Not, adının altında görünür ve aramada da kullanılır.
- **Satır rengi:** bir arkadaşa sağ tıklayıp **Satır rengi** ile isminin arkasına istediğin rengi koy. Rengi yalnızca sen görürsün; **Renksiz** kaldırır.
- **Emoji:** her sohbet kutusunun sağındaki gülen yüz emoji penceresini açar: arama, son kullandıkların, emojiler ve oyunun ifadeleri. İfadeler `:poro:` gibi bir kodla gider; Hexcore kullananlar resmini, diğerleri kodunu görür. Kodu elle de yazabilirsin.
- **Engellenenler:** arkadaş ekleme penceresinin ikinci sekmesinde engellediğin herkesi görür, aratır ve engelini kaldırırsın.
- **Raporla:** oyun sonu tablosunda, maç ayrıntılarında ve son oynadıklarında bir oyuncuya sağ tıklayıp **Raporla** de: istemcinin rapor penceresi açılır, en fazla üç sebep seçilir. Maç ayrıntılarından yalnızca oynadığın ve son 5 gündeki maçlar raporlanır. Bir arkadaşın sohbetini, sana mesaj yazdıysa, sağ tık menüsünden ya da sohbet penceresinin üstündeki düğmeden raporlayabilirsin; konuşma Riot'a gönderilir.
- **Klasörler:** **Yeni klasör** ile klasör oluştur; klasör başlığındaki kalem ve çöp kutusuyla yeniden adlandır veya sil (içindeki arkadaşlar Genel'e taşınır, kimse silinmez). Bir arkadaşın üzerine gelince çıkan listeden onu başka bir klasöre taşıyabilirsin. Değişiklikler istemcide hemen görünür.

> Silinen bir arkadaşı geri eklemek için yeni bir arkadaşlık isteği göndermen gerekir.

### Maç Geçmişi
Profil › Maç Geçmişi istemcideki gibi son 20 oyununu gösterir. Bir maça tıklayınca ayrıntıları açılır: altın grafiği, dakika dakika görevler ve katletmeler, harita, skor tablosu, istatistikler, grafikler ve rünler. Sağdaki bir şampiyona tıklarsan yalnızca onunla oynadıkların listelenir.

Profil › İddialar istemcideki gibi kategorileri, mihenk taşlarını ve grupları gösterir. Seviye simgelerinden birine tıklayınca iddialar aşamaya göre sıralanır. Sol alttaki beş iddia seviye atlamaya en yakın olanlardır. Sağ üstteki harita simgeleri yalnızca o haritanın iddialarını bırakır. Şampiyon, kostüm veya eşya toplatan bir iddiaya tıklayınca neyin eksik olduğu açılır.

Maç ayrıntılarındaki büyüteç, maçı Araçlar › Profil Analizi'nde açar. Orada son maçlarının kazanma oranı, KDA'sı, dakika başı CS'i, ortalama hasarı ve görüşü de var. Sıra, şampiyon ve sonuca göre filtrelenir; bir maça tıklayınca iki takımın 10 oyuncusu; sihirdar büyüleri, ana rün, ikincil yol ve eşyalarıyla birlikte açılır. Bir oyuncu adına sağ tıklayıp profilini açabilirsin. Maç ayrıntılarında sağ tıklama menüsünden oyuncunun eşyalarını set olarak da yükleyebilirsin. İstemci yalnızca son 20 maçı verir; daha eskisi istemciden alınamıyor.

### Canlı oyun
Oyundayken istemciye döndüğünde (alt-tab) oyun ekranında iki takım açık durur. Her oyuncuda aşaması, oynadığı şampiyondaki kazanma oranı ve KDA'sı, ustalığı, son maçları ve kiminle birlikte sıraya girdiği yazar. Soldaki kutuda takımın ortalaması ve hasar dağılımı var. Bir oyuncuya tıklayınca Profil Analizi'nde açılır; **OYNA** düğmesi seni oyun ekranına geri götürür. Adını gizleyen oyuncular gizli kalır. Paneli **Hexcore Ayarları → Şampiyon seçimi → Oyun sürerken** bölümünden kapatabilirsin.

Başka birinin maçını görmek için onu Profil Analizi'nde aç ve **Canlı oyun**'a bas. Oyuncu maçtaysa düğme "Şu an oyunda" yazar.

### Profil Analizi
Profil kartındaki **Karşılaştır** bir oyuncuyu ikinci biriyle bu sezonun sayılarında yan yana koyar, **Bu hafta** son yedi günü önceki haftayla karşılaştırır.

Riot ID (`Ad#ETİKET`) ile oyuncu ara: derece, son maçlar ve şampiyon istatistikleri. Başka sunuculardaki oyuncular ve istemci kapalıyken yapılan aramalar OP.GG ve U.GG üzerinden gelir. Son açtığın 10 profil bu bilgisayarda saklanır: hemen açılır, yenileyince yalnızca yeni maçlar indirilir. Sayıyı **Ayarlar → İstemci ve veriler → Saklanan profiller**'den değiştirebilirsin.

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

- **Sandık açma:** sandığa tıkla, kendi sahnesi açılır: **Aç** ya da **10 Tane Aç**. Başlığın yanındaki soru işareti içindekileri ve çıkma ihtimallerini gösterir. Çıkan ödülü ganimetine ekleyebilir ya da kalıcı olarak açabilirsin.
- **Üretim:** birden fazla malzeme isteyen tariflerde her malzemeden kaç tane olduğu görünür; adedi seçip hepsini tek seferde üretebilirsin.
- **Toplu ayrıştırma:** kategoriye göre neyi ayrıştırabileceğini önerir, kazanacağın özü toplar ve başlamadan önce sorar. Ayrıştırma geri alınamaz.
- **Ganimet aşamaları:** bazı sandıklar açtıkça ödül verir; ilerlemen, sıradaki ödüller ve kalan süre sandığın altında durur.
- **Sunak:** afişler, tüm ödüller ve ihtimalleri, garanti ödüle kalan çağırma sayısı, 1 ya da 10 çağırma. Yeterli Kadim Kıvılcımın yoksa satın alma penceresi açılır; bu gerçek RP harcar.
- **Yeniden döndürme:** **Seç** moduna geç, tam olarak 3 kostüm parçası ya da 3 şampiyon parçası seç ve **Yeniden döndür**'e bas.

### Kostüm Koleksiyonu (Ganimet Yöneticisi → Kostümler)
Toplam ve şampiyon başına sahip olduğun kostümler, eksikler ve son edindiklerin (tarihleriyle). Şampiyona tıklayınca tüm kostümleri açılır; sahip olmadıkların soluk görünür.

### Mağaza
İstemcinin mağazası, ağır mağaza penceresi açılmadan: İndirimde, Şampiyonlar, Kostümler, Renkler, Sihirdar simgeleri, Totem görünümleri, İfadeler, Ebediler ve İhtişamlı Mağaza (öne çıkanlar ile hesabına özel günlük, haftalık ve iki haftalık ürünler). Arama, para birimi ve sıralama (en yeni, fiyat, isim A–Z / Z–A) seçenekleri var. Birden fazla ürünü sepete ekleyip tek seferde alabilirsin; onaydan önce toplam tutar ve kalan bakiyen gösterilir. Mağaza alımları geri alınamaz.

**RP Satın Al** (cüzdandaki + da açar) ve **Kodları Kullan**, istemcideki gibi Riot'un kendi ödeme sayfasını ayrı bir pencerede açar. Kart bilgilerin ve kodların yalnızca Riot'a gider, Hexcore bunları görmez.

Hesaplar'da bir hesabın **İhtişamlı mağaza** sekmesindeki **Mağazada aç** düğmesi, o hesabın İhtişamlı Mağazasını açar. Hesap açık değilse önce ona giriş yapmayı önerir ve giriş bitince yönlendirir.

### Mavi Öz Yardımcısı (Mağaza içinde)
Mavi Öz bakiyen, sahip olmadığın şampiyonlar ve fiyatları (parçan varsa parçayla açma bedeli) ve zaten sahip olduğun şampiyonların parçalarının değeri. Şampiyonları seçip buradan açabilirsin; parçan daha ucuzsa parça kullanılır.

> Öze dönüştürme ve diğer üretim işlemleri **geri alınamaz**. Uygulama her işlemden önce ne harcanacağını ve ne kazanılacağını gösterip onay ister.

## Verilerin nerede saklanır?

Hazır ayarlar, favoriler, profil geçmişi, ayarlar ve kayıtlı hesaplar yalnızca bu bilgisayarda, uygulamanın kurulduğu klasördeki `data` klasöründe tutulur; AppData'ya veya başka bir yere bir şey yazılmaz. Hiçbir sunucuya gönderilmez. Güncellemeler bu klasöre dokunmaz; kaldırırken "Uygulama verilerini sil" işaretlenirse o da silinir. Uygulama günlükleri `data\logs` klasöründedir ve parola ya da oturum bilgisi içermez. Kayıtlı parolalar ve oturumlar Windows hesabına bağlı olarak şifrelenir; klasör başka bir bilgisayara kopyalanırsa onlar açılamaz.

## Hata bildirme

**Ayarlar › İstemci ve veriler › Hatayı bildir** (bir sayfa çökerse oradaki kutuda da var) bir rapor hazırlar: ne olduğunu yazarsın, Hexcore sürümleri ve günlüğünün son 300 satırını ekler. Klasör yolları, Windows kullanıcı adın, Riot ID'ler, kayıtlı hesaplarının adları, kimlik numaraları ve anahtarlar kendiliğinden çıkarılır; Rose, otomasyon ve trol satırları sen işaretlemedikçe girmez. Metni göndermeden önce gözden geçirip değiştirebilirsin.

**Kopyala ve GitHub'ı aç** günlüğü panoya kopyalar ve GitHub'da doldurulmuş bir form açar. Günlüğü oradaki kutuya yapıştırıp formu kendin gönderirsin; Hexcore kendisi hiçbir şey göndermez. Kayıt herkese açıktır ve GitHub hesabı ister. Hesabın yoksa raporu dosyaya kaydedebilirsin.

## Sorun giderme

| Sorun | Çözüm |
|---|---|
| İstemci algılanmadı | İstemcinin açık olduğundan emin ol; Hexcore onu birkaç saniye içinde kendiliğinden bulur. |
| Görseller yüklenmiyor | İnternet bağlantını kontrol et; görseller CommunityDragon ve Data Dragon'dan gelir. |
| Bir değişiklik uygulanmadı | Bildirim merkezindeki hata mesajına bak. İstemci bazı değişiklikleri reddedebilir (ör. sahip olunmayan simge). |
| Bir modül hata verdi | Diğer modüller etkilenmez; **Modülü yeniden yükle**'ye bas. |

Hexcore, Riot Games tarafından onaylanmamıştır ve Riot Games'in ya da League of Legends'ın üretiminde veya yönetiminde resmi olarak yer alan kişilerin görüşlerini yansıtmaz.

## Sürüm notları

Her sürümün yenilikleri uygulamada, sosyal sütunun altındaki sürüm numarasına tıklayınca açılan pencerede yazar. Uygulama açılırken yeni sürüm olup olmadığına bakar (Ayarlar → İstemci ve veriler'den kapatılabilir); yeni sürüm varsa kurmadan önce onayını ister ve güncellemenin imzası doğrulanır.
