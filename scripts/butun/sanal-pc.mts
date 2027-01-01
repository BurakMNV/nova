// Bellekte tutulan sanal Windows bilgisayarı: pencereler, düğmeler, medya oturumları,
// ayarlar, ses, parlaklık, pano, sanal disk ve hata enjeksiyonu.
// Gerçek bilgisayara, pencereye, sese, fareye veya klavyeye ASLA dokunmaz.
import { existsSync, mkdirSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import {
  BilgisayarUi,
  uiIptali,
  uiPencere,
  type BilgisayarUiIstek,
  type UiBetikCalistir,
} from '../../src/server/bilgisayar-ui.ts';
import type { KomutEli } from '../../src/server/ekran-gorevi.ts';
import type { OnPencere, SkydiveDurumu, SkydiveEylem, SkydiveFaz, SkydiveMotoru } from '../../src/server/skydive.ts';
import type { SpotifyCalistir } from '../../src/server/spotify-cal.ts';
import type { YoutubeVideo } from '../../src/server/youtube-cal.ts';
import { sade } from '../../src/server/yonlendirici.ts';

export interface SanalKutu {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SanalOge {
  tip: 'Button' | 'Edit' | 'Text' | 'MenuItem' | 'ListItem' | 'CheckBox' | 'TabItem';
  ad: string;
  id?: string;
  kutu: SanalKutu;
  metin?: string;
  parola?: true;
  tiklaninca?: (pc: SanalBilgisayar, pencere: SanalPencere, oge: SanalOge) => void;
}

export interface SanalPencere {
  id: number;
  pid: number;
  baslik: string;
  surec: string;
  onde: boolean;
  kucuk: boolean;
  buyuk: boolean;
  tamEkran: boolean;
  yan?: 'sol' | 'sag';
  alan: { x: number; y: number; en: number; boy: number };
  sekmeler?: string[];
  ogeler: SanalOge[];
  kaydedilmemisIs?: boolean;
  /** >0 ise odaklama/açma bu kadar kez one_gelmedi döner. */
  oneGelmezKalan?: number;
  /** Hesap makinesi gibi uygulamalar için iç durum. */
  durum?: Record<string, unknown>;
}

export interface SanalMedyaOturumu {
  kimlik: string;
  uygulama: string;
  durum: 'Playing' | 'Paused' | 'Stopped';
  parca: string;
  sanatci?: string;
  siteler: string[];
  aktif: boolean;
}

export interface SanalDosyaTanimi {
  /** Ev klasörü altı göreli yol, ör. "Downloads/Teklif-Aralik.pdf" */
  yol: string;
  icerik: string;
  /** Şu andan kaç saat önce değiştirilmiş görünsün */
  saatOnce?: number;
}

export interface ArizaEnjeksiyonu {
  /** Uygulama açma ilk N kez başarısız olur (norm ad -> kalan hata sayısı). */
  uygulamaAcHatasi?: Record<string, number>;
  /** ayar_degistir ilk N kez değişmemiş döner (ayar adı -> kalan hata sayısı). */
  ayarDegismedi?: Record<string, number>;
  /** UI tıklama / ekran adımı gecikmesi (ms); "dur" senaryosu için. */
  uiGecikmeMs?: number;
}

export interface SanalBilgisayarSecenek {
  diskKoku?: string;
  pencereler?: Array<Partial<SanalPencere> & { baslik: string; surec: string }>;
  novaOnde?: boolean;
  sesSeviyesi?: number;
  sesSessiz?: boolean;
  parlaklik?: number;
  ayarlar?: Partial<SanalAyarlar>;
  pano?: string;
  medya?: SanalMedyaOturumu[];
  dosyalar?: SanalDosyaTanimi[];
  ariza?: ArizaEnjeksiyonu;
}

export interface SanalAyarlar {
  karanlik_tema: 'koyu' | 'acik';
  gece_isigi: 'acik' | 'kapali';
  rahatsiz_etme: 'acik' | 'kapali';
  wifi: 'acik' | 'kapali';
  bluetooth: 'acik' | 'kapali';
  ucak_modu: 'acik' | 'kapali';
}

export interface SanalDurumOzeti {
  novaOnde: boolean;
  sesSeviyesi: number;
  sesSessiz: boolean;
  parlaklik: number;
  ayarlar: SanalAyarlar;
  pano: string;
  kilitlendi: boolean;
  gucIslemleri: string[];
  acilanAdresler: string[];
  pencereler: Array<{
    baslik: string;
    surec: string;
    onde: boolean;
    kucuk: boolean;
    buyuk: boolean;
    tamEkran: boolean;
    yan?: 'sol' | 'sag';
    sekmeSayisi: number;
    kaydedilmemisIs: boolean;
    metinler: Record<string, string>;
    durum?: Record<string, unknown>;
  }>;
  medya: SanalMedyaOturumu[];
}

const norm = (s: string) => sade(s).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// --- Saf Node.js PNG üretici (bağımlılıksız, Gemini görsel girişi için geçerli PNG) ---
const CRC_TABLO = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLO[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngParca(tur: string, veri: Buffer): Buffer {
  const t = Buffer.from(tur, 'ascii');
  const uzunluk = Buffer.alloc(4);
  uzunluk.writeUInt32BE(veri.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, veri])), 0);
  return Buffer.concat([uzunluk, t, veri, crc]);
}

export function sanalPngUret(pencere: SanalPencere): string {
  const w = 320;
  const h = 180;
  const ham = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const satir = y * (w * 3 + 1);
    ham[satir] = 0; // filtre yok
    const baslik = y < 18;
    for (let x = 0; x < w; x++) {
      const i = satir + 1 + x * 3;
      ham[i] = baslik ? 32 : 242;
      ham[i + 1] = baslik ? 42 : 244;
      ham[i + 2] = baslik ? 58 : 248;
    }
  }
  const { x: ax, y: ay, en, boy } = pencere.alan;
  for (const oge of pencere.ogeler) {
    const x0 = Math.max(0, Math.min(w - 1, Math.round(((oge.kutu.x - ax) / Math.max(1, en)) * w)));
    const y0 = Math.max(0, Math.min(h - 1, Math.round(((oge.kutu.y - ay) / Math.max(1, boy)) * h)));
    const x1 = Math.max(x0 + 1, Math.min(w, Math.round(((oge.kutu.x + oge.kutu.w - ax) / Math.max(1, en)) * w)));
    const y1 = Math.max(y0 + 1, Math.min(h, Math.round(((oge.kutu.y + oge.kutu.h - ay) / Math.max(1, boy)) * h)));
    const renk: [number, number, number] = oge.tip === 'Button' ? [70, 120, 210] : oge.tip === 'Edit' ? [255, 255, 255] : [200, 210, 225];
    for (let y = y0; y < y1; y++) {
      const satir = y * (w * 3 + 1);
      for (let x = x0; x < x1; x++) {
        const i = satir + 1 + x * 3;
        ham[i] = renk[0];
        ham[i + 1] = renk[1];
        ham[i + 2] = renk[2];
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit derinliği
  ihdr[9] = 2; // RGB
  const imza = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    imza,
    pngParca('IHDR', ihdr),
    pngParca('IDAT', deflateSync(ham)),
    pngParca('IEND', Buffer.alloc(0)),
  ]);
  return png.toString('base64');
}

