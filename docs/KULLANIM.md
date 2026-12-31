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

Bütün ayarlar sağ üstteki çarktan açılan tek penceredir. Üstünde üç sekme var: **Hexcore**, **İstemci** ve **Oyun İçi**. Son ikisi istemcinin kendi ayarlarıdır, istemcide de değişir ve giriş yapınca açılır. **Bütün ayarlarda ara** kutusu üçünde birden arar, sonuca tıklayınca o ayara gider. Hexcore sekmesinin bölümleri aşağıda.

Uygulama tek kopya çalışır: tekrar açmaya çalışırsan mevcut pencere öne gelir. Pencereler ve paneller **Esc** ile kapanır.

## Modüller

Hexcore, istemcinin düzenini birebir izler; menüler istemcide nerede ise orada:
- **Oyna:** doğrudan lobi oluşturma. Şampiyon seçimi başlayınca kendi ekranı açılır.
- **LoL:** Yama Özeti, istemcinin etkinlik sayfaları ve Yama Notları.
- **Araçlar:** Profil Analizi, Senaryo Oluşturucu ve Otomasyon (Şakamatik de bunun içinde).
- Sağdaki simge sekmeleri: **Clash**, **Koleksiyon** (Koleksiyon, Rünler, Eşyalar), **Ganimet** (Zanaatkârlık, Sunak, İhtişamlı Mağaza), **Mağaza** ve **Sana Özel Mağaza**.
- **Profil** sağ üstteki oyuncu kartından açılır: Genel Bakış, İddialar, Karşılaşmalar, Dereceli, Önemli Anlar ve Özelleştir.
- **Davranış Durumu** paneli, kartındaki takdir simgesinden veya profilindeki Takdir bölümünden açılır: takdir seviyen, etkin cezaların ve ödüllerin. Üstteki beş işaretin üzerine gelince her seviyenin ne getirdiğini görürsün. Etkin bir cezan varsa arkadaş listesinin üstünde kırmızı bir kutu, kaç oyun ya da ne kadar süre kaldığını yazar; tıklayınca bu panel açılır.
- Sağ sütunda arkadaşlar ve sohbet; altta görevler (istemcinin Hedefler penceresi), sesli sohbet, Discord ve sürüm.
- Sağ üstteki hesap düğmesi **Hesaplar** penceresini, çark **Ayarlar**'ı açar.

Aşağıdaki bölümler özellikleri anlatır; bazı başlıklar eski sayfa adlarını taşır (Profil Stüdyosu artık Profil › Özelleştir, Ganimet Yöneticisi Ganimet › Üretim, Karşılaşmalar Profil › Karşılaşmalar; Profil Analizi Araçlar altında).

### Hexcore ayarları (Ayarlar › Hexcore)

- **Görünüm:** hazır temalar ya da kendi rengin, sayfaların arkasındaki görsel (kendi fotoğrafın veya videon, karartmasıyla), istemcinin kendi arka planları, 4K kostüm görselleri, açılış sesleri ve açılışta oynayacak kendi videon.
- **Otomasyon:** otomatik seçenekler, koridora göre listeler ve zamanlayıcı. Aynı ayarlar **Araçlar › Otomasyon**'da ve şampiyon seçimindeki **Otomasyon** düğmesinde de var.
- **Şampiyon seçimi:** seçim başlayınca sayfayı açma, ARAM'da bekleme süresi dolmadan tıkladığın kartı alma (ARAM: Şamata'da tıkladığın değiştirme isteğini gönderme de), gizli takım arkadaşları, oyun sürerken canlı oyun paneli.
- **Sosyal:** Discord durumu, gelen davetler, bildirimler, hesap bilgisini gizleme, arkadaş satırı renkleri.
- **Yedekleme:** Hexcore ayarlarını dosyaya kaydetme ve istediğin bölümleri geri yükleme. Hesaplar, şifreler ve sohbetler dosyaya girmez.
- **Rose:** özel modlar ve Rose'un kendi ayarları.
- **Uygulama ve Veri:** dil, Windows ile başlatma, tepsiye küçültme, hareketi azaltma, pencere boyutu, Hexcore'u istemciye bağlama veya ayırma, önbellek modu, saklanan veriler ve klasörler.
- **Güncellemeler:** Hexcore'un güncel olup olmadığı, son ve sıradaki denetim. Hexcore açılışta ve saatte bir kendisi denetler; yeni sürüm çıkınca çarkta küçük bir işaret belirir.

