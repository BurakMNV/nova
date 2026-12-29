// Tek kaynaklı bilgisayar eylem kataloğu: Gemini Live araç tanımı, parametre doğrulama,
// risk/onay denetimi, dosya bul-aç, zamanlayıcı ve Windows PowerShell yürütücüsü.
// Serbest kabuk komutu YOKTUR; yalnızca bu katalogdaki beyaz listeli eylemler çalışır.
import { execFile } from 'node:child_process';
import { cleanEnv } from './runner/env.ts';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { readdir, realpath, lstat } from 'node:fs/promises';
import { setImmediate as mola } from 'node:timers/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { Type, type FunctionDeclaration } from '@google/genai';
import { z } from 'zod';
import { ROOT, VERI_KOKU } from './config.ts';
// @ts-expect-error Tarayıcı modülündeki saf maskeleme yardımcıları.
import { bulutMetniMaskele, gizliDesenleriTemizle, hassasVeriTemizle } from '../../public/alice.js';
import { ALICE_KLASOR_KOKLERI, agYoluMu, aliceDosyaYoluCoz, aliceKlasorYoluCoz, baglantiMi, gizliDosyaMi, gizliKlasor, sistemYolu, uzunKok } from './klasor.ts';
import {
  BilgisayarUi,
  BilgisayarUiHatasi,
  metinHassasVeriIcerirMi,
  terminalMi,
  type BilgisayarUiIstek,
  type BilgisayarUiSonuc,
  uiIptali,
} from './bilgisayar-ui.ts';
import type { EkranGoreviServisi } from './ekran-gorevi.ts';
import { sade } from './yonlendirici.ts';

export const KATALOG_ZAMAN_ASIMI_MS = 8_000;
export const KATALOG_UYGULAMA_AC_ZAMAN_ASIMI_MS = 12_000;
export const DOSYA_ARA_ZAMAN_ASIMI_MS = 8_000;
export const DOSYA_ARA_AZAMI_DERINLIK = Infinity;
export const DOSYA_ARA_AZAMI_SONUC = 20;
export const ARAC_GUNLUGU_AZAMI_BAYT = 5 * 1024 * 1024;

export type KatalogRisk = 'yok' | 'onay';

export class BilgisayarKatalogHatasi extends Error {
  constructor(
    readonly durumKodu: number,
    mesaj: string,
    readonly kod?: string,
  ) {
    super(mesaj);
    this.name = 'BilgisayarKatalogHatasi';
  }
}

export const UYGULAMA_ADI_RE = /^[\p{L}\p{N} ._-]{1,64}$/u;

/** Varsayılan kısa ad → doğrudan exe / protokol eşlemesi. Başlat menüsü Get-StartApps yedek olarak çalışır. */
export const VARSAYILAN_UYGULAMA_HEDEFLERI: Readonly<Record<string, string>> = Object.freeze({
  'not defteri': 'notepad.exe',
  'notepad': 'notepad.exe',
  'hesap makinesi': 'calc.exe',
  'calculator': 'calc.exe',
  'calc': 'calc.exe',
  'dosya gezgini': 'explorer.exe',
  'explorer': 'explorer.exe',
  'gorev yoneticisi': 'taskmgr.exe',
  'task manager': 'taskmgr.exe',
  'ayarlar': 'ms-settings:',
  'settings': 'ms-settings:',
  'paint': 'mspaint.exe',
  'spotify': 'spotify:',
  'chrome': 'chrome.exe',
  'google chrome': 'chrome.exe',
  'tarayici': 'chrome.exe',
  'edge': 'msedge.exe',
  'microsoft edge': 'msedge.exe',
  'vs code': 'code',
  'vscode': 'code',
  'whatsapp': 'whatsapp:',
  'discord': 'discord:',
  'telegram': 'tg:',
  'vlc': 'vlc.exe',
  'blender': 'blender.exe',
  'terminal': 'wt.exe',
  'powershell': 'powershell.exe',
  'cmd': 'cmd.exe',
  'pwsh': 'pwsh.exe',
  'wt': 'wt.exe',
  'windows terminal': 'wt.exe',
  'bash': 'bash.exe',
  'wsl': 'wsl.exe',
  'ekran alintisi': 'ms-screenclip:',
});

/** Beyaz listeli ms-settings URI kataloğu (36 sayfa). */
export const AYAR_SAYFALARI: Readonly<Record<string, string>> = Object.freeze({
  genel: 'ms-settings:',
  ayarlar: 'ms-settings:',
  ses: 'ms-settings:sound',
  ekran: 'ms-settings:display',
  goruntu: 'ms-settings:display',
  bluetooth: 'ms-settings:bluetooth',
  wifi: 'ms-settings:network-wifi',
  kablosuz: 'ms-settings:network-wifi',
  ag: 'ms-settings:network-status',
  internet: 'ms-settings:network-status',
  ucak_modu: 'ms-settings:network-airplanemode',
  vpn: 'ms-settings:network-vpn',
  guc: 'ms-settings:powersleep',
  pil: 'ms-settings:batterysaver',
  depolama: 'ms-settings:storagesense',
  disk: 'ms-settings:storagesense',
  uygulamalar: 'ms-settings:appsfeatures',
  varsayilan_uygulamalar: 'ms-settings:defaultapps',
  baslangic: 'ms-settings:startupapps',
  bildirimler: 'ms-settings:notifications',
  odak: 'ms-settings:quiethours',
  rahatsiz_etme: 'ms-settings:quiethours',
  gece_isigi: 'ms-settings:nightlight',
  kisisellestirme: 'ms-settings:personalization',
  arka_plan: 'ms-settings:personalization-background',
  tema: 'ms-settings:colors',
  renkler: 'ms-settings:colors',
  kilit_ekrani: 'ms-settings:lockscreen',
  gorev_cubugu: 'ms-settings:taskbar',
  yazicilar: 'ms-settings:printers',
  fare: 'ms-settings:mousetouchpad',
  klavye: 'ms-settings:typing',
  dil: 'ms-settings:regionlanguage',
  saat: 'ms-settings:dateandtime',
  tarih: 'ms-settings:dateandtime',
  guncelleme: 'ms-settings:windowsupdate',
  gizlilik: 'ms-settings:privacy',
  mikrofon: 'ms-settings:privacy-microphone',
  kamera: 'ms-settings:privacy-webcam',
  konum: 'ms-settings:privacy-location',
  hesaplar: 'ms-settings:yourinfo',
  guvenlik: 'ms-settings:windowsdefender',
  hakkinda: 'ms-settings:about',
  erisebilirlik: 'ms-settings:easeofaccess-display',
  pano: 'ms-settings:clipboard',
});

/** Yalnızca izinli kısayol adları; serbest tuş zinciri yasaktır. */
export const IZINLI_KATALOG_KISAYOLLAR = [
  'kopyala',
  'yapistir',
  'kes',
  'geri_al',
  'yinele',
  'tumunu_sec',
  'kaydet',
  'yeni_sekme',
  'sekmeyi_kapat',
  'yenile',
  'bul',
  'yakinlastir',
  'uzaklastir',
  'gorev_yoneticisi',
] as const;

export type IzinliKatalogKisayol = (typeof IZINLI_KATALOG_KISAYOLLAR)[number];

const KISAYOL_ESANLAM: Readonly<Record<string, IzinliKatalogKisayol>> = Object.freeze({
  kopyala: 'kopyala',
  copy: 'kopyala',
  yapistir: 'yapistir',
  paste: 'yapistir',
  kes: 'kes',
  cut: 'kes',
  'geri al': 'geri_al',
  geri_al: 'geri_al',
  undo: 'geri_al',
  yinele: 'yinele',
  'ileri al': 'yinele',
  redo: 'yinele',
  'tumunu sec': 'tumunu_sec',
  'hepsini sec': 'tumunu_sec',
  tumunu_sec: 'tumunu_sec',
  kaydet: 'kaydet',
  save: 'kaydet',
  'yeni sekme': 'yeni_sekme',
  yeni_sekme: 'yeni_sekme',
  'sekmeyi kapat': 'sekmeyi_kapat',
  'sekme kapat': 'sekmeyi_kapat',
  sekmeyi_kapat: 'sekmeyi_kapat',
  yenile: 'yenile',
  refresh: 'yenile',
  bul: 'bul',
  ara: 'bul',
  find: 'bul',
  yakinlastir: 'yakinlastir',
  buyut: 'yakinlastir',
  zoom_in: 'yakinlastir',
  uzaklastir: 'uzaklastir',
  kucult: 'uzaklastir',
  zoom_out: 'uzaklastir',
  'gorev yoneticisi': 'gorev_yoneticisi',
  gorev_yoneticisi: 'gorev_yoneticisi',
  'task manager': 'gorev_yoneticisi',
});

export const AYAR_DEGISTIR_ADLARI = [
  'karanlik_tema',
  'gece_isigi',
  'rahatsiz_etme',
  'wifi',
  'bluetooth',
  'ucak_modu',
] as const;

export const MEDYA_ISLEMLERI = ['oynat', 'duraklat', 'sonraki', 'onceki', 'durdur'] as const;
export const PENCERE_ISLEMLERI = [
  'odakla',
  'kucult',
  'buyut',
  'kapat',
  'tam_ekran',
  'masaustu',
  'yeni_sekme',
  'yan_yana_sol',
  'yan_yana_sag',
  'ekrani_bol',
  'tumunu_kucult',
  'geri_al',
] as const;
export const GUC_ISLEMLERI = ['kilitle', 'uyku', 'yeniden_baslat', 'kapat', 'oturumu_kapat'] as const;
export const SISTEM_BILGI_KONULARI = [
  'ozet',
  'pil',
  'disk',
  'ram',
  'cpu',
  'ag',
  'pencereler',
  'uygulamalar',
  'sistem',
] as const;
export const DOSYA_TURLERI = ['video', 'gorsel', 'pdf', 'html', 'belge', 'ses'] as const;
export type DosyaTuru = (typeof DOSYA_TURLERI)[number];

const DOSYA_TUR_UZANTILARI: Readonly<Record<DosyaTuru, ReadonlySet<string>>> = {
  video: new Set(['.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v']),
  gorsel: new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg']),
  pdf: new Set(['.pdf']),
  html: new Set(['.html', '.htm']),
  belge: new Set(['.doc', '.docx', '.txt', '.md', '.rtf', '.odt', '.xls', '.xlsx', '.ppt', '.pptx', '.csv']),
  ses: new Set(['.mp3', '.wav', '.m4a', '.flac', '.ogg', '.aac']),
};

/** `ac` ve `dosya_bul_ac` ile doğrudan çalıştırılması engellenen dosya uzantıları (küçük harf). */
export const CALISTIRILABILIR_UZANTILAR: ReadonlySet<string> = new Set([
  '.exe', '.com', '.bat', '.cmd', '.ps1', '.psm1', '.vbs', '.vbe',
  '.js', '.jse', '.wsf', '.wsh', '.msi', '.msp', '.msix', '.appx',
  '.appxbundle', '.scr', '.pif', '.cpl', '.hta', '.reg', '.jar',
  '.lnk', '.url', '.appref-ms', '.application', '.gadget', '.inf',
  '.scf', '.sct', '.chm', '.dll', '.sys', '.ps1xml', '.xll',
]);

