import { execFile } from 'node:child_process';
import { appendFileSync, closeSync, existsSync, openSync, readSync, statSync, watch, type FSWatcher, type Stats } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { ESKI_GEMINI_AJANI, type Ajan, type Is, type IsDurumu, type Rol } from '../../shared/model.ts';
import { tekSatir } from './etkinlik.ts';

const execFileAsync = promisify(execFile);

const GECERLI_ROLLER = new Set<Rol>(['yonetim', 'kod', 'arastirma', 'inceleme', 'resim', 'video']);
const GECERLI_AJANLAR = new Set<Ajan>(['claude', 'gpt', 'gemini']);
const LOG_KUYRUK_BAYT = 64 * 1024;
const RAPOR_AZAMI_BAYT = 200 * 1024;
const SON_SATIR_ADET = 12;
const SON_SATIR_UZUNLUK = 200;
const YEDEK_TARAMA_MS = 5_000;
const IZLEME_DEBOUNCE_MS = 100;
const IZLEME_AZAMI_BEKLEME_MS = 200;
const ANSI_RE = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;

function adEslesiyorMu(gelen: string | Buffer | null | undefined, hedef: string): boolean {
  if (!gelen) return true;
  const ad = typeof gelen === 'string' ? gelen : gelen.toString('utf8');
  return process.platform === 'win32' ? ad.toLowerCase() === hedef.toLowerCase() : ad === hedef;
}

interface HamKayit {
  id: string;
  ajan: Ajan;
  model: string;
  efor?: string;
  rol: Rol;
  gorev: string;
  proje: string;
  basladi: string;
  sonHareket: string;
  log?: string;
  rapor?: string;
  pid?: number;
  ana?: string;
  bitis?: {
    t: string;
    cikis?: number;
    durum?: string;
    ozet?: string;
    degisen?: string[];
  };
}

export interface DefterKatlaSecenek {
  simdi?: number;
  bitenSaat?: number;
  pidYasiyor?: (pid: number) => boolean;
  dosyaVar?: (yol: string) => boolean;
  logOku?: (yol: string) => string[];
}

interface Surec {
  komut: string;
  baslamaMs?: number;
}

export interface DefterDurdurSecenek {
  pidYasiyor?: (pid: number) => boolean;
  komutSatiriOku?: (pid: number) => Promise<string | undefined>;
  surecOku?: (pid: number) => Promise<Surec | undefined>;
  surecOldur?: (pid: number) => Promise<void>;
}

export class SeritDurdurHatasi extends Error {
  readonly durumKodu: number;

  constructor(mesaj: string, durumKodu: number) {
    super(mesaj);
    this.name = 'SeritDurdurHatasi';
    this.durumKodu = durumKodu;
  }
}

export function sarmalayiciKomutuMu(komutSatiri: string, ajan: Ajan, id?: string): boolean {
  // Metin içinde betik adının geçmesi yeterli değil (ör. başka bir ajanın brifi).
  const args = komutSatiri.match(/"[^"]*"|'[^']*'|[^\s]+/g)?.map(s => s.replace(/^["']|["']$/g, '')) ?? [];
  if (!/^(?:ba)?sh(?:\.exe)?$/i.test(path.win32.basename(args[0] ?? ''))) return false;
  const betik = ajan === 'gpt' ? 'run-codex-lane.sh' : ajan === 'gemini' ? 'run-gemini-lane.sh' : '';
  const adBetik = path.win32.basename(args[1] ?? '');
  const eskiBetik = ajan === 'gemini' && adBetik === 'run-' + ESKI_GEMINI_AJANI + '-lane.sh';
  if (!betik || (adBetik !== betik && !eskiBetik)) return false;
  if (id === undefined) return true;
  const i = args.indexOf('--lane', 2);
  const ad = args[i + 1];
  return i >= 2 && args.lastIndexOf('--lane') === i && !!ad && /^[\w.-]+$/.test(ad)
    && [ajan, ...(ajan === 'gemini' ? [ESKI_GEMINI_AJANI] : [])].some((anahtar) => id.replace(/-\d+$/, '') === `${anahtar}-${ad}`);
}

