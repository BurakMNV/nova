# Nova yüzey dili (29 Ara 2026)

Bu dosya bağlayıcıdır.
Sahne (arka plan, küre, yörünge) aynen kalır. Değişen: sahnenin üstündeki her yüzey.

## Bugünkü kusurlar (geri gelmeyecek)
- Kart içinde kart içinde kart; her birinde ayrı parlak kenar. "Claude'da" etiketi kartın dışında, köşeli kutuda.
- İlerleme çubuğu ve beş nokta: gerçek ilerleme değil, süs. Kaldırılır.
- BÜYÜK HARF ajan adları, 11-12px yazılar, her düğmede başka köşe, başka kenar, başka mavi.
- Menüler ve kutular bir anda belirip bir anda kayboluyor.

## Yüzey
- Üç katman vardır: sahne → **cam** (yüzen pencere: `--m-cam`, `--m-blur`, `--m-kenar`, `--m-golge`) → **dolgu** (camın
  içindeki kart ya da satır: yalnız `--m-dolgu`, kenar yok, gölge yok, blur yok). Dördüncü katman yok: dolgu içinde dolgu
  gerekiyorsa ince ayraç (`--m-cizgi`) ya da boşluk kullan.
- Parlak renkli kenar, degrade dolgu, ışıma, neon yok. Cam nötrdür, rengi arkasındaki sahneden alır.
- İçinde uzun metin olan cam `--m-cam-kalin` kullanır: sahne yazının arkasından seçilmez.
- Köşe iç içe uyumludur: 28 pencere, 18 kart, 12 kontrol, hap.

## Yazı
- Yalnız temeldeki beş boy (`--t-*`). 13px altı yok. Normal cümle düzeni: BÜYÜK HARF ve harf aralığı yok.
- Hiyerarşi kalınlık ve opaklıkla: başlık `--y-1`, ikincil `--y-2`, üçüncül `--y-3`. Sayılar `tabular-nums`.
- Uzun ad tek satırda "…" ile biter ya da en çok iki satırdır; yarım kesik satır, taşan yazı yok.

## Renk
Renk yalnız anlam taşır: ajan kimliği 8px nokta, birincil eylem mavi, dikkat amber, hata kırmızı, tamam yeşil.
Bir görünümde tek birincil (dolu mavi) düğme olur; öbürleri `--m-dolgu-2` gri hap.

## Kontrol
- Düğme en az 36px yüksek (dokunmatikte 44). Kapat düğmesi 32px gri daire, ince çarpı, dokunma alanı 44.
- Üstüne gelince dolgu bir basamak açılır; basınca `scale .96`, yayla geri gelir. Kenar rengi değişmez, zıplama yok.
- Açma-kapama iOS anahtarı: 51×31, açıkken yeşil, topuz yayla kayar.
- Klavye odağı görünür: 2px mavi halka, 2px boşluk.

## Cam düğme ve kesilmeyen balon
Bu bölüm yukarıdaki "gri hap" ve "degrade dolgu yok" cümlelerinin düğmeler için önüne geçer.
- **Bütün düğmeler mat cam.** Gövde `--d-cam`, kenar iç gölge halkası ve iki kısa parıltı (zemin katmanı, pseudo-öğe yok);
  üstüne gelince `--d-cam-ust` ve kenar parıltısı 460 ms'de yana kayar; basınca `scale .96`. Birincil `--d-mavi`,
  yıkıcı onay `--d-kirmizi`, beyaz 600 yazı. Aynı cam: arama kutusu, giriş alanı (`--d-cam-ic`), açılır seçim, anahtar, onay
  kutusu, sekme hapı, menüde seçili satır. Tek tarif, `nova-dugme.css`'te. Plastik parlaklık, renkli kenar, dış ışıma yok.
- Gerçek bulanıklık (`--d-blur`) yalnız doğrudan sahnenin üstünde duran düğmede, `--d-taban` zeminiyle; cam panel içindekinde arkası zaten bulanıktır.
- Düz metin bağlantısı ve liste satırı düğme görünmez; satırın kendisi yüzeydir.
- **Hiçbir bildirim balonu yarıda kesilmez.** Yalnız tam sığan kartlar görünür (`baloncuk.js` `sayfayaSig`); kalanlar alttaki
  "+2 kart daha" camıyla sayfa sayfa gelir, son sayfada "Başa dön" yazar. Yığında kaydırma ve solma maskesi yok.
- Denetim: `node scripts/goz-cek.mjs --dok` her düğmenin stilini listeler; `--kare` açılış ve kapanışı kareler.

## Hareket
- Her şey **geldiği yerden** açılır: `transform-origin` onu açan düğmeye bakar. Pencere scale .94 + opaklık + 8px, `--h-uzun`
  `--h-yay`; içindeki satırlar 24ms arayla, en çok 8 satır, arkadan gelir.
- **Kapanış da canlıdır** (180ms, `--h-cikis`, scale .97 + opaklık). `hidden` ile açılıp kapanan öğede bunu CSS yapar:
  `transition: opacity …, scale …, display … allow-discrete, overlay … allow-discrete` + `@starting-style`.
  Öğe akış içindeyse (üst üste binmiyorsa) kapanırken yer tutmasın.
- Yükseklik açılması `grid-template-rows: 0fr → 1fr`. Yalnız transform ve opaklık canlandırılır; width/top/left yok.
- Çalışan iş: durum noktası 2.4 sn'de yumuşak nefes alır. Sürekli dönen başka süs yok.
- `html[data-hareket=az]` iken hiç hareket yok. Hareket ayarı Ayarlar → Animasyonlar'dandır.

## Teknik
- Her kural `html.inci.kobalt[data-tema]` ile başlar; eski katmanı böyle yener. `!important` yalnız eski kural da öyleyse.
- Belirteç dışında ham renk, boy, süre yazma. Eksik belirteç varsa kendi dosyanın başında tanımla.
- `backdrop-filter` yalnız yüzen camda; aynı anda ekranda en çok 4 tane.
- Metin kontrastı ≥ 4.5:1. 1440×900, 1024×640, 390×844 boylarında taşma ve binme yok.
