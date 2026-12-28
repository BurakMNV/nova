// Windows UI Automation (ek bağımlılık yok): açık pencereleri listeleme, öğe inceleme,
// tıklama, Unicode yazma ve izinli klavye kısayolları.
// Güvenlik: kritik kelimeler ve tarayıcı ödeme/banka sayfaları onay kartına düşer;
// parola, kart ve kimlik numarası alanlarına asla yazılmaz ve değerleri okunmaz.
import { AsyncLocalStorage } from 'node:async_hooks';
import { execFile } from 'node:child_process';
import { cleanEnv } from './runner/env.ts';
import { randomUUID } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ROOT } from './config.ts';
// @ts-expect-error Tarayıcı modülündeki saf maskeleme yardımcıları.
import { bulutMetniMaskele as bulutMetniMaskeleHam, hassasVeriTemizle as hassasTemizleHam } from '../../public/alice.js';
const bulutMetniMaskele = (m: string): string => bulutMetniMaskeleHam(m) as string;
const hassasTemizle = (m: string): string => hassasTemizleHam(m) as string;
import { sade } from './yonlendirici.ts';

export const UI_ZAMAN_ASIMI_MS = 8_000;
export const UI_SES_ZAMAN_ASIMI_MS = 4_000;
export const UI_AZAMI_PENCERE = 25;
export const UI_AZAMI_OGE = 120;
export const UI_AZAMI_METIN = 120;

export const IZINLI_KISAYOLLAR: ReadonlySet<string> = new Set([
  'enter',
  'tab',
  'shift+tab',
  'escape',
  'esc',
  'space',
  'backspace',
  'up',
  'down',
  'left',
  'right',
  'home',
  'end',
  'pageup',
  'pagedown',
  'f5',
  'f11',
  'ctrl+a',
  'ctrl+c',
  'ctrl+v',
  'ctrl++',
  'ctrl+-',
  'win+left',
  'win+right',
  'ctrl+x',
  'ctrl+z',
  'ctrl+y',
  'ctrl+s',
  'ctrl+f',
  'ctrl+p',
  'ctrl+n',
  'ctrl+t',
  'ctrl+w',
  'ctrl+l',
  'ctrl+tab',
  'ctrl+shift+tab',
  'ctrl+home',
  'ctrl+end',
  'alt+tab',
  'alt+left',
  'alt+right',
]);

const TARAYICI_SURECLERI: ReadonlySet<string> = new Set([
  'chrome',
  'msedge',
  'firefox',
  'brave',
  'opera',
  'vivaldi',
  'iexplore',
  'chromium',
  'arc',
  'waterfox',
]);

const TARAYICI_BASLIK_RE = /(?<![a-z0-9])(?:chrome|google\s+chrome|edge|microsoft\s+edge|firefox|mozilla|brave|opera|vivaldi|safari|tarayici|browser)(?![a-z0-9])/;

const TEHLIKELI_EYLEM_RE = /(?<![a-z0-9])(?:gonder\w*|sil\w*|kaldir\w*|ode(?:me\w*|yin|y\w*|\b)|satin\s+al\w*|onayla\w*|yayinla\w*|paylas\w*|transfer\w*|send\w*|delete\w*|pay(?:ment\w*|now)?\b|buy\w*|publish\w*|confirm\w*)/;

const BANKA_ODEME_RE = /(?<![a-z0-9])(?:banka\w*|bankacilik\w*|internet\s+sube\w*|garanti|is\s*bank\w*|akbank|yapi\s*kredi|ziraat|vakifbank|halkbank|qnb|finansbank|denizbank|enpara|papara|teb\b|ing\s+bank|kuveyt\s+turk|odeabank|odeme\w*|checkout|payment\w*|kredi\s+kart\w*|3d\s*secure|3ds\b|iyzico|stripe|paypal|paytr|havale|eft\b|fatura\s+ode\w*|banking|billing)/;