async function surecBilgisiOku(pid: number): Promise<Surec | undefined> {
  if (!Number.isSafeInteger(pid) || pid <= 0) return undefined;
  try {
    if (process.platform === 'win32') {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `$p = Get-CimInstance Win32_Process -Filter "ProcessId = ${pid}"; if ($p) {
            [Console]::OutputEncoding = [Text.Encoding]::UTF8
            @{ komut = $p.CommandLine; baslamaMs = ([DateTimeOffset]$p.CreationDate).ToUnixTimeMilliseconds() } | ConvertTo-Json -Compress
          }`,
        ],
        { windowsHide: true, timeout: 5_000 },
      );
      const bilgi = JSON.parse(stdout);
      return typeof bilgi.komut === 'string' && bilgi.komut && Number.isFinite(bilgi.baslamaMs) ? bilgi : undefined;
    }
    const { stdout } = await execFileAsync('ps', ['-p', String(pid), '-o', 'args='], { timeout: 5_000 });
    const temiz = stdout.trim();
    return temiz ? { komut: temiz } : undefined;
  } catch {
    return undefined;
  }
}

export async function surecKomutSatiriOku(pid: number): Promise<string | undefined> {
  return (await surecBilgisiOku(pid))?.komut;
}

function ayniSerit(kayit: HamKayit, surec: Surec): boolean {
  // Sarmalayıcı, basla olayını kendisi yazar. Daha sonra doğan süreç aynı PID'yi devralmıştır.
  return (surec.baslamaMs === undefined || surec.baslamaMs <= Date.parse(kayit.basladi))
    && sarmalayiciKomutuMu(surec.komut, kayit.ajan, kayit.id);
}

export async function surecAgaciniSonlandir(pid: number): Promise<void> {
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new Error('geçersiz PID');
  }
  if (process.platform === 'win32') {
    await execFileAsync('taskkill', ['/PID', String(pid), '/T', '/F'], {
      windowsHide: true,
      timeout: 10_000,
    });
    return;
  }
  try {
    process.kill(-pid, 'SIGTERM');
  } catch {
    process.kill(pid, 'SIGTERM');
  }
}

export function pidYasiyorMu(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code === 'EPERM';
  }
}

export function ansiTemizle(metin: string): string {
  return metin.replace(ANSI_RE, '');
}

/** Günlük dosyasının son 64 KB'ından ANSI'siz, boş olmayan son `adet` satırı okur. */
export function logSonSatirlariOku(yol: string, adet = SON_SATIR_ADET): string[] {
  try {
    const st = statSync(yol);
    return st.isFile() && st.size > 0 ? logKuyruguOku(yol, st.size, adet) : [];
  } catch {
    return [];
  }
}

function logKuyruguOku(yol: string, boyut: number, adet: number): string[] {
  let fd: number | undefined;
  try {
    const baslangic = Math.max(0, boyut - LOG_KUYRUK_BAYT);
    const uzunluk = boyut - baslangic;
    const tampon = Buffer.alloc(uzunluk);
    fd = openSync(yol, 'r');
    const okunan = readSync(fd, tampon, 0, uzunluk, baslangic);
    let metin = tampon.subarray(0, okunan).toString('utf8');
    if (baslangic > 0) {
      const ilkYeniSatir = metin.indexOf('\n');
      if (ilkYeniSatir >= 0) metin = metin.slice(ilkYeniSatir + 1);
    }
    const satirlar = metin
      .split(/\r?\n/)
      .map((s) => ansiTemizle(s).replace(/\r/g, '').trim())
      .filter((s) => s.length > 0);
    return satirlar.slice(-adet).map((s) => (s.length <= SON_SATIR_UZUNLUK ? s : s.slice(0, SON_SATIR_UZUNLUK)));
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* yoksay */ }
    }
  }
}

function dosyaOkuSinirli(yol: string, azamiBayt: number): string | undefined {
  let fd: number | undefined;
  try {
    const st = statSync(yol);
    if (!st.isFile()) return undefined;
    const uzunluk = Math.min(st.size, azamiBayt);
    const tampon = Buffer.alloc(uzunluk);
    fd = openSync(yol, 'r');
    const okunan = readSync(fd, tampon, 0, uzunluk, 0);
    return tampon.subarray(0, okunan).toString('utf8');
  } catch {
    return undefined;
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* yoksay */ }
    }
  }
}

