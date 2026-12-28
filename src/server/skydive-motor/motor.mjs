// Nova'nın yönettiği Skydive motoru: ayrı süreçte çalışır, iş başlayınca açılır, bitince kapanır.
// Ana süreçten { id, komut } alır, { id, tamam, ... } döner. Nova'dan koparsa kendini kapatır.
import { createRequire } from 'node:module';
import { createWindowsKeyStateReader, openWindows } from './desktop/windows.mjs';
import { asilBaslik, goruntuAc } from './goruntu.mjs';

const bekle = (ms) => new Promise((coz) => setTimeout(coz, ms));
const hata = (kod) => Object.assign(new Error(kod), { kod });

const goruntu = goruntuAc();
// Motor fiziksel pikselle çalışır; Electron'un DIP çevirisine gerek yok.

const user = createRequire(import.meta.url)('koffi').load('user32.dll');
const imlecOku = user.func('int GetPhysicalCursorPos(void *)');
const imlec = () => {
  const b = Buffer.alloc(8);
  imlecOku(b);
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
  return { baslik: metin(baslikOku, parcala(kimlik)[0]), surec: el.focusName(kimlik) ?? '' };
}
const onPencere = () => pencereBilgisi(el.foreground());

/** Öndeki pencerenin kendisi, onun açtığı iletişim kutusu ya da menüsü. Aynı uygulamanın başka penceresi değildir. */
function onPencereninMi(kimlik, on) {
  if (kimlik === on) return true;
  const [hwnd, pid] = parcala(kimlik);
  const [onHwnd, onPid] = parcala(on);
  return pid === onPid && (Number(ata(hwnd, 3)) === onHwnd || metin(sinifOku, hwnd) === '#32768'); // GA_ROOTOWNER, menü
}

function hedefKontrol(nokta) {
  const on = el.foreground();
  if (!on || on !== sonGoruntu?.on || asilBaslik(metin(baslikOku, parcala(on)[0])) !== sonGoruntu.baslik) throw hata('pencere_degisti');
  // Üstte başka bir uygulama (ör. Nova'nın onay kartı) varsa ona basılmaz.
  if (nokta && !onPencereninMi(el.trialTargetAt(nokta), on)) throw hata('baska_pencere');
}

async function git(nokta, signal) {
  const bas = imlec();
  for (let i = 1; i <= 8; i++) {
    signal.throwIfAborted();
    el.move({ x: Math.round(bas.x + (nokta.x - bas.x) * i / 8), y: Math.round(bas.y + (nokta.y - bas.y) * i / 8) });
    await bekle(12);
  }
  await bekle(50);
  const son = imlec();
  if (Math.abs(son.x - nokta.x) > 4 || Math.abs(son.y - nokta.y) > 4) throw hata('kullanici');
}

async function bas(dugme, kez, nokta, signal) {
  for (let i = 0; i < kez; i++) {
    signal.throwIfAborted();
    hedefKontrol(nokta);
    el.button(dugme, true);
    try { await bekle(35); } finally { el.button(dugme, false); }
    if (i + 1 < kez) await bekle(60);
  }
}

const komutlar = {
  pencere: onPencere,
  gozle() {
    const on = el.foreground();
    if (!on) throw hata('pencere_yok');
    const p = pencereBilgisi(on);
    if (!p.surec) throw hata('pencere_yok');
    const { alan, png, pencereler } = goruntu.yakala(parcala(on)[0], pencereBilgisi);
    sonGoruntu = { alan, on, baslik: asilBaslik(p.baslik) };
    hedefKontrol();
    return { mime: 'image/png', veri: png.toString('base64'), ...p, kimlik: on, pencereler };
  },
  async yap({ eylemler }) {
    if (!sonGoruntu) throw hata('goruntu_yok');
    const kontrol = new AbortController();
    iptal = kontrol;
    const { signal } = kontrol;
    const { alan } = sonGoruntu;
    try {
      hedefKontrol();
      for (const e of eylemler) {
        signal.throwIfAborted();
        const nokta = Number.isFinite(e.x) && Number.isFinite(e.y)
          ? { x: alan.x + Math.round((alan.en - 1) * e.x / 1000), y: alan.y + Math.round((alan.boy - 1) * e.y / 1000) } : undefined;
        hedefKontrol(nokta);
        if (nokta) await git(nokta, signal);
        signal.throwIfAborted();
        el.sample(); // kendi hareketimiz elle giriş sayılmasın
        if (e.name === 'click') await bas('left', 1, nokta, signal);
        else if (e.name === 'doubleClick') await bas('left', 2, nokta, signal);
        else if (e.name === 'rightClick') await bas('right', 1, nokta, signal);
        else if (e.name === 'scroll') { hedefKontrol(nokta); el.wheel(e.dy); }
        else if (e.name === 'key') { if (e.key === 'escape') bizimEsc = Date.now(); el.key(e.key); }
        else if (e.name === 'type') await el.type(e.text, signal, () => hedefKontrol());
        else throw hata('bilinmeyen_eylem');
        await bekle(120);
        el.sample();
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
