// Tek kaynaklı bilgisayar eylem kataloğu: Gemini Live araç tanımı, parametre doğrulama,
// risk/onay denetimi, dosya bul-aç, zamanlayıcı ve Windows PowerShell yürütücüsü.
// Serbest kabuk komutu YOKTUR; yalnızca bu katalogdaki beyaz listeli eylemler çalışır.
import { youtubeAra, youtubeIstegi, youtubeSec, type YoutubeVideo } from './youtube-cal.ts';
import { execFile } from 'node:child_process';
import { cleanEnv } from './runner/env.ts';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { readdir, realpath, lstat } from 'node:fs/promises';
import { setImmediate as mola, setTimeout as bekle } from 'node:timers/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { Type, type FunctionDeclaration } from '@google/genai';
import { z } from 'zod';
import { ROOT, VERI_KOKU } from './config.ts';
import { kaliciHassasTemizle } from './kalici-temiz.ts';
import { medyaUygula, muzikUygulamasi, type AcikUygulama, type MedyaDenetimi, type MedyaOturumu } from './medya-oturumu.ts';
import { agOnar } from './ag-onar.ts';
import { sozdekiSira, sozdekiSpotifyBolumu, spotifyHedefiCoz, spotifySarkiCal, spotifyUriDogrula, type SpotifyCalistir } from './spotify-cal.ts';
// @ts-expect-error Tarayıcı modülündeki saf maskeleme yardımcıları.
import { bulutMetniMaskele, gizliDesenleriTemizle, hassasVeriTemizle } from '../../public/alice.js';
import { ALICE_KLASOR_KOKLERI, agYoluMu, aliceDosyaYoluCoz, aliceKlasorYoluCoz, baglantiMi, gizliDosyaMi, gizliKlasor, sistemYolu, uzunKok } from './klasor.ts';
import {
  BilgisayarUi,
  BilgisayarUiHatasi,
  metinHassasVeriIcerirMi,
  sifrePenceresiMi,
  tarayiciOdemeBankaMi,
  tehlikeliEylemMetniMi,
  terminalMi,
  type BilgisayarUiIstek,
  type BilgisayarUiSonuc,
  ekranIci,
  uiIptali,
  uiPencere,
} from './bilgisayar-ui.ts';
import type { EkranGoreviServisi } from './ekran-gorevi.ts';
import { AZAMI_PENCERE, pencereDiz, type AcikPencere, type Dikdortgen, type DizmeHafizasi, type PencereEli } from './pencere-diz.ts';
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

export const MEDYA_ISLEMLERI = ['oynat', 'git', 'duraklat', 'sonraki', 'onceki', 'durdur'] as const;
/** Ses modeli işlemi bazen kendi sözcüğüyle söyler. */
const MEDYA_ESANLAM: Record<string, (typeof MEDYA_ISLEMLERI)[number]> = {
  play: 'oynat', cal: 'oynat', 'çal': 'oynat', devam: 'oynat', pause: 'duraklat', next: 'sonraki', previous: 'onceki', stop: 'durdur',
};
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
  const ham = hedef.trim();
  // "ornekajans.com" de sitedir. Dosya adı (rapor.pdf) bu listeye girmez.
  const temiz = /^(?:www\.)?(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|net|org|tr|io|dev|app|ai|co|me|tv|info|biz|edu|gov|uk|de|eu|us|shop|online|site|xyz)(?:[/?#]\S*)?$/i.test(ham) ? 'https://' + ham : ham;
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
  agOnar: () => ReturnType<typeof agOnar>;
  spotifyCalistir?: SpotifyCalistir;
  /** Güncel sesli konuşma metni (medya sorgu ayıklama ve gezinme/çalma ayrımı için). */
  konusma?: string;
  /** Son karşılıklı konuşma; ekran işini anlamak için. */
  sohbet?: string;
  /** Yeni açılan uygulamanın penceresi için bekleme süresi (testte 0). */
  acilisBekleMs?: number;
  /** Az önce açılan uygulama; ad söylenmeyen "oynat" ona gider. */
  acilan: { ad?: string; an: number };
  /** Son çalınan/istenen medya parçası; sonraki istekte önceki şarkının yapışmasını önler. */
  sonMedya: { parca?: string; sorgu?: string; an: number };
  /** Son gidilen ya da çalınan Spotify listesi: "ilkini çal" ona bakar. */
  sonListe: { ad?: string; an: number };
  /** Son YouTube araması: "başkasını aç" aynı aramadan sıradakini seçer. */
  sonVideo: { sorgu?: string; muzik?: boolean; liste: YoutubeVideo[]; acilanlar: Set<string>; an: number };
  /** Arama testte sahtesiyle değişir. */
  youtubeAra: typeof youtubeAra;
  /** Aynı tıklama isteği sürerken ikinci kez tıklamamak için uçuş-içi harita. */
  aktifTiklamalar: Map<string, Promise<Record<string, unknown>>>;
  dizim: { eski: DizmeHafizasi['eski']; sonlar: { ad: string; an: number }[] };
  /** Yalnız dizme isteği ayrı bir pencere açmayı dener. */
  yeniPencere?: boolean;
  /** Aynı katalogdan başka bir eylemi çalıştırır. */
  altEylem: (istek: Record<string, unknown>, yeniPencere?: boolean) => Promise<Record<string, unknown>>;
  simdi?: () => Date;
}

const ABONE_KRITIK_RE = /(?<![a-z0-9])(?:abone\s*ol\w*|abonelik\w*|subscrib\w*|siparis\w*|checkout|rezervasyon\w*|uye\s+ol\w*|kaydol\w*|hesab\w*\s+(?:kapat|sil)\w*)(?![a-z0-9])/;
const YENIDEN_DENENEBILIR_UI_KODLARI = new Set(['hedef_bulunamadi', 'pencere_bulunamadi', 'tiklanamadi', 'odak_alinamadi']);
const GOREV_DOLGU = new Set([
  'pencere', 'penceresi', 'penceresinde', 'penceresindeki', 'oge', 'ogesi', 'ogesine',
  'tikla', 'tiklar', 'bas', 'ac', 'git', 'goster', 'sol', 'soldaki', 'sag', 'sagdaki',
  'menu', 'menusu', 'menusunu', 'menude', 'menudeki', 'ust', 'alt', 'bolum', 'bolumune',
  'bir', 'bi', 'su', 'o', 'lutfen', 'iceride', 'icinde', 'icindeki',
]);

export function katalogKritikMi(metin: string, ekKritikKontrol?: (m: string) => boolean): boolean {
  if (!metin) return false;
  return tehlikeliEylemMetniMi(metin) || ABONE_KRITIK_RE.test(sade(metin)) || Boolean(ekKritikKontrol?.(metin));
}

function gorevAnlamliKelimeler(metin: string): string[] {
  return [...new Set(
    normMetin(metin)
      .split(' ')
      .filter((w) => w.length >= 2 && !GOREV_DOLGU.has(w)),
  )];
}

/** İki ekran görevi aynı işin tekrarı mı? */
export function gorevAyniMi(mevcutGorev: string, yeniGorev: string): boolean {
  const a = normMetin(mevcutGorev);
  const b = normMetin(yeniGorev);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 6 && b.length >= 6 && (a.includes(b) || b.includes(a))) return true;
  const ka = gorevAnlamliKelimeler(a);
  const kb = gorevAnlamliKelimeler(b);
  if (!ka.length || !kb.length) return false;
  const eslesen = ka.filter((w) => kb.some((x) => x === w || (w.length >= 4 && x.length >= 4 && (x.startsWith(w) || w.startsWith(x))))).length;
  const ortakOran = eslesen / Math.min(ka.length, kb.length);
  const jaccard = eslesen / (ka.length + kb.length - eslesen);
  return ortakOran >= 0.8 || jaccard >= 0.65;
}

export interface DenenenYol {
  yol: string;
  sonuc: string;
}

async function dogrudanUygulamaYoluDene(
  pencere: string,
  hedef: string,
  baglam: KatalogCalistirBaglam,
): Promise<Record<string, unknown> | undefined> {
  const pNorm = normMetin(pencere);
  if (!pNorm) return undefined;

  // 1) Spotify bilinen koleksiyonları (Beğenilen Şarkılar → spotify:collection:tracks vb.)
  if (pNorm.includes('spotify')) {
    try {
      const spHedef = spotifyHedefiCoz(hedef, {
        mod: 'git',
        konusma: baglam.konusma,
        oncekiParca: baglam.sonMedya.parca,
        sonSorgu: baglam.sonMedya.sorgu,
      });
      if (spHedef.tur === 'koleksiyon') {
        const sonuc = await spotifySarkiCal(spHedef.uri, {
          medya: katalogMedyasi(baglam),
          platform: baglam.platform,
          spotifyCalistir: baglam.spotifyCalistir,
          mod: 'git',
          konusma: baglam.konusma,
          oncekiParca: baglam.sonMedya.parca,
          sonSorgu: baglam.sonMedya.sorgu,
          bekle: (ms) => bekle(ms, undefined, { signal: uiIptali.getStore() }),
        });
        return { ...sonuc, dogrudanYol: spHedef.uri };
      }
    } catch {
      return undefined;
    }
  }

  // 2) Windows Ayarlar (ms-settings:* beyaz listesi)
  if (/\b(?:ayar\w*|settings?|systemsettings)\b/.test(pNorm)) {
    const sayfa = ayarSayfasiCoz(hedef);
    if (sayfa) {
      return await baglam.altEylem({ eylem: 'ayar_ac', sayfa: sayfa.anahtar });
    }
  }

  // 3) Dosya Gezgini standart klasörleri (Masaüstü, İndirilenler, Belgeler, Resimler, Müzik, Videolar)
  if (/\b(?:dosya gezgin\w*|explorer|file explorer)\b/.test(pNorm)) {
    const std = standartKlasorYolu(hedef, baglam.evKlasoru);
    if (std) {
      return await baglam.altEylem({ eylem: 'ac', hedef: std.anahtar });
    }
  }

  return undefined;
}

/**
 * Tek adımlı, zararsız bir tıklama / gezinme cümlesinden (pencere, hedef) çiftini çıkarır.
 * Virgüllü, çok adımlı ("ve", "sonra", "yaz") veya kritik işleri asla parçalamaz.
 */