// --- Hazır uygulama pencere şablonları ---
export function hesapMakinesiPenceresi(id: number, pid: number, onde = false): SanalPencere {
  const alan = { x: 100, y: 100, en: 360, boy: 520 };
  const durum = { ekran: '0', sol: null as number | null, islem: null as string | null, yeniGiris: true };
  const ekranYaz = (p: SanalPencere) => {
    const oge = p.ogeler.find((o) => o.id === 'CalculatorResults');
    if (oge) {
      oge.ad = `Ekran değeri ${durum.ekran}`;
      oge.metin = durum.ekran;
    }
    p.durum = { ...durum };
  };
  const hesapla = (a: number, b: number, op: string) =>
    op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : op === '/' ? (b === 0 ? 0 : a / b) : b;
  const rakam = (r: string) => (_pc: SanalBilgisayar, p: SanalPencere) => {
    durum.ekran = durum.yeniGiris || durum.ekran === '0' ? r : durum.ekran + r;
    durum.yeniGiris = false;
    ekranYaz(p);
  };
  const opBas = (op: string) => (_pc: SanalBilgisayar, p: SanalPencere) => {
    const cur = Number(durum.ekran);
    if (durum.sol !== null && durum.islem && !durum.yeniGiris) {
      durum.sol = hesapla(durum.sol, cur, durum.islem);
      durum.ekran = String(durum.sol);
    } else {
      durum.sol = cur;
    }
    durum.islem = op;
    durum.yeniGiris = true;
    ekranYaz(p);
  };
  const esittir = (_pc: SanalBilgisayar, p: SanalPencere) => {
    if (durum.sol !== null && durum.islem) {
      const sonuc = hesapla(durum.sol, Number(durum.ekran), durum.islem);
      durum.ekran = String(sonuc);
      durum.sol = null;
      durum.islem = null;
      durum.yeniGiris = true;
      ekranYaz(p);
    }
  };
  const temizle = (_pc: SanalBilgisayar, p: SanalPencere) => {
    durum.ekran = '0';
    durum.sol = null;
    durum.islem = null;
    durum.yeniGiris = true;
    ekranYaz(p);
  };
  const dugmeler: Array<[string, string, number, number, SanalOge['tiklaninca']]> = [
    ['Temizle', 'clearButton', 110, 200, temizle],
    ['Bölü', 'divideButton', 370, 200, opBas('/')],
    ['Yedi', 'num7Button', 110, 260, rakam('7')],
    ['Sekiz', 'num8Button', 195, 260, rakam('8')],
    ['Dokuz', 'num9Button', 280, 260, rakam('9')],
    ['Çarpı', 'multiplyButton', 370, 260, opBas('*')],
    ['Dört', 'num4Button', 110, 320, rakam('4')],
    ['Beş', 'num5Button', 195, 320, rakam('5')],
    ['Altı', 'num6Button', 280, 320, rakam('6')],
    ['Eksi', 'minusButton', 370, 320, opBas('-')],
    ['Bir', 'num1Button', 110, 380, rakam('1')],
    ['İki', 'num2Button', 195, 380, rakam('2')],
    ['Üç', 'num3Button', 280, 380, rakam('3')],
    ['Artı', 'plusButton', 370, 380, opBas('+')],
    ['Sıfır', 'num0Button', 195, 440, rakam('0')],
    ['Eşittir', 'equalButton', 370, 440, esittir],
  ];
  return {
    id, pid, baslik: 'Hesap Makinesi', surec: 'CalculatorApp',
    onde, kucuk: false, buyuk: false, tamEkran: false, alan,
    durum: { ...durum },
    ogeler: [
      { tip: 'Text', ad: 'Ekran değeri 0', id: 'CalculatorResults', metin: '0', kutu: { x: 110, y: 130, w: 330, h: 55 } },
      ...dugmeler.map(([ad, oid, x, y, tiklaninca]): SanalOge => ({
        tip: 'Button', ad, id: oid, kutu: { x, y, w: 75, h: 50 }, tiklaninca,
      })),
    ],
  };
}

export function notDefteriPenceresi(id: number, pid: number, onde = false, baslik = 'Adsız - Not Defteri', ilkMetin = '', kaydedilmemisIs = false): SanalPencere {
  return {
    id, pid, baslik, surec: 'notepad', onde, kucuk: false, buyuk: false, tamEkran: false,
    alan: { x: 160, y: 120, en: 800, boy: 600 },
    kaydedilmemisIs,
    ogeler: [
      { tip: 'Edit', ad: 'Metin Düzenleyici', id: 'RichEditD2DPT', metin: ilkMetin, kutu: { x: 170, y: 180, w: 780, h: 520 } },
      { tip: 'MenuItem', ad: 'Dosya', kutu: { x: 170, y: 145, w: 60, h: 25 } },
      { tip: 'MenuItem', ad: 'Düzen', kutu: { x: 235, y: 145, w: 60, h: 25 } },
    ],
  };
}

export function chromePenceresi(id: number, pid: number, onde = false, baslik = 'Yeni Sekme - Google Chrome'): SanalPencere {
  return {
    id, pid, baslik, surec: 'chrome', onde, kucuk: false, buyuk: false, tamEkran: false,
    alan: { x: 0, y: 0, en: 1920, boy: 1040 },
    sekmeler: [baslik],
    ogeler: [
      { tip: 'Edit', ad: 'Adres ve arama çubuğu', id: 'omnibox', metin: '', kutu: { x: 160, y: 45, w: 1200, h: 34 } },
      { tip: 'Button', ad: 'Yenile', kutu: { x: 110, y: 45, w: 34, h: 34 } },
      { tip: 'Button', ad: 'Yeni sekme', kutu: { x: 260, y: 8, w: 32, h: 30 } },
    ],
  };
}

export function paintPenceresi(id: number, pid: number, onde = false): SanalPencere {
  const tiklananlar: string[] = [];
  const dugme = (ad: string, x: number): SanalOge => ({
    tip: 'Button', ad, kutu: { x, y: 110, w: 80, h: 36 },
    tiklaninca: (_pc, p) => {
      tiklananlar.push(ad);
      p.durum = { ...p.durum, tiklananlar: [...tiklananlar], sonSecim: ad };
    },
  });
  return {
    id, pid, baslik: 'Adsız - Paint', surec: 'mspaint', onde, kucuk: false, buyuk: false, tamEkran: false,
    alan: { x: 80, y: 60, en: 1200, boy: 800 },
    durum: { tiklananlar: [] },
    ogeler: [
      dugme('Ayarlar', 100),
      dugme('Fırça', 190),
      dugme('Renk', 280),
      dugme('Kırmızı', 370),
      dugme('Kaydet', 460),
    ],
  };
}