function olayUygula(kayitlar: Map<string, HamKayit>, ham: unknown): boolean {
  if (!ham || typeof ham !== 'object' || Array.isArray(ham)) return false;
  const o = ham as Record<string, unknown>;
  const tur = typeof o.tur === 'string' ? o.tur : '';
  const id = typeof o.id === 'string' ? o.id.trim() : '';
  if (!id) return false;

  if (tur === 'basla') {
    const ajanRaw = o.ajan === ESKI_GEMINI_AJANI ? 'gemini' : o.ajan;
    if (!GECERLI_AJANLAR.has(ajanRaw as Ajan)) return false;
    const t = typeof o.t === 'string' && o.t ? o.t : new Date().toISOString();
    const rolRaw = typeof o.rol === 'string' ? o.rol : '';
    const rol: Rol = GECERLI_ROLLER.has(rolRaw as Rol) ? (rolRaw as Rol) : 'kod';
    const gorev = typeof o.gorev === 'string' ? tekSatir(o.gorev, 200) : id;
    const proje = typeof o.proje === 'string' ? o.proje : '';
    const model = typeof o.model === 'string' ? o.model : '';
    const efor = typeof o.efor === 'string' && o.efor ? o.efor : undefined;
    const log = typeof o.log === 'string' && o.log ? o.log : undefined;
    const rapor = typeof o.rapor === 'string' && o.rapor ? o.rapor : undefined;
    const pid = typeof o.pid === 'number' && Number.isInteger(o.pid) ? o.pid : undefined;
    const ana = typeof o.ana === 'string' && o.ana.trim() ? o.ana.trim() : undefined;

    kayitlar.set(id, {
      id,
      ajan: ajanRaw as Ajan,
      model,
      efor,
      rol,
      gorev,
      proje,
      basladi: t,
      sonHareket: t,
      log,
      rapor,
      pid,
      ana,
    });
    return true;
  }

  const kayit = kayitlar.get(id);
  if (!kayit) return false;

  if (tur === 'bitir') {
    const t = typeof o.t === 'string' && o.t ? o.t : new Date().toISOString();
    const cikis = typeof o.cikis === 'number' ? o.cikis : undefined;
    const durum = typeof o.durum === 'string' && o.durum ? o.durum : undefined;
    const ozet = typeof o.ozet === 'string' && o.ozet.trim() ? o.ozet.trim().slice(0, 400) : undefined;
    const degisen = Array.isArray(o.degisen)
      ? o.degisen.filter((x): x is string => typeof x === 'string' && x.length > 0)
      : undefined;
    kayit.bitis = { t, cikis, durum, ozet, degisen };
    kayit.sonHareket = t;
    return true;
  }

  if (tur === 'not') {
    if (typeof o.t === 'string' && o.t) kayit.sonHareket = o.t;
    return true;
  }

  return false;
}

type SeritKontrol = (pid: number, kayit: HamKayit) => boolean | undefined;

function durumHesapla(kayit: HamKayit, pidYasiyor: SeritKontrol): IsDurumu | undefined {
  if (!kayit.bitis) {
    if (kayit.pid === undefined) return 'yarida';
    const canli = pidYasiyor(kayit.pid, kayit);
    if (canli === undefined) return undefined; // İlk sorgu bitmeden yarım iş bildirimi gönderme.
    return canli ? 'calisiyor' : 'yarida';
  }
  const d = kayit.bitis.durum;
  if (d === 'tamam' || d === 'hata' || d === 'ihlal' || d === 'yarida') return d;
  if (d === 'iptal') return 'hata';
  return kayit.bitis.cikis === 0 ? 'tamam' : 'hata';
}