### Şakamatik (Araçlar › Otomasyon)
Arkadaşlarına küçük şakalar yaparsın (aynı mesaj, papağan, davet yağmuru…). **Önce dene** hiçbir şey göndermeden şakanın nasıl görüneceğini gösterir. Bir şakada en fazla 50 mesaj veya 30 davet gider (başlangıçta 20 ve 10). **Şaka ayarları** kutusundan bu sayıları ve bekleme sürelerini değiştirebilirsin (en az: mesajlar arası 0,25, davetler arası 0,5 saniye). Şaka; sen durdurunca, sınırı dolunca veya arkadaşın çevrimdışı olunca biter. Arkadaşının yazdıkları şakayı durdurmaz. Arkadaşına sağ tıklayıp **Trolle** diyerek de bu sayfayı açabilirsin. Riot bunları spam sayabilir; sorumluluk sende.

### Eşyalar (Koleksiyon › Eşyalar)
Solda bütün eşyalar durur; oyun moduna, türe ve özelliklere göre süzebilirsin. Sağda dört görünüm var: **Eşya setlerim**, **Eşya** (özellikler, tarif, yama geçmişi), **Dizilim** (altı eşyanın toplam özellikleri ve altın verimliliği) ve **Yama değişiklikleri**. Bir set açıkken eşyayı bloğa sürükle ya da sağ tıkla.

Oyun içi mağazada görünen özel eşya setlerin, istemcideki ekranla aynı düzende.
- Eşyaları bloklara sürükle ya da sağ tıkla; blokları taşı, adlandır, sil. **Kaydet**'e basana kadar istemciye bir şey yazılmaz.
- Setleri panoya veya dosyaya aktarabilir, başkasınınkini yükleyebilirsin.
- **Bana Set Öner:** şampiyon, harita ve koridor seç; Hexcore bu yamanın en başarılı eşyalarından hazır bir set oluşturup düzenleyicide açar.

### Yama Özeti (LoL)
En çok oynadığın ve favorilediğin şampiyonlarla kullandığın eşyalara bir yamada ne olduğunu gösterir.
- Oynadığın her modun kendi sekmesi vardır; o moda özel değişiklikler de orada yazar. Her değişikliğin yanında hangi modda, hangi şampiyonla ve en son ne zaman kullandığın görünür. Bir iki kez kullandığın eşyalar ayrı durur.
- Güçlendi / zayıfladı işareti resmî yama notlarındaki sayılardan çıkarılır; notun kendisi kartta yazar.
- Sağ üstten eski yamaları seçebilir, **Tüm notlar** ile Yama Notları'na geçebilirsin.

### Dereceli (LoL)
İstemcinin Dereceli sayfası: sezonun bitmesine kalan süre, sezon ödülü ve Riot'un duyuruları. Üstteki iki kart Tek/Çift ve Esnek dereceni gösterir; tıklayınca o sıranın sıralaması açılır. **Dereceli Oyna** oyun seçimini Dereceli işaretli olarak açar.

