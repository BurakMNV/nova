// Ön plandaki pencerenin bulunduğu ekranı GDI ile yakalar ve PNG'ye çevirir.
import { createRequire } from 'node:module';
import { deflateSync, crc32 } from 'node:zlib';

export const AZAMI_KENAR = 1600;

export const asilBaslik = (baslik) => baslik.replace(/^(?:(?:\*|\(\d+\))\s*)+|(?:\s*(?:\*|\(\d+\)))+(?=\s+-\s+|$)/g, '').trim();

/**
 * Not Defteri gibi uygulamalar pencere adını belgenin ilk satırından alır: "Adsız, Not Defteri" yazarken
 * "Merhaba düny, Not Defteri" olur. Yeni adın değişen başı yazdığımız metnin başıysa pencere aynıdır.
 */
export function yazidanDegisti(eski, yeni, yazilan) {
  let son = 0;
  while (son < Math.min(eski.length, yeni.length) && eski.at(-1 - son) === yeni.at(-1 - son)) son++;
  const bas = yeni.slice(0, yeni.length - son).replace(/(?:…|\.{3})$/, '').trim();
  return Boolean(bas) && yazilan.trimStart().startsWith(bas);
}

export function kesisim(a, b) {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  const en = Math.min(a.x + a.en, b.x + b.en) - x, boy = Math.min(a.y + a.boy, b.y + b.boy) - y;
  return en > 0 && boy > 0 ? { x, y, en, boy } : undefined;
}

export function pngYap(bgra, en, boy) {
  const satir = en * 3 + 1;
  const ham = Buffer.alloc(satir * boy);
  for (let y = 0; y < boy; y++) {
    let h = y * satir + 1; // süzgeç 0
    for (let x = 0, k = y * en * 4; x < en; x++, k += 4) {
      ham[h++] = bgra[k + 2]; ham[h++] = bgra[k + 1]; ham[h++] = bgra[k];
    }
  }
  const parca = (ad, veri) => {
    const govde = Buffer.concat([Buffer.from(ad, 'latin1'), veri]);
    const b = Buffer.alloc(8);
    b.writeUInt32BE(veri.length, 0);
    b.writeUInt32BE(crc32(govde), 4);
    return Buffer.concat([b.subarray(0, 4), govde, b.subarray(4)]);
  };
  const bas = Buffer.alloc(13);
  bas.writeUInt32BE(en, 0); bas.writeUInt32BE(boy, 4); bas[8] = 8; bas[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), parca('IHDR', bas), parca('IDAT', deflateSync(ham, { level: 3 })), parca('IEND', Buffer.alloc(0))]);
}

/** Kendini arkadan çizdirmeyen uygulama tek renk (çoğunlukla siyah) verir; o görüntüye güvenilmez. */
export function tekRenkMi(bgra) {
  const adim = Math.max(4, Math.floor(bgra.length / 4 / 20000) * 4);
  let farkli = 0;
  for (let k = adim; k < bgra.length; k += adim) {
    if (Math.abs(bgra[k] - bgra[0]) + Math.abs(bgra[k + 1] - bgra[1]) + Math.abs(bgra[k + 2] - bgra[2]) > 24 && ++farkli > 20) return false;
  }
  return true;
}