function kayitlariIslereCevir(kayitlar: Map<string, HamKayit>, secenek: DefterKatlaSecenek = {},
  dogrula?: SeritKontrol): Is[] {
  const simdi = secenek.simdi ?? Date.now();
  const bitenSaat = secenek.bitenSaat ?? 48;
  const pidYasiyor = secenek.pidYasiyor ?? pidYasiyorMu;
  const dosyaVar = secenek.dosyaVar ?? existsSync;
  const logOku = secenek.logOku ?? logSonSatirlariOku;
  const esikMs = bitenSaat * 3_600_000;

  const sonuc: Is[] = [];
  for (const kayit of kayitlar.values()) {
    const durum = durumHesapla(kayit, dogrula ?? pidYasiyor);
    if (!durum) continue;
    if (durum !== 'calisiyor') {
      const refMs = Date.parse(kayit.bitis?.t ?? kayit.sonHareket ?? kayit.basladi);
      if (Number.isFinite(refMs) && simdi - refMs > esikMs) continue;
    }

    const is: Is = {
      id: kayit.id,
      ajan: kayit.ajan,
      tur: 'serit',
      model: kayit.model,
      efor: kayit.efor,
      ...(kayit.ana ? { ana: kayit.ana } : {}),
      rol: kayit.rol,
      gorev: kayit.gorev,
      proje: kayit.proje,
      durum,
      basladi: kayit.basladi,
      bitti: kayit.bitis?.t,
      sonHareket: kayit.sonHareket,
      ozet: kayit.bitis?.ozet ?? (!kayit.bitis && durum === 'yarida' && kayit.pid
        ? 'Bitiş kaydı bulunamadı. Çalışan bir şerit doğrulanamadı.' : undefined),
      degisen: kayit.bitis?.degisen,
      ...(kayit.bitis?.cikis !== undefined ? { cikis: kayit.bitis.cikis } : {}),
      raporVar: Boolean(kayit.rapor && dosyaVar(kayit.rapor)),
    };

    if (durum === 'calisiyor' && kayit.log) {
      const satirlar = logOku(kayit.log);
      if (satirlar.length > 0) is.sonSatirlar = satirlar;
    }

    sonuc.push(is);
  }
  return sonuc;
}

/** Test ve tek seferlik okuma için saf katlama işlevi. */
export function defterKatla(satirlar: string[], secenek: DefterKatlaSecenek = {}): Is[] {
  const kayitlar = new Map<string, HamKayit>();
  for (const satir of satirlar) {
    const temiz = satir.trim();
    if (!temiz) continue;
    try {
      olayUygula(kayitlar, JSON.parse(temiz));
    } catch {
      // Bozuk satır atlanır.
    }
  }
  return kayitlariIslereCevir(kayitlar, secenek);
}

/**
 * `<claudeHome>/orkestra/defter.jsonl` dosyasını klasör üzerinde `fs.watch` +
 * dosya adı süzgeci ve bayt ofsetiyle izler; klasör yoksa üst klasörü izleyerek
 * oluşunca yakalar. 5 sn'lik yedek zamanlayıcı çalışan işlerin günlük satırlarını
 * ve PID durumunu da yeniler.
 */
export class DefterKaynagi {
  readonly dosya: string;
  private readonly klasor: string;
  private readonly ustKlasor: string;
  private readonly dosyaAdi: string;
  private readonly klasorAdi: string;
  private readonly kayitlar = new Map<string, HamKayit>();
  private offset = 0;
  private logKuyruklari = new Map<string, { bilgi: Stats; satirlar: string[] }>();
  private guncelIsler: Is[] = [];
  private sonImza = '';
  private klasorIzleyici?: FSWatcher;
  private ustIzleyici?: FSWatcher;
  private debounceTimer?: ReturnType<typeof setTimeout>;
  private maxWaitTimer?: ReturnType<typeof setTimeout>;
  private timer?: ReturnType<typeof setInterval>;
  private kapali = false;

  private readonly pidYasiyorFn: (pid: number) => boolean;
  private readonly surecOkuFn: (pid: number) => Promise<Surec | undefined>;
  private readonly kimlikler = new WeakMap<HamKayit, { gecerli?: boolean; tekrar: number }>();
  private sorguSayisi = 0;
  private readonly surecOldurFn: (pid: number) => Promise<void>;

  constructor(
    claudeHome: string,
    private readonly bitenSaat: number,
    private readonly onChange: () => void,
    secenek: DefterDurdurSecenek = {},
  ) {
    this.dosya = path.join(claudeHome, 'orkestra', 'defter.jsonl');
    this.klasor = path.dirname(this.dosya);
    this.ustKlasor = path.dirname(this.klasor);
    this.dosyaAdi = path.basename(this.dosya);
    this.klasorAdi = path.basename(this.klasor);
    this.pidYasiyorFn = secenek.pidYasiyor ?? pidYasiyorMu;
    const oku = secenek.komutSatiriOku;
    this.surecOkuFn = secenek.surecOku ?? (oku ? async pid => {
      const komut = await oku(pid);
      return komut ? { komut } : undefined;
    } : surecBilgisiOku);
    this.surecOldurFn = secenek.surecOldur ?? surecAgaciniSonlandir;
  }

