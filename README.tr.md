<p align="center">
  <img src="docs/assets/cover.png" alt="Nova — Kişisel Yapay Zekâ Asistanı" width="100%">
</p>

<p align="center"><a href="README.md">English</a> · <b>Türkçe</b> · <a href="https://burakmnv.github.io/nova/tr/">Web sitesi</a></p>

# Nova — Kişisel Yapay Zekâ Asistanı

**Nova, zaten kullandığın yapay zekâ kodlama ajanlarını yöneten, kendi bilgisayarında çalışan sesli bir
kişisel asistandır. Claude, GPT ve Gemini'den hangisini bağlarsan onlar tek bir ekip olur: Nova'ya ne
istediğini söylersin, iş doğru ajana gider, sen de çalışmasını izlersin.**

<table>
  <tr>
    <td><img src="docs/assets/screens/nova.png" alt="Nova ana ekranı: küre, canlı iş kartları ve komut kutusu"></td>
    <td><img src="docs/assets/screens/ajanlar.png" alt="Ajanlar: Claude, GPT ve Gemini, oturumları ve işleriyle"></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screens/analiz.png" alt="Analiz: iş sayıları, abonelik limitleri ve iş tablosu"></td>
    <td><img src="docs/assets/screens/projeler.png" alt="Projeler: proje klasörleri ve aktif işleri"></td>
  </tr>
</table>

<sub>Ekran görüntüleri yerleşik demo verisiyle alındı. Arayüz İngilizce ya da Türkçe: Nova sistem dilini izler, Ayarlar → Dil’den değiştirebilirsin.</sub>

## Ne yapar

- **Sesli asistan.** "Hey Nova" de ve konuş. Nova söylediğini net talimata çevirir; konuşurken sözünü
  kesebilirsin.
- **Elindekilerden tek ekip.** İşler Claude Code'a, Codex CLI'a (GPT) ya da Antigravity CLI'a
  (Gemini) gider; yalnız bağladıklarına. Oturumlar, işler ve sonuçlar canlı güncellenir, her iş
  durdurulabilir.
- **Klasör seçmek şart değil.** Proje seçmeden iş başlat; Nova dosyaları bütün sabit disklerinde adıyla bulur. Sistem klasörleri,
  gizli klasörler ve gizli bilgi içerebilecek dosyalar dışarıda kalır.
