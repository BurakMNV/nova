// Nova'nın animasyonları yalnız kendi Görünüm seçeneğine bağlıdır.
// Oyun modu bu seçeneğin üstüne geçici olarak biner: açıkken çizim durur, kapanınca kayıtlı seçenek aynen geri gelir.
(() => {
  const anahtar = 'orkestra-alice-animasyon-v1';
  const oyunAnahtari = 'orkestra-oyun-modu-v1';
  const kok = document.documentElement;
  const hareket = new EventTarget();
  let kapali = false;
  let oyun = false;
  try { kapali = window.localStorage.getItem(anahtar) === 'kapali'; }
  catch { /* Depolama yoksa animasyonlar açık kalır. */ }
  // Oyun modu yalnız bu pencere oturumunda kalır; uygulama yeniden açılınca normal başlar.
  try { oyun = window.sessionStorage.getItem(oyunAnahtari) === 'acik'; }
  catch { /* Depolama yoksa oyun modu kapalı başlar. */ }
  Object.defineProperty(hareket, 'matches', { get: () => kapali || oyun });
  const uygula = () => {
    if (kapali || oyun) kok.dataset.hareket = 'az';
    else delete kok.dataset.hareket;
    if (oyun) kok.dataset.oyun = 'acik';
    else delete kok.dataset.oyun;
  };
  function degistir(yeniKapali, yeniOyun = oyun) {
    const onceki = kapali || oyun;
    const oyunDegisti = oyun !== yeniOyun;
    kapali = yeniKapali;
    oyun = yeniOyun;
    uygula();
    if (onceki !== (kapali || oyun)) hareket.dispatchEvent(new Event('change'));
    if (oyunDegisti) hareket.dispatchEvent(new Event('oyun'));
  }
  const oyunModu = {
    get acik() { return oyun; },
    ayarla(acik) {
      const yeni = Boolean(acik);
      try {
        if (yeni) window.sessionStorage.setItem(oyunAnahtari, 'acik');
        else window.sessionStorage.removeItem(oyunAnahtari);
      } catch { /* Tercih bu pencere için yine uygulanır. */ }
      degistir(kapali, yeni);
      return yeni;
    },
  };
  uygula();
  window.orkestraHareket = hareket;
  window.orkestraOyun = oyunModu;
  document.addEventListener('DOMContentLoaded', () => {
    const secim = document.getElementById('alice-animasyon');
    if (!secim) return;
    const secimiGoster = () => {
      secim.value = kapali ? 'kapali' : 'acik';
      secim.dispatchEvent(new Event('secim-yenile'));
    };
    secimiGoster();
    secim.addEventListener('change', () => {
      const kapat = secim.value === 'kapali';
      try { window.localStorage.setItem(anahtar, kapat ? 'kapali' : 'acik'); }
      catch { /* Tercih bu pencere için yine uygulanır. */ }
      degistir(kapat);
    });
    const oyunDugme = document.getElementById('oyun-modu');
    const oyunNot = document.getElementById('oyun-modu-not');
    const asistanAdi = 'Nova';
    const oyunuGoster = () => {
      if (!oyunDugme) return;
      oyunDugme.setAttribute('aria-checked', String(oyun));
      oyunDugme.textContent = oyun ? 'Açık' : 'Kapalı';
      if (oyunNot) oyunNot.textContent = oyun
        ? 'Arka plan ve yörünge çizimi duraklatıldı. Çalışan işler ve dinleme sürüyor. Kapatınca önceki görünüm geri gelir.'
        : `Oyun oynarken ${asistanAdi} çizimi durdurur; işler ve dinleme kesilmez.`;
    };
    oyunuGoster();
    hareket.addEventListener('oyun', oyunuGoster);
    oyunDugme?.addEventListener('click', () => oyunModu.ayarla(!oyun));
    window.addEventListener('storage', (olay) => {
      if (olay.key !== anahtar && olay.key !== null) return;
      degistir(olay.newValue === 'kapali');
      secimiGoster();
    });
  }, { once: true });
})();