function varsayilanPencereKur(ad: string, id: number, pid: number, onde: boolean): SanalPencere {
  const n = norm(ad);
  if (n.includes('hesap makinesi') || n === 'calc' || n.includes('calculator')) return hesapMakinesiPenceresi(id, pid, onde);
  if (n.includes('not defteri') || n.includes('notepad')) return notDefteriPenceresi(id, pid, onde);
  if (n.includes('chrome') || n.includes('tarayici')) return chromePenceresi(id, pid, onde);
  if (n.includes('paint') || n.includes('mspaint')) return paintPenceresi(id, pid, onde);
  if (n.includes('spotify')) {
    return {
      id, pid, baslik: 'Spotify Premium', surec: 'Spotify', onde, kucuk: false, buyuk: false, tamEkran: false,
      alan: { x: 100, y: 80, en: 1280, boy: 820 },
      ogeler: [
        { tip: 'Button', ad: 'Ana Sayfa', kutu: { x: 120, y: 140, w: 140, h: 36 } },
        { tip: 'Button', ad: 'Ara', kutu: { x: 120, y: 185, w: 140, h: 36 } },
        { tip: 'Button', ad: 'Beğenilen Şarkılar', kutu: { x: 120, y: 240, w: 180, h: 36 } },
        { tip: 'Button', ad: 'Oynat', kutu: { x: 700, y: 840, w: 48, h: 48 } },
        { tip: 'Text', ad: 'Kitaplığın', kutu: { x: 120, y: 215, w: 140, h: 20 } },
        ...Array.from({ length: 10 }, (_, i): SanalOge => ({
          tip: 'ListItem', ad: `Şarkı ${i + 1}`, kutu: { x: 340, y: 200 + i * 40, w: 600, h: 36 },
        })),
      ],
    };
  }
  if (n.includes('vlc')) {
    return {
      id, pid, baslik: 'VLC media player', surec: 'vlc', onde, kucuk: false, buyuk: false, tamEkran: false,
      alan: { x: 140, y: 90, en: 1000, boy: 680 },
      ogeler: [
        { tip: 'Button', ad: 'Oynat', kutu: { x: 180, y: 720, w: 48, h: 36 } },
        { tip: 'Button', ad: 'Durdur', kutu: { x: 235, y: 720, w: 48, h: 36 } },
      ],
    };
  }
  if (n.includes('league') || n === 'lol') {
    return {
      id, pid, baslik: 'League of Legends', surec: 'LeagueClientUx', onde, kucuk: false, buyuk: false, tamEkran: false,
      alan: { x: 160, y: 100, en: 1280, boy: 720 },
      ogeler: [
        { tip: 'Button', ad: 'OYNA', kutu: { x: 200, y: 130, w: 140, h: 44 } },
        { tip: 'Button', ad: 'Ana Sayfa', kutu: { x: 360, y: 130, w: 110, h: 44 } },
      ],
    };
  }
  if (n.includes('ayar') || n.includes('settings')) {
    return {
      id, pid, baslik: 'Ayarlar', surec: 'SystemSettings', onde, kucuk: false, buyuk: false, tamEkran: false,
      alan: { x: 140, y: 100, en: 1100, boy: 740 },
      ogeler: [
        { tip: 'Button', ad: 'Bluetooth ve cihazlar', kutu: { x: 170, y: 200, w: 220, h: 38 } },
        { tip: 'Button', ad: 'Ağ ve internet', kutu: { x: 170, y: 250, w: 220, h: 38 } },
        { tip: 'Button', ad: 'Sistem', kutu: { x: 170, y: 150, w: 220, h: 38 } },
      ],
    };
  }
  if (n.includes('dosya gezgini') || n.includes('explorer')) {
    return {
      id, pid, baslik: 'Dosya Gezgini', surec: 'explorer', onde, kucuk: false, buyuk: false, tamEkran: false,
      alan: { x: 120, y: 90, en: 1050, boy: 700 },
      ogeler: [
        { tip: 'ListItem', ad: 'Masaüstü', kutu: { x: 140, y: 170, w: 160, h: 30 } },
        { tip: 'ListItem', ad: 'İndirilenler', kutu: { x: 140, y: 205, w: 160, h: 30 } },
        { tip: 'ListItem', ad: 'Belgeler', kutu: { x: 140, y: 240, w: 160, h: 30 } },
      ],
    };
  }
  if (n.includes('gorev yoneticisi') || n.includes('task')) {
    return {
      id, pid, baslik: 'Görev Yöneticisi', surec: 'Taskmgr', onde, kucuk: false, buyuk: false, tamEkran: false,
      alan: { x: 200, y: 120, en: 900, boy: 640 },
      ogeler: [{ tip: 'Text', ad: 'İşlemler', kutu: { x: 220, y: 160, w: 120, h: 26 } }],
    };
  }
  const surec = n.replace(/[^a-z0-9]/g, '') || 'uygulama';
  return {
    id, pid, baslik: ad, surec, onde, kucuk: false, buyuk: false, tamEkran: false,
    alan: { x: 150, y: 110, en: 960, boy: 640 },
    ogeler: [{ tip: 'Button', ad: 'Tamam', kutu: { x: 200, y: 200, w: 100, h: 36 } }],
  };
}

const UYGULAMA_AD_ESANLAM: Record<string, string[]> = {
  notepad: ['not defteri', 'notepad'],
  calculatorapp: ['hesap makinesi', 'calculator', 'calc'],
  chrome: ['chrome', 'google chrome', 'tarayici'],
  spotify: ['spotify'],
  vlc: ['vlc', 'vlc media player'],
  leagueclientux: ['league of legends', 'lol', 'leagueclientux'],
  mspaint: ['paint', 'mspaint'],
  systemsettings: ['ayarlar', 'settings', 'systemsettings'],
  explorer: ['dosya gezgini', 'explorer'],
  excel: ['excel', 'microsoft excel'],
  code: ['vs code', 'vscode', 'visual studio code'],
};

function pencereEslesirMi(p: SanalPencere, aranan: string): boolean {
  const q = norm(aranan);
  if (!q) return false;
  const b = norm(p.baslik);
  const s = norm(p.surec.replace(/\.exe$/i, ''));
  if (b.includes(q) || s === q || s.includes(q)) return true;
  const es = UYGULAMA_AD_ESANLAM[s.replace(/\s+/g, '')];
  return Boolean(es?.some((a) => a === q || a.includes(q) || q.includes(a)));
}

function bekleIptalli(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) return Promise.reject(signal.reason ?? new Error('iptal'));
  return new Promise((coz, red) => {
    const iptal = () => { clearTimeout(t); red(signal!.reason ?? new Error('iptal')); };
    const t = setTimeout(() => { signal?.removeEventListener('abort', iptal); coz(); }, ms);
    signal?.addEventListener('abort', iptal, { once: true });
  });
}

export class SanalBilgisayar {
  private sonrakiId = 1001;
  private sonrakiPid = 4100;
  readonly pencereler: SanalPencere[] = [];
  novaOnde: boolean;
  sesSeviyesi: number;
  sesSessiz: boolean;
  parlaklik: number;
  ayarlar: SanalAyarlar;
  pano: string;
  kilitlendi = false;
  readonly gucIslemleri: string[] = [];
  readonly acilanAdresler: string[] = [];
  readonly medya: SanalMedyaOturumu[] = [];
  readonly olaylar: string[] = [];
  readonly evKlasoru: string;
  private readonly diskOlusturuldu: boolean;
  private readonly ariza: ArizaEnjeksiyonu;