### Clash
- **Merkez:** sıradaki turnuva, aşamalara göre kesinleştirme saatleri, biletlerin ve Zafer Puanın. **Takım Oluştur** ile takım kurarsın. **Geçmiş**'te eski turnuvaların durur; birine tıklayınca maçları açılır.
- **Takım:** oyuncu davet et (kaptan değilsen öner), konumunu ve biletini seç, sonra **Kesinleştir**. Kaptan kalem simgesinden takımın adını, etiketini ve logosunu değiştirir, üç noktadan oyuncu atar veya kaptanlığı devreder. Kesinleştir düğmesi kapalıysa neyin eksik olduğu altta yazar.
- **Takım Bul:** takımın yokken oyuncu arayan takımları listeler. **Serbest Oyuncu**'yu açarsan takımlar da seni bulabilir.
- **Grup:** turnuva başlayınca eşleşme ağacı ve sıradaki rakibin. Bir takıma tıklayınca oyuncuları ve en çok oynadıkları şampiyonlar açılır.
- **Galipler:** geçmiş turnuvaları kazanan takımlar. **Ödüller:** kupaların, sancakların ve logoların.
- Clash davetleri sosyal sütunda oyun davetlerinin altında çıkar.
- Planlanmış turnuva yokken Merkez'de bölgendeki son turnuva ve kazananları görünür. Geçmiş'teki bir maça tıklayınca detayları açılır.
- Takımın varsa Hexcore kesinleştirme başlamadan 15 dakika önce ve başladığında haber verir (Ayarlar › Sosyal'den kapatılabilir).

Clash için hesabında doğrulanmış bir cep telefonu numarası olmalı. Yoksa sayfada bir uyarı çıkar ve **Hesabını doğrula** seni Riot'un hesap sayfasına götürür.

### Profil › Genel Bakış
Profil arka planın, simgen, seviyen ve dereceli derecelerin. Arama kutusunun yanındaki dişli arka plan seçiciyi açar; oradaki **Her zaman en çok oynadığım şampiyonu göster** açıkken arka plan son 20 oyununa göre kendiliğinden değişir (elle bir arka plan seçince kapanır). Derecenin üstündeki soru işareti **Dereceli nedir?** penceresini açar.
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
Lobi oluştur, oyuncuları ve konumları gör, çevrimiçi arkadaşlarını tek tek veya **Hepsini davet et** ile davet et, sıraya gir veya sıradan çık.
- **Neden sıraya giremiyorum:** düğmenin üstündeki satır nedeni ve ilgili oyuncuyu yazar; ceza varsa düğmede geri sayar. Diğer uyarılar yanındaki simgelerdedir.
- **Gruptaki oyuncular:** üzerine gelince kartı, sağ tıklayınca menüsü açılır (profil, grup sahipliği, davet yetkisi, atma, engelleme).
- **Davet:** arama kutusuna `Ad#ETİKET` yazarak arkadaşın olmayanları da davet edebilirsin.
- **Mod seçimi:** kilitli modun üzerine gelince nedeni, adının yanındaki simgelerde ne kazandırdığı görünür.
- **Özele Katıl:** açık özel oyunları listeler; arar, süzer, şifre sorar. Göz düğmesi izleyici olarak katar, **Turnuva kodu** kodla katılır.
- **Tam Gaz:** seçim penceresi istemcideki gibidir. Satırdaki konuma, büyülere veya rünlere tıklayıp değiştir, ortadaki okla iki seçimin yerini değiştir. Altta önerilen rünler, rün düzenleyici, rün sayfası ve totem kostümü var. Düzenleyicide **Kaydet** o rün sayfasını da değiştirir; kendi sayfana dokunmadan denemek için **+** ile yeni sayfa aç.
- **Özel oyun:** istemcinin sunduğu her özel modu (Sihirdar Vadisi kapalı/sıralı seçim, hepsi rasgele, turnuva çekilişi, ARAM ve diğerleri, Antrenman Modu) lobi adı, şifre, takım boyutu ve izleyici ayarıyla kur. Lobide mavi ve kırmızı takımı görür, bot ekleyip çıkarabilir ve **Oyunu başlat** ile başlatabilirsin. **Katıl** ile takım değiştirir, **İzle** ile izleyici olursun (oyunda başka bir oyuncu varsa). Aynı bot iki kez seçilince veya rolüne uymayınca uyarır.
- Şampiyon seçimindeyken **Ayrıl** düğmesi şampiyon seçimini bozar. Riot'un olağan cezası uygulanır (sıra kilidi, derecelide LP kaybı); uygulama bunu söyleyip onay ister. İstemcinin çıkışa izin vermediği modlarda (örneğin ARAM: Şamata) istemci, oturum kapatılarak düzgünce kapatılır (bu şampiyon seçimini bitirir) ve kapalı kalır; Hexcore'un giriş ekranı gelir.

### Şampiyon Seçimi
Seçimler, ön seçimler, yasaklar ve sayaç canlı görünür. **Şampiyon seçimini boz** onay ister. Bir şampiyonun üzerinde bekleyince kartı açılır; sağ tıkla koridora göre favori seçersin. Yazmaya başlayınca arama yapılır, oklarla gezilir, Enter seçer ama yasaklamaz ve kilitlemez.

**Otomasyon** (Ayarlar › Otomasyon ve şampiyon seçimindeki Hexcore araçları; hepsi varsayılan kapalı): maçı kabul etme, yasaklama, seçme ve kilitleme, büyüler, rünler, eşya seti ve sohbet mesajı. ARAM ve ARAM: Şamata'da listendeki şampiyonları ya da en çok oynadığın (ustalık puanına göre) 15 veya 20 şampiyonu, kartlarında veya yedek havuzunda çıktığında hemen alabilir; ikisi de açıksa önce listene bakar, elle değiştirirsen o maçta bir daha karışmaz. Riot bu tür otomasyonu yasaklamaz ama hoş da karşılamaz; açmadan önce uyarıyı oku.

**Sıraya daha sonra gir** (otomatik kabulün altında, sen başlatana kadar kapalı):
- Süreyi ve modu seç: dolunca o modda lobi kurulur, konumların ayarlanır ve sıraya girilir. İstersen yalnızca lobiyi kurar.
- **Bulunduğum lobi**'yi seçersen açık olan lobinin sırasını başlatır.
- Geri sayım her sayfada arkadaş listesinin üstünde görünür; çarpıyla iptal edilir.
- Şampiyon seçimi ya da oyun başlarsa, istemci veya Hexcore kapanırsa ya da bilgisayar uykudayken süre geçerse zamanlayıcı iptal olur.

### Rün Sayfaları
Rün sayfalarını gör, düzenle, yeni sayfa oluştur, sil ve etkin sayfayı değiştir. Bir rünün ne yaptığını görmek için üzerine gel. Yeni sayfa yalnızca boş rün sayfası yuvan varsa oluşturulabilir.

**Otomatik rünler** (Ayarlar › Otomasyon, varsayılan kapalı): şampiyonuna, koridor rakibine ve iki takımın seçimlerine en uygun rünleri, bulunamazsa istemcinin önerdiklerini boş yuva gerektirmeyen geçici "Hexcore" sayfasına yazar. Kendi sayfalarının üzerine asla yazmaz. Yeni şampiyonlar göründükçe rünler güncellenir; kendin bir sayfa seçersen ona dokunmaz. Rün penceresindeki "Bu şampiyon seçimi için" sekmesi en fazla üç sayfa gösterir (meta, rakibine karşı, iki takıma göre) ve nedenini yazar.

### Arkadaşlar
Gruplar, arama, filtreler (çevrimiçi, oynuyor, tümü, çevrimdışı), derece ve oynadığı şampiyon.
- Bir arkadaşı silmek için sağ tıklayıp **Arkadaşlıktan Çıkar/Engelle** de (onay ister).
- **Tüm arkadaşları çıkar**, yanlışlıkla basılmasın diye arkadaş sayını yazmanı ister ve ilerlemeyi gösterir.
- Gelen istekleri reddedebilir, gönderdiğin istekleri iptal edebilirsin.
- **Notlar:** bir arkadaşa sağ tıklayıp **Not Ekle** de. Not, oyuncu kartında görünür ve aramada da kullanılır.
- **Satır rengi:** bir arkadaşa sağ tıklayıp **Satır rengi** ile isminin arkasına istediğin rengi koy. Rengi yalnızca sen görürsün; **Renksiz** kaldırır.
- **Emoji:** her sohbet kutusunun sağındaki gülen yüz emoji penceresini açar: arama, son kullandıkların, emojiler ve oyunun ifadeleri. İfadeler `:poro:` gibi bir kodla gider; Hexcore kullanan oyuncular görseli, diğerleri kodunu görür. Kodu elle de yazabilirsin.
- **Engellenenler:** arkadaş ekleme penceresinin ikinci sekmesinde engellediğin herkesi görür, aratır ve engelini kaldırırsın.
- **Raporla:** oyun sonu tablosunda, maç ayrıntılarında ve son oynadıklarında bir oyuncuya sağ tıklayıp **Raporla** de: istemcinin rapor penceresi açılır, en fazla üç sebep seçilir. Maç ayrıntılarından yalnızca oynadığın ve son 5 gündeki maçlar raporlanır. Bir arkadaşın sohbetini, sana mesaj yazdıysa, sağ tık menüsünden ya da sohbet penceresinin üstündeki düğmeden raporlayabilirsin; konuşma Riot'a gönderilir.
- **Klasörler:** sütunun üstündeki düğmeyle klasör oluştur; klasöre sağ tıklayıp yeniden adlandır veya sil (içindeki arkadaşlar Genel'e taşınır, kimse silinmez). Arkadaşını başka bir klasöre sürükleyip bırakabilirsin.
- **Bildirim:** Hexcore da istemci de önde değilken bir arkadaşın yazınca ya da davet edince Windows bildirimi gelir. Oyundayken ve sessizdeki sohbetler için gelmez (Ayarlar › Sosyal).

> Silinen bir arkadaşı geri eklemek için yeni bir arkadaşlık isteği göndermen gerekir.

### Karşılaşmalar
Profil › Karşılaşmalar istemcideki gibi son 20 oyununu gösterir. Bir maça tıklayınca ayrıntıları açılır: altın grafiği, dakika dakika görevler ve katletmeler, harita, skor tablosu, istatistikler, grafikler ve rünler. Sağdaki bir şampiyona tıklarsan yalnızca onunla oynadıkların listelenir.

Profil › İddialar istemcideki gibi kategorileri, mihenk taşlarını ve grupları gösterir. Seviye simgelerinden birine tıklayınca iddialar aşamaya göre sıralanır. Sol alttaki beş iddia seviye atlamaya en yakın olanlardır. Sağ üstteki harita simgeleri yalnızca o haritanın iddialarını bırakır. Şampiyon, kostüm veya eşya toplatan bir iddiaya tıklayınca neyin eksik olduğu açılır.

Maç ayrıntılarındaki büyüteç, maçı Araçlar › Profil Analizi'nde açar. Orada son maçlarının kazanma oranı, KDA'sı, dakika başı CS'i, ortalama hasarı ve görüşü de var. Sıra, şampiyon ve sonuca göre filtrelenir; bir maça tıklayınca iki takımın 10 oyuncusu; sihirdar büyüleri, ana rün, ikincil yol ve eşyalarıyla birlikte açılır. Bir oyuncu adına sağ tıklayıp profilini açabilirsin. Maç ayrıntılarında sağ tıklama menüsünden oyuncunun eşyalarını set olarak da yükleyebilirsin. İstemci yalnızca son 20 maçı verir; daha eskisi istemciden alınamıyor.

### Canlı oyun
Oyundayken istemciye döndüğünde (alt-tab) oyun ekranında iki takım açık durur. Her oyuncuda aşaması, oynadığı şampiyondaki kazanma oranı ve KDA'sı, ustalığı, son maçları ve kiminle birlikte sıraya girdiği yazar. Soldaki kutuda takımın ortalaması ve hasar dağılımı var. Bir oyuncuya tıklayınca Profil Analizi'nde açılır; **OYNA** düğmesi seni oyun ekranına geri götürür. Adını gizleyen oyuncular gizli kalır. Arena'da takımlar ayrılmaz: bütün oyuncular tek listededir, sen ve birlikte sıraya girdiklerin en başta. Paneli **Ayarlar › Şampiyon seçimi → Oyun esnasında** bölümünden kapatabilirsin.

Başka birinin maçını görmek için onu Profil Analizi'nde aç ve **Canlı oyun**'a bas. Oyuncu maçtaysa düğme "Şu anda oyunda" yazar.

### Etkinlik kartı
Bir etkinlik kartı açıkken üst çubukta, Clash'in solunda istemcideki gibi bilet simgesi (**Etkinlikler**) görünür. Tıklayınca istemcinin kendi kart sayfası Hexcore'un içinde açılır; ödül almak ve kartı satın almak istemcideki gibidir. **Hedefler**'deki **Kartı Görüntüle** düğmesi de oraya götürür. İstemci bütün pencereyi kaplayan bir şey gösterirse (video, satın alma penceresi) Hexcore o kapanana kadar kenara çekilir. Kart yalnızca Hexcore istemcinin içindeyken açılır; sayfa tanınmazsa istemcinin kendi ekranı ve **Hexcore'a dön** düğmesi görünür.

### Profil Analizi
**Özet**'te kısa bir yorum, temel istatistikler ve konumlar, kayda değer veriler, oyun tarzı (etiketin üzerine gelince neye dayandığı yazar), maçlar ve birlikte oynadıkları aynı sayfadadır; **Gelişim** derece grafiği ile kazanma oranı, KDA, minyon ve görüşün hafta hafta grafiğidir. **Şampiyonlar** oynanan bütün şampiyonları listeler. **Eşleşmeler** aynı konumdaki rakip şampiyonlara karşı sonuçları, altın ve minyon farkıyla gösterir; bir rakibe tıklayınca maçları açılır. **Takım Arkadaşları** kiminle ne kadar kazandığını ve en iyi şampiyon ikililerini, **Saatler** haftanın hangi saatlerinde oynadığını ve kazandığını, **Eşya ve Rünler** her şampiyonda tamamlanan eşyaları ve rünleri kazanma oranlarıyla gösterir. Özel oyunlar, Antrenman Modu ve botlar istatistiklere girmez.

**Karşılaştır** sekmesi iki oyuncunun sezonunu yan yana koyar ve ikisinin de oynadığı maçları gösterir. Profil kartındaki **Bu hafta** son yedi günü önceki haftayla karşılaştırır.

Riot ID (`Ad#ETİKET`) ile oyuncu ara: derece, son maçlar ve şampiyon istatistikleri. Başka sunuculardaki oyuncular ve istemci kapalıyken yapılan aramalar OP.GG ve U.GG üzerinden gelir. Son açtığın 10 profil bu bilgisayarda saklanır: hemen açılır, yenileyince yalnızca yeni maçlar indirilir. Sayıyı **Ayarlar › Uygulama ve Veri › Saklanan profiller**'den değiştirebilirsin.

Hexcore'un herhangi bir yerinde bir oyuncunun adına sağ tıklayıp **Profil Analizi'nde aç**'ı seçebilirsin. Arama kutusuna virgülle ayırarak 2-5 oyuncu yazarsan hepsi yan yana gösterilir.

### Şampiyon kartı (Koleksiyon › Şampiyonlar)
Bir şampiyona tıklayınca kartı açık sayfanın üstünde açılır, Esc ile kapanır. Şampiyon ve kostüm kartlarının köşesindeki yıldız onları favorilerine ekler; gruplama menüsündeki **Favoriler** yıldızladıklarını en üste alır. Kartta şunlar var:
- **Rehber:** oynandığı koridorlar, bu yamadaki kademesi ve kazanma oranı, önerilen rünler, eşyalar, yetenek sırası, iyi olduğu ve zorlandığı rakipler (OP.GG). Rünleri istemciye, eşyaları oyun içi mağazaya kaydedebilirsin.
- **Yetenekler:** açıklama, bekleme süresi, bedel, menzil ve seviye başına değerler (Meraki Analytics). Yeteneğin simgesine tıklayınca videosu oynar.
- **İstatistikler:** 1–18. seviyedeki temel değerler. İkinci bir şampiyon seçersen yan yana karşılaştırılır.
- **İlerleme:** bu sezon o şampiyonla nasıl gittiğin, ustalığın ve Ebedilerin.
- **Kostümler:** tüm kostümler ve renkleri. Hikâyenin tamamı soldaki bağlantıyla açılır.

Karttaki ve kostüm görüntüleyicisindeki indirme düğmesi görseli bilgisayarına kaydeder: 4K hâli varsa Nerfplz'den, yoksa Riot'un kendi boyutunda.

### Ayar profilleri ve oyun tekrarları (Ayarlar › Oyun içi)

- **Ayar Profilleri:** tuşlarını, ses ve oyun içi ayarlarını bir adla kaydet, istediğin hesapta tek tıkla uygula. Profile şampiyon ya da mod eklersen, şampiyonunu sabitlediğinde kendiliğinden uygulanır ve maçtan sonra kendi ayarların geri gelir. Oyunun ayar dosyalarını salt okunur yaptıysan profil oyuna yansımayabilir.
- **Oyun Tekrarı:** maçtan sonra tekrarın otomatik indirilsin mi, buradan seç (her maç, yalnızca dereceli ya da S notu aldığında). Tekrarlar yalnızca sonraki yamaya kadar izlenebilir.

### İstemciyi yeniden başlatma ve kapatma (Ayarlar › Uygulama ve Veri)
İstemci arayüzünü yeniden başlatmak çoğu görsel hatayı düzeltir, oturumun açık kalır. İki düğme de onay ister; şampiyon seçiminde ve oyun sırasında kapalıdır.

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

**Ayarlar › Uygulama ve Veri › Hatayı bildir** (bir sayfa çökerse oradaki kutuda da var) bir rapor hazırlar: ne olduğunu yazarsın, Hexcore sürümleri ve günlüğünün son 300 satırını ekler. Klasör yolları, Windows kullanıcı adın, Riot ID'ler, kayıtlı hesaplarının adları, kimlik numaraları ve anahtarlar kendiliğinden çıkarılır; Rose, otomasyon ve trol satırları sen işaretlemedikçe girmez. Metni göndermeden önce gözden geçirip değiştirebilirsin.

**Kopyala ve GitHub'ı aç** günlüğü panoya kopyalar ve GitHub'da doldurulmuş bir form açar. Günlüğü oradaki kutuya yapıştırıp formu kendin gönderirsin; Hexcore kendisi hiçbir şey göndermez. Kayıt herkese açıktır ve GitHub hesabı ister. Hesabın yoksa raporu dosyaya kaydedebilirsin.

## Sorun giderme

| Sorun | Çözüm |
|---|---|
| İstemci algılanmadı | İstemcinin açık olduğundan emin ol; Hexcore onu birkaç saniye içinde kendiliğinden bulur. |
| Görseller yüklenmiyor | İnternet bağlantını kontrol et; görseller CommunityDragon ve Data Dragon'dan gelir. |
| Bir değişiklik uygulanmadı | Bildirim merkezindeki hata mesajına bak. İstemci bazı değişiklikleri reddedebilir (ör. sahip olunmayan simge). |
| Bir modül hata verdi | Diğer modüller etkilenmez; **Sayfayı yeniden yükle**'ye bas. |

Hexcore, Riot Games tarafından onaylanmamıştır ve Riot Games'in ya da League of Legends'ın üretiminde veya yönetiminde resmi olarak yer alan kişilerin görüşlerini yansıtmaz.

## Sürüm notları

Her sürümün yenilikleri uygulamada, sosyal sütunun altındaki sürüm numarasına tıklayınca açılan pencerede yazar. Uygulama açılırken yeni sürüm olup olmadığına bakar (Ayarlar → İstemci ve veriler'den kapatılabilir); yeni sürüm varsa kurmadan önce onayını ister ve güncellemenin imzası doğrulanır.
