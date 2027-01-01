// Nova'nın yönettiği Skydive motoru: ayrı süreçte çalışır, iş başlayınca açılır, bitince kapanır.
// Ana süreçten { id, komut } alır, { id, tamam, ... } döner. Nova'dan koparsa kendini kapatır.
import { createRequire } from 'node:module';
import { createWindowsKeyStateReader, openWindows } from './desktop/windows.mjs';
import { asilBaslik, goruntuAc, yazidanDegisti } from './goruntu.mjs';

const bekle = (ms) => new Promise((coz) => setTimeout(coz, ms));
const hata = (kod) => Object.assign(new Error(kod), { kod });

const goruntu = goruntuAc();
// Motor fiziksel pikselle çalışır; Electron'un DIP çevirisine gerek yok.

const koffi = createRequire(import.meta.url)('koffi');
const user = koffi.load('user32.dll');
const imlecOku = user.func('int GetPhysicalCursorPos(void *)');
const imlec = () => {
  const b = Buffer.alloc(8);
  if (!imlecOku(b)) throw hata('kullanici');
  return { x: b.readInt32LE(0), y: b.readInt32LE(4) };
};
const el = openWindows({ screen: { dipToScreenPoint: (p) => p, screenToDipPoint: (p) => p, getCursorScreenPoint: imlec } });
const tuslar = createWindowsKeyStateReader();

let sonGoruntu; // { alan, on }
let iptal;
let bizimEsc = 0;

// İki kez Esc her uygulamada durdurur. Motorun kendi gönderdiği Esc sayılmaz.
let escBasili = false;
let sonEsc = 0;
setInterval(() => {
  const basili = tuslar.isKeyDown(0x1b);
  if (basili && !escBasili && Date.now() - bizimEsc > 250) {
    if (Date.now() - sonEsc <= 1200) {
      iptal?.abort(hata('durduruldu'));
      process.send({ olay: 'esc' });
      sonEsc = 0;
    } else sonEsc = Date.now();
  }
  escBasili = basili;
}, 40);

const parcala = (kimlik) => (kimlik ? kimlik.split(':').map(Number) : []);
const baslikOku = user.func('int GetWindowTextW(uintptr_t, void *, int)');
const sinifOku = user.func('int GetClassNameW(uintptr_t, void *, int)');
const ata = user.func('uintptr_t GetAncestor(uintptr_t, uint32_t)');
const metin = (oku, hwnd) => {
  const b = Buffer.alloc(65536);
  return b.toString('utf16le', 0, oku(hwnd, b, 32768) * 2);
};
function pencereBilgisi(kimlik) {
  if (!kimlik) return { baslik: '', surec: '' };
  return { kimlik, baslik: metin(baslikOku, parcala(kimlik)[0]), surec: el.focusName(kimlik) ?? '' };
}
const sahipOku = user.func('uint32_t GetWindowThreadProcessId(uintptr_t, _Out_ uint32_t *)');
const sonGirdiOku = user.func('int GetLastInputInfo(void *)');
const sayac = koffi.load('kernel32.dll').func('uint32_t GetTickCount()');
/** Klavye ya da fareye en son kaç ms önce dokunuldu? Adıyla basmak buna yazılmaz. */
function girdiMs() {
  const b = Buffer.alloc(8);
  b.writeUInt32LE(8);
  return sonGirdiOku(b) ? (sayac() - b.readUInt32LE(4)) >>> 0 : undefined;
}
/** Kimlik verilirse arkadaki o pencere; kapandıysa ya da numarası başkasına geçtiyse hata. */
function onPencere({ kimlik } = {}) {
  if (!kimlik) return { ...pencereBilgisi(el.foreground()), girdiMs: girdiMs() };
  const [hwnd, pid] = parcala(kimlik);
  const sahip = [0];
  if (!sahipOku(hwnd, sahip) || sahip[0] !== pid) throw hata('pencere_yok');
  return { ...pencereBilgisi(kimlik), girdiMs: girdiMs() };
}

/** Öndeki pencerenin kendisi, onun açtığı iletişim kutusu ya da menüsü. Aynı uygulamanın başka penceresi değildir. */
function onPencereninMi(kimlik, on) {
  if (kimlik === on) return true;
  const [hwnd, pid] = parcala(kimlik);
  const [onHwnd, onPid] = parcala(on);
  return pid === onPid && (Number(ata(hwnd, 3)) === onHwnd || metin(sinifOku, hwnd) === '#32768'); // GA_ROOTOWNER, menü
}

/** Yalnız bu adımda gönderilmiş harfler başlığı değiştirmiş olabilir. */
let yazilan = '';
function hedefKontrol(nokta) {
  const on = el.foreground();
  if (!on || on !== sonGoruntu?.on) throw hata('pencere_degisti');
  const baslik = asilBaslik(metin(baslikOku, parcala(on)[0]));
  if (baslik !== sonGoruntu.baslik) {
    if (!yazidanDegisti(sonGoruntu.baslik, baslik, yazilan)) throw hata('pencere_degisti');
    sonGoruntu.baslik = baslik;
  }
  // Üstte başka bir uygulama (ör. Nova'nın onay kartı) varsa ona basılmaz.
  if (nokta && !onPencereninMi(el.trialTargetAt(nokta), on)) throw hata('baska_pencere');
}

function fareAyni(bas) {
  const son = el.sample();
  return !son.buttons && !bas.buttons && bas.x === son.x && bas.y === son.y;
}