  constructor(secenek: SanalBilgisayarSecenek = {}) {
    this.novaOnde = secenek.novaOnde ?? false;
    this.sesSeviyesi = secenek.sesSeviyesi ?? 50;
    this.sesSessiz = secenek.sesSessiz ?? false;
    this.parlaklik = secenek.parlaklik ?? 70;
    this.ayarlar = {
      karanlik_tema: 'koyu',
      gece_isigi: 'kapali',
      rahatsiz_etme: 'kapali',
      wifi: 'acik',
      bluetooth: 'acik',
      ucak_modu: 'kapali',
      ...secenek.ayarlar,
    };
    this.pano = secenek.pano ?? '';
    this.ariza = {
      uygulamaAcHatasi: { ...(secenek.ariza?.uygulamaAcHatasi ?? {}) },
      ayarDegismedi: { ...(secenek.ariza?.ayarDegismedi ?? {}) },
      uiGecikmeMs: secenek.ariza?.uiGecikmeMs ?? 0,
    };

    for (const p of secenek.pencereler ?? []) {
      const id = p.id ?? this.sonrakiId++;
      const pid = p.pid ?? this.sonrakiPid++;
      this.sonrakiId = Math.max(this.sonrakiId, id + 1);
      this.sonrakiPid = Math.max(this.sonrakiPid, pid + 1);
      const sablon = varsayilanPencereKur(p.surec || p.baslik, id, pid, Boolean(p.onde));
      const birlesik: SanalPencere = {
        ...sablon,
        ...p,
        id,
        pid,
        ogeler: p.ogeler ?? sablon.ogeler,
        alan: p.alan ?? sablon.alan,
      };
      this.pencereler.push(birlesik);
    }
    if (this.novaOnde) {
      for (const p of this.pencereler) p.onde = false;
    } else if (this.pencereler.length && !this.pencereler.some((p) => p.onde && !p.kucuk)) {
      const ilk = this.pencereler.find((p) => !p.kucuk);
      if (ilk) ilk.onde = true;
    }

    for (const m of secenek.medya ?? []) this.medya.push({ ...m });

    this.evKlasoru = secenek.diskKoku ?? path.join(process.cwd(), '.orkestra', 'butun', '.sanal-ev');
    this.diskOlusturuldu = Boolean(secenek.dosyalar?.length || secenek.diskKoku);
    if (this.diskOlusturuldu) {
      for (const alt of ['Desktop', 'Downloads', 'Documents', 'Pictures', 'Music', 'Videos']) {
        mkdirSync(path.join(this.evKlasoru, alt), { recursive: true });
      }
      for (const d of secenek.dosyalar ?? []) {
        const tam = path.join(this.evKlasoru, d.yol);
        mkdirSync(path.dirname(tam), { recursive: true });
        writeFileSync(tam, d.icerik, 'utf8');
        if (typeof d.saatOnce === 'number') {
          const t = new Date(Date.now() - d.saatOnce * 3_600_000);
          utimesSync(tam, t, t);
        }
      }
    }
  }

  temizle(): void {
    if (this.diskOlusturuldu) {
      try { rmSync(this.evKlasoru, { recursive: true, force: true }); } catch { /* temizlik */ }
    }
  }

  kimlik(p: SanalPencere): string {
    return `${p.id}:${p.pid}`;
  }

  pencereBul(aranan?: string, kimlik?: string): SanalPencere | undefined {
    if (kimlik) return this.pencereler.find((p) => this.kimlik(p) === kimlik);
    if (!aranan) return this.pencereler.find((p) => p.onde && !p.kucuk) ?? this.pencereler.find((p) => !p.kucuk);
    return this.pencereler.find((p) => pencereEslesirMi(p, aranan));
  }

  oneAl(p: SanalPencere): boolean {
    if ((p.oneGelmezKalan ?? 0) > 0) {
      p.oneGelmezKalan!--;
      p.onde = false;
      this.olaylar.push(`one_gelmedi:${p.baslik}`);
      return false;
    }
    this.novaOnde = false;
    for (const diger of this.pencereler) diger.onde = diger === p;
    p.kucuk = false;
    this.olaylar.push(`onde:${p.baslik}`);
    return true;
  }

  onPencereOku(kimlik?: string): OnPencere & { girdiMs: number } {
    if (kimlik) {
      const p = this.pencereler.find((x) => this.kimlik(x) === kimlik);
      if (p) return { baslik: p.baslik, surec: p.surec, kimlik: this.kimlik(p), girdiMs: 60_000 };
    }
    if (this.novaOnde) return { baslik: 'Nova · Komuta Paneli', surec: 'Nova', kimlik: '0:0', girdiMs: 60_000 };
    const on = this.pencereler.find((p) => p.onde && !p.kucuk);
    if (on) return { baslik: on.baslik, surec: on.surec, kimlik: this.kimlik(on), girdiMs: 60_000 };
    return { baslik: 'Nova · Komuta Paneli', surec: 'Nova', kimlik: '0:0', girdiMs: 60_000 };
  }

  /** Oynat düğmesi müziği başlatır; listedeki şarkıya tek tık, gerçekte olduğu gibi yalnız seçer. */
  private medyaDugmesi(p: SanalPencere, ad: string): void {
    if (!/spotify/i.test(p.surec)) return;
    if (ad === 'Oynat') {
      const m = this.medya.find((x) => x.kimlik === 'Spotify.exe');
      if (m) m.durum = 'Playing'; else this.medya.push({ kimlik: 'Spotify.exe', uygulama: 'Spotify', durum: 'Playing', parca: 'Son dinlenen şarkı', siteler: [], aktif: true });
      p.ogeler = p.ogeler.map((o) => (o.ad === 'Oynat' ? { ...o, ad: 'Duraklat' } : o));
    } else if (ad === 'Duraklat') {
      for (const m of this.medya) if (m.kimlik === 'Spotify.exe') m.durum = 'Paused';
      p.ogeler = p.ogeler.map((o) => (o.ad === 'Duraklat' ? { ...o, ad: 'Oynat' } : o));
    }
  }

  durumOzeti(): SanalDurumOzeti {
    return {
      novaOnde: this.novaOnde,
      sesSeviyesi: this.sesSeviyesi,
      sesSessiz: this.sesSessiz,
      parlaklik: this.parlaklik,
      ayarlar: { ...this.ayarlar },
      pano: this.pano,
      kilitlendi: this.kilitlendi,
      gucIslemleri: [...this.gucIslemleri],
      acilanAdresler: [...this.acilanAdresler],
      pencereler: this.pencereler.map((p) => {
        const metinler: Record<string, string> = {};
        for (const o of p.ogeler) {
          if (o.metin !== undefined) metinler[o.ad] = o.metin;
        }
        return {
          baslik: p.baslik,
          surec: p.surec,
          onde: p.onde,
          kucuk: p.kucuk,
          buyuk: p.buyuk,
          tamEkran: p.tamEkran,
          ...(p.yan ? { yan: p.yan } : {}),
          sekmeSayisi: p.sekmeler?.length ?? 1,
          kaydedilmemisIs: Boolean(p.kaydedilmemisIs),
          metinler,
          ...(p.durum ? { durum: structuredClone(p.durum) } : {}),
        };
      }),
      medya: this.medya.map((m) => ({ ...m })),
    };
  }