const HASSAS_ALAN_RE = /(?<![a-z0-9])(?:parola\w*|sifre\w*|password\w*|passwd\w*|passcode\w*|pin(?:\s*kod\w*)?\b|cvv2?|cvc2?|cid\b|kart\s*(?:no|numara\w*)|card\s*(?:no|number)|kredi\s+kart\w*|credit\s+card|son\s+kullanma|expir\w*|tc\s*kimlik\w*|tckn\b|kimlik\s*(?:no|numara\w*)|identity\s*(?:no|number)|ssn\b|iban\b|hesap\s*(?:no|numara\w*)|dogrulama\s+kod\w*|otp\b|2fa\b|guvenlik\s+kod\w*)/;

const IBAN_RE = /\bTR\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/i;

export class BilgisayarUiHatasi extends Error {
  constructor(
    readonly durumKodu: number,
    mesaj: string,
    readonly kod?: string,
  ) {
    super(mesaj);
    this.name = 'BilgisayarUiHatasi';
  }
}

export type BilgisayarUiIstek =
  | { eylem: 'ses'; seviye?: number }
  | { eylem: 'pencereler' }
  | { eylem: 'incele'; pencere: string }
  | { eylem: 'tikla'; pencere: string; hedef: string }
  | { eylem: 'yaz'; pencere: string; hedef?: string; metin: string }
  | { eylem: 'tus'; kisayol: string; pencere?: string };

export interface UiPencere {
  baslik: string;
  surec: string;
  pid: number;
  onPlanda: boolean;
}