async function fareBos(ms) {
  const bas = el.sample();
  for (let sure = 0; sure < ms; sure += 30) {
    await bekle(30);
    if (!fareAyni(bas)) return false;
  }
  return true;
}

async function git(nokta, signal) {
  const bas = el.sample();
  let beklenen = bas;
  for (let i = 1; i <= 8; i++) {
    signal.throwIfAborted();
    if (!fareAyni(beklenen)) throw hata('kullanici');
    beklenen = { x: Math.round(bas.x + (nokta.x - bas.x) * i / 8), y: Math.round(bas.y + (nokta.y - bas.y) * i / 8) };
    el.move(beklenen);
    await bekle(12);
  }
  await bekle(50);
}

function imlecKontrol(nokta) {
  const son = el.sample();
  if (son.buttons || (nokta && (son.x !== nokta.x || son.y !== nokta.y))) throw hata('kullanici');
  hedefKontrol(son);
}

async function bas(dugme, kez, nokta, signal) {
  for (let i = 0; i < kez; i++) {
    signal.throwIfAborted();
    imlecKontrol(nokta);
    el.button(dugme, true);
    try { await bekle(35); } finally { el.button(dugme, false); }
    if (i + 1 < kez) await bekle(60);
  }
}

/** Windows 11 Not Defteri toplu gelen harfleri işleyemeden son harfi okur ("rrrr"); harfler tek tek, arayla gider. */
const HARF_ARASI_MS = 10;
async function harfHarfYaz(yazi, signal, odakKontrol) {
  for (const harf of yazi) {
    await el.type(harf, signal, odakKontrol);
    yazilan += harf;
    await bekle(HARF_ARASI_MS);
  }
}

const komutlar = {
  pencere: onPencere,
  async fare() { return { bos: await fareBos(420) }; },
  gozle({ kimlik } = {}) {
    yazilan = '';
    const on = el.foreground();
    if (kimlik && kimlik !== on) {
      const p = onPencere({ kimlik });
      if (!p.surec) throw hata('pencere_yok');
      const { alan, png } = goruntu.yakalaArka(parcala(kimlik)[0]);
      // Hedef önde olmadığı için bu görüntüyle fare ya da klavye kullanılamaz: hedefKontrol durdurur.
      sonGoruntu = { alan, on: kimlik, odak: undefined, baslik: asilBaslik(p.baslik) };
      return { mime: 'image/png', veri: png.toString('base64'), ...p, pencereler: [], alan };
    }
    if (!on) throw hata('pencere_yok');
    const p = pencereBilgisi(on);
    if (!p.surec) throw hata('pencere_yok');
    const odak = el.focusedControl();
    const { alan, png, pencereler } = goruntu.yakala(parcala(on)[0], pencereBilgisi);
    sonGoruntu = { alan, on, odak, baslik: asilBaslik(p.baslik) };
    hedefKontrol();
    return { mime: 'image/png', veri: png.toString('base64'), ...p, pencereler, alan };
  },
  async yap({ eylemler }) {
    if (!sonGoruntu) throw hata('goruntu_yok');
    const kontrol = new AbortController();
    iptal = kontrol;
    const { signal } = kontrol;
    const { alan } = sonGoruntu;
    yazilan = '';
    // Alan tıklamayla seçilebilir. İlk tuştan son harfe kadar aynı odakta kalmalı.
    let odak = sonGoruntu.odak;
    const odakKontrol = () => {
      hedefKontrol();
      const simdi = el.focusedControl();
      if (simdi == null || simdi !== odak) throw hata('pencere_degisti');
    };
    try {
      hedefKontrol();
      for (const e of eylemler) {
        signal.throwIfAborted();
        const nokta = Number.isFinite(e.x) && Number.isFinite(e.y)
          ? { x: alan.x + Math.round((alan.en - 1) * e.x / 1000), y: alan.y + Math.round((alan.boy - 1) * e.y / 1000) } : undefined;
        hedefKontrol(nokta);
        if (nokta || e.name === 'scroll') {
          if (!await fareBos(150)) throw hata('kullanici');
          signal.throwIfAborted();
          hedefKontrol(nokta);
          if (nokta) await git(nokta, signal);
        }
        signal.throwIfAborted();
        el.sample(); // kendi hareketimiz elle giriş sayılmasın
        if (e.name === 'click') await bas('left', 1, nokta, signal);
        else if (e.name === 'doubleClick') await bas('left', 2, nokta, signal);
        else if (e.name === 'rightClick') await bas('right', 1, nokta, signal);
        else if (e.name === 'scroll') { imlecKontrol(nokta); el.wheel(e.dy); }
        else if (e.name === 'key') { odakKontrol(); if (e.key === 'escape') bizimEsc = Date.now(); el.key(e.key); }
        else if (e.name === 'type') await harfHarfYaz(e.text, signal, odakKontrol);
        else throw hata('bilinmeyen_eylem');
        await bekle(120);
        el.sample();
        if (e.name === 'click') odak = el.focusedControl();
      }
      return {};
    } finally {
      if (iptal === kontrol) iptal = undefined;
    }
  },
  dur() {
    iptal?.abort(hata('durduruldu'));
    return {};
  },
};

process.on('message', async ({ id, komut, ...girdi }) => {
  try {
    process.send({ id, tamam: true, ...(await komutlar[komut](girdi)) });
  } catch (h) {
    process.send({ id, tamam: false, kod: h?.kod ?? 'giris' });
  }
});
process.on('disconnect', () => { el.close(); process.exit(0); });
process.send({ olay: 'hazir' });