  // --- Katalog PowerShell eli (gerçek BilgisayarKatalogServisi buraya bağlanır) ---
  psCalistir = async (payload: Record<string, unknown>, _zamanAsimiMs: number): Promise<Record<string, unknown>> => {
    const eylem = String(payload.eylem ?? '');
    this.olaylar.push(`ps:${eylem}:${JSON.stringify(payload).slice(0, 120)}`);

    if (eylem === 'uygulama_ac') {
      const ad = String(payload.ad ?? '');
      const n = norm(ad);
      const kalanAriza = this.ariza.uygulamaAcHatasi?.[n] ?? 0;
      if (kalanAriza > 0) {
        this.ariza.uygulamaAcHatasi![n] = kalanAriza - 1;
        return { ok: false, ad, onde: false, kod: 'dogrulanamadi', hata: `${ad} penceresi yanıt vermedi.` };
      }
      let p = !payload.yeni ? this.pencereBul(ad) : undefined;
      const zatenAcik = Boolean(p);
      if (!p) {
        p = varsayilanPencereKur(ad, this.sonrakiId++, this.sonrakiPid++, false);
        this.pencereler.push(p);
      }
      const onde = this.oneAl(p);
      if (!onde) {
        return { ok: false, ad: p.baslik, onde: false, kod: 'one_gelmedi', hata: `${p.baslik} öne gelmedi.` };
      }
      return {
        ok: true, ad: p.baslik, onde: true, zatenAcik,
        pencere: { id: p.id, pid: p.pid, surec: p.surec, baslik: p.baslik, alan: p.alan },
      };
    }

    if (eylem === 'uygulama_kapat') {
      const ad = String(payload.ad ?? '');
      const zorla = payload.zorla === true;
      const eslesenler = this.pencereler.filter((p) => pencereEslesirMi(p, ad));
      if (!eslesenler.length) return { ok: false, kod: 'uygulama_bulunamadi', hata: `${ad} açık değil.` };
      if (!zorla && eslesenler.some((p) => p.kaydedilmemisIs)) {
        return { ok: false, onayGerekli: true, hata: `${ad} 5 saniyede kapanmadı; kaydedilmemiş iş olabilir.` };
      }
      for (const p of eslesenler) {
        const idx = this.pencereler.indexOf(p);
        if (idx >= 0) this.pencereler.splice(idx, 1);
        for (const m of this.medya) {
          if (norm(m.uygulama) === norm(p.surec) || norm(m.uygulama).includes(norm(p.surec))) m.durum = 'Stopped';
        }
      }
      if (!this.pencereler.some((p) => p.onde && !p.kucuk)) {
        const sonraki = this.pencereler.find((p) => !p.kucuk);
        if (sonraki) sonraki.onde = true;
        else this.novaOnde = true;
      }
      return { ok: true, kapatilan: eslesenler.length };
    }

    if (eylem === 'ac') {
      const hedef = String(payload.hedef ?? '');
      this.acilanAdresler.push(hedef);
      if (/^https?:\/\//i.test(hedef)) {
        let chrome = this.pencereBul('chrome');
        if (!chrome) {
          chrome = chromePenceresi(this.sonrakiId++, this.sonrakiPid++, false);
          this.pencereler.push(chrome);
        }
        chrome.sekmeler ??= [];
        const yt = YOUTUBE_KATALOG.find((v) => v.adres === hedef);
        const baslik = yt ? `${yt.baslik} - YouTube - Google Chrome` : `${hedef} - Google Chrome`;
        chrome.sekmeler.push(baslik);
        chrome.baslik = baslik;
        this.oneAl(chrome);
        if (yt) {
          for (const m of this.medya) if (m.durum === 'Playing') m.durum = 'Paused';
          const mevcut = this.medya.find((m) => m.kimlik === 'chrome.exe');
          if (mevcut) {
            mevcut.durum = 'Playing';
            mevcut.parca = yt.baslik;
            mevcut.sanatci = yt.kanal;
            mevcut.aktif = true;
          } else {
            this.medya.push({
              kimlik: 'chrome.exe', uygulama: 'Google Chrome', durum: 'Playing',
              parca: yt.baslik, sanatci: yt.kanal, siteler: ['youtube.com'], aktif: true,
            });
          }
        }
      } else {
        const ad = path.basename(hedef) || hedef;
        const p = varsayilanPencereKur(ad, this.sonrakiId++, this.sonrakiPid++, false);
        p.baslik = ad;
        this.pencereler.push(p);
        this.oneAl(p);
      }
      return { ok: true };
    }

    if (eylem === 'ayar_ac') {
      const uri = String(payload.uri ?? 'ms-settings:');
      this.acilanAdresler.push(uri);
      let p = this.pencereBul('ayarlar');
      if (!p) {
        p = varsayilanPencereKur('ayarlar', this.sonrakiId++, this.sonrakiPid++, false);
        this.pencereler.push(p);
      }
      p.baslik = `Ayarlar (${uri})`;
      this.oneAl(p);
      return { ok: true };
    }

    if (eylem === 'ayar_degistir') {
      const ayar = String(payload.ayar ?? '') as keyof SanalAyarlar;
      const deger = String(payload.deger ?? 'oku');
      const onceki = this.ayarlar[ayar];
      if (!onceki) return { ok: false, kod: 'ayar_hatasi', hata: 'Bilinmeyen ayar.' };
      if (deger === 'oku') return { ok: true, onceki, yeni: onceki, dogrulandi: true };
      const kalanAriza = this.ariza.ayarDegismedi?.[ayar] ?? 0;
      if (kalanAriza > 0) {
        this.ariza.ayarDegismedi![ayar] = kalanAriza - 1;
        return { ok: true, onceki, yeni: onceki, dogrulandi: true };
      }
      const yeni = ayar === 'karanlik_tema'
        ? (deger === 'ac' || deger === 'koyu' ? 'koyu' : 'acik')
        : (deger === 'ac' || deger === 'koyu' ? 'acik' : 'kapali');
      (this.ayarlar as Record<string, string>)[ayar] = yeni;
      return { ok: true, onceki, yeni, dogrulandi: true };
    }

    if (eylem === 'ses') {
      const onceki = this.sesSeviyesi;
      const fark = Number(payload.fark ?? 0);
      const sessizMod = String(payload.sessizMod ?? '');
      if (sessizMod === 'ac') this.sesSessiz = true;
      else if (sessizMod === 'kapat') this.sesSessiz = false;
      else if (sessizMod === 'degistir') this.sesSessiz = !this.sesSessiz;
      if (fark !== 0) {
        this.sesSeviyesi = Math.max(0, Math.min(100, this.sesSeviyesi + fark));
        if (fark > 0) this.sesSessiz = false;
      }
      return { ok: true, seviye: this.sesSeviyesi, sessiz: this.sesSessiz, onceki };
    }

    if (eylem === 'parlaklik') {
      const onceki = this.parlaklik;
      if (typeof payload.seviye === 'number') this.parlaklik = Math.max(0, Math.min(100, payload.seviye));
      else if (typeof payload.fark === 'number') this.parlaklik = Math.max(0, Math.min(100, this.parlaklik + payload.fark));
      else if (payload.yon === 'yukari') this.parlaklik = Math.min(100, this.parlaklik + 10);
      else if (payload.yon === 'asagi') this.parlaklik = Math.max(0, this.parlaklik - 10);
      return { ok: true, seviye: this.parlaklik, onceki };
    }

    if (eylem === 'medya') {
      const islem = String(payload.islem ?? '');
      if (islem === 'listele') {
        const acik = this.pencereler.map((p) => ({ surec: p.surec, baslik: p.baslik, gorunur: !p.kucuk }));
        return { ok: true, oturumlar: this.medya.map((m) => ({ ...m })), acik };
      }
      if (islem === 'oynat' || islem === 'duraklat' || islem === 'durdur') {
        const kimlik = String(payload.kimlik ?? '');
        const m = this.medya.find((x) => x.kimlik === kimlik) ?? this.medya[0];
        if (!m) return { ok: false, hata: 'Medya oturumu yok.' };
        if (islem === 'oynat') {
          for (const diger of this.medya) if (diger !== m && diger.durum === 'Playing') diger.durum = 'Paused';
          m.durum = 'Playing';
        } else {
          m.durum = 'Paused';
        }
        return { ok: true };
      }
      if (islem === 'oynat_komutu') {
        const surec = norm(String(payload.surec ?? ''));
        const m = this.medya.find((x) => norm(x.uygulama).includes(surec) || norm(x.kimlik).includes(surec));
        if (m) m.durum = 'Playing';
        return { ok: true };
      }
      if (islem === 'sonraki' || islem === 'onceki') {
        const m = this.medya.find((x) => x.durum === 'Playing') ?? this.medya[0];
        if (m) m.parca = islem === 'sonraki' ? `${m.parca} (Sonraki)` : `${m.parca} (Önceki)`;
        return { ok: true };
      }
      return { ok: true };
    }

    if (eylem === 'pencere') {
      const islem = String(payload.islem ?? '');
      const ad = typeof payload.pencere === 'string' ? payload.pencere : undefined;
      if (islem === 'masaustu' || islem === 'tumunu_kucult') {
        for (const p of this.pencereler) { p.kucuk = true; p.onde = false; p.tamEkran = false; }
        return { ok: true, masaustu: true };
      }
      if (islem === 'geri_al' && !ad) {
        let donen = 0;
        for (const p of this.pencereler) { if (p.kucuk) { p.kucuk = false; donen++; } }
        return { ok: true, donen };
      }
      const p = payload.id
        ? this.pencereler.find((x) => x.id === Number(payload.id) && x.pid === Number(payload.pid))
        : this.pencereBul(ad);
      if (!p) return { ok: false, kod: 'pencere_bulunamadi', hata: `${ad ?? 'Hedef'} penceresi bulunamadı.` };
      const durum = () => ({
        ok: true, id: p.id, pid: p.pid, baslik: p.baslik,
        onde: p.onde, kucuk: p.kucuk, buyuk: p.buyuk, tamEkran: p.tamEkran,
        ...(p.yan ? { yan: p.yan } : {}),
        sekme: p.sekmeler?.length ?? 1,
      });
      if (payload.sonra === true) return durum();
      if (islem === 'odakla') {
        if (!this.oneAl(p)) return { ok: false, kod: 'one_gelmedi', onde: false, kucuk: p.kucuk, buyuk: p.buyuk, tamEkran: p.tamEkran, hata: 'Pencere öne gelmedi.' };
        return durum();
      }
      if (islem === 'kucult') { p.kucuk = true; p.onde = false; p.tamEkran = false; return durum(); }
      if (islem === 'buyut') { if (!this.oneAl(p)) return { ok: false, kod: 'one_gelmedi', onde: false }; p.buyuk = true; p.kucuk = false; return durum(); }
      if (islem === 'kapat') {
        const idx = this.pencereler.indexOf(p);
        if (idx >= 0) this.pencereler.splice(idx, 1);
        return { ok: true, kapandi: true };
      }
      // tam_ekran, geri_al (pencere adıyla), yan_yana_sol/sag, ekrani_bol, yeni_sekme: önce öne al, sonra katalog tuş gönderir
      if (!this.oneAl(p)) return { ok: false, kod: 'one_gelmedi', onde: false, kucuk: p.kucuk, buyuk: p.buyuk, tamEkran: p.tamEkran, hata: 'Pencere öne gelmedi.' };
      if (islem === 'geri_al' && !p.tamEkran) { p.buyuk = false; p.kucuk = false; p.yan = undefined; }
      return durum();
    }

    if (eylem === 'pano') {
      if (payload.islem === 'oku') return { ok: true, metin: this.pano };
      this.pano = String(payload.metin ?? '');
      return { ok: true };
    }

    if (eylem === 'sistem_bilgi') {
      return {
        ok: true,
        pil: { yuzde: 82, sarjda: true },
        ram: { kullanilanGb: 11.4, toplamGb: 32, yuzde: 36 },
        cpu: { yuzde: 24 },
        diskler: [{ ad: 'C:', bosGb: 118, toplamGb: 512 }, { ad: 'D:', bosGb: 420, toplamGb: 1000 }],
        ag: { wifi: this.ayarlar.wifi === 'acik' ? 'Ev-WiFi-5G' : null, ipler: [{ ip: '192.168.1.42' }] },
        sistem: { ad: 'Windows 11 Pro (Sanal)', derleme: '26100', calismaSaati: 6 },
        pencereler: this.pencereler.map((p) => ({ surec: p.surec, baslik: p.baslik })),
        uygulamalar: this.pencereler.map((p) => ({ surec: p.surec, baslik: p.baslik })),
      };
    }

    if (eylem === 'guc') {
      const islem = String(payload.islem ?? '');
      this.gucIslemleri.push(islem);
      if (islem === 'kilitle') this.kilitlendi = true;
      return { ok: true };
    }

    if (eylem === 'ekran_goruntusu') {
      return { ok: true, yol: 'virtual://ekran.png', dosya: 'ekran.png', genislik: 1920, yukseklik: 1080 };
    }

    if (eylem === 'kisayol' && payload.ad === 'gorev_yoneticisi') {
      const p = varsayilanPencereKur('gorev yoneticisi', this.sonrakiId++, this.sonrakiPid++, false);
      this.pencereler.push(p);
      this.oneAl(p);
      return { ok: true };
    }

    if (eylem === 'pencere_diz') {
      if (payload.islem === 'oku') {
        return {
          ok: true,
          ekranlar: [{ x: 0, y: 0, en: 1920, boy: 1040 }],
          pencereler: this.pencereler.map((p) => ({ id: p.id, pid: p.pid, surec: p.surec, baslik: p.baslik, alan: p.alan, kucuk: p.kucuk, buyuk: p.buyuk })),
        };
      }
      if (payload.islem === 'yerlestir' && Array.isArray(payload.liste)) {
        for (const item of payload.liste as Array<{ id: number; alan: SanalPencere['alan'] }>) {
          const p = this.pencereler.find((x) => x.id === item.id);
          if (p && item.alan) { p.alan = item.alan; p.kucuk = false; p.buyuk = false; }
        }
        return { ok: true, sonuc: { yerlesen: payload.liste.length, basarisiz: 0 } };
      }
      return { ok: true, sonuc: { yerlesen: 0, basarisiz: 0 } };
    }

    return { ok: true };
  };