  baslat(): void {
    this.yeniBaytlariOku(false);
    this.yenile(false);
    this.izleyiciBaslat();

    this.timer = setInterval(() => {
      if (this.kapali) return;
      if (!this.klasorIzleyici) {
        this.izleyiciBaslat();
      } else if (!existsSync(this.klasor)) {
        this.klasorIzleyiciKapat();
        this.ustIzleyiciBaslat();
      }
      this.yeniBaytlariOku(false);
      this.yenile(true);
    }, YEDEK_TARAMA_MS);
    this.timer.unref();
  }

  isler(): Is[] {
    return this.guncelIsler;
  }

  /** Yalnız defterde kayıtlı rapor yolunu okur (en çok 200 KB, utf8); başka yol asla. */
  raporOku(id: string): string | undefined {
    const kayit = this.kayitlar.get(id);
    if (!kayit?.rapor) return undefined;
    return dosyaOkuSinirli(kayit.rapor, RAPOR_AZAMI_BAYT);
  }

  /** Defterde kayıtlı şeridin günlük dosyasından son `adet` satırı (varsayılan 200) okur. */
  logSatirlariOku(id: string, adet = 200): string[] | undefined {
    const kayit = this.kayitlar.get(id);
    if (!kayit) return undefined;
    if (!kayit.log) return [];
    return logSonSatirlariOku(kayit.log, adet);
  }

  /**
   * Defterdeki çalışan şeridin süreç ağacını yalnız kayıtlı PID ile sonlandırır.
   * PID deftere ait değilse veya komut satırında sarmalayıcı adı yoksa reddeder.
   */
  async seritDurdur(id: string): Promise<void> {
    this.yeniBaytlariOku(false);
    const kayit = this.kayitlar.get(id);
    if (!kayit) {
      throw new SeritDurdurHatasi('şerit bulunamadı', 404);
    }
    if (kayit.bitis) {
      throw new SeritDurdurHatasi('şerit zaten tamamlandı', 400);
    }
    const pid = kayit.pid;
    if (pid === undefined || !Number.isInteger(pid) || pid <= 0) {
      throw new SeritDurdurHatasi('şeridin geçerli PID kaydı yok', 400);
    }
    if (pid === process.pid) {
      throw new SeritDurdurHatasi('sunucu süreci sonlandırılamaz', 403);
    }
    if (!this.pidYasiyorFn(pid)) {
      this.yenile(true);
      throw new SeritDurdurHatasi('şerit artık çalışmıyor', 400);
    }

    const surec = await this.surecOkuFn(pid).catch(() => undefined);
    this.yeniBaytlariOku(false);
    if (this.kayitlar.get(id) !== kayit || kayit.bitis || !this.pidYasiyorFn(pid)) {
      this.yenile(true);
      throw new SeritDurdurHatasi('şerit artık çalışmıyor', 400);
    }
    if (!surec || !ayniSerit(kayit, surec)) {
      this.kimlikler.set(kayit, { gecerli: false, tekrar: surec ? Infinity : Date.now() + 30_000 });
      this.yenile(true);
      throw new SeritDurdurHatasi('Şerit doğrulanamadı. Hiçbir süreç durdurulmadı.', 403);
    }

    try {
      await this.surecOldurFn(pid);
    } catch {
      if (this.pidYasiyorFn(pid)) {
        throw new SeritDurdurHatasi('şerit süreci sonlandırılamadı', 500);
      }
    }

    const simdiIso = new Date().toISOString();
    const ozet = 'Operatör tarafından durduruldu.';
    kayit.bitis = { t: simdiIso, cikis: 137, durum: 'yarida', ozet };
    kayit.sonHareket = simdiIso;

    try {
      if (existsSync(this.dosya)) {
        const satir = JSON.stringify({
          t: simdiIso,
          tur: 'bitir',
          id: kayit.id,
          cikis: 137,
          durum: 'yarida',
          ozet,
        }) + '\n';
        appendFileSync(this.dosya, satir, 'utf8');
      }
    } catch {
      // Bellek içi durum zaten güncellendi; deftere eklenemezse akışı bozma.
    }

    this.yenile(true);
  }