export function tekTiklamaGoreviCoz(
  gorevHam: string,
  baglam: Pick<KatalogCalistirBaglam, 'uygulamaEslemeOku' | 'acilan'>,
): { pencere: string; hedef: string } | undefined {
  const gorev = gorevHam.trim();
  if (!gorev || gorev.length > 200) return undefined;
  if (/[,;]/.test(gorev) || /\b(?:ve|sonra|ardindan|yaz|yazar|sil|gonder|ode|satin al|abone|yayinla)\b/i.test(normMetin(gorev))) {
    return undefined;
  }
  const sadeGorev = normMetin(gorev);
  if (!/\b(?:tikla\w*|bas\w*|git\w*|gir\w*|ac\w*|goster\w*)\b/.test(sadeGorev)) return undefined;

  // Uygulama adı eşleştir (katalog + bilinen uygulamalar)
  const uygulamalar = Object.keys(baglam.uygulamaEslemeOku());
  const adayUyg = [...new Set([...uygulamalar, 'spotify', 'chrome', 'edge', 'firefox', 'discord', 'whatsapp', 'telegram', 'ayarlar', 'dosya gezgini', 'not defteri', 'vs code', 'vlc', 'hesap makinesi'])]
    .sort((a, b) => b.length - a.length);

  let pencere = '';
  let kalan = gorev;
  for (const ad of adayUyg) {
    const normAd = normMetin(ad);
    if (!normAd) continue;
    const desen = new RegExp(`(?:^|\\s)${normAd.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:['’]?(?:d[ae]|t[ae]|nd[ae]|n?[iu]|y?[iu]|y[ae]|a|e))?(?=\\s|$)`, 'i');
    const es = normMetin(kalan).match(desen);
    if (es) {
      pencere = ad;
      // Ham metinden uygulama adını başından ayır
      const hamDesen = new RegExp(`\\b${ad.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:['’]?[a-zçğıöşü]{1,4})?\\b`, 'iu');
      kalan = kalan.replace(hamDesen, ' ').trim();
      break;
    }
  }

  // Pencere adı cümlede yoksa: Spotify koleksiyon sözü ya da son 2 dk içinde açılmış uygulama
  if (!pencere) {
    if (/(?:begenilen\w*|liked songs?)/i.test(sadeGorev)) {
      pencere = 'Spotify';
    } else if (baglam.acilan.ad && Date.now() - baglam.acilan.an < 120_000) {
      pencere = baglam.acilan.ad;
    }
  }
  if (!pencere) return undefined;

  // Tırnak içinde açık öğe adı varsa doğrudan onu al; yoksa fiil/konum dolgularını ayıkla
  const tirnak = kalan.match(/["“'‘]([^"”'’]{2,80})["”'’]/u);
  let hedef = tirnak ? tirnak[1]!.trim() : kalan
    .replace(/^(?:(?:penceresinde(?:ki)?|uygulamas[iı]nda(?:ki)?|i[cç]inde(?:ki)?|sol(?:daki)?|sa[gğ](?:daki)?|[uü]st(?:teki)?|alt(?:taki)?|men[uü](?:de|deki|s[uü]|s[uü]n[uü])?|kenar\s+[cç]ubu[gğ]unda(?:ki)?)\s+)+/giu, '')
    .replace(/\b(?:sol(?:daki)?|sa[gğ](?:daki)?|[uü]st(?:teki)?|alt(?:taki)?)\s+(?:men[uü](?:de|deki|s[uü]|s[uü]n[uü])?\s+)?/giu, '')
    .replace(/\bmen[uü](?:de|deki)\s+/giu, '')
    .replace(/\s+(?:[oö][gğ]esine|[oö][gğ]eyi|butonuna|d[uü][gğ]mesine|sekmesine|sayfas[iı]na|b[oö]l[uü]m[uü]ne|men[uü]s[uü]ne|men[uü]y[uü]|listeme|listemi|listesine|listesini)\s*(?:t[iı]kla\w*|bas\w*|git\w*|gir\w*|a[cç]\w*|g[oö]ster\w*)?$/giu, '')
    .replace(/(?:['’](?:y[ae]|n[ae]|[ae]|y[iıuü]|n[iıuü]|[iıuü])|\s+(?:y[ae]|n[ae]|[ae]))\s+(?:t[iı]kla\w*|bas\w*|git\w*|gir\w*|a[cç]\w*|g[oö]ster\w*)$/giu, '')
    .replace(/\s+(?:t[iı]kla\w*|bas\w*|git\w*|gir\w*|a[cç]\w*|g[oö]ster\w*)$/giu, '')
    .replace(/['’](?:y[ae]|n[ae]|[ae]|y[iıuü]|n[iıuü]|[iıuü]|d[ae]|t[ae])$/giu, '')
    .replace(/\s+/gu, ' ')
    .trim();

  if (!hedef || hedef.length < 2 || hedef.length > 100) return undefined;
  return { pencere, hedef };
}

async function ekranGoreviBaslatVeyaDurum(
  servis: EkranGoreviServisi,
  gorev: string,
  ek: Record<string, unknown> = {},
  konusma?: string,
): Promise<Record<string, unknown>> {
  const mevcut = servis.durum();
  if (mevcut && (mevcut.durum === 'calisiyor' || mevcut.durum === 'onay_bekliyor') && normMetin(mevcut.gorev) === normMetin(gorev)) {
    const mesaj = mevcut.durum === 'onay_bekliyor'
      ? `Bu iş zaten sürüyor ve onayını bekliyor: ${mevcut.onay?.amac || mevcut.mesaj}`
      : `Bu iş zaten sürüyor (${mevcut.adim}. adım: ${mevcut.mesaj}); bitince sonucu söyleyeceğim.`;
    return { ok: true, zatenSuruyor: true, ...ek, ...mevcut, mesaj };
  }
  const kayit = await (konusma ? servis.basla(gorev, konusma) : servis.basla(gorev));
  return {
    ok: true,
    ...ek,
    ...kayit,
    mesaj: ek.gecis === 'ekranda_yap'
      ? 'Adıyla bulamadım, ekrandan deniyorum; henüz bitmedi, sonucu ayrıca söyleyeceğim.'
      : 'Başladım; henüz bitmedi, sonucu ayrıca söyleyeceğim.',
  };
}

export interface KatalogEylemTanimi<T = Record<string, unknown>> {
  ad: string;
  aciklama: string;
  sema: z.ZodType<T>;
  risk: KatalogRisk | ((girdi: T) => KatalogRisk);
  zamanAsimiMs?: number;
  yurut: (girdi: T, baglam: KatalogCalistirBaglam) => Promise<Record<string, unknown>>;
}

const MEDYA_BAGLAM_MS = 15 * 60_000;

/** Operatör YouTube'da bir şeyin AÇILMASINI mı istiyor? Ses yazısı bozuk gelebilir; aranan sözü modelin yazdığı belirler. */
function youtubeCalmaSozu(soz: string | undefined, sorgu?: string): { sorgu: string; muzik: boolean; sira?: number } | undefined {
  const istek = youtubeIstegi(soz);
  const temiz = sorgu?.trim();
  if (!temiz) return istek;
  const s = normMetin(soz ?? '');
  if (!istek && !(/you ?tube/.test(s) && /\b(?:ac|acar|acsana|acarmisin|cal|calsana|oynat|koy|izle\w*|dinle\w*|baslat)\b/.test(s) && !/\b(?:ara|arat|arama)\b/.test(s))) return undefined;
  return { ...istek, sorgu: temiz, muzik: istek?.muzik || /\b(?:sarki|muzik|parca|klip|turku)/.test(`${s} ${normMetin(temiz)}`) };
}

/** Aramayı bırakmaz: en uygun videoyu seçer, açar ve gerçekten çaldığına bakar. */
async function youtubeCal(
  baglam: KatalogCalistirBaglam,
  istek: { sorgu: string; muzik: boolean; sira?: number; baskasi?: boolean },
): Promise<Record<string, unknown>> {
  if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
  if (metinHassasVeriIcerirMi(istek.sorgu)) throw new BilgisayarKatalogHatasi(403, 'Bu metin YouTube’da aranmaz.', 'hassas_veri');
  const son = baglam.sonVideo;
  // "Bu olmadı, başka aç" derken model yeni sözle arayabilir; az önce açılan video yine de tekrar gelmez.
  if (!istek.baskasi && !(Date.now() - son.an < MEDYA_BAGLAM_MS && /\b(?:baska\w*|farkli|olmadi|begenmedim|degil|degistir)\b/.test(normMetin(baglam.konusma ?? '')))) son.acilanlar.clear();
  let videolar = istek.baskasi ? son.liste : [];
  try {
    if (!videolar.length) videolar = await baglam.youtubeAra(istek.sorgu, { signal: uiIptali.getStore() });
  } catch {
    uiIptali.getStore()?.throwIfAborted();
    throw new BilgisayarKatalogHatasi(502, 'YouTube aramasına ulaşamadım.', 'youtube_ulasilamadi');
  }
  const video = youtubeSec(videolar, istek.sorgu, { atla: son.acilanlar, muzik: istek.muzik, sira: istek.sira });
  if (!video) throw new BilgisayarKatalogHatasi(404, `YouTube’da “${istek.sorgu}” için açacak video bulamadım.`, 'video_yok');
  // İki ses üst üste binmesin: çalan ne varsa önce durur.
  const medya = katalogMedyasi(baglam);
  const oncekiler = await medya.oku().catch(() => undefined);
  for (const o of oncekiler?.oturumlar ?? []) if (o.durum === 'Playing') await medya.uygula(o.kimlik, 'duraklat').catch(() => false);
  await baglam.altEylem({ eylem: 'ac', hedef: video.adres });
  Object.assign(son, { sorgu: istek.sorgu, muzik: istek.muzik, liste: videolar, an: Date.now() });
  son.acilanlar.add(video.id);
  const anahtar = normMetin(video.baslik).slice(0, 24);
  let caliyor = false;
  let denendi = false;
  for (let i = 0; i < 12 && !caliyor; i++) {
    await bekle(baglam.acilisBekleMs === 0 ? 0 : 700, undefined, { signal: uiIptali.getStore() });
    const durum = await medya.oku().catch(() => undefined);
    const o = durum?.oturumlar.find((x) => normMetin(x.parca ?? '').includes(anahtar));
    if (o?.durum === 'Playing') caliyor = true;
    else if (o && !denendi) { denendi = true; await medya.uygula(o.kimlik, 'oynat').catch(() => false); }
  }
  return {
    ok: true, uygulama: 'YouTube', parca: video.baslik, kanal: video.kanal, caliyor, dogrulandi: caliyor, acilan: { adres: video.adres },
    mesaj: caliyor ? `YouTube’da çalıyor: ${video.baslik}.` : `YouTube’da “${video.baslik}” videosunu açtım; çaldığını doğrulayamadım.`,
  };
}

/** Spotify bazen simsiyah açılır. İçi boş kaldıysa bir kez kapatıp yeniden açar; kaydedilecek işi yoktur. */
async function spotifyBosKaldiysaYenile(baglam: KatalogCalistirBaglam): Promise<boolean> {
  const sinyal = uiIptali.getStore();
  const dolu = async (sureMs: number): Promise<boolean | undefined> => {
    const bitis = Date.now() + sureMs;
    let gorundu = false;
    do {
      const r = await baglam.ui.calistir({ eylem: 'incele', pencere: 'Spotify' }).catch(() => undefined) as { toplam?: number } | undefined;
      if (typeof r?.toplam === 'number') { gorundu = true; if (r.toplam > 12) return true; }
      await bekle(500, undefined, { signal: sinyal });
    } while (Date.now() < bitis);
    return gorundu ? false : undefined;
  };
  if (await dolu(7_000) !== false) return false;
  const kapandi = await baglam.psCalistir({ eylem: 'uygulama_kapat', ad: 'Spotify', zorla: false }, 10_000);
  if (kapandi.ok !== true) return false;
  await bekle(1_200, undefined, { signal: sinyal });
  const acildi = await baglam.psCalistir({ eylem: 'uygulama_ac', ad: 'Spotify' }, KATALOG_UYGULAMA_AC_ZAMAN_ASIMI_MS);
  return acildi.onde === true && await dolu(7_000) === true;
}

/** Tuşun gönderilmesi yalnız ara adımdır. Son ölçüm aynı pencere ve sürece ait olmalı. */
async function pencereUygula(islem: typeof PENCERE_ISLEMLERI[number], pencere: string | undefined, baglam: KatalogCalistirBaglam) {
  if (pencere && ['tam_ekran', 'geri_al', 'yan_yana_sol', 'yan_yana_sag', 'ekrani_bol', 'yeni_sekme'].includes(islem)) {
    if (sifrePenceresiMi(pencere)) throw new BilgisayarUiHatasi(403, 'Şifre penceresinde işlem yapılmaz.', 'parola_reddedildi');
    if (tarayiciOdemeBankaMi(pencere)) return { ...onayYaniti('tarayici_odeme_banka', 'Banka veya ödeme penceresi', 'İşlem yapılmadı, onay gerekli.') };
  }
  const istek = { eylem: 'pencere', islem, ...(pencere ? { pencere } : {}) };
  const oku = (ek = {}) => baglam.psCalistir({ ...istek, ...ek }, KATALOG_ZAMAN_ASIMI_MS);
  let s = await oku();
  const hata = (mesaj: string, kod = 'dogrulanamadi') => ({ ok: false, islem, kod, mesaj });
  const durum = () => ({ onde: s.onde, kucuk: s.kucuk, buyuk: s.buyuk, tamEkran: s.tamEkran, yan: s.yan });
  const basarisiz = () => {
    const mesaj = s.kod === 'one_gelmedi' ? 'Pencere öne gelmedi.'
      : islem === 'geri_al' && s.tamEkran === true ? 'Pencere hâlâ tam ekranda.'
      : 'İstenen pencere durumunu doğrulayamadım.';
    return { ...durum(), ...hata(String(s.hata ?? mesaj), String(s.kod ?? 'pencere_hatasi')) };
  };
  if (s.ok !== true) {
    if (s.kod === 'pencere_bulunamadi') throw new BilgisayarKatalogHatasi(404, String(s.hata ?? 'Pencere bulunamadı.'), s.kod);
    return basarisiz();
  }

  const once = s;
  const yan = islem === 'yan_yana_sag' ? 'sag' : islem === 'yan_yana_sol' || islem === 'ekrani_bol' ? 'sol' : undefined;
  let tus: string | undefined;
  if (islem === 'tam_ekran' || (islem === 'geri_al' && pencere)) {
    if (typeof s.tamEkran !== 'boolean' || s.kucuk !== false) return hata('Tam ekran durumu okunamadı.');
    if (s.tamEkran !== (islem === 'tam_ekran')) tus = 'f11';
  } else if (yan && s.yan !== yan) tus = yan === 'sol' ? 'win+left' : 'win+right';
  else if (islem === 'yeni_sekme') tus = 'ctrl+t';

  if (tus) {
    if (!s.id || !s.pid || typeof s.baslik !== 'string' || !s.baslik) return hata('Hedef pencere doğrulanamadı.');
    const pencereKimligi = `${s.id}:${s.pid}`;
    const hedef = uiPencere.getStore();
    if (hedef && (!('pencereKimligi' in hedef) || hedef.pencereKimligi !== pencereKimligi)) return hata('Hedef pencere değişti.', 'pencere_degisti');
    const girdi = { eylem: 'tus' as const, kisayol: tus, pencere: s.baslik };
    const sonuc = await uiPencere.run({ pencereKimligi }, () => baglam.ui.calistir(girdi, baglam));
    if (sonuc.ok !== true) return sonuc as unknown as Record<string, unknown>;
    s = await oku({ sonra: true, id: once.id, pid: once.pid, sekme: once.sekme });
    if (s.ok !== true) return basarisiz();
    if (s.id !== once.id || s.pid !== once.pid) return hata('Hedef pencere değişti.', 'pencere_degisti');
  }
  const sonuc = (oldu: boolean, mesaj: string, sorun: string) => ({
    islem, ...durum(),
    ...(oldu ? { ok: true, mesaj } : { ok: false, mesaj: sorun, kod: 'degismedi' }),
  });
  switch (islem) {
    case 'odakla': return sonuc(s.onde === true, 'Pencere önde.', 'Pencere öne gelmedi.');
    case 'kucult': return sonuc(s.kucuk === true, 'Pencere simge durumunda.', 'Pencere küçülmedi.');
    case 'buyut': return sonuc(s.buyuk === true && s.kucuk === false, 'Pencere büyütülmüş durumda.', 'Pencere büyümedi.');
    case 'kapat': return sonuc(s.kapandi === true, 'Pencere kapandı.', 'Pencerenin kapandığını doğrulayamadım.');
    case 'tam_ekran': return sonuc(s.tamEkran === true, 'Pencere tam ekranda.', 'Pencere tam ekrana geçmedi.');
    case 'geri_al': return pencere
      ? sonuc(s.tamEkran === false && s.buyuk === false && s.kucuk === false, 'Pencere normal boyutta.', s.tamEkran ? 'Pencere hâlâ tam ekranda.' : 'Pencere normal boyuta dönmedi.')
      : sonuc(typeof s.donen === 'number' && s.donen > 0, `${s.donen} pencere geri geldi.`, 'Geri gelen pencere göremedim.');
    case 'masaustu':
    case 'tumunu_kucult': return sonuc(s.masaustu === true, 'Masaüstü görünüyor.', 'Masaüstünü doğrulayamadım.');
    case 'yeni_sekme': return sonuc(typeof once.sekme === 'number' && typeof s.sekme === 'number' && s.sekme > once.sekme, 'Yeni sekme açıldı.', 'Yeni sekme açıldığını doğrulayamadım.');
    default: return sonuc(!!yan && s.yan === yan, `Pencere ${yan === 'sol' ? 'sol' : 'sağ'} yarıda.`, 'Pencere istenen yarıya yerleşmedi.');
  }
}

/** Pencere dizmenin Windows tarafı; her adım katalog betiğinden geçer. */
function katalogPencereleri({ psCalistir, altEylem }: KatalogCalistirBaglam): PencereEli {
  const sor = async (islem: string, ek: Record<string, unknown> = {}, sureMs = 15_000) => {
    const sonuc = await psCalistir({ eylem: 'pencere_diz', islem, ...ek }, sureMs);
    if (sonuc.ok !== true) throw new BilgisayarKatalogHatasi(500, String(sonuc.hata ?? 'Pencere işlemi başarısız.'), 'pencere_hatasi');
    return sonuc;
  };
  return {
    oku: async () => await sor('oku') as unknown as { pencereler: AcikPencere[]; ekranlar: Dikdortgen[] },
    siteAc: async (url) => String((await sor('site_ac', { url })).surec),
    uygulamaAc: async (ad) => {
      const sonuc = await altEylem({ eylem: 'uygulama_ac', ad }, true);
      if (sonuc.onayGerekli) throw new Error('ayrıca onay istiyor');
      if (sonuc.ok !== true) throw new Error(String(sonuc.mesaj ?? 'Pencere açılamadı.'));
      if (!sonuc.pencere) throw new Error('Açılan pencerenin kimliği doğrulanamadı.');
      return sonuc.pencere as AcikPencere;
    },
    yeniPencere: async (once, terimler) => ((await sor('bekle', { once, terimler, sureMs: 12_000 }, 20_000)).pencere as AcikPencere | null) ?? undefined,
    yerlestir: async (liste) => (await sor('yerlestir', { liste }, 20_000)).sonuc as never,
    geriAl: async (liste) => (await sor('geri_al', { liste }, 20_000)).sonuc as never,
  };
}

/** Windows medya oturumları katalog betiğinden okunur; aç/kapa tuşu kullanılmaz. */
function katalogMedyasi({ psCalistir }: KatalogCalistirBaglam): MedyaDenetimi {
  let oturumlar: MedyaOturumu[] = [];
  return {
    oku: async () => {
      const sonuc = await psCalistir({ eylem: 'medya', islem: 'listele' }, KATALOG_ZAMAN_ASIMI_MS);
      if (sonuc.ok !== true) throw new BilgisayarKatalogHatasi(500, 'Çalan medya okunamadı; hiçbir şeye dokunmadım.', 'medya_hatasi');
      oturumlar = (sonuc.oturumlar as MedyaOturumu[] | undefined) ?? [];
      return { oturumlar, acik: (sonuc.acik as AcikUygulama[] | undefined) ?? [] };
    },
    uygula: async (kimlik, islem) => {
      const site = oturumlar.find(o => o.kimlik === kimlik)?.siteler[0];
      return (await psCalistir({ eylem: 'medya', islem, kimlik, site }, KATALOG_ZAMAN_ASIMI_MS)).ok === true;
    },
    oynatKomutu: async (surec) => { await psCalistir({ eylem: 'medya', islem: 'oynat_komutu', surec }, KATALOG_ZAMAN_ASIMI_MS); },
  };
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
  'en', 'yeni', 'son', 'eski', 'ilk', 'dunku', 'dunki', 'dun', 'bugunku', 'bugunki', 'bugun', 'bu', 'su', 'o',
  'dosya', 'dosyasi', 'dosyasini', 'dosyayi', 'dosyalar', 'dosyalari', 'dosyalarini', 'ac', 'bul', 'goster', 'getir',
  'masaustundeki', 'masaustunde', 'indirilenlerdeki', 'indirilenlerde',
  'belgelerdeki', 'belgelerde', 'videolardaki', 'videolarda', 'resimlerdeki', 'resimlerde',
  'olan', 'bir', 've', 'ile', 'icin',
  'klasor', 'klasoru', 'klasorunu', 'klasorune', 'klasorunde', 'klasorundeki', 'dizin', 'dizini', 'git',
]);

function gunBasiMs(tarih: Date, gunFarki = 0): number {
  return new Date(tarih.getFullYear(), tarih.getMonth(), tarih.getDate() + gunFarki, 0, 0, 0, 0).getTime();
}

function tarihSorgusunuCoz(metinHam: string, simdi: Date): {
  kalan: string;
  tarihBasMs?: number;
  tarihBitisMs?: number;
  tarihEtiket?: string;
  siralamaOneri?: 'en_yeni' | 'en_eski';
} {
  let kalan = metinHam;
  let tarihBasMs: number | undefined;
  let tarihBitisMs: number | undefined;
  let tarihEtiket: string | undefined;
  let siralamaOneri: 'en_yeni' | 'en_eski' | undefined;

  const bugunBas = gunBasiMs(simdi, 0);
  const yarinBas = gunBasiMs(simdi, 1);

  if (/\b(?:en son|en yeni|son eklenen|son indirilen|son acilan)\b/.test(kalan)) {
    siralamaOneri = 'en_yeni';
    kalan = kalan.replace(/\b(?:en son|en yeni|son eklenen|son indirilen|son acilan)\b/g, ' ');
  } else if (/\b(?:en eski|ilk eklenen)\b/.test(kalan)) {
    siralamaOneri = 'en_eski';
    kalan = kalan.replace(/\b(?:en eski|ilk eklenen)\b/g, ' ');
  }

  const sonGun = kalan.match(/\bson\s+(\d{1,2})\s+gun(?:luk|deki|un|u|de|ki)?\b/);
  const onceGun = kalan.match(/\b(\d{1,2})\s+gun\s+once(?:ki)?\b/);
  if (sonGun) {
    const n = Math.max(1, Math.min(365, Number(sonGun[1])));
    tarihBasMs = simdi.getTime() - n * 86_400_000;
    tarihBitisMs = yarinBas - 1;
    tarihEtiket = `son ${n} gün`;
    siralamaOneri ??= 'en_yeni';
    kalan = kalan.replace(sonGun[0], ' ');
  } else if (onceGun) {
    const n = Math.max(1, Math.min(365, Number(onceGun[1])));
    tarihBasMs = gunBasiMs(simdi, -n);
    tarihBitisMs = gunBasiMs(simdi, -n + 1) - 1;
    tarihEtiket = `${n} gün önce`;
    siralamaOneri ??= 'en_yeni';
    kalan = kalan.replace(onceGun[0], ' ');
  } else if (/\b(?:evvelsi|onceki)\s+gun(?:ku|ki)?\b/.test(kalan)) {
    tarihBasMs = gunBasiMs(simdi, -2);
    tarihBitisMs = gunBasiMs(simdi, -1) - 1;
    tarihEtiket = 'evvelsi gün';
    siralamaOneri ??= 'en_yeni';
    kalan = kalan.replace(/\b(?:evvelsi|onceki)\s+gun(?:ku|ki)?\b/g, ' ');
  } else if (/\b(?:dunku|dunki|dun)\b/.test(kalan)) {
    tarihBasMs = gunBasiMs(simdi, -1);
    tarihBitisMs = bugunBas - 1;
    tarihEtiket = 'dün';
    siralamaOneri ??= 'en_yeni';
    kalan = kalan.replace(/\b(?:dunku|dunki|dun)\b/g, ' ');
  } else if (/\b(?:bugunku|bugunki|bugun)\b/.test(kalan)) {
    tarihBasMs = bugunBas;
    tarihBitisMs = yarinBas - 1;
    tarihEtiket = 'bugün';
    siralamaOneri ??= 'en_yeni';
    kalan = kalan.replace(/\b(?:bugunku|bugunki|bugun)\b/g, ' ');
  } else if (/\b(?:son\s+(?:bir\s+)?hafta(?:lik|ki|da|daki)?)\b/.test(kalan)) {
    tarihBasMs = simdi.getTime() - 7 * 86_400_000;
    tarihBitisMs = yarinBas - 1;
    tarihEtiket = 'son 7 gün';
    siralamaOneri ??= 'en_yeni';
    kalan = kalan.replace(/\b(?:son\s+(?:bir\s+)?hafta(?:lik|ki|da|daki)?)\b/g, ' ');
  } else if (/\bgecen\s+hafta(?:ki|da|daki)?\b/.test(kalan)) {
    const pazartesiFarki = (simdi.getDay() + 6) % 7;
    const buPazartesi = gunBasiMs(simdi, -pazartesiFarki);
    tarihBasMs = buPazartesi - 7 * 86_400_000;
    tarihBitisMs = buPazartesi - 1;
    tarihEtiket = 'geçen hafta';
    siralamaOneri ??= 'en_yeni';
    kalan = kalan.replace(/\bgecen\s+hafta(?:ki|da|daki)?\b/g, ' ');
  } else if (/\bbu\s+hafta(?:ki|da|daki)?\b/.test(kalan)) {
    const pazartesiFarki = (simdi.getDay() + 6) % 7;
    tarihBasMs = gunBasiMs(simdi, -pazartesiFarki);
    tarihBitisMs = yarinBas - 1;
    tarihEtiket = 'bu hafta';
    siralamaOneri ??= 'en_yeni';
    kalan = kalan.replace(/\bbu\s+hafta(?:ki|da|daki)?\b/g, ' ');
  } else if (/\bgecen\s+ay(?:ki|da|daki)?\b/.test(kalan)) {
    tarihBasMs = new Date(simdi.getFullYear(), simdi.getMonth() - 1, 1, 0, 0, 0, 0).getTime();
    tarihBitisMs = new Date(simdi.getFullYear(), simdi.getMonth(), 1, 0, 0, 0, 0).getTime() - 1;
    tarihEtiket = 'geçen ay';
    siralamaOneri ??= 'en_yeni';
    kalan = kalan.replace(/\bgecen\s+ay(?:ki|da|daki)?\b/g, ' ');
  } else if (/\bbu\s+ay(?:ki|da|daki)?\b/.test(kalan)) {
    tarihBasMs = new Date(simdi.getFullYear(), simdi.getMonth(), 1, 0, 0, 0, 0).getTime();
    tarihBitisMs = yarinBas - 1;
    tarihEtiket = 'bu ay';
    siralamaOneri ??= 'en_yeni';
    kalan = kalan.replace(/\bbu\s+ay(?:ki|da|daki)?\b/g, ' ');
  }

  if (!siralamaOneri) {
    if (/\b(?:son|yeni)\b/.test(kalan)) siralamaOneri = 'en_yeni';
    else if (/\b(?:eski|ilk)\b/.test(kalan)) siralamaOneri = 'en_eski';
  }

  return {
    kalan: kalan.replace(/\s+/g, ' ').trim(),
    ...(tarihBasMs !== undefined ? { tarihBasMs } : {}),
    ...(tarihBitisMs !== undefined ? { tarihBitisMs } : {}),
    ...(tarihEtiket ? { tarihEtiket } : {}),
    ...(siralamaOneri ? { siralamaOneri } : {}),
  };
}

export function dosyaSorgusuAyristir(sorguHam = '', tur?: DosyaTuru, kokHam?: string, simdi: Date = new Date()) {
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
  const { kalan, tarihBasMs, tarihBitisMs, tarihEtiket, siralamaOneri } = tarihSorgusunuCoz(metin, simdi);
  const kelimeler: string[] = [];
  for (const parca of kalan.split(' ')) {
    if (!parca || DOLGU_KELIMELER.has(parca)) continue;
    const turAday = TUR_KELIME_HARITASI[parca];
    if (turAday) tur ??= turAday;
    else kelimeler.push(parca);
  }
  return {
    kelimeler,
    tur,
    kok,
    ...(tarihBasMs !== undefined ? { tarihBasMs } : {}),
    ...(tarihBitisMs !== undefined ? { tarihBitisMs } : {}),
    ...(tarihEtiket ? { tarihEtiket } : {}),
    ...(siralamaOneri ? { siralamaOneri } : {}),
  };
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
  simdi?: Date;
  signal?: AbortSignal;
  // Yanlış yolu düzeltirken uzantı, sayı ve "son" gibi gerçek ad parçalarını koru.
  yolTuru?: 'klasor' | 'dosya' | 'ikisi';
}): Promise<{ bulunanlar: BulunanDosya[]; arananYerler: string[]; zamanAsimi: boolean }> {
  const { kelimeler, tur, kok, tarihBasMs, tarihBitisMs, siralamaOneri } = dosyaSorgusuAyristir(
    secenek.sorgu,
    secenek.tur,
    secenek.kok,
    secenek.simdi ?? new Date(),
  );
  const aranan = adAnahtari(secenek.sorgu ?? '');
  const parcalar = kelimeler.map(adAnahtari).filter(Boolean);
  const uzantilar = !secenek.yolTuru && tur ? DOSYA_TUR_UZANTILARI[tur] : undefined;
  const tarihFiltreli = !secenek.yolTuru && (tarihBasMs !== undefined || tarihBitisMs !== undefined);
  const etkinSiralama = secenek.siralama ?? siralamaOneri ?? 'en_yeni';
  const sadeceKlasor = secenek.yolTuru === 'klasor' || (!secenek.yolTuru && /\bklasor\w*\b/.test(normMetin(secenek.sorgu ?? '')) && !kok);
  const sure = Math.max(0, Math.min(secenek.zamanAsimiMs ?? Infinity, DOSYA_ARA_ZAMAN_ASIMI_MS));
  const bitis = Date.now() + sure;
  const azami = secenek.azamiSonuc ?? DOSYA_ARA_AZAMI_SONUC;
  const derinTarama = !secenek.yolTuru && (tarihFiltreli || etkinSiralama === 'en_yeni' || etkinSiralama === 'en_eski');
  const adayTavan = derinTarama ? Math.max(azami * 4, 80) : azami;
  const bulunanlar: BulunanDosya[] = [];
  const arananYerler: string[] = [];
  const derinlikSiniri = secenek.azamiDerinlik ?? DOSYA_ARA_AZAMI_DERINLIK;
  const eslesen = new Set<string>();
  const iptalSinyali = secenek.signal ?? uiIptali.getStore();
  let dur = Boolean(iptalSinyali?.aborted);
  const iptalDinle = () => { dur = true; };
  iptalSinyali?.addEventListener('abort', iptalDinle, { once: true });

  function uygun(ad: string, klasor: boolean): boolean {
    if (klasor ? secenek.yolTuru === 'dosya' || !!uzantilar || tarihFiltreli : sadeceKlasor) return false;
    if (uzantilar && !uzantilar.has(path.extname(ad).toLowerCase())) return false;
    const anahtar = adAnahtari(ad);
    if (secenek.yolTuru) {
      if (!klasor && path.extname(ad).toLowerCase() !== path.extname(secenek.sorgu ?? '').toLowerCase()) return false;
      if (aranan && anahtar === aranan) return true;
      // Eksik klasör adında tek kısa parçayla başka projeye yönlendirme.
      if (!klasor || parcalar.length < 2 || tur || kok) return false;
    }
    if (!parcalar.length) return !klasor && (!!uzantilar || !!kok || tarihFiltreli);
    return parcalar.every(k => anahtar.includes(k));
  }

  async function ekle(yol: string, klasor: boolean) {
    const key = yol.toLowerCase();
    if (eslesen.has(key) || gizliDosyaMi(yol)) return;
    eslesen.add(key);
    const bilgi = await lstat(yol).catch(() => undefined);
    if (dur || !bilgi || (klasor ? !bilgi.isDirectory() : !bilgi.isFile())) return;
    if (tarihFiltreli) {
      if (tarihBasMs !== undefined && bilgi.mtimeMs < tarihBasMs) return;
      if (tarihBitisMs !== undefined && bilgi.mtimeMs > tarihBitisMs) return;
    }
    const ust = path.dirname(yol);
    bulunanlar.push({
      ad: path.basename(yol), yol, tur: klasor ? 'klasor' : 'dosya',
      klasor: klasor ? yol : ust, klasorAdi: path.basename(ust) || ust,
      boyut: bilgi.size, degisti: bilgi.mtime.toISOString(), mtimeMs: bilgi.mtimeMs,
    });
  }

  // Bir seviyeyi küçük gruplar halinde oku. Tarih/en-yeni aramasında ilk sığ eşleşmede durma; alt klasörlerdeki daha yeni dosyayı da gör.
  async function tara(kokler: { yol: string; etiket: string }[], son: number, derinDevam = false) {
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
      if (uygun(path.basename(yol), true) || (etiket !== yol && uygun(etiket, true))) await ekle(yol, true);
      seviye.push(yol);
    }
    const maxDerinlik = derinDevam ? Math.min(derinlikSiniri, 5) : derinlikSiniri;
    for (let derinlik = 0; seviye.length && derinlik <= maxDerinlik; derinlik++) {
      if (!derinDevam && bulunanlar.length) break;
      if (bulunanlar.length >= adayTavan) break;
      const alt: string[] = [];
      for (let i = 0; i < seviye.length; i += 12) {
        if (dur || Date.now() >= son || bulunanlar.length >= adayTavan) return;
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
      await tara(standart.filter(k => k.anahtar === kok), Math.min(bitis, Date.now() + 400), derinTarama);
      if (bulunanlar.length) return;
    }
    const projeler = [...(secenek.projeler ?? []), ...secenek.projeKokleri.map(yol => ({ yol, ad: path.basename(yol) }))]
      .filter(p => path.isAbsolute(p.yol) && !gizliKlasor(p.yol) &&
        (process.platform !== 'win32' || ALICE_KLASOR_KOKLERI.includes(path.parse(p.yol).root.toUpperCase())))
      .map(p => ({ yol: path.resolve(p.yol), etiket: p.ad || p.yol }));
    await tara([...projeler, ...standart], Math.min(bitis, Date.now() + 600), derinTarama);
    if (!bulunanlar.length) {
      const diskler = secenek.diskKokleri ?? ALICE_KLASOR_KOKLERI;
      await tara(diskler.map(yol => ({ yol, etiket: yol })), bitis, false);
    }
  }

  // Yavaş bir dosya sistemi çağrısı da yanıt süresini aşmasın.
  let saat: NodeJS.Timeout | undefined;
  try {
    if (!dur) {
      await Promise.race([
        ara(),
        new Promise<void>(coz => {
          saat = setTimeout(coz, sure);
          iptalSinyali?.addEventListener('abort', () => coz(), { once: true });
        }),
      ]);
    }
  } finally {
    dur = true;
    clearTimeout(saat);
    iptalSinyali?.removeEventListener('abort', iptalDinle);
  }
  bulunanlar.sort((a, b) => {
    if (siralamaOneri && !sadeceKlasor && a.tur !== b.tur) return a.tur === 'dosya' ? -1 : 1;
    const fark = etkinSiralama === 'ad' ? 0 : etkinSiralama === 'en_eski' ? a.mtimeMs - b.mtimeMs : b.mtimeMs - a.mtimeMs;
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
        { eylem: 'uygulama_ac', ad: girdi.ad, ...(dogrudanHedef ? { hedef: dogrudanHedef } : {}), ...(baglam.izin ? { izin: baglam.izin } : {}), ...(baglam.yeniPencere ? { yeni: true } : {}) },
        KATALOG_UYGULAMA_AC_ZAMAN_ASIMI_MS,
      );
      if (sonuc.onayGerekli && typeof sonuc.hedef === 'string') return kart(sonuc.hedef);
      if (sonuc.kod === 'secim_gerekli') {
        const adlar = (sonuc.secenekler as unknown[]).map(String).join(', ');
        throw new BilgisayarKatalogHatasi(409, `Birden çok uygulama uyuyor: ${adlar}. Hangisini açayım?`, 'secim_gerekli');
      }
      const ad = String(sonuc.ad ?? girdi.ad);
      if (sonuc.ok !== true && sonuc.onde === undefined && sonuc.kod !== 'one_gelmedi') {
        throw new BilgisayarKatalogHatasi(404, String(sonuc.hata ?? 'Uygulama açılamadı.'), String(sonuc.kod ?? 'uygulama_bulunamadi'));
      }
      if (sonuc.ok !== true || sonuc.onde !== true) {
        const arkada = sonuc.kod === 'one_gelmedi' || (sonuc.onde === false && !sonuc.kod);
        return { ok: false, ad, onde: false, kod: arkada ? 'one_gelmedi' : sonuc.kod ?? 'dogrulanamadi',
          mesaj: arkada ? `${ad} açık ama öne gelmedi.` : String(sonuc.hata ?? `${ad} penceresini doğrulayamadım.`) };
      }
      const yenilendi = /^spotify\b/.test(normMetin(ad)) && !baglam.yeniPencere && baglam.acilisBekleMs !== 0 && await spotifyBosKaldiysaYenile(baglam);
      baglam.acilan.ad = ad;
      baglam.acilan.an = Date.now();
      baglam.dizim.sonlar = [...baglam.dizim.sonlar.filter((s) => s.ad !== girdi.ad), { ad: girdi.ad, an: Date.now() }].slice(-AZAMI_PENCERE);
      return {
        ok: true, ad, onde: true, zatenAcik: sonuc.zatenAcik === true, mesaj: yenilendi ? `${ad} boş açıldı, kapatıp yeniden açtım.` : `${ad} açık ve önde.`,
        ...(baglam.yeniPencere ? { pencere: sonuc.pencere } : {}),
        ...(muzikUygulamasi(ad) ? { uygulamaAcik: true, not: 'Yalnız uygulama açıldı; müzik çalmıyor sayılır. Müzik istendiyse medya (oynat) çağır ve onun sonucunu söyle.' } : {}),
      };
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
      // "YouTube'dan bir şarkı aç" arama sayfasıyla bitmez; videoyu Nova seçer.
      const video = /^https:\/\/(?:www\.|m\.)?youtube\.com\/(?:$|results\b)/i.test(girdi.hedef)
        ? youtubeCalmaSozu(baglam.konusma, new URL(girdi.hedef).searchParams.get('search_query') ?? undefined) : undefined;
      if (video) return await youtubeCal(baglam, video);
      const spotifyUri = spotifyUriDogrula(girdi.hedef);
      if (spotifyUri) {
        return await spotifySarkiCal(spotifyUri, {
          medya: katalogMedyasi(baglam),
          platform: baglam.platform,
          spotifyCalistir: baglam.spotifyCalistir,
          mod: 'git',
          konusma: baglam.konusma,
          oncekiParca: baglam.sonMedya.parca,
          sonSorgu: baglam.sonMedya.sorgu,
          bekle: (ms) => bekle(ms, undefined, { signal: uiIptali.getStore() }),
        }) as unknown as Record<string, unknown>;
      }
      const ayarUri = Object.entries(AYAR_SAYFALARI).find(([, uri]) => uri === girdi.hedef.trim().toLowerCase());
      if (ayarUri) {
        return await baglam.altEylem({ eylem: 'ayar_ac', sayfa: ayarUri[0] });
      }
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
    aciklama: 'Gece ışığı, rahatsız etme, wifi, bluetooth, uçak modu: ac/kapat. Tema: koyu ya da acik (aydınlık). Okumak için oku.',
    risk: 'yok',
    sema: z.object({
      ayar: z.enum(AYAR_DEGISTIR_ADLARI),
      deger: z.enum(['ac', 'kapat', 'koyu', 'acik', 'oku']).default('oku'),
    }),
    yurut: async (girdi, baglam) => {
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      // "acik" yalnız temada aydınlık demektir; öbür ayarlarda "aç"tır, kapatmaya düşmemeli.
      const deger = girdi.ayar !== 'karanlik_tema' && girdi.deger === 'acik' ? 'ac' : girdi.deger;
      const sonuc = await baglam.psCalistir({ eylem: 'ayar_degistir', ayar: girdi.ayar, deger }, KATALOG_ZAMAN_ASIMI_MS);
      if (sonuc.ok !== true) {
        const kod = String(sonuc.kod ?? 'ayar_hatasi');
        const durum = kod === 'radyo_yok' ? 404 : kod === 'durum_okunamadi' || kod === 'degismedi' ? 409 : 500;
        throw new BilgisayarKatalogHatasi(durum, String(sonuc.hata ?? 'Ayar değiştirilemedi.'), kod);
      }
      const onceki = typeof sonuc.onceki === 'string' && sonuc.onceki ? sonuc.onceki : 'bilinmiyor';
      const yeni = typeof sonuc.yeni === 'string' && sonuc.yeni ? sonuc.yeni : 'bilinmiyor';
      const adYalin: Record<string, string> = {
        karanlik_tema: 'Tema',
        gece_isigi: 'Gece ışığı',
        rahatsiz_etme: 'Rahatsız etme modu',
        wifi: 'Wi-Fi',
        bluetooth: 'Bluetooth',
        ucak_modu: 'Uçak modu',
      };
      const adBelirtme: Record<string, string> = {
        gece_isigi: 'Gece ışığını',
        rahatsiz_etme: 'Rahatsız etme modunu',
        wifi: 'Wi-Fi\'ı',
        bluetooth: 'Bluetooth\'u',
      };
      const durumTr = (d: string) =>
        d === 'acik' ? 'açık' : d === 'kapali' ? 'kapalı' : d === 'koyu' ? 'koyu' : d === 'devre_disi' ? 'devre dışı' : d;
      const etiket = adYalin[girdi.ayar] ?? girdi.ayar.replaceAll('_', ' ');

      if (yeni === 'ayar_acildi') {
        return {
          ok: true,
          dogrulandi: false,
          ayar: girdi.ayar,
          onceki,
          yeni,
          mesaj: `${etiket} durumu okunamadığı için doğrudan değiştirmedim; ayar sayfasını açtım.`,
        };
      }
      if (girdi.deger === 'oku') {
        if (onceki === 'bilinmiyor') {
          return {
            ok: false,
            dogrulandi: false,
            kod: 'durum_okunamadi',
            ayar: girdi.ayar,
            onceki,
            yeni: 'bilinmiyor',
            mesaj: `${etiket} durumu okunamadı.`,
          };
        }
        return {
          ok: true,
          dogrulandi: true,
          ayar: girdi.ayar,
          onceki,
          yeni: onceki,
          mesaj: `${etiket} şu an ${durumTr(onceki)}.`,
        };
      }

      const beklenen = girdi.ayar === 'karanlik_tema'
        ? (deger === 'ac' || deger === 'koyu' ? 'koyu' : 'acik')
        : (deger === 'ac' || deger === 'koyu' ? 'acik' : 'kapali');
      if (yeni === 'bilinmiyor' || sonuc.dogrulandi === false) {
        return {
          ok: false,
          dogrulandi: false,
          kod: 'durum_okunamadi',
          ayar: girdi.ayar,
          onceki,
          yeni,
          mesaj: `${etiket} için işlem gönderildi ama gerçek durumu okunamadı.`,
        };
      }
      if (yeni !== beklenen) {
        return {
          ok: false,
          dogrulandi: false,
          kod: 'degismedi',
          ayar: girdi.ayar,
          onceki,
          yeni,
          mesaj: `${etiket} değişmedi; gerçek durum hâlâ ${durumTr(yeni)}.`,
        };
      }
      const oncekiTr = durumTr(onceki);
      const mesaj = girdi.ayar === 'karanlik_tema'
        ? (yeni === 'koyu' ? `Karanlık temaya geçtim, önceki: ${oncekiTr}.` : `Aydınlık temaya geçtim, önceki: ${oncekiTr}.`)
        : `${adBelirtme[girdi.ayar] ?? etiket} ${yeni === 'acik' ? 'açtım' : 'kapattım'}, önceki: ${oncekiTr}.`;
      return { ok: true, dogrulandi: true, ayar: girdi.ayar, onceki, yeni, mesaj };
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
    aciklama: 'Medya: oynat (isteğe bağlı sorgu ile şarkı/liste çal), git (Spotify bölümü/listesi aç), duraklat, sonraki, onceki, durdur.',
    risk: 'yok',
    sema: z.object({
      islem: z.preprocess((v) => MEDYA_ESANLAM[String(v).trim().toLowerCase()] ?? (typeof v === 'string' ? v.trim() : v), z.enum(MEDYA_ISLEMLERI)),
      pencere: z.string().trim().min(1).max(64).optional(),
      ad: z.string().trim().min(1).max(64).optional(),
      sorgu: z.string().trim().min(1).max(100).optional(),
      yer: z.enum(['spotify', 'youtube']).optional(),
      sira: z.number().int().min(-1).max(10_000).refine((n) => n !== 0, 'Sıra 1’den başlar.').optional(),
      karisik: z.boolean().optional(),
      konusma: z.string().trim().max(300).optional(),
    }),
    yurut: async (girdi, baglam) => {
      const soz = girdi.konusma ?? baglam.konusma;
      const sira = girdi.sira ?? sozdekiSira(soz);
      const videoSozu = girdi.yer === 'youtube' && girdi.sorgu
        ? { muzik: true, ...youtubeIstegi(soz), sorgu: girdi.sorgu } : girdi.yer === 'spotify' ? undefined : youtubeCalmaSozu(soz, girdi.sorgu);
      if (girdi.islem === 'oynat' && videoSozu) {
        return { islem: girdi.islem, ...await youtubeCal(baglam, { ...videoSozu, ...(girdi.sira ? { sira: girdi.sira } : {}) }) };
      }
      const video = baglam.sonVideo;
      if (girdi.islem === 'sonraki' && girdi.yer !== 'spotify' && video.sorgu && video.an > baglam.sonMedya.an && Date.now() - video.an < MEDYA_BAGLAM_MS) {
        return { islem: girdi.islem, ...await youtubeCal(baglam, { sorgu: video.sorgu, muzik: video.muzik === true, baskasi: true }) };
      }
      // "Beğenilenlerin birincisini aç" yalın "çal" değildir: yalın çal en son kalan şarkıyı sürdürür.
      if (girdi.islem === 'oynat' && !girdi.sorgu) {
        const bolum = sozdekiSpotifyBolumu(soz) ?? (sira !== undefined && Date.now() - baglam.sonListe.an < MEDYA_BAGLAM_MS ? baglam.sonListe.ad : undefined);
        if (bolum) girdi = { ...girdi, sorgu: bolum };
      }
      if (girdi.islem === 'git') {
        const hedefSorgu = girdi.sorgu ?? girdi.ad ?? sozdekiSpotifyBolumu(girdi.konusma ?? baglam.konusma);
        if (!hedefSorgu) {
          throw new BilgisayarKatalogHatasi(400, 'Gidilecek liste, bölüm veya sanatçı adı gerekli: adını sorgu alanına yazıp yeniden dene.', 'gecersiz_parametre');
        }
        const sonuc = await spotifySarkiCal(hedefSorgu, {
          medya: katalogMedyasi(baglam),
          platform: baglam.platform,
          spotifyCalistir: baglam.spotifyCalistir,
          mod: 'git',
          konusma: girdi.konusma ?? baglam.konusma,
          oncekiParca: baglam.sonMedya.parca,
          sonSorgu: baglam.sonMedya.sorgu,
          bekle: (ms) => bekle(ms, undefined, { signal: uiIptali.getStore() }),
        });
        Object.assign(baglam.sonListe, { ad: hedefSorgu, an: Date.now() });
        return { islem: girdi.islem, ...sonuc };
      }
      if (girdi.islem === 'oynat' && girdi.sorgu) {
        const sonuc = await spotifySarkiCal(girdi.sorgu, {
          medya: katalogMedyasi(baglam),
          platform: baglam.platform,
          spotifyCalistir: baglam.spotifyCalistir,
          konusma: soz,
          ...(sira !== undefined ? { sira } : {}),
          ...(girdi.karisik !== undefined ? { karisik: girdi.karisik } : {}),
          oncekiParca: baglam.sonMedya.parca,
          sonSorgu: baglam.sonMedya.sorgu,
          bekle: (ms) => bekle(ms, undefined, { signal: uiIptali.getStore() }),
        });
        if (sonuc.ok && sonuc.caliyor && sonuc.parca) {
          baglam.sonMedya.parca = sonuc.parca;
          baglam.sonMedya.sorgu = girdi.sorgu;
          if (sonuc.hedef) Object.assign(baglam.sonListe, { ad: girdi.sorgu, an: Date.now() });
          baglam.sonMedya.an = Date.now();
        }
        return { islem: girdi.islem, ...sonuc };
      }
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      if (girdi.islem === 'oynat' || girdi.islem === 'duraklat' || girdi.islem === 'durdur') {
        const { acilan } = baglam;
        const taze = Date.now() - acilan.an < 60_000 && muzikUygulamasi(acilan.ad) ? acilan.ad : undefined;
        const sonuc = await medyaUygula(katalogMedyasi(baglam), girdi.islem === 'oynat' ? 'oynat' : 'duraklat', {
          uygulama: girdi.pencere ?? girdi.ad, acilan: taze,
          ac: async (ad) => { await baglam.altEylem({ eylem: 'uygulama_ac', ad }); },
          bekle: (ms) => bekle(ms, undefined, { signal: uiIptali.getStore() }),
        });
        if ('bilinmiyor' in sonuc) throw new BilgisayarKatalogHatasi(409, sonuc.bilinmiyor, 'medya_belirsiz');
        if (sonuc.ok && sonuc.caliyor && sonuc.parca) {
          baglam.sonMedya.parca = sonuc.parca;
          baglam.sonMedya.an = Date.now();
        }
        return { islem: girdi.islem, ...sonuc };
      }
      const sonuc = await baglam.psCalistir({ eylem: 'medya', islem: girdi.islem }, KATALOG_ZAMAN_ASIMI_MS);
      if (sonuc.ok !== true) throw new BilgisayarKatalogHatasi(500, String(sonuc.hata ?? 'Medya komutu çalışmadı.'), 'medya_hatasi');
      const tr: Record<string, string> = {
        sonraki: 'Sonraki parçaya geçtim.',
        onceki: 'Önceki parçaya döndüm.',
      };
      return { ok: true, islem: girdi.islem, mesaj: tr[girdi.islem] ?? 'Tamam.' };
    },
  },
  {
    ad: 'pencere',
    aciklama: 'Pencere: odakla, kucult, buyut, kapat, tam_ekran, yan_yana_sol/sag, ekrani_bol, tumunu_kucult, geri_al.',
    risk: 'yok',
    sema: z.object({
      islem: z.enum(PENCERE_ISLEMLERI),
      pencere: z.string().trim().min(1).max(120).optional(),
    }),
    yurut: async (girdi, baglam) => {
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      return pencereUygula(girdi.islem, girdi.pencere, baglam);
    },
  },
  {
    ad: 'pencere_diz',
    aciklama: 'Pencereleri ekrana diz; hedef verilirse önce adet kadar yeni pencere aç; geri_al.',
    risk: 'yok',
    sema: z.object({
      islem: z.enum(['diz', 'geri_al']).default('diz'),
      hedef: z.string().trim().min(1).max(400).optional(),
      adet: z.number().int().min(1).max(AZAMI_PENCERE, `En çok ${AZAMI_PENCERE} pencere açıp dizebilirim.`).optional(),
      pencere: z.string().trim().min(1).max(300).optional(),
    }),
    yurut: async (girdi, baglam) => {
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      const hafiza: DizmeHafizasi = { eski: baglam.dizim.eski, sonAcilanlar: baglam.dizim.sonlar.filter((s) => Date.now() - s.an < 5 * 60_000).map((s) => s.ad) };
      try {
        return { islem: girdi.islem, ...await pencereDiz(katalogPencereleri(baglam), { islem: girdi.islem, ac: girdi.hedef, adet: girdi.adet, pencere: girdi.pencere }, hafiza, urlDogrula) };
      } finally {
        baglam.dizim.eski = hafiza.eski;
      }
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
      if (sonuc.kod === 'pencere_okunamadi') throw new BilgisayarKatalogHatasi(409, 'Pencerenin görüntüsü alınamadı; ekranın kalanını da kaydetmedim. Pencereyi öne getirip yeniden söyle.', 'pencere_okunamadi');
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
    ad: 'internet_onar',
    aciklama: 'İnternet kesintisini ölçer, güvenli onarımı yapar (DNS temizle, aynı Wi-Fi ağına yeniden bağlan), sonucu yeniden ölçer.',
    risk: 'yok',
    sema: z.object({}),
    yurut: async (_girdi, baglam) => {
      if (baglam.platform !== 'win32') throw new BilgisayarKatalogHatasi(501, 'Yalnız Windows desteklenir.', 'platform_desteklenmiyor');
      return { ...(await baglam.agOnar()) };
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
        mesaj: `${sureMetni} için zamanlayıcı kurdum${kayit.etiket !== 'Zamanlayıcı' ? ` (${kayit.etiket})` : ''}.`,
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
      siralama: z.enum(['en_yeni', 'en_eski', 'ad']).optional(),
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
        simdi: baglam.simdi?.(),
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
      siralama: z.enum(['en_yeni', 'en_eski', 'ad']).optional(),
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
        simdi: baglam.simdi?.(),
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
    sema: z.object({ pencere: z.string().trim().min(1).max(160), hedef: z.string().trim().min(1).max(160).optional() }),
    yurut: async (girdi, baglam) => {
      const sonuc = (await baglam.ui.calistir({ eylem: 'incele', pencere: girdi.pencere, ...(girdi.hedef ? { hedef: girdi.hedef } : {}) }, { ekKritikKontrol: baglam.ekKritikKontrol })) as unknown as Record<string, unknown>;
      if (sonuc.ok === true && Array.isArray(sonuc.ogeler) && sonuc.ogeler.length <= 3) {
        return {
          ...sonuc,
          not: 'Pencerede az öğe göründü; yine de tikla(pencere, hedef) deneyebilirsin, adıyla bulunmazsa sunucu kendisi ekrandan devam eder.',
        };
      }
      return sonuc;
    },
  },
  {
    ad: 'tikla',
    aciklama: 'Penceredeki UI öğesine tıkla (bulamazsa sıradaki yolu dener).',
    risk: 'yok',
    sema: z.object({ pencere: z.string().trim().min(1).max(160), hedef: z.string().trim().min(1).max(160) }),
    yurut: async (girdi, baglam) => {
      const kritikKontrol = (m: string) => katalogKritikMi(m, baglam.ekKritikKontrol);
      // Ekran görevinin içinden çağrılıyorsak (novaEli) doğrudan UIA çalıştır; özyineleme yapma.
      if (ekranIci.getStore()) {
        return (await baglam.ui.calistir({ eylem: 'tikla', pencere: girdi.pencere, hedef: girdi.hedef }, { ekKritikKontrol: kritikKontrol })) as unknown as Record<string, unknown>;
      }

      const anahtar = `${normMetin(girdi.pencere)}::${normMetin(girdi.hedef)}`;
      const devamEden = baglam.aktifTiklamalar.get(anahtar);
      if (devamEden) return devamEden;

      const calis = (async (): Promise<Record<string, unknown>> => {
        const denenenler: DenenenYol[] = [];
        const gorevMetni = `${girdi.pencere} penceresinde "${girdi.hedef}" öğesine tıkla`;

        // Aynı iş ekranda zaten sürüyorsa yeniden tıklama; doğrudan güncel durumu döndür.
        const mevcutEkran = baglam.ekranGorevi?.durum();
        if (
          mevcutEkran &&
          (mevcutEkran.durum === 'calisiyor' || mevcutEkran.durum === 'onay_bekliyor') &&
          gorevAyniMi(mevcutEkran.gorev, gorevMetni)
        ) {
          return await ekranGoreviBaslatVeyaDurum(baglam.ekranGorevi!, gorevMetni, { gecis: 'ekranda_yap' });
        }

        // 1) Önce adla arkadan basma (UIA)
        let ilkKod: string | undefined;
        let ilkHataMesaji = '';
        try {
          const uiSonuc = (await baglam.ui.calistir(
            { eylem: 'tikla', pencere: girdi.pencere, hedef: girdi.hedef },
            { ekKritikKontrol: kritikKontrol },
          )) as unknown as Record<string, unknown>;
          if (uiSonuc.ok === true) {
            denenenler.push({ yol: 'uia', sonuc: 'tamam' });
            return {
              ...uiSonuc,
              yol: 'uia',
              denenenler,
              mesaj: `${String(uiSonuc.pencere || girdi.pencere)} içinde “${String(uiSonuc.hedef || girdi.hedef)}” öğesine tıkladım.`,
            };
          }
          // Onay kapısı veya birden çok aday: asla atlanmaz, sıradaki yola geçilmez.
          return uiSonuc;
        } catch (err) {
          ilkKod = err instanceof BilgisayarUiHatasi ? err.kod : undefined;
          ilkHataMesaji = err instanceof Error ? err.message : 'Tıklanamadı.';
          // Yalnız kesinlikle tıklanmadığı bilinen hatalarda sıradaki yola geç.
          // Zaman aşımı veya güvenlik reddi gibi durumlarda asla tekrarlama!
          if (!ilkKod || !YENIDEN_DENENEBILIR_UI_KODLARI.has(ilkKod)) {
            throw err;
          }
          denenenler.push({ yol: 'uia', sonuc: ilkKod });
        }

        // Güvenlik yeniden kontrolü: kritik, ödeme/banka, parola veya terminal hedefi asla onaysız eskalasyona geçmez.
        if (
          kritikKontrol(girdi.hedef) ||
          tarayiciOdemeBankaMi(girdi.pencere) ||
          sifrePenceresiMi(girdi.pencere) ||
          metinHassasVeriIcerirMi(girdi.hedef)
        ) {
          throw new BilgisayarUiHatasi(403, 'Bu hedef otomatik eskalasyonla çalıştırılmaz.', 'kritik_hedef');
        }

        // 2) Bilinen güvenli doğrudan uygulama yolu (Spotify koleksiyonu, Ayarlar sayfası, Dosya Gezgini klasörü)
        const dogrudan = await dogrudanUygulamaYoluDene(girdi.pencere, girdi.hedef, baglam);
        if (dogrudan) {
          if (dogrudan.ok === true) {
            denenenler.push({ yol: 'dogrudan_adres', sonuc: 'tamam' });
            return { ...dogrudan, yol: 'dogrudan_adres', denenenler };
          }
          denenenler.push({ yol: 'dogrudan_adres', sonuc: String(dogrudan.mesaj || 'dogrulanamadi') });
          if (dogrudan.uygulamaAcik === false) {
            return { ...dogrudan, denenenler };
          }
        }

        // 3) Uygulama kapalıysa (pencere_bulunamadi): aç (terminal onayı korunur) ve adla bir kez daha dene.
        if (ilkKod === 'pencere_bulunamadi') {
          let acildi = false;
          try {
            const acSonuc = await baglam.altEylem({ eylem: 'uygulama_ac', ad: girdi.pencere });
            if (acSonuc.onayGerekli === true) return acSonuc;
            acildi = acSonuc.ok === true;
            denenenler.push({ yol: 'uygulama_ac', sonuc: acildi ? 'acildi' : 'acilamadi' });
          } catch (err) {
            if (err instanceof BilgisayarKatalogHatasi && err.kod === 'secim_gerekli') throw err;
            const neden = err instanceof Error ? err.message : 'Uygulama açılamadı.';
            denenenler.push({ yol: 'uygulama_ac', sonuc: neden });
            throw new BilgisayarUiHatasi(
              404,
              `${girdi.pencere} açık değil ve başlatılamadı (${neden}). Denenenler: adla tıklama, uygulama açma.`,
              'pencere_bulunamadi',
            );
          }
          if (acildi) {
            const bekleMs = baglam.acilisBekleMs ?? 900;
            if (bekleMs > 0) await bekle(bekleMs, undefined, { signal: uiIptali.getStore() });
            try {
              const tekrar = (await baglam.ui.calistir(
                { eylem: 'tikla', pencere: girdi.pencere, hedef: girdi.hedef },
                { ekKritikKontrol: kritikKontrol },
              )) as unknown as Record<string, unknown>;
              if (tekrar.ok === true) {
                denenenler.push({ yol: 'uia_tekrar', sonuc: 'tamam' });
                return {
                  ...tekrar,
                  yol: 'uia_tekrar',
                  denenenler,
                  mesaj: `${String(tekrar.pencere || girdi.pencere)} açıldı ve “${String(tekrar.hedef || girdi.hedef)}” öğesine tıkladım.`,
                };
              }
              return tekrar;
            } catch (err) {
              const tekrarKod = err instanceof BilgisayarUiHatasi ? err.kod : undefined;
              if (!tekrarKod || !YENIDEN_DENENEBILIR_UI_KODLARI.has(tekrarKod)) throw err;
              denenenler.push({ yol: 'uia_tekrar', sonuc: tekrarKod });
            }
          }
        }

        // 4) Adla bulunamadıysa sunucu kendisi ekrandan yapmaya geçer (modelin aklına bırakılmaz).
        if (terminalMi(girdi.pencere)) {
          throw new BilgisayarUiHatasi(403, 'Terminal penceresinde otomatik ekran geçişi yapılmaz.', 'terminal_engel');
        }
        const servis = baglam.ekranGorevi;
        if (servis) {
          try {
            return await ekranGoreviBaslatVeyaDurum(servis, gorevMetni, {
              gecis: 'ekranda_yap',
              denenenler: [...denenenler, { yol: 'ekranda_yap', sonuc: 'basladi' }],
            });
          } catch (err) {
            const neden = err instanceof Error ? err.message : 'Ekrandan deneme başlatılamadı.';
            denenenler.push({ yol: 'ekranda_yap', sonuc: neden });
            const ozetYollar = denenenler.map((d) => `${d.yol}: ${d.sonuc}`).join('; ');
            throw new BilgisayarKatalogHatasi(
              err instanceof BilgisayarUiHatasi ? err.durumKodu : 409,
              `${girdi.pencere} içinde “${girdi.hedef}” yapılamadı (${neden}). Denenenler: ${ozetYollar}.`,
              err instanceof BilgisayarUiHatasi ? err.kod : 'ekran_gecis_hatasi',
            );
          }
        }

        denenenler.push({ yol: 'ekranda_yap', sonuc: 'kapali' });
        throw new BilgisayarUiHatasi(
          404,
          `${ilkHataMesaji} (Denenenler: ${denenenler.map((d) => `${d.yol}: ${d.sonuc}`).join('; ')}).`,
          ilkKod,
        );
      })().finally(() => {
        if (baglam.aktifTiklamalar.get(anahtar) === calis) baglam.aktifTiklamalar.delete(anahtar);
      });

      baglam.aktifTiklamalar.set(anahtar, calis);
      return calis;
    },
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
      gorevId: z.string().trim().min(1).max(40).optional(),
    }).refine((v) => v.islem !== 'basla' || Boolean(v.gorev), 'Yapılacak iş gerekli.'),
    yurut: async (girdi, baglam) => {
      const servis = baglam.ekranGorevi;
      if (girdi.islem === 'basla') {
        const gorev = girdi.gorev!;
        // 1) Süren iş varken gelen söz ona gider: aynısıysa durumu döner, farklıysa beyin işe katar.
        if (servis) {
          const mevcut = servis.durum();
          if (mevcut && (mevcut.durum === 'calisiyor' || mevcut.durum === 'onay_bekliyor')) {
            return await ekranGoreviBaslatVeyaDurum(servis, gorev);
          }
        }
        // Spotify'da bir listenin şarkısını çalmak için fareye gerek yok; doğrudan yol daha hızlı ve kesindir.
        const muzikBolumu = /\bspotify/i.test(gorev) && /\b(?:cal|oynat|baslat|dinle)/.test(normMetin(gorev)) ? sozdekiSpotifyBolumu(gorev) : undefined;
        if (muzikBolumu) {
          const calinan = await baglam.altEylem({ eylem: 'medya', islem: 'oynat', sorgu: muzikBolumu, sira: sozdekiSira(gorev) ?? 1 });
          if (calinan.ok === true && calinan.caliyor === true) return { ...calinan, durum: 'bitti', yol: 'dogrudan' };
        }
        // 2) Tek adımlı, zararsız bir tıklama/gezinme sözüyse önce adla arkadan basmayı veya doğrudan yolu dene.
        const kritikKontrol = (m: string) => katalogKritikMi(m, baglam.ekKritikKontrol);
        const tek = !kritikKontrol(gorev) && !metinHassasVeriIcerirMi(gorev)
          ? tekTiklamaGoreviCoz(gorev, baglam)
          : undefined;
        const denenenler: DenenenYol[] = [];
        if (tek && !tarayiciOdemeBankaMi(tek.pencere) && !sifrePenceresiMi(tek.pencere) && !terminalMi(tek.pencere)) {
          try {
            const uiSonuc = (await baglam.ui.calistir(
              { eylem: 'tikla', pencere: tek.pencere, hedef: tek.hedef },
              { ekKritikKontrol: kritikKontrol },
            )) as unknown as Record<string, unknown>;
            if (uiSonuc.ok === true) {
              denenenler.push({ yol: 'uia', sonuc: 'tamam' });
              return {
                ...uiSonuc,
                durum: 'bitti',
                yol: 'uia',
                denenenler,
                mesaj: `${String(uiSonuc.pencere || tek.pencere)} içinde “${String(uiSonuc.hedef || tek.hedef)}” öğesine tıkladım.`,
              };
            }
            if (uiSonuc.onayGerekli === true) return uiSonuc;
          } catch (err) {
            const kod = err instanceof BilgisayarUiHatasi ? err.kod : undefined;
            if (!kod || !YENIDEN_DENENEBILIR_UI_KODLARI.has(kod)) throw err;
            denenenler.push({ yol: 'uia', sonuc: kod });
          }

          const dogrudan = await dogrudanUygulamaYoluDene(tek.pencere, tek.hedef, baglam);
          if (dogrudan?.ok === true) {
            denenenler.push({ yol: 'dogrudan_adres', sonuc: 'tamam' });
            return { ...dogrudan, durum: 'bitti', yol: 'dogrudan_adres', denenenler };
          }
          if (dogrudan) {
            denenenler.push({ yol: 'dogrudan_adres', sonuc: String(dogrudan.mesaj || 'dogrulanamadi') });
          }
        }

        if (!servis) throw new BilgisayarKatalogHatasi(501, 'Ekranda iş yapma kapalı.', 'ekran_gorevi_yok');
        return await ekranGoreviBaslatVeyaDurum(
          servis,
          gorev,
          denenenler.length ? { denenenler: [...denenenler, { yol: 'ekranda_yap', sonuc: 'basladi' }] } : {},
          [baglam.sohbet, baglam.konusma && `Şimdi söylediği: ${baglam.konusma}`].filter(Boolean).join('\n') || undefined,
        );
      }
      if (!servis) throw new BilgisayarKatalogHatasi(501, 'Ekranda iş yapma kapalı.', 'ekran_gorevi_yok');
      const kayit = girdi.islem === 'dur' ? await servis.dur(girdi.gorevId) : servis.durum();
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
/** Neyin üzerinde çalışılacağını söyleyen alanlar; sessizce düşerse eylem yanlış şeye uygulanır. */
const ADLANDIRAN = ['ad', 'hedef', 'pencere'];

/** Model hedefi yanlış alana yazdıysa tek uyan alana taşınır; uyan yoksa ya da birden çoksa söylenir, yok sayılmaz. */
function alanlariYerlestir(eylem: string, sema: z.ZodType, ham: Record<string, unknown>): Record<string, unknown> {
  const alanlar = Object.keys((sema as unknown as { shape?: Record<string, unknown> }).shape ?? {});
  if (!alanlar.length) return ham;
  const sonuc = { ...ham };
  for (const alan of ADLANDIRAN) {
    const deger = sonuc[alan];
    if (alanlar.includes(alan) || typeof deger !== 'string' || !deger.trim()) continue;
    const bos = ADLANDIRAN.filter((a) => alanlar.includes(a) && !sonuc[a]);
    if (bos.length === 1) sonuc[bos[0]!] = deger;
    else if (!ADLANDIRAN.some((a) => a !== alan && sonuc[a] === deger)) {
      throw new BilgisayarKatalogHatasi(400, `${eylem} eyleminde "${alan}" alanı yok; hiçbir şey yapılmadı. Alanlar: ${alanlar.join(', ')}.`, 'gecersiz_parametre');
    }
    delete sonuc[alan];
  }
  return sonuc;
}

/** Onay kapıları işin gerçekten uygulanacak hâline bakar; düzeltilemeyen istek zaten hiç çalışmaz. */
export function istegiDuzelt(istek: Record<string, unknown>): Record<string, unknown> {
  const tanim = BILGISAYAR_KATALOG_HARITA.get(String(istek.eylem ?? ''));
  if (!tanim) return istek;
  try { return alanlariYerlestir(tanim.ad, tanim.sema, istek); } catch { return istek; }
}

export function bilgisayarAracTanimiOlustur(): FunctionDeclaration {
  const description = [
    'Bu bilgisayardaki elin ve gözün; işi kart göstermeden kendisi yapar.',
    'Site ya da arama açmak: ac, hedef tam adres (https://example.com, https://www.google.com/search?q=...).',
    'ac ayrıca dosya, klasör ve proje açar.',
    'Uygulama: uygulama_ac / uygulama_kapat (ad). zorla yalnız operatör açıkça "zorla kapat" derse.',
    'Tek eylemle bitmeyen, düşünme ya da deneme isteyen, nasıl yapılacağından emin olmadığın her iş: ekranda_yap (gorev: isteğin tamamı, onun sözleriyle). Orada ekranı gören, komut ve internet kullanan, takılınca başka yol bulan beynin çalışır; işi parçalara bölme, araya başka eylemle girme.',
    'Tek düğme: tikla (pencere, hedef). Görmek: pencereler, incele, ekran (konu).',
    'Müzik ve video: medya. oynat + sorgu (şarkı, sanatçı, liste), yer (spotify, youtube), sira (listenin kaçıncısı; ilk 1), karisik. Seçimi sen yap, arama sayfası bırakma. sorgusuz oynat yalnız duranı sürdürür. duraklat, sonraki, onceki; git: Spotify listesini göster.',
    'Ses, parlaklık, ayar_degistir (karanlik_tema, gece_isigi, rahatsiz_etme, wifi, bluetooth, ucak_modu), ayar_ac.',
    'Dosya: dosya_bul, dosya_bul_ac (sorgu, tur). Yolu tahmin etme, ara.',
    'Pencere yerleşimi: pencere, pencere_diz. Durum: sistem_bilgi (konu). İnternet yavaş ya da yoksa: internet_onar. Süre: zamanlayici. pano, kisayol, yaz, tus, guc, ekran_goruntusu.',
    'Tam ekran için tam_ekran, çıkmak için pencere adıyla geri_al kullan.',
  ].join(' ');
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
        sorgu: metin('Dosya/şarkı sorgusu.'),
        yer: { type: Type.STRING, enum: ['spotify', 'youtube'] },
        sira: { type: Type.INTEGER, description: 'Listedeki sıra; son: -1.' },
        karisik: { type: Type.BOOLEAN },
        tur: { type: Type.STRING, enum: [...DOSYA_TURLERI] },
        konu: metin('Bilgi konusu/ekran sorusu.'),
        adet: { type: Type.INTEGER },
        dakika: { type: Type.INTEGER, description: 'Dk.' },
        saniye: { type: Type.INTEGER, description: 'Sn.' },
        zorla: { type: Type.BOOLEAN, description: 'Zorla kapat.' },
        gorev: metin('Ekran işi, operatörün sözleriyle.'),
      },
      required: ['eylem'],
    },
  };
}

/** Beyne verilen tanım: her eylemin alanları ve seçenekleri şemadan yazılır, model tahmin edip boşa adım harcamaz. */
export function beyinBilgisayarTanimi(disinda: ReadonlySet<string> = new Set()): FunctionDeclaration {
  const genel = bilgisayarAracTanimiOlustur();
  const ozellikler = { ...genel.parameters!.properties };
  type Sema = { type?: string; enum?: unknown[]; properties?: Record<string, Sema>; required?: string[]; anyOf?: Sema[]; items?: Sema };
  const satirlar = BILGISAYAR_KATALOG.filter((t) => !disinda.has(t.ad)).map((t) => {
    const sema = z.toJSONSchema(t.sema, { unrepresentable: 'any', io: 'input' }) as Sema;
    const alanlar = Object.entries(sema.properties ?? {}).map(([ad, s]) => {
      const secim = s.enum ?? s.anyOf?.find((x) => x.enum)?.enum ?? s.items?.enum;
      return `${ad}${sema.required?.includes(ad) ? '' : '?'}${secim && secim.length <= 16 ? `=${secim.join('|')}` : ''}`;
    });
    return `- ${t.ad}(${alanlar.join(', ')}): ${t.aciklama}`;
  });
  // Kapalı eylem seçenekler arasında durursa model onu seçip boşa adım harcar.
  ozellikler.eylem = { ...ozellikler.eylem, enum: BILGISAYAR_KATALOG_ADLARI.filter((ad) => !disinda.has(ad)) };
  return { ...genel, parameters: { ...genel.parameters, properties: ozellikler }, description: `Bilgisayarın hazır eylemleri; en hızlı ve kesin yol. Alanlar (soru işaretlisi isteğe bağlı):\n${satirlar.join('\n')}\nTam ekrandan çıkmak için pencere, islem=geri_al.` };
}

export type PsBetikCalistir = (payload: Record<string, unknown>, zamanAsimiMs: number) => Promise<Record<string, unknown>>;

function varsayilanPsCalistir(betikYolu: string): PsBetikCalistir {
  return (payload, zamanAsimiMs) => new Promise((coz, red) => {
    const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
    const outDosya = path.join(tmpdir(), `orkestra-katalog-${process.pid}-${randomUUID()}.json`);
    const temizle = () => {
      try { rmSync(outDosya, { force: true }); } catch { /* geçici dosya */ }
    };
    const sinyal = uiIptali.getStore();
    execFile(
      'conhost.exe',
      ['--headless', 'powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', betikYolu, '-PayloadBase64', payloadB64, '-OutFile', outDosya],
      { env: cleanEnv(), signal: sinyal, windowsHide: true, timeout: zamanAsimiMs, maxBuffer: 2 * 1024 * 1024 },
      (hata, stdout) => {
        if (hata) {
          temizle();
          if (sinyal?.aborted || (hata as NodeJS.ErrnoException).code === 'ABORT_ERR') {
            red(new BilgisayarKatalogHatasi(499, 'İşlem operatör isteğiyle durduruldu.', 'durduruldu'));
            return;
          }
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
  youtubeAra?: typeof youtubeAra;
  platform?: NodeJS.Platform;
  betikYolu?: string;
  psCalistir?: PsBetikCalistir;
  ui?: BilgisayarUi;
  evKlasoru?: string;
  projeKokleri?: readonly string[];
  diskKokleri?: readonly string[];
  projelerOku?: () => readonly { ad: string; yol: string }[];
  uygulamaDosyasi?: string;
  /** Verilirse zamanlayıcılar burada tutulur; sunucu yeniden başlayınca kaldığı yerden sürer. */
  zamanlayiciDosyasi?: string;
  gunlukYaz?: (satir: string) => void;
  ekKritikKontrol?: (metin: string) => boolean;
  onZamanlayiciDoldu?: (kayit: ZamanlayiciKaydi) => void;
  ekranGorevi?: () => EkranGoreviServisi | undefined;
  agOnar?: () => ReturnType<typeof agOnar>;
  spotifyCalistir?: SpotifyCalistir;
  acilisBekleMs?: number;
  simdi?: () => Date;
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
  private readonly agOnar: () => ReturnType<typeof agOnar>;
  private readonly spotifyCalistir?: SpotifyCalistir;
  private readonly acilisBekleMs?: number;
  private readonly simdi?: () => Date;

  private readonly zamanlayiciDosyasi?: string;
  private readonly zamanlayicilar = new Map<string, { kayit: ZamanlayiciKaydi; timer: ReturnType<typeof setTimeout> }>();
  private readonly dolanZamanlayicilar: ZamanlayiciKaydi[] = [];
  private readonly acilan: KatalogCalistirBaglam['acilan'] = { an: 0 };
  private readonly sonMedya: KatalogCalistirBaglam['sonMedya'] = { an: 0 };
  private readonly sonListe: KatalogCalistirBaglam['sonListe'] = { an: 0 };
  private readonly sonVideo: KatalogCalistirBaglam['sonVideo'] = { liste: [], acilanlar: new Set(), an: 0 };
  private readonly youtubeAra: typeof youtubeAra;
  private readonly aktifTiklamalar = new Map<string, Promise<Record<string, unknown>>>();
  private readonly aktifIptaller = new Set<AbortController>();
  private readonly dizim: KatalogCalistirBaglam['dizim'] = { eski: [], sonlar: [] };

  constructor(secenek: BilgisayarKatalogSecenek = {}) {
    this.platform = secenek.platform ?? process.platform;
    this.youtubeAra = secenek.youtubeAra ?? youtubeAra;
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
    this.agOnar = secenek.agOnar ?? (() => agOnar());
    this.spotifyCalistir = secenek.spotifyCalistir;
    this.acilisBekleMs = secenek.acilisBekleMs;
    this.simdi = secenek.simdi;
    this.zamanlayiciDosyasi = secenek.zamanlayiciDosyasi;
    this.zamanlayicilariYukle();
  }

  private zamanlayicilariYukle(): void {
    if (!this.zamanlayiciDosyasi) return;
    try {
      const liste = JSON.parse(readFileSync(this.zamanlayiciDosyasi, 'utf8')) as ZamanlayiciKaydi[];
      for (const kayit of liste) {
        if (typeof kayit?.id !== 'string' || typeof kayit.etiket !== 'string' || !Number.isFinite(kayit.bitisMs)) continue;
        if (kayit.durum === 'doldu' || kayit.bitisMs <= Date.now()) this.dolanZamanlayicilar.push({ ...kayit, durum: 'doldu' });
        else this.zamanlayiciKur(kayit);
      }
    } catch { /* dosya yok ya da bozuk: boş başlanır */ }
  }

  /** Çalan ama henüz ekranda gösterilmemiş olanlar da yazılır. */
  private zamanlayicilariYaz(): void {
    if (!this.zamanlayiciDosyasi) return;
    try {
      mkdirSync(path.dirname(this.zamanlayiciDosyasi), { recursive: true });
      const gecici = `${this.zamanlayiciDosyasi}.${process.pid}.tmp`;
      writeFileSync(gecici, JSON.stringify([...this.dolanZamanlayicilar, ...[...this.zamanlayicilar.values()].map((z) => z.kayit)]), { encoding: 'utf8', mode: 0o600 });
      renameSync(gecici, this.zamanlayiciDosyasi);
    } catch { /* yazılamazsa zamanlayıcı bellekte yine çalar */ }
  }

  private gunlugeKaydet(eylem: string, ozet: string, sonuc: string): void {
    if (!this.gunlukYaz) return;
    const guvenliOzet = kaliciHassasTemizle(hassasVeriTemizle(ozet || '-') as string).slice(0, 80) || '-';
    const guvenliSonuc = kaliciHassasTemizle(hassasVeriTemizle(sonuc) as string).slice(0, 160);
    try {
      this.gunlukYaz(`${eylem} · ${guvenliOzet} · ${guvenliSonuc}`);
    } catch { /* günlük hatası eylemi bozmasın */ }
  }

  uygulamaEslemeOku(): Record<string, string> {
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
      etiket: kaliciHassasTemizle(hassasVeriTemizle(etiket) as string),
      sureSn,
      olusturma: new Date(simdi).toISOString(),
      bitisMs: simdi + sureSn * 1000,
      durum: 'aktif',
    };
    this.zamanlayiciKur(kayit);
    this.zamanlayicilariYaz();
    return { ...kayit };
  }

  private zamanlayiciKur(kayit: ZamanlayiciKaydi): void {
    const timer = setTimeout(() => {
      kayit.durum = 'doldu';
      this.zamanlayicilar.delete(kayit.id);
      this.dolanZamanlayicilar.push(kayit);
      if (this.dolanZamanlayicilar.length > 50) this.dolanZamanlayicilar.shift();
      this.zamanlayicilariYaz();
      this.gunlugeKaydet('zamanlayici', kayit.etiket, `doldu (${kayit.sureSn} sn)`);
      this.onZamanlayiciDoldu?.(kayit);
    }, Math.max(0, kayit.bitisMs - Date.now()));
    timer.unref();
    this.zamanlayicilar.set(kayit.id, { kayit, timer });
  }

  /** Süren ya da çalmış ama henüz gösterilmemiş zamanlayıcı sayısı. */
  bekleyenZamanlayici(): number {
    return this.zamanlayicilar.size + this.dolanZamanlayicilar.length;
  }

  zamanlayiciVade(): { gelenler: ZamanlayiciKaydi[]; bekleyenler: ZamanlayiciKaydi[] } {
    const gelenler = this.dolanZamanlayicilar.splice(0, this.dolanZamanlayicilar.length);
    if (gelenler.length) this.zamanlayicilariYaz();
    const bekleyenler = [...this.zamanlayicilar.values()].map((z) => ({ ...z.kayit }));
    return { gelenler, bekleyenler };
  }

  kapat(): void {
    for (const { timer } of this.zamanlayicilar.values()) clearTimeout(timer);
    this.zamanlayicilar.clear();
    for (const ac of this.aktifIptaller) ac.abort();
    this.aktifIptaller.clear();
  }

  /** Sunucuda süren tüm bilgisayar araçlarını (PowerShell/UIA/dosya arama) ve ekran görevini gerçekten durdurur. */
  /** O an gerçekten çalanlar: "Spotify: şarkı". Hiçbir şeye dokunmaz. */
  async calanMedya(): Promise<string[]> {
    const { oturumlar } = await katalogMedyasi({ psCalistir: this.psCalistir } as KatalogCalistirBaglam).oku();
    return oturumlar.filter((o) => o.durum === 'Playing').map((o) => `${o.kimlik}: ${o.parca}`);
  }

  async durdur(gorevId?: string): Promise<{ durdurulanArac: number; ekranDurdu: boolean }> {
    const durdurulanArac = this.aktifIptaller.size;
    for (const ac of [...this.aktifIptaller]) ac.abort();
    let ekranDurdu = false;
    const servis = this.ekranGorevi?.();
    const mevcut = servis?.durum();
    if (servis && mevcut && (!gorevId || gorevId === mevcut.gorevId) && (mevcut.durum === 'calisiyor' || mevcut.durum === 'onay_bekliyor')) {
      await servis.dur(mevcut.gorevId);
      ekranDurdu = true;
    }
    return { durdurulanArac, ekranDurdu };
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
    secenek?: { onayli?: boolean; izin?: string; ekKritikKontrol?: (metin: string) => boolean; konusma?: string; sohbet?: string; yeniPencere?: boolean },
  ): Promise<Record<string, unknown>> {
    const eylem = typeof hamIstek?.eylem === 'string' ? hamIstek.eylem.trim() : '';
    const tanim = BILGISAYAR_KATALOG_HARITA.get(eylem);
    if (!tanim) {
      throw new BilgisayarKatalogHatasi(400, `Katalogda olmayan bilgisayar eylemi: ${eylem || '(boş)'}`, 'bilinmeyen_eylem');
    }

    const { eylem: _e, onay: _o, kaynak: _k, ...ham } = hamIstek;
    const parametreler = alanlariYerlestir(eylem, tanim.sema, ham);
    const dogrulama = tanim.sema.safeParse(parametreler);
    if (!dogrulama.success) {
      const ilk = dogrulama.error.issues[0];
      const ilkHata = ilk ? [ilk.path.join('.'), ilk.message].filter(Boolean).join(': ') : 'Geçersiz eylem parametreleri.';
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
      acilan: this.acilan,
      sonMedya: this.sonMedya,
      sonListe: this.sonListe,
      sonVideo: this.sonVideo,
      youtubeAra: this.youtubeAra,
      aktifTiklamalar: this.aktifTiklamalar,
      dizim: this.dizim,
      yeniPencere: secenek?.yeniPencere,
      altEylem: (istek, yeniPencere) => this.calistir(istek, { yeniPencere }),
      onayli: secenek?.onayli === true,
      izin: secenek?.izin,
      konusma: secenek?.konusma,
      sohbet: secenek?.sohbet,
      acilisBekleMs: this.acilisBekleMs,
      platform: this.platform,
      ekKritikKontrol: secenek?.ekKritikKontrol ?? this.ekKritikKontrol,
      ekranGorevi: this.ekranGorevi?.(),
      agOnar: this.agOnar,
      spotifyCalistir: this.spotifyCalistir,
      simdi: this.simdi,
    };

    const durdurmaVeyaDurum = eylem === 'ekranda_yap' && (girdi.islem === 'dur' || girdi.islem === 'durum');
    const disSinyal = uiIptali.getStore();
    const yerelIptal = durdurmaVeyaDurum ? undefined : new AbortController();
    if (yerelIptal) this.aktifIptaller.add(yerelIptal);
    const etkinSinyal = yerelIptal
      ? (disSinyal ? AbortSignal.any([disSinyal, yerelIptal.signal]) : yerelIptal.signal)
      : disSinyal;

    try {
      const sonuc = etkinSinyal
        ? await uiIptali.run(etkinSinyal, () => tanim.yurut(girdi, baglam))
        : await tanim.yurut(girdi, baglam);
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
    } finally {
      if (yerelIptal) this.aktifIptaller.delete(yerelIptal);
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
    const temiz = kaliciHassasTemizle(gizliDesenleriTemizle(bulutMetniMaskele(hassasVeriTemizle(s))) as string).replace(/[\r\n]+/g, ' ').trim();
    return temiz ? temiz.slice(0, max) : undefined;
  };

  // Kişisel notun içeriği şifreli hafızada durur; düz günlükte yalnız ne yapıldığı kalır.
  let argumanHam = kayit.arguman;
  if (kayit.arac === 'hafiza' || kayit.arac.startsWith('hafiza_')) argumanHam = `eylem: ${/"eylem"\s*:\s*"([a-z_]{1,20})"/.exec(kayit.arguman ?? '')?.[1] ?? '-'}`;
  const arguman = temizle(argumanHam, 240);
  const satir = JSON.stringify({
    t: new Date().toISOString(),
    arac: kayit.arac.slice(0, 60),
    ...(arguman ? { arguman } : {}),
    durum: kayit.durum,
    ...(temizle(kayit.hata, 240) ? { hata: temizle(kayit.hata, 240) } : {}),
    ...(kayit.isId ? { isId: kayit.isId.slice(0, 80) } : {}),
  });
  appendFileSync(dosyaYolu, satir + '\n', { encoding: 'utf8' });
}

export type { BilgisayarUiIstek, BilgisayarUiSonuc };
