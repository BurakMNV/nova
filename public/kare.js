// Görsel efektler ekranın yenileme hızını iş yüküne çevirmesin.
export function kareButcesi() {
  let sonraki, hiz;
  return {
    hazir(simdi, fps) {
      const adim = 1000 / fps;
      if (hiz !== fps || sonraki === undefined) {
        hiz = fps; sonraki = simdi + adim;
        return true;
      }
      const gecikme = simdi + .75 - sonraki;
      if (gecikme < 0) return false;
      // Bir kare gecikince birikmiş çizimleri arka arkaya çalıştırma.
      sonraki += (1 + Math.floor(gecikme / adim)) * adim;
      return true;
    },
    sifirla() { sonraki = undefined; },
    // Sıradaki çizime kadar her vsync'te uyanmak yerine zamanlayıcıyla bekler; zamanı gelince
    // uyanır, rAF bir sonraki kareye düşer. Boşta ana iş parçacığı kare üretmeyi bırakır.
    // Bir kareden kısa bekleme (60 fps) doğrudan rAF'a kalır.
    sonra(simdi, fn) {
      const kalan = (sonraki ?? simdi) - simdi;
      if (kalan <= 12) {
        fn();
        return undefined;
      }
      return setTimeout(fn, kalan);
    },
  };
}

// Pencere arkadayken tarayıcı WebGL görüntüsünü bellekten atabilir; kalan boş tuval simsiyahtır ve
// alttaki sabit resmi örter. Gizlenince tuvali kaldır; dönen işlev yeni kare çizilince geri getirir.
export function tuvaliKoru(tuval, signal) {
  const bak = () => { if (document.hidden) tuval.style.visibility = 'hidden'; };
  bak();
  document.addEventListener('visibilitychange', bak, { signal });
  return () => { if (tuval.style.visibility && !document.hidden) tuval.style.visibility = ''; };
}

// Ekran kartı bağlantısı kopunca (sürücü sıfırlanması, uyku) sahneyi yeniden kurar. Bir dakika içinde
// altı denemeden sonra durur; o zaman sabit resim kalır.
let deneme = 0, sonKopma = -Infinity;
export function sahneKoptu(kur) {
  const simdi = performance.now();
  if (simdi - sonKopma > 60000) deneme = 0;
  sonKopma = simdi;
  const dene = () => {
    if (deneme >= 6) return;
    setTimeout(() => { if (!kur()) dene(); }, Math.min(8000, 500 * 2 ** deneme++));
  };
  dene();
}

// Hareket hep açık kalır: görünür pencere odak dışında donmaz, yalnız yavaşlar (tam örtülünce document.hidden durdurur).
export const ODAK_DUR_GECIKME_MS = Infinity;
export const ODAK_YAVASLA_MS = 1200;
export const ODAK_DISI_AZAMI_FPS = 12;
const ETKIN_SESLER = new Set(['konusuyor', 'dinliyor', 'dusunuyor', 'calisiyor', 'baglaniyor']);

function gorunurOgeVar(secici) {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return false;
  for (const el of document.querySelectorAll(secici)) {
    if (!el.closest?.('[hidden]')) return true;
  }
  return false;
}

/** Konuşma sürüyorsa ya da görünür çalışan iş varsa sahne durmaz; düşük hızda sürer. */
export function sahneEtkinMi() {
  if (typeof document === 'undefined') return false;
  const cekirdek = typeof document.getElementById === 'function' ? document.getElementById('cekirdek') : null;
  const ses = cekirdek?.dataset?.ses || 'uyku';
  if (ETKIN_SESLER.has(ses)) return true;
  return gorunurOgeVar('.profil[data-state="calisiyor"], .ajan-kart[data-calisiyor="true"], .is[data-durum="calisiyor"]');
}

/**
 * Pencere odak dışı kaldığında sahneyi yönetir:
 * - Konuşma veya görünür iş varsa en çok 12 FPS ile sürer.
 * - İkisi de yoksa 5 sn sonra (son 1,2 sn yumuşak yavaşlayarak) son karede durur.
 * - Odak dönünce ya da konuşma/iş başlayınca anında sürer.
 */
export function odakYoneticisi({
  etkinMi = sahneEtkinMi,
  gecikmeMs = ODAK_DUR_GECIKME_MS,
  yavaslaMs = ODAK_YAVASLA_MS,
  azamiFps = ODAK_DISI_AZAMI_FPS,
  signal,
  onDegisim = () => {},
} = {}) {
  let odakli = typeof document !== 'undefined' && typeof document.hasFocus === 'function' ? document.hasFocus() : true;
  let durdu = false;
  let beklemeBas = null;
  let zamanlayici;

  function zamanlayiciTemizle() {
    if (zamanlayici !== undefined) {
      clearTimeout(zamanlayici);
      zamanlayici = undefined;
    }
    beklemeBas = null;
  }

  function durum() {
    return { odakli, durdu, azamiFps: odakli ? Infinity : azamiFps };
  }

  function guncelle() {
    if (signal?.aborted) return;
    if (odakli || (typeof document !== 'undefined' && document.hidden)) {
      const eskiDurdu = durdu;
      durdu = false;
      zamanlayiciTemizle();
      if (eskiDurdu) onDegisim(durum());
      return;
    }
    if (etkinMi()) {
      const eskiDurdu = durdu;
      durdu = false;
      zamanlayiciTemizle();
      if (eskiDurdu) onDegisim(durum());
      return;
    }
    if (durdu || zamanlayici !== undefined || !Number.isFinite(gecikmeMs)) return;
    beklemeBas = performance.now();
    zamanlayici = setTimeout(() => {
      zamanlayici = undefined;
      beklemeBas = null;
      if (signal?.aborted || odakli || (typeof document !== 'undefined' && document.hidden) || etkinMi()) return;
      durdu = true;
      onDegisim(durum());
    }, gecikmeMs);
  }

  function odakAyarla(yeni) {
    if (odakli === yeni) {
      guncelle();
      return;
    }
    odakli = yeni;
    if (odakli) {
      durdu = false;
      zamanlayiciTemizle();
      onDegisim(durum());
    } else {
      onDegisim(durum());
      guncelle();
    }
  }

  function hizCarpani(simdi = performance.now()) {
    if (durdu) return 0;
    if (odakli || beklemeBas === null) return 1;
    const kalan = beklemeBas + gecikmeMs - simdi;
    if (kalan >= yavaslaMs) return 1;
    if (kalan <= 0) return 0;
    const oran = kalan / yavaslaMs;
    return oran * oran;
  }

  const onBlur = () => odakAyarla(false);
  const onFocus = () => odakAyarla(true);
  const onVisibility = () => {
    if (typeof document !== 'undefined' && !document.hidden && typeof document.hasFocus === 'function') {
      odakli = document.hasFocus();
    }
    guncelle();
  };
  const onEtkinlik = () => guncelle();

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('blur', onBlur, { signal });
    window.addEventListener('focus', onFocus, { signal });
    window.addEventListener('orkestra:render-sonra', onEtkinlik, { signal });
    window.addEventListener('orkestra:nabiz', onEtkinlik, { signal });
    window.addEventListener('orkestra:teslim', onEtkinlik, { signal });
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', onVisibility, { signal });
    document.addEventListener('alice-durum', onEtkinlik, { signal });
  }
  signal?.addEventListener('abort', zamanlayiciTemizle, { once: true });

  guncelle();

  return {
    odakli: () => odakli,
    durdu: () => durdu,
    azamiFps: () => (odakli ? Infinity : azamiFps),
    hizCarpani,
    tazele: guncelle,
    kapat: zamanlayiciTemizle,
  };
}