  kapat(): void {
    this.kapali = true;
    this.klasorIzleyiciKapat();
    this.ustIzleyiciKapat();
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = undefined;
    }
    if (this.maxWaitTimer) {
      clearTimeout(this.maxWaitTimer);
      this.maxWaitTimer = undefined;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private izleyiciBaslat(): void {
    if (this.kapali || this.klasorIzleyici) return;
    try {
      const izleyici = watch(this.klasor, { persistent: false }, (_olay, dosyaAdi) => {
        if (this.kapali) return;
        if (!adEslesiyorMu(dosyaAdi, this.dosyaAdi)) return;
        this.degisiklikPlanla();
      });
      izleyici.on('error', () => {
        this.klasorIzleyiciKapat();
        this.ustIzleyiciBaslat();
      });
      this.klasorIzleyici = izleyici;
      this.ustIzleyiciKapat();
    } catch {
      // Defter klasörü henüz yoksa üst klasörü izleyerek oluşmasını bekle.
      this.klasorIzleyici = undefined;
      this.ustIzleyiciBaslat();
    }
  }

  private ustIzleyiciBaslat(): void {
    if (this.kapali || this.klasorIzleyici || this.ustIzleyici) return;
    try {
      const izleyici = watch(this.ustKlasor, { persistent: false }, (_olay, dosyaAdi) => {
        if (this.kapali) return;
        if (!adEslesiyorMu(dosyaAdi, this.klasorAdi)) return;
        if (existsSync(this.klasor)) {
          this.ustIzleyiciKapat();
          this.izleyiciBaslat();
          this.degisiklikPlanla();
        }
      });
      izleyici.on('error', () => {
        this.ustIzleyiciKapat();
      });
      this.ustIzleyici = izleyici;
    } catch {
      // Üst klasör de yoksa ya da EPERM ise sessizce 5 sn yedek taramaya düş.
      this.ustIzleyici = undefined;
    }
  }

  private klasorIzleyiciKapat(): void {
    if (!this.klasorIzleyici) return;
    const mevcut = this.klasorIzleyici;
    this.klasorIzleyici = undefined;
    try {
      mevcut.close();
    } catch {
      // Kapatma hatasını yoksay.
    }
  }

  private ustIzleyiciKapat(): void {
    if (!this.ustIzleyici) return;
    const mevcut = this.ustIzleyici;
    this.ustIzleyici = undefined;
    try {
      mevcut.close();
    } catch {
      // Kapatma hatasını yoksay.
    }
  }

  private degisiklikPlanla(): void {
    if (this.kapali) return;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.degisikligiIsle();
    }, IZLEME_DEBOUNCE_MS);
    this.debounceTimer.unref();