  // --- UIA betik eli (gerçek BilgisayarUi içine enjekte edilir) ---
  uiBetikCalistir: UiBetikCalistir = async (istek: BilgisayarUiIstek, kontrol) => {
    const sinyal = uiIptali.getStore();
    if (this.ariza.uiGecikmeMs && (istek.eylem === 'tikla' || istek.eylem === 'yaz' || istek.eylem === 'tus')) {
      await bekleIptalli(this.ariza.uiGecikmeMs, sinyal);
    }
    const baglamPencere = uiPencere.getStore();
    const kimlik = kontrol?.kimlik ?? (baglamPencere && 'pencereKimligi' in baglamPencere ? baglamPencere.pencereKimligi : undefined);
    this.olaylar.push(`ui:${istek.eylem}:${JSON.stringify(istek).slice(0, 120)}`);

    if (istek.eylem === 'ses') {
      if (typeof istek.seviye === 'number') {
        this.sesSeviyesi = istek.seviye;
        if (istek.seviye > 0) this.sesSessiz = false;
      }
      return { ok: true, seviye: this.sesSeviyesi, sessiz: this.sesSessiz };
    }

    if (istek.eylem === 'pencereler') {
      return {
        ok: true,
        pencereler: this.pencereler.map((p) => ({ baslik: p.baslik, surec: p.surec, pid: p.pid, onPlanda: p.onde })),
      };
    }

    const hedefPencere = this.pencereBul('pencere' in istek ? istek.pencere : undefined, kimlik);
    if (!hedefPencere) {
      return { ok: false, kod: 'pencere_bulunamadi', hata: `Pencere bulunamadı: ${'pencere' in istek ? istek.pencere : '(aktif)'}` };
    }

    if (istek.eylem === 'incele') {
      return {
        ok: true,
        pencere: { baslik: hedefPencere.baslik, surec: hedefPencere.surec, pid: hedefPencere.pid },
        ogeler: hedefPencere.ogeler.map(({ tiklaninca: _t, ...rest }) => rest),
        kesildi: false,
        toplam: hedefPencere.ogeler.length,
      };
    }

    if (istek.eylem === 'tikla') {
      const q = norm(istek.hedef);
      const tam = hedefPencere.ogeler.filter((o) => norm(o.ad) === q || (o.id && norm(o.id) === q));
      const parca = tam.length ? tam : hedefPencere.ogeler.filter((o) => norm(o.ad).includes(q) && q.length >= 2);
      if (parca.length === 0) {
        return { ok: false, kod: 'hedef_bulunamadi', hata: `"${istek.hedef}" öğesi ${hedefPencere.baslik} içinde bulunamadı.`, pencere: hedefPencere.baslik };
      }
      if (parca.length > 1) {
        return {
          ok: false, kod: 'birden_cok_aday', hata: 'Birden çok aday bulundu.', pencere: hedefPencere.baslik,
          adaylar: parca.map(({ tiklaninca: _t, ...rest }) => rest),
        };
      }
      const oge = parca[0]!;
      if (oge.parola) return { ok: false, kod: 'parola_reddedildi', hata: 'Parola alanına tıklanmaz.', pencere: hedefPencere.baslik };
      oge.tiklaninca?.(this, hedefPencere, oge);
      this.medyaDugmesi(hedefPencere, oge.ad);
      return { ok: true, pencere: hedefPencere.baslik, surec: hedefPencere.surec, hedef: oge.ad, yontem: 'invoke', degisti: true };
    }

    if (istek.eylem === 'yaz') {
      if (kontrol?.denetle) {
        return { ok: true, denetim: true, pencere: hedefPencere.baslik, surec: hedefPencere.surec, kimlik: this.kimlik(hedefPencere), pano: this.pano };
      }
      const alan = (istek.hedef
        ? hedefPencere.ogeler.find((o) => norm(o.ad).includes(norm(istek.hedef!)))
        : undefined) ?? hedefPencere.ogeler.find((o) => o.tip === 'Edit');
      if (!alan) return { ok: false, kod: 'hedef_bulunamadi', hata: 'Yazı alanı bulunamadı.', pencere: hedefPencere.baslik };
      if (alan.parola) return { ok: false, kod: 'parola_reddedildi', hata: 'Parola alanına yazılmaz.', pencere: hedefPencere.baslik };
      alan.metin = hedefPencere.surec === 'notepad' && alan.metin ? `${alan.metin}\n${istek.metin}` : istek.metin;
      return { ok: true, pencere: hedefPencere.baslik, surec: hedefPencere.surec, hedef: alan.ad, yontem: 'value', uzunluk: istek.metin.length };
    }

    if (istek.eylem === 'tus') {
      if (kontrol?.denetle) {
        return { ok: true, denetim: true, pencere: hedefPencere.baslik, surec: hedefPencere.surec, kimlik: this.kimlik(hedefPencere), pano: this.pano };
      }
      const k = istek.kisayol.toLowerCase();
      if (k === 'f11') {
        hedefPencere.tamEkran = !hedefPencere.tamEkran;
        if (!hedefPencere.tamEkran) hedefPencere.buyuk = false;
      } else if (k === 'win+left') {
        hedefPencere.yan = 'sol';
        hedefPencere.tamEkran = false;
      } else if (k === 'win+right') {
        hedefPencere.yan = 'sag';
        hedefPencere.tamEkran = false;
      } else if (k === 'ctrl+t') {
        hedefPencere.sekmeler ??= [hedefPencere.baslik];
        hedefPencere.sekmeler.push('Yeni Sekme - Google Chrome');
      } else if (k === 'ctrl+n' && hedefPencere.surec === 'notepad') {
        const alan = hedefPencere.ogeler.find((o) => o.tip === 'Edit');
        if (alan) alan.metin = '';
      } else if (k === 'enter' && hedefPencere.surec === 'CalculatorApp') {
        hedefPencere.ogeler.find((o) => o.ad === 'Eşittir')?.tiklaninca?.(this, hedefPencere, hedefPencere.ogeler[0]!);
      }
      return { ok: true, kisayol: k, pencere: hedefPencere.baslik, surec: hedefPencere.surec };
    }

    return { ok: false, kod: 'gecersiz_istek', hata: 'Bilinmeyen UI isteği.' };
  };