const CALISTIRILABILIR_ENGEL_MESAJI = 'Güvenlik: program ve betik dosyaları "aç" ile çalıştırılmaz. Uygulama açmak için adını söyle.';

export function calistirilabilirUzantiMi(yol: string): boolean {
  const temiz = yol.trim().replace(/[.\s]+$/, '');
  const uzanti = path.extname(temiz).toLowerCase();
  return uzanti !== '' && CALISTIRILABILIR_UZANTILAR.has(uzanti);
}

const ATLANAN_KLASORLER = new Set([
  'node_modules',
  '.git',
  'appdata',
  '$recycle.bin',
  'system volume information',
  '.venv',
  'venv',
  '__pycache__',
]);

const KOK_ADLARI = ['masaustu', 'indirilenler', 'belgeler', 'resimler', 'muzik', 'videolar'] as const;
type StandartKok = (typeof KOK_ADLARI)[number];

const KOK_ESANLAM: Readonly<Record<string, StandartKok>> = Object.freeze({
  masaustu: 'masaustu',
  desktop: 'masaustu',
  indirilenler: 'indirilenler',
  downloads: 'indirilenler',
  belgeler: 'belgeler',
  belgelerim: 'belgeler',
  documents: 'belgeler',
  resimler: 'resimler',
  resimlerim: 'resimler',
  fotograflar: 'resimler',
  pictures: 'resimler',
  muzik: 'muzik',
  muzikler: 'muzik',
  music: 'muzik',
  videolar: 'videolar',
  videolarim: 'videolar',
  videos: 'videolar',
});

const KOK_KLASOR_ADI: Readonly<Record<StandartKok, string>> = Object.freeze({
  masaustu: 'Desktop',
  indirilenler: 'Downloads',
  belgeler: 'Documents',
  resimler: 'Pictures',
  muzik: 'Music',
  videolar: 'Videos',
});

const KOK_ETIKET: Readonly<Record<StandartKok, string>> = Object.freeze({
  masaustu: 'Masaüstü',
  indirilenler: 'İndirilenler',
  belgeler: 'Belgeler',
  resimler: 'Resimler',
  muzik: 'Müzik',
  videolar: 'Videolar',
});