export function goruntuAc() {
  const koffi = createRequire(import.meta.url)('koffi');
  const user = koffi.load('user32.dll');
  const gdi = koffi.load('gdi32.dll');
  const tara = koffi.proto('int __stdcall PencereTara(uintptr_t, intptr_t)');
  const say = user.func('EnumWindows', 'int', [koffi.pointer(tara), 'intptr_t']);
  const gorunur = user.func('int IsWindowVisible(uintptr_t)');
  const simge = user.func('int IsIconic(uintptr_t)');
  const sinir = user.func('int GetWindowRect(uintptr_t, void *)');
  const pencereCiz = user.func('int PrintWindow(uintptr_t, uintptr_t, uint32_t)');
  const sahip = user.func('uint32_t GetWindowThreadProcessId(uintptr_t, _Out_ uint32_t *)');
  // Koordinatlar her ekranda gerçek piksel olsun (karışık ölçekli ekranlar dahil).
  user.func('int SetProcessDpiAwarenessContext(intptr_t)')(-4);
  const f = {
    on: user.func('uintptr_t GetForegroundWindow()'),
    ekran: user.func('uintptr_t MonitorFromWindow(uintptr_t, uint32_t)'),
    ekranBilgi: user.func('int GetMonitorInfoW(uintptr_t, void *)'),
    dcAl: user.func('uintptr_t GetDC(uintptr_t)'),
    dcBirak: user.func('int ReleaseDC(uintptr_t, uintptr_t)'),
    dcYap: gdi.func('uintptr_t CreateCompatibleDC(uintptr_t)'),
    dcSil: gdi.func('int DeleteDC(uintptr_t)'),
    resim: gdi.func('uintptr_t CreateCompatibleBitmap(uintptr_t, int, int)'),
    sec: gdi.func('uintptr_t SelectObject(uintptr_t, uintptr_t)'),
    sil: gdi.func('int DeleteObject(uintptr_t)'),
    kip: gdi.func('int SetStretchBltMode(uintptr_t, int)'),
    kopyala: gdi.func('int StretchBlt(uintptr_t, int, int, int, int, uintptr_t, int, int, int, int, uint32_t)'),
    oku: gdi.func('int GetDIBits(uintptr_t, uintptr_t, uint32_t, uint32_t, void *, void *, uint32_t)'),
  };
  /** Ön plandaki pencerenin ekranı, fiziksel piksel. */
  function alan(on) {
    const bilgi = Buffer.alloc(40);
    bilgi.writeUInt32LE(40);
    if (!f.ekranBilgi(f.ekran(on, 1), bilgi)) throw new Error('ekran bulunamadı');
    const [sol, ust, sag, alt] = [4, 8, 12, 16].map((k) => bilgi.readInt32LE(k));
    return { x: sol, y: ust, en: sag - sol, boy: alt - ust };
  }
  function kutu(hwnd) {
    const b = Buffer.alloc(16);
    if (!sinir(hwnd, b)) throw new Error('Pencere sınırı okunamadı.');
    const [x, y, sag, alt] = [0, 4, 8, 12].map(k => b.readInt32LE(k));
    return { x, y, en: sag - x, boy: alt - y };
  }
  function yakala(on, bilgiOku) {
    const monitor = alan(on);
    const a = kesisim(monitor, kutu(on));
    if (!a) throw new Error('Öndeki pencere görünmüyor.');
    const pencereler = [];
    const denetle = () => {
      if (!say((hwnd) => {
        try {
          if (gorunur(hwnd) && !simge(hwnd) && kesisim(monitor, kutu(hwnd))) {
            const pid = [0];
            if (!sahip(hwnd, pid)) return 0;
            pencereler.push(bilgiOku(`${hwnd}:${pid[0]}`));
          }
          return 1;
        } catch { return 0; }
      }, 0)) throw new Error('Görünür pencereler denetlenemedi.');
    };
    denetle();
    if (Number(f.on()) !== on) throw new Error('Pencere değişti.');
    const oran = Math.min(1, AZAMI_KENAR / Math.max(a.en, a.boy));
    const en = Math.round(a.en * oran);
    const boy = Math.round(a.boy * oran);
    const ekranDc = f.dcAl(0);
    const dc = f.dcYap(ekranDc);
    const resim = f.resim(ekranDc, en, boy);
    try {
      const eski = f.sec(dc, resim);
      f.kip(dc, 4); // HALFTONE
      const tamam = f.kopyala(dc, 0, 0, en, boy, ekranDc, a.x, a.y, a.en, a.boy, 0x40CC0020); // SRCCOPY | CAPTUREBLT
      f.sec(dc, eski);
      const bas = Buffer.alloc(40);
      bas.writeUInt32LE(40); bas.writeInt32LE(en, 4); bas.writeInt32LE(-boy, 8); bas.writeUInt16LE(1, 12); bas.writeUInt16LE(32, 14);
      const pikseller = Buffer.alloc(en * boy * 4);
      if (!tamam || f.oku(dc, resim, 0, boy, pikseller, bas, 0) !== boy) throw new Error('ekran görüntüsü alınamadı');
      denetle();
      return { alan: a, pencereler, png: pngYap(pikseller, en, boy) };
    } finally {
      f.sil(resim); f.dcSil(dc); f.dcBirak(0, ekranDc);
    }
  }
  /** Arkadaki pencerenin yalnız kendi görüntüsü: öne getirilmez, üstündeki pencereler görüntüye girmez. */
  function yakalaArka(hwnd) {
    if (!gorunur(hwnd) || simge(hwnd)) throw new Error('Pencere küçültülmüş.');
    const a = kutu(hwnd);
    if (a.en < 40 || a.boy < 40) throw new Error('Pencere çok küçük.');
    const oran = Math.min(1, AZAMI_KENAR / Math.max(a.en, a.boy));
    const en = Math.round(a.en * oran), boy = Math.round(a.boy * oran);
    const ekranDc = f.dcAl(0);
    const tamDc = f.dcYap(ekranDc), dc = f.dcYap(ekranDc);
    const tamResim = f.resim(ekranDc, a.en, a.boy), resim = f.resim(ekranDc, en, boy);
    try {
      const eskiTam = f.sec(tamDc, tamResim), eski = f.sec(dc, resim);
      const cizildi = pencereCiz(hwnd, tamDc, 2); // PW_RENDERFULLCONTENT
      f.kip(dc, 4);
      const tamam = f.kopyala(dc, 0, 0, en, boy, tamDc, 0, 0, a.en, a.boy, 0x00CC0020);
      f.sec(tamDc, eskiTam); f.sec(dc, eski);
      const bas = Buffer.alloc(40);
      bas.writeUInt32LE(40); bas.writeInt32LE(en, 4); bas.writeInt32LE(-boy, 8); bas.writeUInt16LE(1, 12); bas.writeUInt16LE(32, 14);
      const pikseller = Buffer.alloc(en * boy * 4);
      if (!cizildi || !tamam || f.oku(dc, resim, 0, boy, pikseller, bas, 0) !== boy || tekRenkMi(pikseller)) throw new Error('Pencere arkadan görüntülenemedi.');
      return { alan: a, png: pngYap(pikseller, en, boy) };
    } finally {
      f.sil(tamResim); f.sil(resim); f.dcSil(tamDc); f.dcSil(dc); f.dcBirak(0, ekranDc);
    }
  }
  return { yakala, yakalaArka };
}