export interface UiKutu {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface UiOge {
  tip: string;
  ad: string;
  id?: string;
  kutu?: UiKutu;
  parola?: true;
  metin?: string;
}

export interface BilgisayarUiOnaySonucu {
  tekrar?: object;
  izin?: string;
  ok: false;
  onayGerekli: true;
  neden: string;
  pencere: string;
  hedef?: string;
  ozet: string;
  mesaj: string;
}

export type BilgisayarUiSonuc =
  | { ok: true; seviye: number; sessiz: boolean; mesaj: string }
  | { ok: true; pencereler: UiPencere[] }
  | { ok: true; pencere: { baslik: string; surec: string; pid: number }; ogeler: UiOge[]; kesildi: boolean }
  | { ok: true; pencere: string; surec?: string; hedef: string; yontem: string }
  | { ok: true; pencere: string; surec?: string; hedef: string; yontem: string; uzunluk: number }
  | { ok: true; kisayol: string; pencere?: string; surec?: string }
  | { ok: false; kod: 'birden_cok_aday'; hata: string; pencere: string; adaylar: UiOge[] }
  | BilgisayarUiOnaySonucu;

export type UiBetikCalistir = (istek: BilgisayarUiIstek, kontrol?: { denetle?: boolean; kimlik?: string; onayli?: boolean }) => Promise<Record<string, unknown>>;

export interface BilgisayarUiSecenek {
  platform?: NodeJS.Platform;
  betikYolu?: string;
  zamanAsimiMs?: number;
  calistir?: UiBetikCalistir;
  gunlukYaz?: (satir: string) => void;
  ekKritikKontrol?: (metin: string) => boolean;
}

export function kisayolNormallestir(kisayol: string): string {
  return kisayol.trim().toLowerCase().replace(/\s+/g, '');
}

export function terminalMi(surec: string, baslik = ''): boolean {
  const ad = path.win32.basename(surec.trim()).toLowerCase().replace(/\.exe$/, '');
  return /^(powershell|pwsh|cmd|windowsterminal|windows terminal|terminal|wt|bash|wsl|conhost|openconsole|mintty|putty|wezterm-gui|alacritty|warp)$/.test(ad)
    || /^(run|calistir)$/.test(sade(baslik.trim()));
}

export function kisayolIzinliMi(kisayol: string): boolean {
  return IZINLI_KISAYOLLAR.has(kisayolNormallestir(kisayol));
}

export function tehlikeliEylemMetniMi(metin: string): boolean {
  if (!metin) return false;
  return TEHLIKELI_EYLEM_RE.test(sade(metin));
}

const SIFRE_PENCERESI_RE = /(?<![a-z0-9])(?:sifre|sfre|parola|passw|pasw|keepass|bitwarden|1password|lastpass)/;

/** Başlığı şifre dosyası ya da parola kasası gibi duran pencere: görüntüsü alınmaz, içine yazılmaz. */
export function sifrePenceresiMi(baslik: string): boolean {
  return SIFRE_PENCERESI_RE.test(sade(baslik));
}

export function tarayiciOdemeBankaMi(pencere: string, surec?: string): boolean {
  const temizBaslik = sade(pencere);
  if (!BANKA_ODEME_RE.test(temizBaslik)) return false;
  if (surec) {
    return TARAYICI_SURECLERI.has(surec.trim().toLowerCase()) || TARAYICI_BASLIK_RE.test(temizBaslik);
  }
  // Süreç adı henüz bilinmiyorsa (ön denetim), tarayıcı veya açık banka/ödeme penceresi adını engelle.
  return true;
}

export function hassasAlanAdiMi(metin: string): boolean {
  if (!metin) return false;
  return HASSAS_ALAN_RE.test(sade(metin));
}

function tcknGecerliMi(aday: string): boolean {
  if (!/^[1-9]\d{10}$/.test(aday)) return false;
  const d = aday.split('').map(Number);
  const tek = d[0]! + d[2]! + d[4]! + d[6]! + d[8]!;
  const cift = d[1]! + d[3]! + d[5]! + d[7]!;
  const onuncu = ((tek * 7 - cift) % 10 + 10) % 10;
  const onbirinci = (d.slice(0, 10).reduce((a, b) => a + b, 0)) % 10;
  return d[9] === onuncu && d[10] === onbirinci;
}

export function metinHassasVeriIcerirMi(metin: string): boolean {
  if (!metin) return false;
  if (hassasTemizle(metin) !== metin) return true;
  if (IBAN_RE.test(metin)) return true;
  for (const eslesme of metin.matchAll(/(?<!\d)[1-9]\d{10}(?!\d)/g)) {
    if (tcknGecerliMi(eslesme[0])) return true;
  }
  return false;
}

function kisalt(metin: unknown, enCok = UI_AZAMI_METIN): string {
  const temiz = typeof metin === 'string' ? metin.replace(/\r\n/g, '\n').trim() : '';
  return temiz.length > enCok ? temiz.slice(0, enCok) : temiz;
}

function kutuCoz(ham: unknown): UiKutu | undefined {
  if (!ham || typeof ham !== 'object') return undefined;
  const k = ham as Record<string, unknown>;
  if (
    typeof k.x === 'number' && typeof k.y === 'number' &&
    typeof k.w === 'number' && typeof k.h === 'number' &&
    Number.isFinite(k.x) && Number.isFinite(k.y) && k.w > 0 && k.h > 0
  ) {
    return { x: Math.round(k.x), y: Math.round(k.y), w: Math.round(k.w), h: Math.round(k.h) };
  }
  return undefined;
}

function ogeTemizle(ham: unknown): UiOge | undefined {
  if (!ham || typeof ham !== 'object') return undefined;
  const o = ham as Record<string, unknown>;
  const tip = kisalt(o.tip, 40) || 'Unknown';
  const ad = kisalt(bulutMetniMaskele(kisalt(o.ad)));
  const id = kisalt(o.id);
  const parola = o.parola === true;
  const kutu = kutuCoz(o.kutu);
  const hassas = parola || hassasAlanAdiMi(`${ad} ${id}`);
  const metin = !hassas && typeof o.metin === 'string' && o.metin.trim()
    ? kisalt(bulutMetniMaskele(o.metin))
    : undefined;
  return {
    tip,
    ad,
    ...(id ? { id } : {}),
    ...(kutu ? { kutu } : {}),
    ...(parola ? { parola: true as const } : {}),
    ...(metin ? { metin } : {}),
  };
}

/** Ekranda süren iş durunca o işin açtığı PowerShell de kapanır; arkada tıklamayı tamamlamaz. */
export const uiIptali = new AsyncLocalStorage<AbortSignal>();

function varsayilanBetikCalistir(betikYolu: string, zamanAsimiMs: number): UiBetikCalistir {
  return (istek, kontrol) => new Promise((coz, red) => {
    const payloadB64 = Buffer.from(JSON.stringify({ ...istek, ...kontrol }), 'utf8').toString('base64');
    const outDosya = path.join(tmpdir(), `orkestra-ui-${process.pid}-${randomUUID()}.json`);
    const sureMs = istek.eylem === 'ses' ? Math.min(zamanAsimiMs, UI_SES_ZAMAN_ASIMI_MS)
      // Harfler tek tek gider; uzun metne uzun süre.
      : istek.eylem === 'yaz' ? zamanAsimiMs + istek.metin.length * 20 : zamanAsimiMs;
    const temizle = () => {
      try { rmSync(outDosya, { force: true }); } catch { /* geçici dosya */ }
    };
    execFile(
      'conhost.exe',
      ['--headless', 'powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', betikYolu, '-PayloadBase64', payloadB64, '-OutFile', outDosya],
      { env: cleanEnv(), windowsHide: true, timeout: sureMs, maxBuffer: 2 * 1024 * 1024, signal: uiIptali.getStore() },
      (hata, stdout) => {
        if (hata) {
          temizle();
          const sureDoldu = Boolean((hata as NodeJS.ErrnoException & { killed?: boolean }).killed)
            || (hata as NodeJS.ErrnoException).code === 'ETIMEDOUT';
          const sureSn = Math.max(1, Math.round(sureMs / 1000));
          red(new BilgisayarUiHatasi(
            sureDoldu ? 504 : 500,
            sureDoldu ? `UI otomasyonu zaman aşımına uğradı (${sureSn} sn).` : 'UI otomasyonu çalıştırılamadı.',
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
          if (kontrol?.denetle && veri.ok !== false && veri.denetim !== true) throw new Error('denetim_yok');
          coz(veri);
        } catch {
          red(new BilgisayarUiHatasi(502, 'UI otomasyonundan geçersiz JSON yanıt geldi.', 'gecersiz_json'));
        }
      },
    );
  });
}

export class BilgisayarUi {
  private readonly platform: NodeJS.Platform;
  private readonly calistirici: UiBetikCalistir;
  private readonly gunlukYaz?: (satir: string) => void;
  private readonly ekKritikKontrol?: (metin: string) => boolean;

  constructor(secenek: BilgisayarUiSecenek = {}) {
    this.platform = secenek.platform ?? process.platform;
    const betikYolu = secenek.betikYolu ?? path.join(ROOT, 'scripts', 'ui-otomasyon.ps1');
    const zamanAsimiMs = secenek.zamanAsimiMs ?? UI_ZAMAN_ASIMI_MS;
    this.calistirici = secenek.calistir ?? varsayilanBetikCalistir(betikYolu, zamanAsimiMs);
    this.gunlukYaz = secenek.gunlukYaz;
    this.ekKritikKontrol = secenek.ekKritikKontrol;
  }

  private gunlugeKaydet(eylem: string, pencere: string, sonuc: string): void {
    if (!this.gunlukYaz) return;
    const guvenliPencere = kisalt(hassasTemizle(pencere || '-'), 80) || '-';
    const guvenliSonuc = kisalt(hassasTemizle(sonuc), 160);
    try {
      this.gunlukYaz(`${eylem} · ${guvenliPencere} · ${guvenliSonuc}`);
    } catch {
      /* günlük yazılamazsa eylemi bozma */
    }
  }

  private kritikMi(metin: string, ekKontrol?: (metin: string) => boolean): boolean {
    return tehlikeliEylemMetniMi(metin) || Boolean(this.ekKritikKontrol?.(metin)) || Boolean(ekKontrol?.(metin));
  }

  private onaySonucu(
    eylem: string,
    neden: string,
    pencere: string,
    mesaj: string,
    hedef?: string,
  ): BilgisayarUiOnaySonucu {
    const temizPencere = kisalt(hassasTemizle(pencere || '-'), 100);
    const temizHedef = hedef ? kisalt(hassasTemizle(hedef), 80) : undefined;
    const ozet = `Bilgisayar (${eylem}) · Pencere: ${temizPencere}${temizHedef ? ` · Hedef: ${temizHedef}` : ''} · ${mesaj}`;
    this.gunlugeKaydet(eylem, temizPencere, `onay_gerekli (${neden})`);
    return {
      ok: false,
      onayGerekli: true,
      neden,
      pencere: temizPencere,
      ...(temizHedef ? { hedef: temizHedef } : {}),
      ozet,
      mesaj,
    };
  }

  async calistir(
    istek: BilgisayarUiIstek,
    cagriSecenek?: { ekKritikKontrol?: (metin: string) => boolean; izin?: string },
  ): Promise<BilgisayarUiSonuc> {
    const istekPencere = 'pencere' in istek && typeof istek.pencere === 'string' ? istek.pencere.trim() : '';
    const ekKritik = cagriSecenek?.ekKritikKontrol;
    const sifreKontrol = (baslik: string, surec = '') => {
      if (sifrePenceresiMi(baslik) || sifrePenceresiMi(surec)) {
        throw new BilgisayarUiHatasi(403, 'Şifre penceresinde işlem yapılmaz.', 'parola_reddedildi');
      }
    };
    sifreKontrol(istekPencere);

    // 1. Parola / kart / kimlik numarası sert reddi (asla onay kartına çevrilmez, asla yazılmaz).
    if (istek.eylem === 'yaz') {
      if ((istek.hedef && hassasAlanAdiMi(istek.hedef)) || metinHassasVeriIcerirMi(istek.metin)) {
        this.gunlugeKaydet('yaz', istekPencere, 'reddedildi (parola/kart/kimlik)');
        throw new BilgisayarUiHatasi(403, 'Parola, kart veya kimlik numarası alanına yazılamaz.', 'parola_reddedildi');
      }
    }

    // 2. Kısayol izinli liste denetimi.
    if (istek.eylem === 'tus') {
      const norm = kisayolNormallestir(istek.kisayol);
      if (!kisayolIzinliMi(norm)) {
        this.gunlugeKaydet('tus', istekPencere || 'aktif', `reddedildi (izinsiz kısayol: ${norm})`);
        throw new BilgisayarUiHatasi(400, `Bu klavye kısayoluna izin verilmiyor: ${norm}`, 'kisayol_izinsiz');
      }
    }

    // 3. Ön denetim: tarayıcıda ödeme/banka sayfası ya da kritik eylem kelimeleri → onay kartı.
    if (istek.eylem !== 'pencereler' && istek.eylem !== 'ses' && istekPencere && tarayiciOdemeBankaMi(istekPencere)) {
      return this.onaySonucu(
        istek.eylem,
        'tarayici_odeme_banka',
        istekPencere,
        'Tarayıcıda ödeme veya banka sayfası algılandı; işlem yapılmadı, onay kartı oluşturuldu.',
        'hedef' in istek ? istek.hedef : undefined,
      );
    }

    if (istek.eylem === 'tikla' && this.kritikMi(istek.hedef, ekKritik)) {
      return this.onaySonucu(
        'tikla',
        'kritik_hedef',
        istekPencere,
        'Kritik işlem içeren öğeye otomatik tıklanmaz; onay kartı oluşturuldu.',
        istek.hedef,
      );
    }

    if (istek.eylem === 'yaz') {
      if ((istek.hedef && this.kritikMi(istek.hedef, ekKritik)) || this.kritikMi(istek.metin, ekKritik)) {
        return this.onaySonucu(
          'yaz',
          'kritik_metin',
          istekPencere,
          'Kritik işlem içeren hedef veya metin otomatik yazılmaz; onay kartı oluşturuldu.',
          istek.hedef,
        );
      }
    }

    if (this.platform !== 'win32') {
      this.gunlugeKaydet(istek.eylem, istekPencere, 'hata (platform)');
      throw new BilgisayarUiHatasi(501, 'Uygulama kontrolü şimdilik yalnız Windows\'ta çalışır.', 'platform_desteklenmiyor');
    }

    let ham: Record<string, unknown>;
    try {
      const temizIstek: BilgisayarUiIstek = istek.eylem === 'tus'
        ? { ...istek, kisayol: kisayolNormallestir(istek.kisayol) }
        : istek.eylem === 'ses' && typeof istek.seviye === 'number'
          ? { eylem: 'ses', seviye: Math.max(0, Math.min(100, Math.round(istek.seviye))) }
          : istek;
      const giris = temizIstek.eylem === 'tus' || temizIstek.eylem === 'yaz';
      ham = await this.calistirici(temizIstek, giris ? { denetle: true } : undefined);
      if (giris && (ham.denetim === true || terminalMi(String(ham.surec ?? ''), String(ham.pencere ?? '')))) {
        const baslik = String(ham.pencere ?? '');
        const surec = String(ham.surec ?? '');
        const kimlik = String(ham.kimlik ?? '');
        sifreKontrol(baslik, surec);
        if (!kimlik || !surec) throw new BilgisayarUiHatasi(403, 'Hedef pencere doğrulanamadı.');
        const terminal = terminalMi(surec, baslik) || ham.terminal === true;
        const izin = JSON.stringify([kimlik, surec, baslik, ham.pano]);
        if (terminal && izin !== cagriSecenek?.izin) {
          const yapistir = temizIstek.eylem === 'tus' && temizIstek.kisayol === 'ctrl+v';
          if (yapistir && (typeof ham.pano !== 'string' || !ham.pano || metinHassasVeriIcerirMi(ham.pano))) {
            throw new BilgisayarUiHatasi(403, 'Pano metni güvenle doğrulanamadı.');
          }
          const ayrinti = temizIstek.eylem === 'yaz' ? JSON.stringify(temizIstek.metin)
            : temizIstek.kisayol + (yapistir ? ' · ' + JSON.stringify(ham.pano) : '');
          return { ok: false, onayGerekli: true, neden: 'terminal', pencere: baslik, tekrar: {}, izin,
            ozet: `${surec} · ${JSON.stringify(baslik)}`, mesaj: `${temizIstek.eylem} · ${ayrinti}` };
        }
        if (cagriSecenek?.izin && !terminal) throw new BilgisayarUiHatasi(409, 'Hedef pencere değişti. Yeniden deneyin.');
        ham = await this.calistirici(temizIstek, { kimlik, onayli: terminal });
        if (ham.denetim) throw new BilgisayarUiHatasi(409, 'Pencere veya pano değişti. Yeniden deneyin.');
      }
    } catch (err) {
      const mesaj = err instanceof Error ? err.message : 'hata';
      this.gunlugeKaydet(istek.eylem, istekPencere, `hata (${mesaj})`);
      throw err;
    }

    // Canlı pencere / UIA öğesi üzerinden dönen güvenlik sonuçları.
    const donenPencere = typeof ham.pencere === 'string'
      ? ham.pencere
      : (ham.pencere && typeof ham.pencere === 'object' && typeof (ham.pencere as Record<string, unknown>).baslik === 'string'
        ? String((ham.pencere as Record<string, unknown>).baslik)
        : istekPencere);

    sifreKontrol(donenPencere, String(ham.surec ?? (ham.pencere as UiPencere)?.surec ?? ''));
    if (ham.onayGerekli === true || ham.kod === 'onay_gerekli') {
      return this.onaySonucu(
        istek.eylem,
        typeof ham.neden === 'string' ? ham.neden : 'kritik_oge',
        donenPencere,
        typeof ham.hata === 'string' ? ham.hata : 'Bu işlem onay gerektirir.',
        typeof ham.hedef === 'string' ? ham.hedef : ('hedef' in istek ? istek.hedef : undefined),
      );
    }

    if (ham.ok !== true) {
      const kod = typeof ham.kod === 'string' ? ham.kod : 'uia_hatasi';
      const hataMesaji = typeof ham.hata === 'string' ? ham.hata : 'UI otomasyonu başarısız oldu.';
      if (kod === 'parola_reddedildi') {
        this.gunlugeKaydet(istek.eylem, donenPencere, 'reddedildi (parola alanı)');
        throw new BilgisayarUiHatasi(403, hataMesaji, kod);
      }
      if (kod === 'birden_cok_aday') {
        const adaylar = (Array.isArray(ham.adaylar) ? ham.adaylar : [])
          .map(ogeTemizle)
          .filter((o): o is UiOge => Boolean(o))
          .slice(0, 10);
        this.gunlugeKaydet(istek.eylem, donenPencere, `birden_cok_aday (${adaylar.length})`);
        return {
          ok: false,
          kod: 'birden_cok_aday',
          hata: hataMesaji,
          pencere: kisalt(donenPencere),
          adaylar,
        };
      }
      const durumKodu = kod === 'pencere_bulunamadi' || kod === 'hedef_bulunamadi'
        ? 404
        : kod === 'kisayol_izinsiz' || kod === 'gecersiz_istek'
          ? 400
          : 500;
      this.gunlugeKaydet(istek.eylem, donenPencere, `hata (${kod})`);
      throw new BilgisayarUiHatasi(durumKodu, hataMesaji, kod);
    }

    if (istek.eylem === 'ses') {
      const seviye = typeof ham.seviye === 'number' && Number.isFinite(ham.seviye)
        ? Math.max(0, Math.min(100, Math.round(ham.seviye)))
        : (typeof istek.seviye === 'number' ? Math.max(0, Math.min(100, Math.round(istek.seviye))) : 0);
      const sessiz = ham.sessiz === true;
      const mesaj = typeof istek.seviye === 'number'
        ? `Ses düzeyi yüzde ${seviye} olarak ayarlandı.`
        : `Ses düzeyi yüzde ${seviye}${sessiz ? ' (sessizde)' : ''}.`;
      this.gunlugeKaydet('ses', 'sistem', `tamam (%${seviye}${sessiz ? ', sessiz' : ''})`);
      return { ok: true, seviye, sessiz, mesaj };
    }

    if (istek.eylem === 'pencereler') {
      const pencereler: UiPencere[] = (Array.isArray(ham.pencereler) ? ham.pencereler : [])
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
        .slice(0, UI_AZAMI_PENCERE)
        .map((p) => ({
          baslik: kisalt(hassasTemizle(kisalt(p.baslik))),
          surec: kisalt(p.surec, 60),
          pid: typeof p.pid === 'number' ? p.pid : 0,
          onPlanda: p.onPlanda === true,
        }));
      this.gunlugeKaydet('pencereler', '-', `tamam (${pencereler.length} pencere)`);
      return { ok: true, pencereler };
    }

    if (istek.eylem === 'incele') {
      const pObj = (ham.pencere && typeof ham.pencere === 'object' ? ham.pencere : {}) as Record<string, unknown>;
      const baslik = kisalt(hassasTemizle(kisalt(pObj.baslik || donenPencere)));
      const surec = kisalt(pObj.surec, 60);
      const pid = typeof pObj.pid === 'number' ? pObj.pid : 0;
      const ogeler = (Array.isArray(ham.ogeler) ? ham.ogeler : [])
        .map(ogeTemizle)
        .filter((o): o is UiOge => Boolean(o))
        .slice(0, UI_AZAMI_OGE);
      const kesildi = ham.kesildi === true;
      this.gunlugeKaydet('incele', baslik, `tamam (${ogeler.length} öğe)`);
      return { ok: true, pencere: { baslik, surec, pid }, ogeler, kesildi };
    }

    if (istek.eylem === 'tikla') {
      const hedef = kisalt(hassasTemizle(kisalt(ham.hedef || istek.hedef)));
      const yontem = kisalt(ham.yontem, 20) || 'invoke';
      this.gunlugeKaydet('tikla', donenPencere, `tamam (${hedef}, ${yontem})`);
      return {
        ok: true,
        pencere: kisalt(donenPencere),
        ...(typeof ham.surec === 'string' && ham.surec ? { surec: kisalt(ham.surec, 60) } : {}),
        hedef,
        yontem,
      };
    }

    if (istek.eylem === 'yaz') {
      const hedef = kisalt(hassasTemizle(kisalt(ham.hedef || istek.hedef || 'metin')));
      const yontem = kisalt(ham.yontem, 20) || 'sendinput';
      const uzunluk = typeof ham.uzunluk === 'number' ? ham.uzunluk : istek.metin.length;
      this.gunlugeKaydet('yaz', donenPencere, `tamam (${hedef}, ${uzunluk} karakter, ${yontem})`);
      return {
        ok: true,
        pencere: kisalt(donenPencere),
        ...(typeof ham.surec === 'string' && ham.surec ? { surec: kisalt(ham.surec, 60) } : {}),
        hedef,
        yontem,
        uzunluk,
      };
    }

    const kisayol = kisalt(ham.kisayol || kisayolNormallestir(istek.kisayol), 40);
    this.gunlugeKaydet('tus', donenPencere || 'aktif', `tamam (${kisayol})`);
    return {
      ok: true,
      kisayol,
      ...(donenPencere ? { pencere: kisalt(donenPencere) } : {}),
      ...(typeof ham.surec === 'string' && ham.surec ? { surec: kisalt(ham.surec, 60) } : {}),
    };
  }
}
