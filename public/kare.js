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