export function normMetin(metin: string): string {
  return sade(metin).replace(/[^a-z0-9_ ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function ayarSayfasiCoz(sayfaHam: string): { anahtar: string; uri: string } | undefined {
  const n = normMetin(sayfaHam)
    .replace(/\b(?:ayar|ayari|ayarlari|ayarlarini|sayfasi|sayfasini|bolumu|bolumunu|gizlilik)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const adaylar = [
    n.replace(/ /g, '_'),
    n,
    normMetin(sayfaHam).replace(/ /g, '_'),
  ].filter(Boolean);
  for (const a of adaylar) {
    if (Object.hasOwn(AYAR_SAYFALARI, a)) return { anahtar: a, uri: AYAR_SAYFALARI[a]! };
  }
  const ekEslesme: Record<string, string> = {
    'wi fi': 'wifi',
    'kablosuz ag': 'wifi',
    'ag ve internet': 'ag',
    'guc ve uyku': 'guc',
    'batarya': 'pil',
    'varsayilan': 'varsayilan_uygulamalar',
    'odaklanma': 'odak',
    'odak yardimi': 'odak',
    'gece': 'gece_isigi',
    'duvar kagidi': 'arka_plan',
    'yazici': 'yazicilar',
    'yazicilar ve tarayicilar': 'yazicilar',
    'windows guncelleme': 'guncelleme',
    'update': 'guncelleme',
    'ses girisi': 'mikrofon',
    'hesap': 'hesaplar',
    'kullanici': 'hesaplar',
    'saat ve dil': 'saat',
    'tarih ve saat': 'saat',
    'ucak': 'ucak_modu',
    'ucak modu': 'ucak_modu',
  };
  for (const a of [n, normMetin(sayfaHam)]) {
    const hedef = ekEslesme[a];
    if (hedef && Object.hasOwn(AYAR_SAYFALARI, hedef)) {
      return { anahtar: hedef, uri: AYAR_SAYFALARI[hedef]! };
    }
  }
  return undefined;
}

export function kisayolAdiCoz(adHam: string): IzinliKatalogKisayol | undefined {
  if (/^ctrl\+v$/i.test(adHam.replace(/\s/g, ''))) return 'yapistir';
  const n = normMetin(adHam);
  return KISAYOL_ESANLAM[n] ?? KISAYOL_ESANLAM[n.replace(/ /g, '_')];
}

export function urlDogrula(hedef: string): string | undefined {
  const temiz = hedef.trim();
  if (!/^https?:\/\//i.test(temiz) || temiz.length > 1000 || /[\s"'`$<>|\r\n]/.test(temiz)) return undefined;
  try {
    const u = new URL(temiz);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return undefined;
    if (!u.hostname) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

export function standartKlasorYolu(adHam: string, ev: string = homedir()): { anahtar: StandartKok; yol: string; etiket: string } | undefined {
  const n = normMetin(adHam)
    .replace(/\b(?:klasor|klasoru|klasorunu|dizini|dizinini|icin|icindeki)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const anahtar = KOK_ESANLAM[n];
  if (!anahtar) return undefined;
  const yol = path.join(ev, KOK_KLASOR_ADI[anahtar]);
  return { anahtar, yol, etiket: KOK_ETIKET[anahtar] };
}

export interface KatalogOnaySonucu {
  [key: string]: unknown;
  ok: false;
  onayGerekli: true;
  neden: string;
  ozet: string;
  mesaj: string;
  tekrar: { zorla?: true };
}

export interface BulunanDosya {
  tur: 'klasor' | 'dosya';
  ad: string;
  yol: string;
  klasor: string;
  klasorAdi: string;
  boyut: number;
  degisti: string;
  mtimeMs: number;
}

export interface ZamanlayiciKaydi {
  id: string;
  etiket: string;
  sureSn: number;
  olusturma: string;
  bitisMs: number;
  durum: 'aktif' | 'doldu';
}

export interface KatalogCalistirBaglam {
  psCalistir: (payload: Record<string, unknown>, zamanAsimiMs: number) => Promise<Record<string, unknown>>;
  ui: BilgisayarUi;
  evKlasoru: string;
  projeKokleri: readonly string[];
  diskKokleri?: readonly string[];
  projelerOku: () => readonly { ad: string; yol: string }[];
  uygulamaEslemeOku: () => Record<string, string>;
  gunlukYaz?: (satir: string) => void;
  zamanlayiciEkle: (sureSn: number, etiket: string) => ZamanlayiciKaydi;
  zamanlayiciVade: () => { gelenler: ZamanlayiciKaydi[]; bekleyenler: ZamanlayiciKaydi[] };
  onayli?: boolean;
  izin?: string;
  platform: NodeJS.Platform;
  ekKritikKontrol?: (metin: string) => boolean;
  ekranGorevi?: EkranGoreviServisi;
}

export interface KatalogEylemTanimi<T = Record<string, unknown>> {
  ad: string;
  aciklama: string;
  sema: z.ZodType<T>;
  risk: KatalogRisk | ((girdi: T) => KatalogRisk);
  zamanAsimiMs?: number;
  yurut: (girdi: T, baglam: KatalogCalistirBaglam) => Promise<Record<string, unknown>>;
}

function onayYaniti(neden: string, ozet: string, mesaj: string): KatalogOnaySonucu {
  return { ok: false, onayGerekli: true, neden, ozet, mesaj, tekrar: neden === 'zorla_kapat' ? { zorla: true } : {} };
}

const TUR_KELIME_HARITASI: Readonly<Record<string, DosyaTuru>> = Object.freeze({
  video: 'video',
  videosu: 'video',
  videosunu: 'video',
  videoyu: 'video',
  videolari: 'video',
  mp4: 'video',
  mov: 'video',
  resim: 'gorsel',
  resmi: 'gorsel',
  resmini: 'gorsel',
  gorsel: 'gorsel',
  gorseli: 'gorsel',
  fotograf: 'gorsel',
  fotografi: 'gorsel',
  foto: 'gorsel',
  png: 'gorsel',
  jpg: 'gorsel',
  pdf: 'pdf',
  pdfi: 'pdf',
  pdfyi: 'pdf',
  html: 'html',
  htm: 'html',
  belge: 'belge',
  belgeyi: 'belge',
  belgesi: 'belge',
  dokuman: 'belge',
  word: 'belge',
  excel: 'belge',
  ses: 'ses',
  mp3: 'ses',
  kayit: 'ses',
  sesi: 'ses',
});

const DOLGU_KELIMELER = new Set([
  'en', 'yeni', 'son', 'eski', 'ilk', 'dunku', 'bugunku', 'bu', 'su', 'o',
  'dosya', 'dosyasi', 'dosyasini', 'dosyayi', 'ac', 'bul', 'goster', 'getir',
  'masaustundeki', 'masaustunde', 'indirilenlerdeki', 'indirilenlerde',
  'belgelerdeki', 'belgelerde', 'videolardaki', 'videolarda', 'resimlerdeki', 'resimlerde',
  'olan', 'bir', 've', 'ile', 'icin',
  'klasor', 'klasoru', 'klasorunu', 'klasorune', 'klasorunde', 'klasorundeki', 'dizin', 'dizini', 'git',
]);

export function dosyaSorgusuAyristir(sorguHam = '', tur?: DosyaTuru, kokHam?: string) {
  let kok = kokHam ? standartKlasorYolu(kokHam)?.anahtar : undefined;
  let metin = normMetin(sorguHam);
  // "Videolar" bir adın parçası da olabilir. Yalnız açık yer bildirimini ayır.
  const yer = metin.match(/^(\w+) (?:klasor|dizin)(?:unde|inde)(?:ki)?\b/) ??
    metin.match(/^(masaustu|indirilenler|belgeler|videolar|resimler|muzik)(?:nde|nda|da|de|te)(?:ki)?\b/) ??
    metin.match(/^(\w+)(?: klasoru)?$/);
  if (yer && KOK_ESANLAM[yer[1]!]) {
    kok ??= KOK_ESANLAM[yer[1]!];
    metin = metin.slice(yer[0].length);
  }
  const kelimeler: string[] = [];
  for (const parca of metin.split(' ')) {
    if (!parca || DOLGU_KELIMELER.has(parca)) continue;
    const turAday = TUR_KELIME_HARITASI[parca];
    if (turAday) tur ??= turAday;
    else kelimeler.push(parca);
  }
  return { kelimeler, tur, kok };
}

function adAnahtari(ad: string): string {
  return normMetin(ad).replace(/\bve\b/g, '').replace(/([a-z]{3,})(?:lar|ler)\b/g, '$1').replaceAll(' ', '');
}

export interface AramaKokleri {
  evKlasoru: string;
  projeKokleri: readonly string[];
  projeler?: readonly { ad: string; yol: string }[];
  diskKokleri?: readonly string[];
}

export async function yerelDosyaAra(secenek: AramaKokleri & {
  sorgu?: string;
  tur?: DosyaTuru;
  siralama?: 'en_yeni' | 'en_eski' | 'ad';
  kok?: string;
  zamanAsimiMs?: number;
  azamiDerinlik?: number;
  azamiSonuc?: number;
  // Yanlış yolu düzeltirken uzantı, sayı ve "son" gibi gerçek ad parçalarını koru.
  yolTuru?: 'klasor' | 'dosya' | 'ikisi';
}): Promise<{ bulunanlar: BulunanDosya[]; arananYerler: string[]; zamanAsimi: boolean }> {
  const { kelimeler, tur, kok } = dosyaSorgusuAyristir(secenek.sorgu, secenek.tur, secenek.kok);
  const aranan = adAnahtari(secenek.sorgu ?? '');
  const parcalar = kelimeler.map(adAnahtari).filter(Boolean);
  const uzantilar = !secenek.yolTuru && tur ? DOSYA_TUR_UZANTILARI[tur] : undefined;
  const sadeceKlasor = secenek.yolTuru === 'klasor' || (!secenek.yolTuru && /\bklasor\w*\b/.test(normMetin(secenek.sorgu ?? '')) && !kok);
  const sure = Math.max(0, Math.min(secenek.zamanAsimiMs ?? Infinity, DOSYA_ARA_ZAMAN_ASIMI_MS));
  const bitis = Date.now() + sure;
  const azami = secenek.azamiSonuc ?? DOSYA_ARA_AZAMI_SONUC;
  const bulunanlar: BulunanDosya[] = [];
  const arananYerler: string[] = [];
  const derinlikSiniri = secenek.azamiDerinlik ?? DOSYA_ARA_AZAMI_DERINLIK;
  const eslesen = new Set<string>();
  let dur = false;

  function uygun(ad: string, klasor: boolean): boolean {
    if (klasor ? secenek.yolTuru === 'dosya' || !!uzantilar : sadeceKlasor) return false;
    if (uzantilar && !uzantilar.has(path.extname(ad).toLowerCase())) return false;
    const anahtar = adAnahtari(ad);
    if (secenek.yolTuru) {
      if (!klasor && path.extname(ad).toLowerCase() !== path.extname(secenek.sorgu ?? '').toLowerCase()) return false;
      if (aranan && anahtar === aranan) return true;
      // Eksik klasör adında tek kısa parçayla başka projeye yönlendirme.
      if (!klasor || parcalar.length < 2 || tur || kok) return false;
    }
    if (!parcalar.length) return !klasor && (!!uzantilar || !!kok);
    return parcalar.every(k => anahtar.includes(k));
  }

  async function ekle(yol: string, klasor: boolean) {
    const key = yol.toLowerCase();
    if (eslesen.has(key) || gizliDosyaMi(yol)) return;
    eslesen.add(key);
    const bilgi = await lstat(yol).catch(() => undefined);
    if (dur || !bilgi || (klasor ? !bilgi.isDirectory() : !bilgi.isFile())) return;
    const ust = path.dirname(yol);
    bulunanlar.push({
      ad: path.basename(yol), yol, tur: klasor ? 'klasor' : 'dosya',
      klasor: klasor ? yol : ust, klasorAdi: path.basename(ust) || ust,
      boyut: bilgi.size, degisti: bilgi.mtime.toISOString(), mtimeMs: bilgi.mtimeMs,
    });
  }

  // Bir seviyeyi küçük gruplar halinde oku. Aynı seviyedeki adayları birlikte döndür.
  async function tara(kokler: { yol: string; etiket: string }[], son: number) {
    // Önceki aşama süreye takıldıysa alt ağacı disk taramasında yeniden ziyaret edebil.
    const gorulen = new Set<string>();
    let seviye: string[] = [];
    for (const { yol, etiket } of kokler) {
      if (dur || Date.now() >= son) return;
      if (!yol || agYoluMu(yol) || gorulen.has(yol.toLowerCase())) continue;
      gorulen.add(yol.toLowerCase());
      if (!arananYerler.includes(etiket)) arananYerler.push(etiket);
      const gercek = await realpath(yol).catch(() => undefined);
      if (!gercek || uzunKok(gercek).toLowerCase() !== uzunKok(yol).toLowerCase()) continue;
      if (uygun(path.basename(yol), true) || uygun(etiket, true)) await ekle(yol, true);
      seviye.push(yol);
    }
    for (let derinlik = 0; seviye.length && !bulunanlar.length && derinlik <= derinlikSiniri; derinlik++) {
      const alt: string[] = [];
      for (let i = 0; i < seviye.length; i += 12) {
        if (dur || Date.now() >= son || bulunanlar.length >= azami) return;
        await Promise.all(seviye.slice(i, i + 12).map(async dizin => {
          const girdiler = await readdir(dizin, { withFileTypes: true }).catch(() => []);
          let sayi = 0;
          for (const g of girdiler) {
            if (++sayi % 128 === 0) await mola();
            if (dur || Date.now() >= son) return;
            const ad = g.name;
            if (g.isSymbolicLink() || ad.startsWith('.') || sistemYolu(ad)) continue;
            const klasor = g.isDirectory();
            if (klasor ? ATLANAN_KLASORLER.has(ad.toLowerCase()) : !g.isFile()) continue;
            const yol = path.join(dizin, ad);
            if (klasor && !gorulen.has(yol.toLowerCase())) {
              gorulen.add(yol.toLowerCase());
              alt.push(yol);
            }
            if (uygun(ad, klasor)) await ekle(yol, klasor);
          }
        }));
      }
      seviye = alt;
    }
  }

  async function ara() {
    const standart = KOK_ADLARI.map(k => standartKlasorYolu(k, secenek.evKlasoru)!);
    if (kok && !secenek.yolTuru) {
      await tara(standart.filter(k => k.anahtar === kok), Math.min(bitis, Date.now() + 400));
      if (bulunanlar.length) return;
    }
    const projeler = [...(secenek.projeler ?? []), ...secenek.projeKokleri.map(yol => ({ yol, ad: path.basename(yol) }))]
      .filter(p => path.isAbsolute(p.yol) && !gizliKlasor(p.yol) &&
        (process.platform !== 'win32' || ALICE_KLASOR_KOKLERI.includes(path.parse(p.yol).root.toUpperCase())))
      .map(p => ({ yol: path.resolve(p.yol), etiket: p.ad || p.yol }));
    await tara([...projeler, ...standart], Math.min(bitis, Date.now() + 600));
    if (!bulunanlar.length) {
      const diskler = secenek.diskKokleri ?? ALICE_KLASOR_KOKLERI;
      await tara(diskler.map(yol => ({ yol, etiket: yol })), bitis);
    }
  }

  // Yavaş bir dosya sistemi çağrısı da yanıt süresini aşmasın.
  let saat: NodeJS.Timeout | undefined;
  try {
    await Promise.race([ara(), new Promise<void>(coz => { saat = setTimeout(coz, sure); })]);
  } finally {
    dur = true;
    clearTimeout(saat);
  }
  bulunanlar.sort((a, b) => {
    const fark = secenek.siralama === 'ad' ? 0 : secenek.siralama === 'en_eski' ? a.mtimeMs - b.mtimeMs : b.mtimeMs - a.mtimeMs;
    return fark || a.ad.localeCompare(b.ad, 'tr-TR');
  });
  return { bulunanlar: bulunanlar.slice(0, azami), arananYerler, zamanAsimi: Date.now() >= bitis };
}

function hedefCozAc(hedefHam: string, baglam: KatalogCalistirBaglam): { hedef: string; etiket: string; dosyaMi: boolean } | undefined {
  const temiz = hedefHam.trim();
  if (!temiz || agYoluMu(temiz)) return undefined;

  // 1. URL (yalnız http/https)
  const url = urlDogrula(temiz);
  if (url) return { hedef: url, etiket: url, dosyaMi: false };

  // 2. Standart kullanıcı klasör adları (masaüstü, indirilenler, belgeler, resimler, müzik, videolar)
  const std = standartKlasorYolu(temiz, baglam.evKlasoru);
  if (std) return { hedef: std.yol, etiket: std.etiket, dosyaMi: false };

  // 3. Kayıtlı proje adı
  const normHedef = normMetin(temiz);
  const eslesenProjeler = baglam.projelerOku().filter((p) => normMetin(p.ad) === normHedef);
  if (eslesenProjeler.length === 1 && !baglantiMi(eslesenProjeler[0]!.yol) && !gizliKlasor(eslesenProjeler[0]!.yol)) {
    const projeYol = eslesenProjeler[0]!.yol;
    return { hedef: projeYol, etiket: eslesenProjeler[0]!.ad, dosyaMi: statSync(projeYol).isFile() };
  }

  // 4. İzinli köklerdeki dosya/klasör yolu
  if (gizliKlasor(path.dirname(temiz)) || sistemYolu(temiz)) return undefined;
  const dosya = aliceDosyaYoluCoz(temiz);
  if (dosya?.var) return { hedef: dosya.gercekYol, etiket: path.basename(dosya.gercekYol) || dosya.yol, dosyaMi: dosya.dosya };
  const klasor = aliceKlasorYoluCoz(temiz, true);
  if (klasor?.var) return { hedef: klasor.gercekYol, etiket: path.basename(klasor.gercekYol) || klasor.yol, dosyaMi: false };

  // 5. projeKokleri içindeki doğrudan yollar (test veya özel proje kökü)
  if (process.platform !== 'win32' && path.isAbsolute(temiz) && existsSync(temiz)) {
    const cozulmus = path.resolve(temiz);
    const kokIcinde = baglam.projeKokleri.some((kok) => {
      const r = path.relative(path.resolve(kok), cozulmus);
      return r === '' || (!r.startsWith('..') && !path.isAbsolute(r));
    });
    if (kokIcinde && !baglantiMi(cozulmus)) return { hedef: cozulmus, etiket: path.basename(cozulmus) || cozulmus, dosyaMi: statSync(cozulmus).isFile() };
  }

  return undefined;
}

function sistemBilgiMesajiOlustur(veri: Record<string, unknown>, konu: string): string {
  const parcalar: string[] = [];
  if (konu === 'pil' || konu === 'ozet') {
    const pil = veri.pil as { yuzde?: number; sarjda?: boolean } | null | undefined;
    if (pil && typeof pil.yuzde === 'number') {
      parcalar.push(`Pil %${pil.yuzde}${pil.sarjda ? ' (şarjda)' : ''}`);
    } else if (konu === 'pil') {
      parcalar.push('Pil yok (masaüstü)');
    }
  }
  if (konu === 'ram' || konu === 'ozet') {
    const ram = veri.ram as { kullanilanGb?: number; toplamGb?: number; yuzde?: number } | undefined;
    if (ram && typeof ram.toplamGb === 'number') {
      parcalar.push(`RAM ${ram.kullanilanGb}/${ram.toplamGb} GB (%${ram.yuzde})`);
    }
  }
  if (konu === 'cpu' || konu === 'ozet') {
    const cpu = veri.cpu as { yuzde?: number } | undefined;
    if (cpu && typeof cpu.yuzde === 'number') parcalar.push(`CPU %${cpu.yuzde}`);
  }
  if (konu === 'disk' || konu === 'ozet') {
    const diskler = Array.isArray(veri.diskler) ? (veri.diskler as Array<{ ad: string; bosGb: number; toplamGb: number }>) : [];
    if (diskler.length) {
      parcalar.push('Disk: ' + diskler.map((d) => `${d.ad}: ${d.bosGb}/${d.toplamGb} GB boş`).join(', '));
    }
  }
  if (konu === 'ag' || konu === 'ozet') {
    const ag = veri.ag as { wifi?: string | null; ipler?: Array<{ ip: string }> } | undefined;
    if (ag) {
      if (ag.wifi) parcalar.push(`Wi-Fi: ${ag.wifi}`);
      else if (konu === 'ag') parcalar.push('Wi-Fi bağlı değil (kablolu/yok)');
      if (ag.ipler?.length) parcalar.push(`IP: ${ag.ipler[0]!.ip}`);
    }
  }
  if (konu === 'sistem') {
    const s = veri.sistem as { ad?: string; derleme?: string; calismaSaati?: number } | undefined;
    if (s) parcalar.push(`${s.ad ?? 'Windows'} (derleme ${s.derleme ?? '-'}, çalışma ${s.calismaSaati ?? 0} sa)`);
  }
  if (konu === 'pencereler' || konu === 'uygulamalar') {
    const liste = (veri[konu] as Array<{ surec: string; baslik: string }> | undefined) ?? [];
    parcalar.push(`${liste.length} açık ${konu === 'pencereler' ? 'pencere' : 'uygulama'}`);
  }
  return parcalar.length ? parcalar.join(' · ') + '.' : 'Sistem bilgisi okundu.';
}

/**
 * Tek kaynaklı bilgisayar eylem kataloğu.
 * Çöp kutusunu boşaltma ve dosya/klasör silme BİLİNÇLİ OLARAK YOKTUR.
 */
export const BILGISAYAR_KATALOG: readonly KatalogEylemTanimi<any>[] = [
  {
    ad: 'uygulama_ac',
    aciklama: 'Uygulama aç (Başlat menüsü/takma ad).',
    risk: (girdi: { ad: string }) => terminalMi(VARSAYILAN_UYGULAMA_HEDEFLERI[normMetin(girdi.ad)] ?? girdi.ad) ? 'onay' : 'yok',
    zamanAsimiMs: KATALOG_UYGULAMA_AC_ZAMAN_ASIMI_MS,
    sema: z.object({
      ad: z.string().trim().min(1).max(64).refine((v) => UYGULAMA_ADI_RE.test(v), 'Geçersiz uygulama adı.'),
    }),
    yurut: async (girdi, baglam) => {
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      const esleme = baglam.uygulamaEslemeOku();
      const norm = normMetin(girdi.ad);
      const dogrudanHedef = esleme[norm] ?? VARSAYILAN_UYGULAMA_HEDEFLERI[norm];
      const kart = (hedef: string) => ({ ...onayYaniti('terminal', 'Terminal aç', hedef), izin: hedef });
      if (dogrudanHedef && terminalMi(dogrudanHedef) && baglam.izin !== dogrudanHedef && !baglam.izin?.startsWith('shell:AppsFolder\\')) return kart(dogrudanHedef);
      const sonuc = await baglam.psCalistir(
        { eylem: 'uygulama_ac', ad: girdi.ad, ...(dogrudanHedef ? { hedef: dogrudanHedef } : {}), ...(baglam.izin ? { izin: baglam.izin } : {}) },
        KATALOG_UYGULAMA_AC_ZAMAN_ASIMI_MS,
      );
      if (sonuc.onayGerekli && typeof sonuc.hedef === 'string') return kart(sonuc.hedef);
      if (sonuc.ok !== true) throw new BilgisayarKatalogHatasi(404, String(sonuc.hata ?? 'Uygulama açılamadı.'), String(sonuc.kod ?? 'uygulama_bulunamadi'));
      return { ok: true, ad: String(sonuc.ad ?? girdi.ad), mesaj: `${String(sonuc.ad ?? girdi.ad)} açtım.` };
    },
  },
  {
    ad: 'uygulama_kapat',
    aciklama: 'Uygulamayı nazik kapat; zorla kapatma onay ister.',
    risk: (girdi: { zorla?: boolean }) => (girdi.zorla === true ? 'onay' : 'yok'),
    zamanAsimiMs: 10_000,
    sema: z.object({
      ad: z.string().trim().min(1).max(64).refine((v) => UYGULAMA_ADI_RE.test(v), 'Geçersiz uygulama adı.'),
      zorla: z.boolean().optional(),
    }),
    yurut: async (girdi, baglam) => {
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      if (normMetin(girdi.ad).replace(/[^a-z0-9]/g, '').length < 3) throw new BilgisayarKatalogHatasi(400, 'Kapatmak için en az üç harfli uygulama adı gerekli.', 'kisa_ad');
      if (girdi.zorla === true && !baglam.onayli) {
        return onayYaniti(
          'zorla_kapat',
          `Uygulamayı zorla kapat: ${girdi.ad}`,
          `${girdi.ad} zorla kapatılacak; kaydedilmemiş iş kaybolabilir. Onay veriyor musun?`,
        );
      }
      const sonuc = await baglam.psCalistir(
        { eylem: 'uygulama_kapat', ad: girdi.ad, zorla: Boolean(girdi.zorla && baglam.onayli) },
        10_000,
      );
      if (sonuc.onayGerekli === true) {
        return onayYaniti(
          'zorla_kapat',
          `${girdi.ad} nazikçe kapanmadı (kaydedilmemiş iş olabilir)`,
          String(sonuc.hata ?? `${girdi.ad} 5 saniyede kapanmadı; kaydedilmemiş iş olabilir.`),
        );
      }
      if (sonuc.ok !== true) throw new BilgisayarKatalogHatasi(404, String(sonuc.hata ?? 'Uygulama kapatılamadı.'), String(sonuc.kod ?? 'uygulama_bulunamadi'));
      return { ok: true, ad: girdi.ad, kapatilan: sonuc.kapatilan ?? 1, mesaj: `${girdi.ad} kapattım.` };
    },
  },
  {
    ad: 'ac',
    aciklama: 'Klasör, izinli yol, proje veya https URL aç.',
    risk: 'yok',
    sema: z.object({
      hedef: z.string().trim().min(1).max(1000),
    }),
    yurut: async (girdi, baglam) => {
      const cozulmus = hedefCozAc(girdi.hedef, baglam);
      if (!cozulmus) {
        throw new BilgisayarKatalogHatasi(400, 'Bu yol, klasör veya URL izinli değil ya da bulunamadı.', 'hedef_izinsiz');
      }
      if (cozulmus.dosyaMi && (gizliDosyaMi(girdi.hedef) || gizliDosyaMi(cozulmus.hedef))) {
        throw new BilgisayarKatalogHatasi(403, 'Gizli dosya açılamaz.', 'gizli_dosya');
      }
      if (cozulmus.dosyaMi && (calistirilabilirUzantiMi(cozulmus.hedef) || calistirilabilirUzantiMi(girdi.hedef))) {
        throw new BilgisayarKatalogHatasi(403, CALISTIRILABILIR_ENGEL_MESAJI, 'calistirilabilir_engel');
      }
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      const sonuc = await baglam.psCalistir({ eylem: 'ac', hedef: cozulmus.hedef }, KATALOG_ZAMAN_ASIMI_MS);
      if (sonuc.ok !== true) {
        if (sonuc.kod === 'calistirilabilir_engel') {
          throw new BilgisayarKatalogHatasi(403, CALISTIRILABILIR_ENGEL_MESAJI, 'calistirilabilir_engel');
        }
        throw new BilgisayarKatalogHatasi(500, String(sonuc.hata ?? 'Açılamadı.'), 'ac_hatasi');
      }
      const dosya = aliceDosyaYoluCoz(cozulmus.hedef);
      return {
        ok: true,
        hedef: cozulmus.hedef,
        etiket: cozulmus.etiket,
        ...(dosya?.dosya ? { acilan: { yol: dosya.gercekYol, klasor: path.dirname(dosya.gercekYol), ad: path.basename(dosya.gercekYol) } } : {}),
        mesaj: `${cozulmus.etiket} açtım.`,
      };
    },
  },
  {
    ad: 'ayar_ac',
    aciklama: 'Windows ayar sayfası aç (ses/bluetooth/wifi/ekran…).',
    risk: 'yok',
    sema: z.object({
      sayfa: z.string().trim().min(1).max(80).optional(),
      ayar: z.string().trim().min(1).max(80).optional(),
    }).refine((v) => Boolean(v.sayfa || v.ayar), 'Ayar sayfası gerekli.'),
    yurut: async (girdi, baglam) => {
      const istenen = girdi.sayfa ?? girdi.ayar ?? '';
      const eslesme = ayarSayfasiCoz(istenen);
      if (!eslesme) {
        throw new BilgisayarKatalogHatasi(400, `Bilinmeyen ayar sayfası: ${istenen}`, 'ayar_sayfasi_yok');
      }
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      const sonuc = await baglam.psCalistir({ eylem: 'ayar_ac', uri: eslesme.uri }, KATALOG_ZAMAN_ASIMI_MS);
      if (sonuc.ok !== true) throw new BilgisayarKatalogHatasi(500, String(sonuc.hata ?? 'Ayar sayfası açılamadı.'), 'ayar_hatasi');
      return { ok: true, sayfa: eslesme.anahtar, uri: eslesme.uri, mesaj: `${eslesme.anahtar.replaceAll('_', ' ')} ayarlarını açtım.` };
    },
  },
  {
    ad: 'ayar_degistir',
    aciklama: 'Tema, gece ışığı, rahatsız etme, wifi, bluetooth değiştir/oku.',
    risk: 'yok',
    sema: z.object({
      ayar: z.enum(AYAR_DEGISTIR_ADLARI),
      deger: z.enum(['ac', 'kapat', 'koyu', 'acik', 'oku']).default('oku'),
    }),
    yurut: async (girdi, baglam) => {
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      const sonuc = await baglam.psCalistir({ eylem: 'ayar_degistir', ayar: girdi.ayar, deger: girdi.deger }, KATALOG_ZAMAN_ASIMI_MS);
      if (sonuc.ok !== true) {
        const durum = sonuc.kod === 'radyo_yok' ? 404 : 500;
        throw new BilgisayarKatalogHatasi(durum, String(sonuc.hata ?? 'Ayar değiştirilemedi.'), String(sonuc.kod ?? 'ayar_hatasi'));
      }
      const onceki = String(sonuc.onceki ?? 'bilinmiyor');
      const yeni = String(sonuc.yeni ?? girdi.deger);
      const mesajHarita = (): string => {
        if (girdi.ayar === 'ucak_modu') return 'Uçak modu ayarlarını açtım.';
        if (girdi.deger === 'oku') return `${girdi.ayar.replaceAll('_', ' ')} şu an ${onceki === 'acik' ? 'açık' : onceki === 'kapali' ? 'kapalı' : onceki}.`;
        if (girdi.ayar === 'karanlik_tema') {
          const oncekiTr = onceki === 'acik' ? 'açık' : 'koyu';
          return yeni === 'koyu' ? `Karanlık temaya geçtim, önceki: ${oncekiTr}.` : `Aydınlık temaya geçtim, önceki: ${oncekiTr}.`;
        }
        const adTr: Record<string, string> = {
          gece_isigi: 'Gece ışığını',
          rahatsiz_etme: 'Rahatsız etme modunu',
          wifi: 'Wi-Fi\'ı',
          bluetooth: 'Bluetooth\'u',
        };
        const oncekiTr = onceki === 'acik' ? 'açık' : onceki === 'kapali' ? 'kapalı' : onceki;
        return `${adTr[girdi.ayar] ?? girdi.ayar} ${yeni === 'acik' ? 'açtım' : 'kapattım'}, önceki: ${oncekiTr}.`;
      };
      return { ok: true, ayar: girdi.ayar, onceki, yeni, mesaj: mesajHarita() };
    },
  },
  {
    ad: 'ses',
    aciklama: 'Ses seviyesi 0-100, yön (yukari/asagi) veya sessiz.',
    risk: 'yok',
    sema: z.object({
      seviye: z.number().int().min(0).max(100).optional(),
      yon: z.enum(['yukari', 'asagi']).optional(),
      adim: z.number().int().min(1).max(50).optional(),
      sessiz: z.union([z.boolean(), z.literal('degistir')]).optional(),
    }),
    yurut: async (girdi, baglam) => {
      // Yalnız seviye veya okuma istendiyse mevcut BilgisayarUi Core Audio yolunu koru.
      if (girdi.yon === undefined && girdi.sessiz === undefined) {
        const res = await baglam.ui.calistir({ eylem: 'ses', ...(girdi.seviye !== undefined ? { seviye: girdi.seviye } : {}) });
        return res as unknown as Record<string, unknown>;
      }
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      const adim = girdi.adim ?? 10;
      const fark = girdi.yon === 'yukari' ? adim : girdi.yon === 'asagi' ? -adim : 0;
      const sessizMod = girdi.sessiz === true ? 'ac' : girdi.sessiz === false ? 'kapat' : girdi.sessiz === 'degistir' ? 'degistir' : '';
      const sonuc = await baglam.psCalistir({ eylem: 'ses', seviye: -1, fark, sessizMod }, KATALOG_ZAMAN_ASIMI_MS);
      if (sonuc.ok !== true) throw new BilgisayarKatalogHatasi(500, String(sonuc.hata ?? 'Ses ayarlanamadı.'), 'ses_hatasi');
      const seviye = Number(sonuc.seviye ?? 0);
      const sessiz = sonuc.sessiz === true;
      const mesaj = sessizMod
        ? (sessiz ? 'Sesi kapattım.' : `Sesi açtım (%${seviye}).`)
        : `Ses yüzde ${seviye}.`;
      return { ok: true, seviye, sessiz, onceki: sonuc.onceki, mesaj };
    },
  },
  {
    ad: 'parlaklik',
    aciklama: 'Ekran parlaklığı 0-100 veya yukari/asagi.',
    risk: 'yok',
    sema: z.object({
      seviye: z.number().int().min(0).max(100).optional(),
      yon: z.enum(['yukari', 'asagi']).optional(),
      fark: z.number().int().min(-100).max(100).optional(),
    }),
    yurut: async (girdi, baglam) => {
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      const sonuc = await baglam.psCalistir({ eylem: 'parlaklik', ...girdi }, KATALOG_ZAMAN_ASIMI_MS);
      if (sonuc.ok !== true) throw new BilgisayarKatalogHatasi(500, String(sonuc.hata ?? 'Parlaklık ayarlanamadı.'), String(sonuc.kod ?? 'parlaklik_hatasi'));
      return {
        ok: true,
        seviye: sonuc.seviye,
        onceki: sonuc.onceki,
        mesaj: `Parlaklık yüzde ${sonuc.seviye}.`,
      };
    },
  },
  {
    ad: 'medya',
    aciklama: 'Medya: oynat, duraklat, sonraki, onceki, durdur.',
    risk: 'yok',
    sema: z.object({
      islem: z.enum(MEDYA_ISLEMLERI),
    }),
    yurut: async (girdi, baglam) => {
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      const sonuc = await baglam.psCalistir({ eylem: 'medya', islem: girdi.islem }, KATALOG_ZAMAN_ASIMI_MS);
      if (sonuc.ok !== true) throw new BilgisayarKatalogHatasi(500, String(sonuc.hata ?? 'Medya komutu çalışmadı.'), 'medya_hatasi');
      const tr: Record<string, string> = {
        oynat: 'Medyayı oynattım.',
        duraklat: 'Medyayı duraklattım.',
        sonraki: 'Sonraki parçaya geçtim.',
        onceki: 'Önceki parçaya döndüm.',
        durdur: 'Medyayı durdurdum.',
      };
      return { ok: true, islem: girdi.islem, mesaj: tr[girdi.islem] ?? 'Tamam.' };
    },
  },
  {
    ad: 'pencere',
    aciklama: 'Pencere: odakla, kucult, buyut, kapat, yan_yana_sol/sag, ekrani_bol, tumunu_kucult, geri_al.',
    risk: 'yok',
    sema: z.object({
      islem: z.enum(PENCERE_ISLEMLERI),
      pencere: z.string().trim().min(1).max(120).optional(),
    }),
    yurut: async (girdi, baglam) => {
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      const tus = ({ tam_ekran: 'f11', yeni_sekme: 'ctrl+t', yan_yana_sol: 'win+left', yan_yana_sag: 'win+right', ekrani_bol: 'win+left' } as Record<string, string>)[girdi.islem];
      if (tus) return await baglam.ui.calistir({ eylem: 'tus', kisayol: tus, pencere: girdi.pencere }, baglam) as unknown as Record<string, unknown>;
      const sonuc = await baglam.psCalistir({ eylem: 'pencere', islem: girdi.islem, ...(girdi.pencere ? { pencere: girdi.pencere } : {}) }, KATALOG_ZAMAN_ASIMI_MS);
      if (sonuc.ok !== true) {
        const durum = sonuc.kod === 'pencere_bulunamadi' ? 404 : 500;
        throw new BilgisayarKatalogHatasi(durum, String(sonuc.hata ?? 'Pencere işlemi başarısız.'), String(sonuc.kod ?? 'pencere_hatasi'));
      }
      const tr: Record<string, string> = {
        odakla: `${girdi.pencere ?? 'Pencere'} öne getirildi.`,
        kucult: 'Pencereyi küçülttüm.',
        buyut: 'Pencereyi büyüttüm.',
        kapat: 'Pencereyi kapattım.',
        tam_ekran: 'Tam ekranı değiştirdim.',
        masaustu: 'Masaüstünü gösterdim.',
        yeni_sekme: 'Yeni sekme açtım.',
        yan_yana_sol: 'Pencereyi sola yasladım.',
        yan_yana_sag: 'Pencereyi sağa yasladım.',
        ekrani_bol: 'Ekranı böldüm.',
        tumunu_kucult: 'Tüm pencereleri küçülttüm.',
        geri_al: 'Pencereleri geri getirdim.',
      };
      return { ok: true, islem: girdi.islem, mesaj: tr[girdi.islem] ?? 'Tamam.' };
    },
  },
  {
    ad: 'ekran_goruntusu',
    aciklama: 'Ekran görüntüsü al (tam veya pencere), PNG yolunu döndür.',
    risk: 'yok',
    sema: z.object({
      mod: z.enum(['tam', 'pencere']).optional(),
      islem: z.enum(['tam', 'pencere']).optional(),
    }),
    yurut: async (girdi, baglam) => {
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      const mod = girdi.mod ?? girdi.islem ?? 'tam';
      const sonuc = await baglam.psCalistir({ eylem: 'ekran_goruntusu', mod }, KATALOG_ZAMAN_ASIMI_MS);
      if (sonuc.ok !== true) throw new BilgisayarKatalogHatasi(500, String(sonuc.hata ?? 'Ekran görüntüsü alınamadı.'), 'ekran_hatasi');
      return {
        ok: true,
        mod,
        yol: String(sonuc.yol ?? ''),
        dosya: String(sonuc.dosya ?? ''),
        genislik: sonuc.genislik,
        yukseklik: sonuc.yukseklik,
        mesaj: `Ekran görüntüsünü kaydettim: ${String(sonuc.dosya ?? '')}.`,
      };
    },
  },
  {
    ad: 'pano',
    aciklama: 'Pano oku (maskeli) veya yaz.',
    risk: 'yok',
    sema: z.object({
      islem: z.enum(['oku', 'yaz']),
      metin: z.string().max(4000).optional(),
    }).refine((v) => v.islem !== 'yaz' || (typeof v.metin === 'string' && v.metin.length > 0), 'Panoya yazılacak metin gerekli.'),
    yurut: async (girdi, baglam) => {
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      if (girdi.islem === 'yaz' && girdi.metin && metinHassasVeriIcerirMi(girdi.metin)) {
        throw new BilgisayarKatalogHatasi(403, 'Hassas veri panoya bu araçla yazılmaz.', 'hassas_veri');
      }
      const sonuc = await baglam.psCalistir({ eylem: 'pano', islem: girdi.islem, ...(girdi.metin !== undefined ? { metin: girdi.metin } : {}) }, KATALOG_ZAMAN_ASIMI_MS);
      if (sonuc.ok !== true) throw new BilgisayarKatalogHatasi(500, String(sonuc.hata ?? 'Pano işlemi başarısız.'), 'pano_hatasi');
      if (girdi.islem === 'oku') {
        const ham = String(sonuc.metin ?? '');
        const temiz = (bulutMetniMaskele(hassasVeriTemizle(ham)) as string).slice(0, 2000);
        return { ok: true, islem: 'oku', metin: temiz, bos: temiz.length === 0, mesaj: temiz ? 'Panoyu okudum.' : 'Pano boş.' };
      }
      return { ok: true, islem: 'yaz', uzunluk: girdi.metin?.length ?? 0, mesaj: 'Panoya kopyaladım.' };
    },
  },
  {
    ad: 'kisayol',
    aciklama: 'İzinli kısayol (kopyala/yapıştır/kaydet/yeni_sekme/görev_yöneticisi…).',
    risk: 'yok',
    sema: z.object({
      ad: z.string().trim().min(1).max(40).optional(),
      kisayol: z.string().trim().min(1).max(40).optional(),
    }).refine((v) => Boolean(v.ad || v.kisayol), 'Kısayol adı gerekli.'),
    yurut: async (girdi, baglam) => {
      const istenen = girdi.ad ?? girdi.kisayol ?? '';
      const cozulmus = kisayolAdiCoz(istenen);
      if (!cozulmus) {
        throw new BilgisayarKatalogHatasi(400, `Bu kısayola izin verilmiyor: ${istenen}`, 'kisayol_izinsiz');
      }
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      if (cozulmus !== 'gorev_yoneticisi') {
        const kisayol = {
          kopyala: 'ctrl+c', yapistir: 'ctrl+v', kes: 'ctrl+x', geri_al: 'ctrl+z', yinele: 'ctrl+y',
          tumunu_sec: 'ctrl+a', kaydet: 'ctrl+s', yeni_sekme: 'ctrl+t', sekmeyi_kapat: 'ctrl+w',
          yenile: 'f5', bul: 'ctrl+f', yakinlastir: 'ctrl++', uzaklastir: 'ctrl+-',
        }[cozulmus];
        return await baglam.ui.calistir({ eylem: 'tus', kisayol }, baglam) as unknown as Record<string, unknown>;
      }
      const sonuc = await baglam.psCalistir({ eylem: 'kisayol', ad: cozulmus }, KATALOG_ZAMAN_ASIMI_MS);
      if (sonuc.ok !== true) throw new BilgisayarKatalogHatasi(500, String(sonuc.hata ?? 'Kısayol gönderilemedi.'), 'kisayol_hatasi');
      const mesaj = 'Görev Yöneticisi\'ni açtım.';
      return { ok: true, ad: cozulmus, mesaj };
    },
  },
  {
    ad: 'sistem_bilgi',
    aciklama: 'Salt okuma bilgi: pil, disk, ram, cpu, ag, pencereler, uygulamalar, sistem.',
    risk: 'yok',
    sema: z.object({
      konu: z.enum(SISTEM_BILGI_KONULARI).default('ozet'),
    }),
    yurut: async (girdi, baglam) => {
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      const sonuc = await baglam.psCalistir({ eylem: 'sistem_bilgi', konu: girdi.konu }, KATALOG_ZAMAN_ASIMI_MS);
      if (sonuc.ok !== true) throw new BilgisayarKatalogHatasi(500, String(sonuc.hata ?? 'Sistem bilgisi okunamadı.'), 'sistem_bilgi_hatasi');
      return { ...sonuc, ok: true, konu: girdi.konu, mesaj: sistemBilgiMesajiOlustur(sonuc, girdi.konu) };
    },
  },
  {
    ad: 'zamanlayici',
    aciklama: 'Zamanlayıcı kur (dakika/saniye + etiket).',
    risk: 'yok',
    sema: z.object({
      dakika: z.number().min(0).max(1440).optional(),
      saniye: z.number().min(0).max(86400).optional(),
      etiket: z.string().trim().max(80).optional(),
      ad: z.string().trim().max(80).optional(),
      kontrol: z.boolean().optional(),
    }).refine((v) => v.kontrol === true || ((v.dakika ?? 0) * 60 + (v.saniye ?? 0)) >= 1, 'Zamanlayıcı süresi en az 1 saniye olmalı.'),
    yurut: async (girdi, baglam) => {
      if (girdi.kontrol === true) {
        const { gelenler, bekleyenler } = baglam.zamanlayiciVade();
        return { ok: true, gelenler, bekleyenler };
      }
      const sureSn = Math.min(86_400, Math.max(1, Math.round((girdi.dakika ?? 0) * 60 + (girdi.saniye ?? 0))));
      const etiket = (girdi.etiket || girdi.ad || 'Zamanlayıcı').trim().slice(0, 80);
      const kayit = baglam.zamanlayiciEkle(sureSn, etiket);
      const sureMetni = sureSn >= 60 && sureSn % 60 === 0
        ? `${sureSn / 60} dakika`
        : sureSn >= 60
          ? `${Math.floor(sureSn / 60)} dakika ${sureSn % 60} saniye`
          : `${sureSn} saniye`;
      return {
        ok: true,
        id: kayit.id,
        sureSn: kayit.sureSn,
        etiket: kayit.etiket,
        bitisMs: kayit.bitisMs,
        mesaj: `${sureMetni} için zamanlayıcı kurdum${etiket !== 'Zamanlayıcı' ? ` (${etiket})` : ''}.`,
      };
    },
  },
  {
    ad: 'guc',
    aciklama: 'Güç: kilitle (onaysız), uyku/yeniden_baslat/kapat/oturumu_kapat (onaylı).',
    risk: (girdi: { islem: string }) => (girdi.islem === 'kilitle' ? 'yok' : 'onay'),
    sema: z.object({
      islem: z.enum(GUC_ISLEMLERI),
    }),
    yurut: async (girdi, baglam) => {
      if (girdi.islem !== 'kilitle' && !baglam.onayli) {
        const etiketler: Record<string, string> = {
          uyku: 'Bilgisayarı uyku moduna al',
          yeniden_baslat: 'Bilgisayarı yeniden başlat',
          kapat: 'Bilgisayarı kapat',
          oturumu_kapat: 'Oturumu kapat',
        };
        const baslik = etiketler[girdi.islem] ?? girdi.islem;
        return onayYaniti('guc_islemi', baslik, `${baslik} için onay gerekli. Onay veriyor musun?`);
      }
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      const sonuc = await baglam.psCalistir({ eylem: 'guc', islem: girdi.islem }, KATALOG_ZAMAN_ASIMI_MS);
      if (sonuc.ok !== true) throw new BilgisayarKatalogHatasi(500, String(sonuc.hata ?? 'Güç işlemi başarısız.'), 'guc_hatasi');
      const tr: Record<string, string> = {
        kilitle: 'Bilgisayarı kilitledim.',
        uyku: 'Bilgisayarı uyku moduna aldım.',
        yeniden_baslat: 'Bilgisayarı yeniden başlatıyorum.',
        kapat: 'Bilgisayarı kapatıyorum.',
        oturumu_kapat: 'Oturumu kapatıyorum.',
      };
      return { ok: true, islem: girdi.islem, mesaj: tr[girdi.islem] ?? 'Tamam.' };
    },
  },
  {
    ad: 'dosya_bul_ac',
    aciklama: 'Dosya veya klasörü ara ve en yenisini aç.',
    risk: 'yok',
    zamanAsimiMs: KATALOG_ZAMAN_ASIMI_MS,
    sema: z.object({
      sorgu: z.string().trim().max(160).optional(),
      tur: z.enum(DOSYA_TURLERI).optional(),
      siralama: z.enum(['en_yeni', 'en_eski', 'ad']).default('en_yeni'),
      kok: z.string().trim().max(60).optional(),
    }).refine((v) => Boolean(v.sorgu || v.tur || v.kok), 'Arama terimi, dosya türü veya klasör gerekli.'),
    yurut: async (girdi, baglam) => {
      const arama = await yerelDosyaAra({
        sorgu: girdi.sorgu,
        tur: girdi.tur,
        siralama: girdi.siralama,
        kok: girdi.kok,
        evKlasoru: baglam.evKlasoru,
        projeKokleri: baglam.projeKokleri,
        projeler: baglam.projelerOku(),
        diskKokleri: baglam.diskKokleri,
      });
      if (arama.bulunanlar.length === 0) {
        const yerler = arama.arananYerler.join(', ') || 'yerel diskler';
        return {
          ok: false,
          kod: 'dosya_bulunamadi',
          bulunanlar: [],
          arananYerler: arama.arananYerler,
          mesaj: `Bulamadım. Baktığım yerler: ${yerler}.`,
        };
      }
      const secilen = arama.bulunanlar.find((d) => !calistirilabilirUzantiMi(d.yol));
      if (!secilen) {
        return {
          ok: false,
          kod: 'calistirilabilir_engel',
          bulunanlar: arama.bulunanlar,
          digerleri: arama.bulunanlar.slice(0, 5),
          arananYerler: arama.arananYerler,
          mesaj: 'Bulduğum dosyalar program/betik; güvenlik için açmıyorum.',
        };
      }
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      const acSonuc = await baglam.psCalistir({ eylem: 'ac', hedef: secilen.yol }, KATALOG_ZAMAN_ASIMI_MS);
      if (acSonuc.ok !== true) throw new BilgisayarKatalogHatasi(500, String(acSonuc.hata ?? 'Dosya açılamadı.'), 'ac_hatasi');
      const digerleri = arama.bulunanlar.filter((d) => d.yol !== secilen.yol).slice(0, 4);
      const ek = digerleri.length > 0 ? ` ${arama.bulunanlar.length - 1} benzer sonuç daha var.` : '';
      return {
        ok: true,
        acilan: secilen,
        bulunanlar: arama.bulunanlar,
        ...(digerleri.length > 0 ? { digerleri } : {}),
        arananYerler: arama.arananYerler,
        mesaj: `${secilen.ad} açtım (${secilen.klasorAdi}).${ek}`,
      };
    },
  },
  {
    ad: 'dosya_bul',
    aciklama: 'Yerel disklerde dosya veya klasör ara, tam yolları listele.',
    risk: 'yok',
    zamanAsimiMs: KATALOG_ZAMAN_ASIMI_MS,
    sema: z.object({
      sorgu: z.string().trim().max(160).optional(),
      tur: z.enum(DOSYA_TURLERI).optional(),
      siralama: z.enum(['en_yeni', 'en_eski', 'ad']).default('en_yeni'),
      kok: z.string().trim().max(60).optional(),
    }).refine((v) => Boolean(v.sorgu || v.tur || v.kok), 'Arama terimi, dosya türü veya klasör gerekli.'),
    yurut: async (girdi, baglam) => {
      const arama = await yerelDosyaAra({
        sorgu: girdi.sorgu,
        tur: girdi.tur,
        siralama: girdi.siralama,
        kok: girdi.kok,
        evKlasoru: baglam.evKlasoru,
        projeKokleri: baglam.projeKokleri,
        projeler: baglam.projelerOku(),
        diskKokleri: baglam.diskKokleri,
      });
      if (arama.bulunanlar.length === 0) {
        const yerler = arama.arananYerler.join(', ') || 'yerel diskler';
        return {
          ok: false,
          kod: 'dosya_bulunamadi',
          bulunanlar: [],
          arananYerler: arama.arananYerler,
          mesaj: `Bulamadım. Baktığım yerler: ${yerler}.`,
        };
      }
      const ilk = arama.bulunanlar[0]!;
      return {
        ok: true,
        bulunanlar: arama.bulunanlar,
        arananYerler: arama.arananYerler,
        mesaj: arama.bulunanlar.length === 1
          ? `${ilk.ad} buldum (${ilk.klasorAdi}).`
          : `${arama.bulunanlar.length} sonuç buldum, ilki ${ilk.ad} (${ilk.klasorAdi}).`,
      };
    },
  },
  // Mevcut yerel ekran okuma + UIA eylemleri katalogda listelenir.
  {
    ad: 'ekran',
    aciklama: 'Ekrana yerel görsel modelle bak.',
    risk: 'yok',
    sema: z.object({ soru: z.string().trim().max(300).optional(), konu: z.string().trim().max(300).optional() }),
    yurut: async () => {
      throw new BilgisayarKatalogHatasi(400, 'Ekran okuma /api/alice/ekran-oku üzerinden çalışır.', 'ekran_ucu');
    },
  },
  {
    ad: 'pencereler',
    aciklama: 'Açık pencereleri UIA ile listele.',
    risk: 'yok',
    sema: z.object({}),
    yurut: async (_girdi, baglam) => (await baglam.ui.calistir({ eylem: 'pencereler' }, { ekKritikKontrol: baglam.ekKritikKontrol })) as unknown as Record<string, unknown>,
  },
  {
    ad: 'incele',
    aciklama: 'Pencere UI öğelerini incele.',
    risk: 'yok',
    sema: z.object({ pencere: z.string().trim().min(1).max(160) }),
    yurut: async (girdi, baglam) => (await baglam.ui.calistir({ eylem: 'incele', pencere: girdi.pencere }, { ekKritikKontrol: baglam.ekKritikKontrol })) as unknown as Record<string, unknown>,
  },
  {
    ad: 'tikla',
    aciklama: 'Penceredeki UI öğesine tıkla.',
    risk: 'yok',
    sema: z.object({ pencere: z.string().trim().min(1).max(160), hedef: z.string().trim().min(1).max(160) }),
    yurut: async (girdi, baglam) => (await baglam.ui.calistir({ eylem: 'tikla', pencere: girdi.pencere, hedef: girdi.hedef }, { ekKritikKontrol: baglam.ekKritikKontrol })) as unknown as Record<string, unknown>,
  },
  {
    ad: 'yaz',
    aciklama: 'Penceredeki metin alanına yaz.',
    risk: 'yok',
    sema: z.object({
      pencere: z.string().trim().min(1).max(160),
      hedef: z.string().trim().min(1).max(160).optional(),
      metin: z.string().min(1).max(2000),
    }),
    yurut: async (girdi, baglam) => (await baglam.ui.calistir({
      eylem: 'yaz',
      pencere: girdi.pencere,
      ...(girdi.hedef ? { hedef: girdi.hedef } : {}),
      metin: girdi.metin,
    }, baglam)) as unknown as Record<string, unknown>,
  },
  {
    ad: 'tus',
    aciklama: 'UIA ile izinli tuş kısayolu gönder.',
    risk: 'yok',
    sema: z.object({
      kisayol: z.string().trim().min(1).max(40),
      pencere: z.string().trim().min(1).max(160).optional(),
    }),
    yurut: async (girdi, baglam) => (await baglam.ui.calistir({
      eylem: 'tus',
      kisayol: girdi.kisayol,
      ...(girdi.pencere ? { pencere: girdi.pencere } : {}),
    }, baglam)) as unknown as Record<string, unknown>,
  },
  // Öndeki pencerenin ekranına bakıp işi sonuna kadar götürür; hemen döner, ilerlemesi `durum` ile okunur.
  {
    ad: 'ekranda_yap',
    aciklama: 'Çok adımlı ekran işini tıklayıp yazarak yap.',
    risk: 'yok',
    sema: z.object({
      gorev: z.string().trim().min(3).max(600).optional(),
      islem: z.enum(['basla', 'dur', 'durum']).default('basla'),
    }).refine((v) => v.islem !== 'basla' || Boolean(v.gorev), 'Yapılacak iş gerekli.'),
    yurut: async (girdi, baglam) => {
      const servis = baglam.ekranGorevi;
      if (!servis) throw new BilgisayarKatalogHatasi(501, 'Ekranda iş yapma kapalı.', 'ekran_gorevi_yok');
      if (girdi.islem === 'basla') {
        const kayit = await servis.basla(girdi.gorev!);
        return { ok: true, ...kayit, mesaj: 'Başladım; henüz bitmedi, sonucu ayrıca söyleyeceğim.' };
      }
      const kayit = girdi.islem === 'dur' ? await servis.dur() : servis.durum();
      return { ok: true, ...(kayit ?? { durum: 'yok', mesaj: 'Ekranda süren bir iş yok.' }) };
    },
  },
];

export const BILGISAYAR_KATALOG_HARITA: ReadonlyMap<string, KatalogEylemTanimi<any>> = new Map(
  BILGISAYAR_KATALOG.map((e) => [e.ad, e]),
);

export const BILGISAYAR_KATALOG_ADLARI: readonly string[] = BILGISAYAR_KATALOG.map((e) => e.ad);

/**
 * Gemini Live `bilgisayar` araç tanımını tek kaynak katalogdan üretir.
 * Açıklama en çok 600 karakter sınırını korur.
 */
export function bilgisayarAracTanimiOlustur(): FunctionDeclaration {
  const ozet = [
    'PC eylemleri (katalog).',
    'uygulama_ac/kapat(ad,zorla?)',
    'ac(hedef:yol/klasör/URL/proje)',
    'ayar_ac(ayar:sayfa)',
    'ayar_degistir(ayar:karanlik_tema|gece_isigi|rahatsiz_etme|wifi|bluetooth|ucak_modu,deger:ac|kapat|koyu|acik|oku)',
    'ses(seviye/yon/sessiz)',
    'parlaklik(seviye/yon)',
    'medya(islem)',
    'pencere(islem,pencere?)',
    'ekran_goruntusu(islem:tam|pencere)',
    'pano(islem:oku|yaz,metin?)',
    'kisayol(ad)',
    'sistem_bilgi(konu)',
    'zamanlayici(dakika/saniye,ad?)',
    'guc(islem)',
    'dosya_bul_ac/dosya_bul(sorgu,tur?)',
    'ekran(konu?)',
    'pencereler/incele/tikla/yaz/tus(pencere+)',
    'ekranda_yap(gorev; aç+yaz gibi çok adım).',
  ].join(' ');
  const description = ozet.length <= 600 ? ozet : ozet.slice(0, 599) + '…';
  const metin = (d: string) => ({ type: Type.STRING, description: d });
  return {
    name: 'bilgisayar',
    description,
    parameters: {
      type: Type.OBJECT,
      properties: {
        eylem: { type: Type.STRING, enum: [...BILGISAYAR_KATALOG_ADLARI] },
        ad: metin('Uygulama/kısayol/etiket.'),
        hedef: metin('Yol/klasör/URL/UIA öğe.'),
        ayar: metin('Ayar adı veya sayfası.'),
        deger: metin('ac/kapat/koyu/acik/oku.'),
        islem: metin('Alt işlem.'),
        seviye: { type: Type.INTEGER, description: '0-100.' },
        yon: { type: Type.STRING, enum: ['yukari', 'asagi'] },
        sessiz: { type: Type.BOOLEAN, description: 'Sessiz.' },
        pencere: metin('Uygulama adı/başlık.'),
        metin: metin('Metin.'),
        kisayol: metin('Tuş.'),
        sorgu: metin('Dosya sorgusu.'),
        tur: { type: Type.STRING, enum: [...DOSYA_TURLERI] },
        konu: metin('Bilgi konusu/ekran sorusu.'),
        dakika: { type: Type.INTEGER, description: 'Dk.' },
        saniye: { type: Type.INTEGER, description: 'Sn.' },
        zorla: { type: Type.BOOLEAN, description: 'Zorla kapat.' },
        gorev: metin('Ekran işi, operatörün sözleriyle.'),
      },
      required: ['eylem'],
    },
  };
}

export type PsBetikCalistir = (payload: Record<string, unknown>, zamanAsimiMs: number) => Promise<Record<string, unknown>>;

function varsayilanPsCalistir(betikYolu: string): PsBetikCalistir {
  return (payload, zamanAsimiMs) => new Promise((coz, red) => {
    const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
    const outDosya = path.join(tmpdir(), `orkestra-katalog-${process.pid}-${randomUUID()}.json`);
    const temizle = () => {
      try { rmSync(outDosya, { force: true }); } catch { /* geçici dosya */ }
    };
    execFile(
      'conhost.exe',
      ['--headless', 'powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', betikYolu, '-PayloadBase64', payloadB64, '-OutFile', outDosya],
      { env: cleanEnv(), signal: uiIptali.getStore(), windowsHide: true, timeout: zamanAsimiMs, maxBuffer: 2 * 1024 * 1024 },
      (hata, stdout) => {
        if (hata) {
          temizle();
          const sureDoldu = Boolean((hata as NodeJS.ErrnoException & { killed?: boolean }).killed)
            || (hata as NodeJS.ErrnoException).code === 'ETIMEDOUT';
          const sureSn = Math.max(1, Math.round(zamanAsimiMs / 1000));
          red(new BilgisayarKatalogHatasi(
            sureDoldu ? 504 : 500,
            sureDoldu ? `Bilgisayar işlemi zaman aşımına uğradı (${sureSn} sn).` : 'Bilgisayar işlemi çalıştırılamadı.',
            sureDoldu ? 'zaman_asimi' : 'calistirma_hatasi',
          ));
          return;
        }
        let metin = '';
        try {
          metin = readFileSync(outDosya, 'utf8').trim();
        } catch {
          metin = String(stdout ?? '').trim();
        } finally {
          temizle();
        }
        try {
          const veri = JSON.parse(metin) as Record<string, unknown>;
          if (!veri || typeof veri !== 'object') throw new Error('bos');
          coz(veri);
        } catch {
          red(new BilgisayarKatalogHatasi(502, 'Bilgisayar betiğinden geçersiz JSON yanıt geldi.', 'gecersiz_json'));
        }
      },
    );
  });
}

export interface BilgisayarKatalogSecenek {
  platform?: NodeJS.Platform;
  betikYolu?: string;
  psCalistir?: PsBetikCalistir;
  ui?: BilgisayarUi;
  evKlasoru?: string;
  projeKokleri?: readonly string[];
  diskKokleri?: readonly string[];
  projelerOku?: () => readonly { ad: string; yol: string }[];
  uygulamaDosyasi?: string;
  gunlukYaz?: (satir: string) => void;
  ekKritikKontrol?: (metin: string) => boolean;
  onZamanlayiciDoldu?: (kayit: ZamanlayiciKaydi) => void;
  ekranGorevi?: () => EkranGoreviServisi | undefined;
}

export class BilgisayarKatalogServisi {
  private readonly platform: NodeJS.Platform;
  private readonly psCalistir: PsBetikCalistir;
  private readonly ui: BilgisayarUi;
  private readonly evKlasoru: string;
  private readonly projeKokleri: readonly string[];
  private readonly diskKokleri?: readonly string[];
  private readonly projelerOku: () => readonly { ad: string; yol: string }[];
  private readonly uygulamaDosyasi?: string;
  private readonly gunlukYaz?: (satir: string) => void;
  private readonly ekKritikKontrol?: (metin: string) => boolean;
  private readonly onZamanlayiciDoldu?: (kayit: ZamanlayiciKaydi) => void;
  private readonly ekranGorevi?: () => EkranGoreviServisi | undefined;

  // shortcut: sunucu yeniden başlarsa bellekteki zamanlayıcılar kaybolur.
  private readonly zamanlayicilar = new Map<string, { kayit: ZamanlayiciKaydi; timer: ReturnType<typeof setTimeout> }>();
  private readonly dolanZamanlayicilar: ZamanlayiciKaydi[] = [];

  constructor(secenek: BilgisayarKatalogSecenek = {}) {
    this.platform = secenek.platform ?? process.platform;
    const betikYolu = secenek.betikYolu ?? path.join(ROOT, 'scripts', 'bilgisayar-katalog.ps1');
    this.psCalistir = secenek.psCalistir ?? varsayilanPsCalistir(betikYolu);
    this.ui = secenek.ui ?? new BilgisayarUi({
      platform: this.platform,
      gunlukYaz: secenek.gunlukYaz,
      ekKritikKontrol: secenek.ekKritikKontrol,
    });
    this.evKlasoru = secenek.evKlasoru ?? homedir();
    this.projeKokleri = secenek.projeKokleri ?? [];
    this.diskKokleri = secenek.diskKokleri;
    this.projelerOku = secenek.projelerOku ?? (() => []);
    this.uygulamaDosyasi = secenek.uygulamaDosyasi;
    this.gunlukYaz = secenek.gunlukYaz;
    this.ekKritikKontrol = secenek.ekKritikKontrol;
    this.onZamanlayiciDoldu = secenek.onZamanlayiciDoldu;
    this.ekranGorevi = secenek.ekranGorevi;
  }

  private gunlugeKaydet(eylem: string, ozet: string, sonuc: string): void {
    if (!this.gunlukYaz) return;
    const guvenliOzet = (hassasVeriTemizle(ozet || '-') as string).slice(0, 80) || '-';
    const guvenliSonuc = (hassasVeriTemizle(sonuc) as string).slice(0, 160);
    try {
      this.gunlukYaz(`${eylem} · ${guvenliOzet} · ${guvenliSonuc}`);
    } catch { /* günlük hatası eylemi bozmasın */ }
  }

  private uygulamaEslemeOku(): Record<string, string> {
    const liste: Record<string, string> = { ...VARSAYILAN_UYGULAMA_HEDEFLERI };
    if (!this.uygulamaDosyasi) return liste;
    try {
      const ek = JSON.parse(readFileSync(this.uygulamaDosyasi, 'utf8')) as Record<string, unknown>;
      const hedefDesen = /^(?:[A-Za-z]:\\[^"'`$;&|<>\r\n]+|[\w.-]+\.exe|[\w-]+:[\w/.?=&-]*|[\w.-]+)$/u;
      for (const [ad, hedef] of Object.entries(ek)) {
        if (typeof hedef === 'string' && ad.trim() && ad.length <= 40 && hedefDesen.test(hedef.trim())) {
          liste[normMetin(ad)] = hedef.trim();
        }
      }
    } catch { /* isteğe bağlı */ }
    return liste;
  }

  zamanlayiciEkle(sureSn: number, etiket: string): ZamanlayiciKaydi {
    if (this.zamanlayicilar.size >= 20) {
      throw new BilgisayarKatalogHatasi(409, 'En fazla 20 eşzamanlı zamanlayıcı kurulabilir.', 'zamanlayici_dolu');
    }
    const id = randomUUID().slice(0, 8);
    const simdi = Date.now();
    const kayit: ZamanlayiciKaydi = {
      id,
      etiket,
      sureSn,
      olusturma: new Date(simdi).toISOString(),
      bitisMs: simdi + sureSn * 1000,
      durum: 'aktif',
    };
    // shortcut: sunucu yeniden başlarsa bellekteki zamanlayıcılar kaybolur.
    const timer = setTimeout(() => {
      kayit.durum = 'doldu';
      this.zamanlayicilar.delete(id);
      this.dolanZamanlayicilar.push(kayit);
      if (this.dolanZamanlayicilar.length > 50) this.dolanZamanlayicilar.shift();
      this.gunlugeKaydet('zamanlayici', etiket, `doldu (${sureSn} sn)`);
      this.onZamanlayiciDoldu?.(kayit);
    }, sureSn * 1000);
    timer.unref();
    this.zamanlayicilar.set(id, { kayit, timer });
    return { ...kayit };
  }

  zamanlayiciVade(): { gelenler: ZamanlayiciKaydi[]; bekleyenler: ZamanlayiciKaydi[] } {
    const gelenler = this.dolanZamanlayicilar.splice(0, this.dolanZamanlayicilar.length);
    const bekleyenler = [...this.zamanlayicilar.values()].map((z) => ({ ...z.kayit }));
    return { gelenler, bekleyenler };
  }

  kapat(): void {
    for (const { timer } of this.zamanlayicilar.values()) clearTimeout(timer);
    this.zamanlayicilar.clear();
  }

  riski(eylem: string, hamArgs: Record<string, unknown>): KatalogRisk | undefined {
    const tanim = BILGISAYAR_KATALOG_HARITA.get(eylem);
    if (!tanim) return undefined;
    const parsed = tanim.sema.safeParse(hamArgs);
    if (!parsed.success) return typeof tanim.risk === 'function' ? 'onay' : tanim.risk;
    return typeof tanim.risk === 'function' ? tanim.risk(parsed.data) : tanim.risk;
  }

  async calistir(
    hamIstek: Record<string, unknown>,
    secenek?: { onayli?: boolean; izin?: string; ekKritikKontrol?: (metin: string) => boolean },
  ): Promise<Record<string, unknown>> {
    const eylem = typeof hamIstek?.eylem === 'string' ? hamIstek.eylem.trim() : '';
    const tanim = BILGISAYAR_KATALOG_HARITA.get(eylem);
    if (!tanim) {
      throw new BilgisayarKatalogHatasi(400, `Katalogda olmayan bilgisayar eylemi: ${eylem || '(boş)'}`, 'bilinmeyen_eylem');
    }

    const { eylem: _e, onay: _o, kaynak: _k, ...parametreler } = hamIstek;
    const dogrulama = tanim.sema.safeParse(parametreler);
    if (!dogrulama.success) {
      const ilkHata = dogrulama.error.issues[0]?.message || 'Geçersiz eylem parametreleri.';
      this.gunlugeKaydet(eylem, '-', `gecersiz (${ilkHata})`);
      throw new BilgisayarKatalogHatasi(400, ilkHata, 'gecersiz_parametre');
    }

    const girdi = dogrulama.data;
    const ozet = String(girdi.ad ?? girdi.hedef ?? girdi.ayar ?? girdi.sayfa ?? girdi.islem ?? girdi.pencere ?? girdi.sorgu ?? girdi.konu ?? '-');
    const baglam: KatalogCalistirBaglam = {
      psCalistir: this.psCalistir,
      ui: this.ui,
      evKlasoru: this.evKlasoru,
      projeKokleri: this.projeKokleri,
      diskKokleri: this.diskKokleri,
      projelerOku: this.projelerOku,
      uygulamaEslemeOku: () => this.uygulamaEslemeOku(),
      gunlukYaz: this.gunlukYaz,
      zamanlayiciEkle: (sureSn, etiket) => this.zamanlayiciEkle(sureSn, etiket),
      zamanlayiciVade: () => this.zamanlayiciVade(),
      onayli: secenek?.onayli === true,
      izin: secenek?.izin,
      platform: this.platform,
      ekKritikKontrol: secenek?.ekKritikKontrol ?? this.ekKritikKontrol,
      ekranGorevi: this.ekranGorevi?.(),
    };

    try {
      const sonuc = await tanim.yurut(girdi, baglam);
      // UIA eylemleri kendi günlüğünü yazar; katalog eylemleri buradan yazar.
      if (!['ses', 'pencereler', 'incele', 'tikla', 'yaz', 'tus', 'ekranda_yap'].includes(eylem)) {
        const durum = sonuc.onayGerekli === true
          ? `onay_gerekli (${String(sonuc.neden ?? 'onay')})`
          : sonuc.ok === true
            ? `tamam (${String(sonuc.mesaj ?? 'ok')})`
            : `hata (${String(sonuc.kod ?? 'hata')})`;
        this.gunlugeKaydet(eylem, ozet, durum);
      }
      return sonuc;
    } catch (err) {
      if (err instanceof BilgisayarUiHatasi) throw err;
      const mesaj = err instanceof Error ? err.message : 'hata';
      this.gunlugeKaydet(eylem, ozet, `hata (${mesaj})`);
      throw err;
    }
  }
}

export interface AracGunlukKaydi {
  arac: string;
  arguman?: string;
  durum: 'tamam' | 'hata';
  hata?: string;
  isId?: string;
}

/**
 * Nova araç çağrılarını `sesli asistan dosyası` dosyasına yazar.
 * Gizli değerleri maskeler, 5 MB sınırında `.1` dosyasına döndürür.
 */
export function aracGunluguneYaz(
  kayit: AracGunlukKaydi,
  dosyaYolu: string = path.join(VERI_KOKU, 'data', 'alice-arac-gunlugu.jsonl'),
  azamiBayt: number = ARAC_GUNLUGU_AZAMI_BAYT,
): void {
  mkdirSync(path.dirname(dosyaYolu), { recursive: true });
  try {
    if (existsSync(dosyaYolu) && statSync(dosyaYolu).size >= azamiBayt) {
      const yedek = dosyaYolu + '.1';
      try { rmSync(yedek, { force: true }); } catch { /* eski yedek */ }
      renameSync(dosyaYolu, yedek);
    }
  } catch { /* döndürme hatası yazmayı durdurmasın */ }

  const temizle = (s: string | undefined, max: number): string | undefined => {
    if (!s) return undefined;
    const temiz = (gizliDesenleriTemizle(bulutMetniMaskele(hassasVeriTemizle(s))) as string).replace(/[\r\n]+/g, ' ').trim();
    return temiz ? temiz.slice(0, max) : undefined;
  };

  const satir = JSON.stringify({
    t: new Date().toISOString(),
    arac: kayit.arac.slice(0, 60),
    ...(temizle(kayit.arguman, 240) ? { arguman: temizle(kayit.arguman, 240) } : {}),
    durum: kayit.durum,
    ...(temizle(kayit.hata, 240) ? { hata: temizle(kayit.hata, 240) } : {}),
    ...(kayit.isId ? { isId: kayit.isId.slice(0, 80) } : {}),
  });
  appendFileSync(dosyaYolu, satir + '\n', { encoding: 'utf8' });
}

export type { BilgisayarUiIstek, BilgisayarUiSonuc };