- **Limitler tek bakışta.** Bağlı her aboneliğin 5 saatlik ve haftalık kullanımı.
- **Bilgisayar yetenekleri.** Günlük işler (uygulama ya da dosya açma, ses, parlaklık, medya,
  pencereler, ekran görüntüsü, pano, zamanlayıcı, güç) ve uygulama içinde tıklama ve yazma; riskli
  her şey onay ister — bkz. [güvenlik](#bilgisayar-yetenekleri-ve-güvenlik).
- **Masaüstü uygulaması.** Tepsi simgesi, yüzen masaüstü küresi ve uyandırma sözünü arka planda dinleyen Electron penceresi.
- **Tek beyinle düşünen ekran işi.** Çok adımlı masaüstü işleri ekranı gören, uygulama, PowerShell ve internet kullanan, takılınca başka yol deneyen tek akılla yürür.
- **Sözlü kısayollar.** Müzik, site, bilgisayar eylemi ya da ekip işi için kendi kısayollarını öğret ("şunu dersem bunu yap").
- **Şarkı ve video çalma.** Spotify ve YouTube'da şarkı, çalma listesi veya video aç; Windows medya oturumlarını yönet.
- **Ctrl+K ile hızlı arama.** Ekranlar, projeler, oturumlar, işler, kaynaklar, hazır ayarlar ve `/komut`lar arasında tek yerden ara; sohbet içinde de arama yap.
- **Token tüketimi ve canlı orkestra şeması.** Analiz'de günlük token tüketimini, önbellek payını ve paralel çalışma kazancını gör; Ajanlar'da canlı iş akışı şemasına geç.
- **Pencere dizme, internet onarımı ve 30 ses.** Açık pencereleri yan yana veya ızgarada diz, yerel internet/Wi-Fi sorunlarını tanılayıp onar, önizlemeli 30 canlı sesten seç.

Her şey kendi bilgisayarında çalışır. Panel yalnız `127.0.0.1` adresini dinler.

## Kurulum

Nova bir Windows masaüstü uygulaması. Programcı olman gerekmiyor.

**[Nova-Setup.exe](https://github.com/BurakMNV/nova/releases/latest) dosyasını indir ve çift tıkla.** Windows 10 ya da 11 (64 bit) yeter, başka program gerekmez:
Node.js içinde gelir. Kısa bir sihirbaz (Windows diline göre Türkçe ya da İngilizce) Nova'yı kurar ya da günceller; yeni sürümün üstüne
eskisi kurulacaksa önce uyarır.

- Kurulum dosyası henüz imzalı değil; Windows "Windows kişisel bilgisayarınızı korudu" diyebilir. Dosyayı bu depodan
  indirdiğinden emin ol, sonra **Ek bilgi → Yine de çalıştır** de. Doğrulama özeti sürüm sayfasındaki `SHA256SUMS.txt` dosyasında.
- İlk açılışta Claude bağlantısı (Anthropic Agent SDK, yaklaşık 175 MB) npm'den iner. Kendi lisansı olduğu için
  kurulum dosyasında yer almaz.
- Ayarların ve verilerin `%APPDATA%\Nova` klasöründe durur; güncellemede ve kaldırmada silinmez. Nova'nın kurulu olduğu
  klasöre kendi dosyanı koyma: güncelleme ve kaldırma o klasörün tamamını siler.
- Nova açılınca ve altı saatte bir GitHub'da yeni sürüm arar, varsa **Güncelleme var** der. Tek tıkla indirir, SHA-256 özetini
  doğrular ve yeniden açılır. Sen tıklamadan bir şey kurulmaz. (1.1.1 ve öncesinden bir kez yeni kurulum dosyasını çalıştır.)
- Ses için Python da ekran kartı da gerekmez. İlk açılışta motor ([whisper.cpp](https://github.com/ggml-org/whisper.cpp), MIT) ve "Hey Nova"
  modeli iner, yaklaşık 70 MB; ilk diktede dikte modeli iner, yaklaşık 190 MB. Ses bilgisayarında yazıya çevrilir.
  Nova isterse [Microsoft Visual C++ bileşenini](https://aka.ms/vs/17/release/vc_redist.x64.exe) kur.
- Pencere kapalıyken "Hey Nova", **Ayarlar → Hey Nova** bölümünden açana kadar kapalıdır. İsteğe bağlı ses eşleştirme kaynaktan kurulum ve Python 3 ister.

### Kaynaktan kurulum

**1. Gerekli programları kur** (bir kez):

| Program | Neden | Nereden |
| --- | --- | --- |
| Node.js 24 ya da üstü | Nova'yı çalıştırır | <https://nodejs.org> (LTS kurulumu) |
| Git | Nova'yı indirir | <https://git-scm.com/downloads> |

**2. Nova'yı kur.** Başlat'a bas, `PowerShell` yaz, Enter'a bas ve şunu yapıştır:

```powershell
git clone https://github.com/BurakMNV/nova.git; cd nova; powershell -ExecutionPolicy Bypass -File scripts\install.ps1
```

Bu her şeyi kurar, masaüstüne ve Başlat menüsüne **Nova** kısayolu ekler ve uygulamayı açar.
Bundan sonra Nova'yı o kısayoldan aç.

**Ya da yapay zekâ ajanına yaptır.** Claude Code, Codex ya da Gemini CLI'ya şunu yapıştır:

> Install Nova from https://github.com/BurakMNV/nova as a Windows desktop app. Follow AGENTS.md in the repository.

Uygulamayı kurmadan göz atmak için `nova` klasöründe `npm ci` ve `npm start` çalıştır, tarayıcıda
<http://127.0.0.1:4545/?demo=1> adresini aç (demo verisi).

## İlk açılış

Kurulum sihirbazı Claude Code, Codex CLI ve Antigravity (`agy`) veya Gemini CLI'ı arar. Eksik sağlayıcı için kurulum ve giriş adımlarını gösterir.

| Sağlayıcı | Gerekirse kur | Giriş yap |
| --- | --- | --- |
| Claude Code | `npm install -g @anthropic-ai/claude-code` | `claude` içinde `/login` çalıştır. |
| Codex CLI | `npm install -g @openai/codex` | `codex login` çalıştır. |
| Gemini CLI | `npm install -g @google/gemini-cli` | `gemini` çalıştır ve Google ile giriş yap. Antigravity kullanıyorsan orada oturum aç ve `agy` komutunu `PATH`'e ekle ya da `agyYolu`'nu ayarla. |

Girişten sonra **Tekrar kontrol et** düğmesine bas. İş başlatmak için tek bir bağlı sağlayıcı yeter. **Ayarlar → Kurulum ve bağlantılar** bölümünden sihirbazı yeniden açabilir ve proje klasörünü ekleyebilirsin.

Sesli asistan istediğin şirketin API anahtarıyla konuşur. Anahtarı sihirbazdaki **Sesli asistan** bölümüne yapıştır; Nova şirketi anahtardan tanır, tanıyamazsa listeden seçersin. OpenAI uyumlu her adres **Başka şirket** ile eklenir. Gemini anahtarında konuşma canlıdır ve asistan ekibe iş verebilir; diğer şirketlerde söz bilgisayarında yazıya çevrilir, cevap sesli okunur. Nova anahtarı yalnız `127.0.0.1` üzerinden alır ve yerel `.env` dosyasına yazar.

Bu anahtarı şifre gibi gizli tut: `.env` dosyası `.gitignore` içinde olduğu için depoya girmez; anahtarı issue ya da ekran görüntüsüne yapıştırma.

## Örnek: Blender ile çalışmak

Nova'nın Claude işleri senin Claude Code kurulumunu, kurduğun MCP sunucularıyla birlikte kullanır.

1. [Blender](https://www.blender.org)'ı ve MCP eklentisini kur, Blender MCP sunucusunu Claude Code'a
   ekle (eklentinin talimatlarını izle) ve Blender'ı açık tut.
2. Nova'ya şöyle de: *"Oyun projemde bir Claude işi aç, karakteri Blender'da modellemeye devam etsin."*

Claude işi Blender araçlarını görür ve Blender'da çalışır; sen panelden izlersin. Aynı şey bağladığın
her MCP sunucusu ya da araç için geçerlidir.

## Bilgisayar yetenekleri ve güvenlik

Nova bilgisayarında işlem yapabildiği için önce sormak üzere kuruldu:

- **Riskli işlemlerde onay.** Kapatma, yeniden başlatma, uyku, oturumu kapatma ve bir uygulamayı
  zorla kapatma onay kartı açar; sen onaylamadan hiçbir şey olmaz. Para harcama, silme, yayınlama ve
  mesaj gönderme de onay kartından geçer.
- **Program dosyası yok.** Nova üzerinden `.exe`, `.bat`, `.cmd`, `.ps1`, `.msi`, `.lnk` ve benzeri
  dosyaları açmak engellidir.
- **Hassas alanlara dokunulmaz.** Uygulama içinde yazarken parola, kart ve kimlik numarası alanlarına
  asla yazılmaz, değerleri okunmaz; banka ve ödeme sayfaları onay ister.
- **Ekran kontrolü (isteğe bağlı, Windows).** Ayarlar → Ekran kontrolü'nden açarsan Nova çok adımlı işi ekrana bakıp kendisi
  yapar. [Open Skydive](https://github.com/Valen-Team/open-skydive) giriş motoru içindedir (Apache-2.0), ayrıca bir şey kurulmaz.
  Gönderme, silme gibi adımlarda onayını ister. İş sürerken o ekranın görüntüsü kendi Gemini anahtarınla Google'a gider;
  varsayılan kapalıdır.
- **İstediğin an durdur.** Nova ekranı kontrol ederken **iki kez Esc**'e bas.
- **Yalnız yerel.** Panel `127.0.0.1`'e bağlanır ve kuruluma özel bir belirteç kullanır; ağına asla açılmaz.

## Telefondan kontrol

Özel Tailscale ağın üzerinden telefonundan çalışan işleri izleyebilir, soruları cevaplayabilir, plan ve araç izinlerini onaylayabilir, mesaj gönderebilirsin.

1. Bilgisayarına ve telefonuna [Tailscale](https://tailscale.com) kur, ikisinde de aynı hesapla giriş yap.
2. Tailscale yönetim sayfasında **MagicDNS** ve **HTTPS** seçeneklerinin açık olduğundan emin ol.
3. Bilgisayarda şu komutu çalıştır:

```powershell
tailscale serve --bg 4755
```

4. Nova'da **Ayarlar → Telefon** bölümünü aç, bir PIN belirle (6–12 rakam), telefon erişimini aç ve QR kodu telefon kamerasıyla okut.

- **İptal ve kapatma.** Tek bir cihazı ya da tüm cihazları istediğin an **Ayarlar → Telefon** bölümünden iptal edebilirsin. Bilgisayardaki Tailscale yönlendirmesini kapatmak için `tailscale serve --https=443 off` çalıştır.
- **Özel ağda kalsın.** Tailscale Funnel kullanma, yönlendirici ya da güvenlik duvarından port açma. Nova yalnız `127.0.0.1` adresini dinler.
- **Bilgisayar açık kalmalı.** Telefonun bağlanabilmesi için bilgisayarın açık ve uyanık, Nova'nın da çalışıyor olması gerekir.

## Kendine uyarla

`config.example.json` dosyasını `config.json` olarak kopyala ve gerekeni değiştir. `~` ev klasörün demektir.

| Anahtar | Varsayılan | Açıklama |
| --- | --- | --- |
| `port` | `4545` | Panelin portu (`1024`–`65535`). |
| `claudeHome` | `~/.claude` | Claude Code klasörü (oturum kayıtları, skill'ler, komutlar). |
| `projeKokleri` | `[]` | Proje listesi için bir seviye taranan klasörler. |
| `allowedRoots` | `[]` | Asistanın göz atıp okuyabileceği ek klasörler, örneğin çıkarılabilir bir disk. Sabit diskler zaten dahildir; sistem klasörleri, gizli klasörler ve gizli bilgi içerebilecek dosyalar hariç. |
| `budgetScript` | `""` | GPT/Gemini kota JSON'u basan isteğe bağlı betik. Boşsa kapalı. |
| `codexWrapperScript` | `""` | GPT işleri için isteğe bağlı sarıcı. Boşsa doğrudan `codex exec`. |
| `geminiWrapperScript` | `""` | Gemini işleri için isteğe bağlı sarıcı. Boşsa algılanan CLI çalışır. |
| `bashYolu` | `""` | Varsayılan Bash yolunu değiştirir (Windows'ta Git Bash). |
| `agyYolu` | `""` | `PATH` üzerinde değilse Antigravity CLI yolu. |
| `oturumPencereDk` | `30` | Boştaki Claude Code oturumunun etkin listeden düşme süresi (dakika). |
| `bitenSaat` | `48` | Biten işin görünür kaldığı süre (saat). |
| `beyinKasa` | `""` | İsteğe bağlı not kasasının klasörü. Boşsa kapalı. |
| `beyinPython` | `""` | Not kasası için isteğe bağlı Python yolu. |
| `calismaModu` | `"yerel"` | Kişisel bilgisayar için `"yerel"`, sesle başlatılan işlerde PIN istemek için `"is"`. |
| `beyinProjeler` | `{}` | İsteğe bağlı klasör–kasa proje eşlemesi. |
| `projeGruplari` | `[]` | Özel proje grupları. Boşsa Son kullanılanlar ve Tüm projeler görünür. `id`, `ad` ve isteğe bağlı `kapali`, `oncelik`, `adIcerir`, `adlar`, `yolAlti` alanları kullanılır. |
| `asistan` | `{"ad":"Nova","kurum":"","ton":"kısa, kendinden emin ve sıcak","ses":"Aoede","izinliYollar":"kullanıcının ev klasörü","ekKurallar":""}` | Ayarlar → Asistan bölümündeki ses, ton ve talimatlar. İzinli yollar alanı erişimi tarif eder. Ek klasörlere erişimi `allowedRoots` ile ver. |

Daha doğru ama daha yavaş dikte: ortam değişkeni olarak `ORKESTRA_DIKTE_MODEL=large-v3-turbo-q5_0` ver (bir kez 574 MB iner).
Windows dışında whisper.cpp'yi kendin kur; `whisper-server` `PATH` üzerinde olmalı.

Bilgisayar eylem kataloğu `src/server/bilgisayar-katalog.ts` içinde.

## Geliştirme

```powershell
npm run verify        # tip denetimi ve testler
node --test uygulama/ # masaüstü uygulaması testleri
```

Bkz. [CONTRIBUTING.md](CONTRIBUTING.md). Güvenlik bildirimleri: [SECURITY.md](SECURITY.md).

## Lisans

[GNU AGPL-3.0](LICENSE). Nova'yı kullanabilir, değiştirebilir ve paylaşabilirsin; değiştirilmiş bir sürümü paylaşır ya da ağ üzerinden başkalarına sunarsan kaynak kodunu aynı lisansla açman gerekir.

### Arka plan uyandırmada isteğe bağlı yerel ses eşlemesi

Kayıt sırasında mikrofonu serbest bırakmak için Nova'yı kapat. Python 3 isteyen
tek ses özelliği budur. Şu komutları çalıştır:

~~~powershell
powershell -ExecutionPolicy Bypass -File scripts/alice-ses-kur.ps1
npm run kimlik -- ekle Adin sahip
npm run kimlik -- anahtar
npm run kimlik -- ses-kaydet Adin --acik-riza
npm run kimlik -- ses-koruma ac
~~~

Mevcut operatör varsa onun adını kullan. Açık rızayla üç ses örneği bellekte işlenir ve
ses izi yerel operatör deposunda şifreli saklanır. Eşlemeyi kapatmak için
npm run kimlik -- ses-koruma kapat, kaydı silmek için npm run kimlik -- ses-sil Adin.

Model, WeSpeaker projesinin [WeSpeaker ResNet34-LM](https://huggingface.co/Wespeaker/wespeaker-voxceleb-resnet34-LM)
modelidir ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). [Sherpa-ONNX](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speaker-recongition-models)
için üstveri eklenmiş sürüm indirilir, SHA-256 özeti doğrulanır.
Filtre etkinse model hatasında veya eşleşme yoksa uyandırma gerçekleşmez. Kısa sesler reddedilebilir.
Yalnız tepsideki arka plan uyandırmaya uygulanır. Elle açılış ve sonraki canlı konuşmayı kapsamaz,
ses kaydıyla taklidi engelleme garantisi yoktur. PIN ve işlem onayları geçerlidir.