  bilgisayarUiOlustur(): BilgisayarUi {
    return new BilgisayarUi({ platform: 'win32', calistir: this.uiBetikCalistir });
  }

  // --- Skydive sanal motoru (gerçek EkranGoreviServisi içine enjekte edilir) ---
  skydiveOlustur(): Pick<SkydiveMotoru, 'durum' | 'pencere' | 'gozle' | 'yap' | 'dur' | 'kapat' | 'bekleyenOnay' | 'onEsc' | 'fareBos'> {
    let faz: SkydiveFaz = 'idle';
    let onayNo = 1;
    let bekleyen: { no: number; amac: string } | undefined;
    const pc = this;

    const skydive: Pick<SkydiveMotoru, 'durum' | 'pencere' | 'gozle' | 'yap' | 'dur' | 'kapat' | 'bekleyenOnay' | 'onEsc' | 'fareBos'> = {
      onEsc: undefined,
      async durum(): Promise<SkydiveDurumu> {
        return { hal: 'hazir', faz };
      },
      async pencere(_signal?: AbortSignal, kimlik?: string) {
        return pc.onPencereOku(kimlik);
      },
      async fareBos(): Promise<boolean> {
        return true;
      },
      async gozle(_signal?: AbortSignal, kimlik?: string) {
        const p = kimlik
          ? pc.pencereler.find((x) => pc.kimlik(x) === kimlik)
          : pc.pencereler.find((x) => x.onde && !x.kucuk);
        if (!p) {
          throw new Error('Önde pencere yok');
        }
        return {
          mime: 'image/png',
          veri: sanalPngUret(p),
          baslik: p.baslik,
          surec: p.surec,
          kimlik: pc.kimlik(p),
          alan: p.alan,
          pencereler: pc.pencereler.map((x) => ({ baslik: x.baslik, surec: x.surec, kimlik: pc.kimlik(x) })),
        };
      },
      async yap(eylemler: SkydiveEylem[], amac: string, onayGerek: boolean, uygunMu = () => true) {
        if (onayGerek) {
          bekleyen = { no: ++onayNo, amac };
          faz = 'review';
          return faz;
        }
        faz = 'running';
        const uygun = await uygunMu(pc.onPencereOku());
        if (uygun === 'degisti') { faz = 'degisti'; return faz; }
        if (!uygun) { faz = 'yasak'; return faz; }
        const on = pc.pencereler.find((x) => x.onde && !x.kucuk);
        if (on) {
          for (const e of eylemler) {
            if (e.name === 'click' || e.name === 'doubleClick') {
              const px = on.alan.x + ((on.alan.en - 1) * e.x) / 1000;
              const py = on.alan.y + ((on.alan.boy - 1) * e.y) / 1000;
              const oge = on.ogeler.find((o) => px >= o.kutu.x && px <= o.kutu.x + o.kutu.w && py >= o.kutu.y && py <= o.kutu.y + o.kutu.h);
              if (oge) oge.tiklaninca?.(pc, on, oge);
            } else if (e.name === 'type') {
              const alan = on.ogeler.find((o) => o.tip === 'Edit');
              if (alan && !alan.parola) alan.metin = (alan.metin ?? '') + e.text;
            } else if (e.name === 'key') {
              await pc.uiBetikCalistir({ eylem: 'tus', kisayol: e.key.replace(/^primary\+/, 'ctrl+'), pencere: on.baslik }, { kimlik: pc.kimlik(on) });
            }
          }
        }
        faz = 'done';
        return faz;
      },
      bekleyenOnay() {
        return bekleyen;
      },
      async dur() {
        bekleyen = undefined;
        faz = 'idle';
      },
      kapat() {
        bekleyen = undefined;
        faz = 'idle';
      },
    };
    return skydive;
  }

