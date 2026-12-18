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