    if (!this.maxWaitTimer) {
      this.maxWaitTimer = setTimeout(() => {
        this.degisikligiIsle();
      }, IZLEME_AZAMI_BEKLEME_MS);
      this.maxWaitTimer.unref();
    }
  }

  private degisikligiIsle(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = undefined;
    }
    if (this.maxWaitTimer) {
      clearTimeout(this.maxWaitTimer);
      this.maxWaitTimer = undefined;
    }
    if (this.kapali) return;
    if (this.yeniBaytlariOku(false)) {
      this.yenile(true);
    }
  }

  private yeniBaytlariOku(bildir: boolean): boolean {
    let st;
    try {
      st = statSync(this.dosya);
    } catch {
      if (this.offset > 0 || this.kayitlar.size > 0) {
        this.offset = 0;
        this.kayitlar.clear();
        if (bildir) this.yenile(true);
        return true;
      }
      return false;
    }

    if (!st.isFile()) return false;
    let degisti = false;
    if (st.size < this.offset) {
      this.offset = 0;
      this.kayitlar.clear();
      degisti = true;
    }
    if (st.size === this.offset) return degisti;

    const uzunluk = st.size - this.offset;
    const tampon = Buffer.alloc(uzunluk);
    let fd: number | undefined;
    let okunan = 0;
    try {
      fd = openSync(this.dosya, 'r');
      okunan = readSync(fd, tampon, 0, uzunluk, this.offset);
    } catch {
      return degisti;
    } finally {
      if (fd !== undefined) {
        try { closeSync(fd); } catch { /* yoksay */ }
      }
    }

    const parca = tampon.subarray(0, okunan);
    const sonYeniSatir = parca.lastIndexOf(0x0a);

    if (sonYeniSatir >= 0) {
      const tamMetin = parca.subarray(0, sonYeniSatir).toString('utf8');
      this.offset += sonYeniSatir + 1;
      for (const satir of tamMetin.split(/\r?\n/)) {
        if (this.satirIsle(satir)) degisti = true;
      }
      const kalan = parca.subarray(sonYeniSatir + 1);
      if (kalan.length > 0 && this.kuyrukSatirIsle(kalan)) {
        this.offset += kalan.length;
        degisti = true;
      }
    } else if (parca.length > 0 && this.kuyrukSatirIsle(parca)) {
      this.offset += parca.length;
      degisti = true;
    }

    if (degisti && bildir) this.yenile(true);
    return degisti;
  }

  private satirIsle(satir: string): boolean {
    const temiz = satir.trim();
    if (!temiz) return false;
    try {
      return olayUygula(this.kayitlar, JSON.parse(temiz));
    } catch {
      return false;
    }
  }

  private kuyrukSatirIsle(kalan: Buffer): boolean {
    const temiz = kalan.toString('utf8').trim();
    if (!temiz) return true;
    try {
      olayUygula(this.kayitlar, JSON.parse(temiz));
      return true;
    } catch {
      // Satır henüz yazılıyor olabilir; bir sonraki okumada yeniden denenecek.
      return false;
    }
  }

  private seritCalisiyor(pid: number, kayit: HamKayit): boolean | undefined {
    const eski = this.kimlikler.get(kayit);
    if (pid === process.pid || pid <= 0 || !Number.isSafeInteger(pid)) return false;
    if (eski && !eski.gecerli && eski.tekrar > Date.now()) return eski.gecerli;
    if (!this.pidYasiyorFn(pid)) {
      this.kimlikler.set(kayit, { gecerli: false, tekrar: Infinity });
      return false;
    }
    // Eski kayıtlar yüzünden her taramada PowerShell açma. Aynı anda en çok iki sorgu.
    if ((eski && eski.tekrar > Date.now()) || this.sorguSayisi >= 2) return eski?.gecerli;
    const bekleyen = { gecerli: eski?.gecerli, tekrar: Infinity };
    this.kimlikler.set(kayit, bekleyen);
    this.sorguSayisi++;
    void this.surecOkuFn(pid).catch(() => undefined).then(surec => {
      this.sorguSayisi--;
      if (this.kapali || this.kayitlar.get(kayit.id) !== kayit || kayit.bitis || this.kimlikler.get(kayit) !== bekleyen) return;
      const gecerli = !!surec && ayniSerit(kayit, surec);
      this.kimlikler.set(kayit, { gecerli, tekrar: surec && !gecerli ? Infinity : Date.now() + 30_000 });
      this.yenile(true);
    });
    return bekleyen.gecerli;
  }

  private yenile(bildir: boolean): void {
    const oncekiKuyruklar = this.logKuyruklari;
    this.logKuyruklari = new Map();
    const yeniIsler = kayitlariIslereCevir(this.kayitlar, {
      bitenSaat: this.bitenSaat,
      logOku: (yol) => {
        try {
          const bilgi = statSync(yol);
          if (!bilgi.isFile() || bilgi.size === 0) return [];
          const onceki = (this.logKuyruklari.get(yol) ?? oncekiKuyruklar.get(yol));
          const eski = onceki?.bilgi;
          const satirlar = onceki && eski?.size === bilgi.size && eski.mtimeMs === bilgi.mtimeMs
            && eski.ctimeMs === bilgi.ctimeMs && eski.ino === bilgi.ino && eski.dev === bilgi.dev
            ? onceki.satirlar
            : logKuyruguOku(yol, bilgi.size, SON_SATIR_ADET);
          this.logKuyruklari.set(yol, { bilgi, satirlar });
          return satirlar;
        } catch {
          return [];
        }
      },
    }, (pid, kayit) => this.seritCalisiyor(pid, kayit));
    const imza = JSON.stringify(yeniIsler);
    this.guncelIsler = yeniIsler;
    if (imza !== this.sonImza) {
      this.sonImza = imza;
      if (bildir) this.onChange();
    }
  }
}