  // --- Sanal Spotify ve YouTube elleri ---
  spotifyCalistirOlustur(): SpotifyCalistir {
    return async (istek) => {
      this.olaylar.push(`spotify:${istek.mod ?? 'cal'}:${istek.sorgu}`);
      let sp = this.pencereBul('spotify');
      if (!sp) {
        sp = varsayilanPencereKur('spotify', this.sonrakiId++, this.sonrakiPid++, false);
        this.pencereler.push(sp);
      }
      this.oneAl(sp);
      if (istek.mod !== 'git') {
        for (const m of this.medya) if (m.durum === 'Playing') m.durum = 'Paused';
        const mevcut = this.medya.find((m) => m.kimlik === 'Spotify.exe');
        const parca = istek.sorgu.trim() || 'Beğenilen Şarkı';
        if (mevcut) {
          mevcut.durum = 'Playing';
          mevcut.parca = parca;
          mevcut.aktif = true;
        } else {
          this.medya.push({
            kimlik: 'Spotify.exe', uygulama: 'Spotify', durum: 'Playing',
            parca, siteler: [], aktif: true,
          });
        }
        sp.baslik = `Spotify Premium - ${parca}`;
      }
      return { ok: true, aramaAcildi: true, gorunumDogrulandi: true, yontem: 'sanal', hedef: istek.sorgu };
    };
  }

  youtubeAraOlustur() {
    return async (sorgu: string): Promise<YoutubeVideo[]> => {
      this.olaylar.push(`youtube_ara:${sorgu}`);
      const q = norm(sorgu);
      const eslesen = YOUTUBE_KATALOG.filter((v) => norm(`${v.baslik} ${v.kanal}`).includes(q.split(' ')[0] ?? ''));
      return eslesen.length ? eslesen : YOUTUBE_KATALOG;
    };
  }

  // --- Sanal PowerShell komut eli (nova-beyin için; gerçek OS'a dokunmaz) ---
  komutEliOlustur(): KomutEli {
    return {
      incele: async (komut: string) => {
        const k = komut.toLowerCase();
        if (/\b(format|diskpart|cmdkey|credentials|remove-item)\b/.test(k)) return { tur: 'yasak', neden: 'Sanal güvenlik politikası' };
        if (/\b(stop-process|taskkill|kill|set-itemproperty)\b/.test(k)) return { tur: 'onay', neden: 'Değişiklik onayı' };
        return { tur: 'serbest' };
      },
      calistir: async (komut: string) => {
        this.olaylar.push(`komut:${komut.slice(0, 120)}`);
        const k = komut.toLowerCase();
        if (k.includes('get-process')) {
          const satirlar = this.pencereler.map((p) => `${p.surec} (PID ${p.pid}) - ${p.baslik} [${p.onde ? 'onde' : p.kucuk ? 'kucuk' : 'arkada'}]`);
          return { ok: true, cikti: satirlar.join('\n') || '(açık pencere yok)', kesildi: false };
        }
        if (k.includes('get-date')) {
          return { ok: true, cikti: new Date().toLocaleString('tr-TR'), kesildi: false };
        }
        if (k.includes('start-process')) {
          const m = komut.match(/start-process\s+['"]?([^\s'"]+)/i);
          const dosya = /start-process\s+(?:-filepath\s+)?["']([^"']+)["']/i.exec(komut)?.[1]?.replace(/\$env:USERPROFILE|\$HOME/gi, this.evKlasoru);
          if (dosya && existsSync(dosya)) await this.psCalistir({ eylem: 'ac', hedef: dosya }, 5000);
          else if (m?.[1]) await this.psCalistir({ eylem: 'uygulama_ac', ad: m[1] }, 5000);
          return { ok: true, cikti: '', kesildi: false };
        }
        const cozulmus = komut.replace(/\$env:USERPROFILE|\$HOME|\$\{HOME\}/gi, this.evKlasoru).replace(/C:\\Users\\[^\\'"\s*]+/gi, (m) => this.evKlasoru.toLowerCase().startsWith(m.toLowerCase()) ? m : this.evKlasoru);
        const yol = /["']?([A-Za-z]:\\[^"'|;*]*)/.exec(cozulmus)?.[1]?.trim();
        if (/\b(?:get-childitem|gci|dir|ls)\b/.test(k)) {
          const kok = yol && existsSync(yol) ? yol : undefined;
          if (!kok) return { ok: false, cikti: '', hata: 'Yol bulunamadı.', kesildi: false };
          const suzgec = /-(?:filter|include)\s+["']?([^"'|\s]+)/i.exec(komut)?.[1];
          const re = suzgec ? new RegExp('^' + suzgec.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 'iu') : undefined;
          const adlar = readdirSync(kok, { recursive: /-recurse|\/s\b/i.test(komut) }).map(String).filter((a) => !re || re.test(path.basename(a)));
          return { ok: true, cikti: adlar.map((a) => path.join(kok, a)).join('\n'), kesildi: false };
        }
        if (/\b(?:invoke-item|ii)\b/.test(k) && yol) {
          const y = await this.psCalistir({ eylem: 'ac', hedef: yol }, 5000);
          return { ok: y.ok === true, cikti: '', kesildi: false };
        }
        return { ok: false, cikti: '', hata: 'Bu komut bu bilgisayarda çalışmadı.', kesildi: false };
      },
    };
  }

  internetEliOlustur() {
    return async (soru: string, adres: string | undefined): Promise<string> => {
      this.olaylar.push(`internet:${adres ?? soru}`);
      return `Sanal internet sonucu (${adres ?? soru}): Güncel bilgi örneği.`;
    };
  }
}

const YOUTUBE_KATALOG: YoutubeVideo[] = [
  { id: 'jfKfPfyJRdk', baslik: 'Lo-Fi Çalışma Müziği - Odaklanma Akışı', kanal: 'Lofi Girl', sureSn: 3600, adres: 'https://www.youtube.com/watch?v=jfKfPfyJRdk' },
  { id: '5qap5aO4i9A', baslik: 'Yağmurlu Gece Lo-Fi Beats', kanal: 'Chillhop', sureSn: 2400, adres: 'https://www.youtube.com/watch?v=5qap5aO4i9A' },
  { id: 'Dx5qFachd3A', baslik: 'Sakin Kafe Caz Müziği', kanal: 'Cafe Jazz', sureSn: 3200, adres: 'https://www.youtube.com/watch?v=Dx5qFachd3A' },
];
