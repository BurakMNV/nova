import { execFile, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { cleanEnv } from './runner/env.ts';
import { lstatSync, readdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.ts';

const VARSAYILAN_ISCI = path.join(ROOT, 'scripts', 'dikte-isci.cjs');
const VARSAYILAN_ZAMAN_ASIMI_MS = 120_000;
// Motor yarım saniyede açılır, ~750 MB bellek ayırır: bir dakika ses gelmezse kapanır.
const VARSAYILAN_BOSTA_KAPAT_MS = 60_000;
const ISCI_KAPANMA_SURESI_MS = 2_000;
const ISCI_KAPANMA_AZAMI_MS = 5_000;
const YETIM_WAV_ESIK_MS = 10 * 60_000;
const YETIM_WAV_DESEN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.wav$/i;

/** Yalnız `data/dikte/<uuid>.wav` altındaki 10 dk'dan eski yetim ses dosyalarını temizler. */
export function yetimWavTemizle(dikteDir: string, simdi = Date.now(), esikMs = YETIM_WAV_ESIK_MS): number {
  let girdiler;
  try {
    if (!lstatSync(path.dirname(dikteDir)).isDirectory() || !lstatSync(dikteDir).isDirectory()) return 0;
    girdiler = readdirSync(dikteDir, { withFileTypes: true });
  } catch {
    return 0;
  }
  let silinen = 0;
  for (const girdi of girdiler) {
    if (!YETIM_WAV_DESEN.test(girdi.name)) continue;
    const yol = path.join(dikteDir, girdi.name);
    try {
      const st = lstatSync(yol);
      if (!st.isFile() || simdi - st.mtimeMs <= esikMs) continue;
      unlinkSync(yol);
      silinen++;
    } catch {
      // Silinmiş ya da erişilemeyen dosya yoksayılır.
    }
  }
  return silinen;
}

/** İsteğe bağlı ses izi koruması (npm run kimlik -- ses-koruma ac): açıksa doğrulanamayan ses uyandırmaz. */
export async function sesIziUygunMu(dataDir: string, ses: Buffer, komut = process.env.ORKESTRA_PYTHON || 'python'): Promise<boolean> {
  try {
    if (!lstatSync(path.join(dataDir, 'wake-speaker-required')).isFile()) return false;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'ENOENT';
  }
  return new Promise((coz) => {
    const proc = execFile(komut, [path.join(ROOT, 'scripts', 'alice_ses_izi.py'), '--dogrula'],
      { env: { ...cleanEnv(), NOVA_VERI: path.dirname(path.resolve(dataDir)) }, cwd: ROOT, windowsHide: true, timeout: 15_000 }, (err, cikti) => coz(!err && cikti.trim() === 'match'));
    proc.stdin?.on('error', () => {});
    proc.stdin?.end(ses);
  });
}

export type DikteKomut = 'alice' | 'nova';

export interface DikteSonuc {
  metin: string;
  sure: number;
}

export interface DikteSecenekler {
  dataDir: string;
  komut?: string;
  argumanlar?: string[];
  zamanAsimiMs?: number;
  bostaKapatMs?: number;
  log?: (satir: string) => void;
}

interface BekleyenIs {
  id: string;
  ses: Buffer;
  komut: DikteKomut | undefined;
  dil: 'tr' | 'en';
  resolve: (sonuc: DikteSonuc) => void;
  reject: (hata: Error) => void;
}

interface AktifIs extends Omit<BekleyenIs, 'ses'> {
  zamanlayici: ReturnType<typeof setTimeout>;
  baslangicMs: number;
}

function objeMi(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function yasayanIsciPid(proc: ChildProcess): number | undefined {
  return proc.exitCode === null && proc.signalCode === null ? proc.pid : undefined;
}

function taskkillArgumanlari(pid: number): string[] {
  return ['/PID', String(pid), '/T', '/F'];
}

/**
 * Yerel whisper.cpp işçisini (scripts/dikte-isci.cjs) yönetir:
 * - İlk istekte tembel başlatır
 * - İstekleri sıraya alır (aynı anda tek iş) ve id ile eşleştirir
 * - İstek başına zaman aşımı ve boşta kalınca bellek için otomatik kapanma uygular
 */
export class DikteServisi {
  private readonly dikteDir: string;
  private readonly komut: string;
  private readonly argumanlar: string[];
  private readonly zamanAsimiMs: number;
  private readonly bostaKapatMs: number;
  private readonly log: (satir: string) => void;

  private isci: ChildProcess | undefined;
  private isciKapanisi?: Promise<void>;
  private readonly isciler = new Map<ChildProcess, Promise<void> | undefined>();
  private stdoutTampon = '';
  private stderrTampon = '';
  private sonId = 0;
  private aktif: AktifIs | undefined;
  private readonly kuyruk: BekleyenIs[] = [];
  private bostaZamanlayici: ReturnType<typeof setTimeout> | undefined;
  private kapali = false;
  private kapanis?: Promise<void>;

  constructor(secenekler: DikteSecenekler) {
    this.dikteDir = path.join(secenekler.dataDir, 'dikte');
    this.komut = secenekler.komut ?? process.execPath;
    this.argumanlar = secenekler.argumanlar ?? [VARSAYILAN_ISCI, path.join(secenekler.dataDir, 'ses')];
    this.zamanAsimiMs = secenekler.zamanAsimiMs ?? VARSAYILAN_ZAMAN_ASIMI_MS;
    this.bostaKapatMs = secenekler.bostaKapatMs ?? VARSAYILAN_BOSTA_KAPAT_MS;
    this.log = secenekler.log ?? ((satir) => console.warn('[dikte]', satir));
    yetimWavTemizle(this.dikteDir);
  }

  isciCalisiyorMu(): boolean {
    return this.isci !== undefined && yasayanIsciPid(this.isci) !== undefined;
  }

  /** Mikrofona basılınca çağrılır: model, konuşma sürerken yüklenir. */
  isit(): void {
    if (this.kapali || this.isciKapanisi) return;
    this.isciBaslat();
    this.bostaZamanlayiciKur();
  }

  cevir(ses: Buffer, _contentType?: string, komut?: DikteKomut, dil: 'tr' | 'en' = 'tr'): Promise<DikteSonuc> {
    if (this.kapali) {
      return Promise.reject(new Error('dikte servisi kapalı'));
    }
    if (!Buffer.isBuffer(ses) || ses.length === 0) {
      return Promise.reject(new Error('ses boş'));
    }

    return new Promise<DikteSonuc>((resolve, reject) => {
      const id = String(++this.sonId);
      this.kuyruk.push({ id, ses: Buffer.from(ses), komut, dil, resolve, reject });
      this.sonrakiIsiCalistir();
    });
  }

  kapat(): Promise<void> {
    if (this.kapanis) return this.kapanis;
    this.kapali = true;
    this.bostaZamanlayiciTemizle();
    this.bekleyenleriReddet(new Error('dikte servisi kapatıldı'));
    yetimWavTemizle(this.dikteDir);
    if (this.isci) this.isciOldur(this.isci);
    this.kapanis = Promise.all(this.isciler.values()).then(() => {});
    return this.kapanis;
  }

  private cikistaIsciKapat = (): void => {
    for (const proc of this.isciler.keys()) {
      const pid = yasayanIsciPid(proc);
      if (pid === undefined) continue;
      if (process.platform === 'win32') {
        spawnSync('taskkill', taskkillArgumanlari(pid), { env: cleanEnv(), windowsHide: true });
      } else {
        proc.kill('SIGKILL');
      }
    }
  };

  private isciBaslat(): ChildProcess {
    if (this.isci) return this.isci;

    this.stdoutTampon = '';
    this.stderrTampon = '';

    const proc = spawn(this.komut, this.argumanlar, {
      env: cleanEnv(),
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    this.isci = proc;
    if (this.isciler.size === 0) process.on('exit', this.cikistaIsciKapat);
    this.isciler.set(proc, undefined);
    const izlemeyiBirak = () => {
      this.isciler.delete(proc);
      if (this.isciler.size === 0) process.off('exit', this.cikistaIsciKapat);
    };
    proc.once('exit', izlemeyiBirak);
    proc.once('close', izlemeyiBirak);

    proc.stdin?.on('error', () => {
      // Süreç kapanırken EPIPE olursa unhandled error üretmesin.
    });

    proc.stdout?.on('data', (parca: Buffer | string) => {
      if (this.isci !== proc) return;
      this.stdoutIsle(typeof parca === 'string' ? parca : parca.toString('utf8'));
    });

    proc.stderr?.on('data', (parca: Buffer | string) => {
      if (this.isci !== proc) return;
      this.stderrIsle(typeof parca === 'string' ? parca : parca.toString('utf8'));
    });

    proc.on('error', (err) => {
      if (this.isci !== proc) return;
      this.log(`işçi başlatma hatası: ${err.message}`);
      this.isci = undefined;
      this.stdoutTampon = '';
      this.stderrTampon = '';
      this.bostaZamanlayiciTemizle();
      this.bekleyenleriReddet(new Error('dikte işçisi başlatılamadı'));
    });

    proc.on('close', (kod, sinyal) => {
      if (this.isci !== proc) return;
      const detay = sinyal ? `sinyal ${sinyal}` : `kod ${kod ?? 'bilinmiyor'}`;
      this.log(`işçi kapandı (${detay})`);
      this.isci = undefined;
      this.stdoutTampon = '';
      this.stderrTampon = '';
      this.bostaZamanlayiciTemizle();
      this.bekleyenleriReddet(new Error('dikte işçisi beklenmedik şekilde kapandı'));
    });

    return proc;
  }

  private isciOldur(proc: ChildProcess): void {
    if (this.isciler.get(proc)) return;
    if (this.isci === proc) {
      this.isci = undefined;
      this.stdoutTampon = '';
      this.stderrTampon = '';
    }
    const pid = yasayanIsciPid(proc);
    if (pid === undefined) return;
    const kapanis = new Promise<void>((resolve) => {
      const tamamla = () => {
        clearTimeout(zorla);
        clearTimeout(azami);
        proc.off('close', tamamla);
        proc.off('exit', tamamla);
        resolve();
      };
      const dogrudanOldur = () => {
        if (yasayanIsciPid(proc) !== pid) return;
        try { process.kill(pid, 'SIGKILL'); }
        catch { /* Çıkış doğrulanana veya süre dolana kadar bekle. */ }
      };
      const zorla = setTimeout(() => {
        if (yasayanIsciPid(proc) !== pid) return;
        if (process.platform === 'win32') {
          execFile('taskkill', taskkillArgumanlari(pid), { env: cleanEnv(), windowsHide: true, timeout: 2_000 }, (err) => {
            if (err) dogrudanOldur();
          });
        } else {
          proc.kill('SIGKILL');
        }
      }, ISCI_KAPANMA_SURESI_MS);
      const azami = setTimeout(() => {
        this.log(`işçi çıkışı doğrulanamadı (PID ${pid})`);
        tamamla();
      }, ISCI_KAPANMA_AZAMI_MS);
      proc.once('close', tamamla);
      proc.once('exit', tamamla);
    });
    this.isciler.set(proc, kapanis);
    this.isciKapanisi = kapanis;
    void kapanis.then(() => {
      this.isciKapanisi = undefined;
      this.sonrakiIsiCalistir();
    });
    // İşçi stdin EOF aldığında komut döngüsünü kapatır.
    proc.stdin?.end();
  }

  private sonrakiIsiCalistir(): void {
    if (this.kapali || this.aktif || this.isciKapanisi) return;
    const is = this.kuyruk.shift();
    if (!is) {
      this.bostaZamanlayiciKur();
      return;
    }
    const { ses, ...siradaki } = is;

    this.bostaZamanlayiciTemizle();

    let proc: ChildProcess;
    try {
      proc = this.isciBaslat();
    } catch {
      siradaki.reject(new Error('dikte işçisi başlatılamadı'));
      this.bekleyenleriReddet(new Error('dikte işçisi başlatılamadı'));
      return;
    }

    const zamanlayici = setTimeout(() => {
      if (this.aktif?.id !== siradaki.id) return;
      const suresiniDolduran = this.aktif;
      this.aktif = undefined;
      suresiniDolduran.reject(new Error('dikte zaman aşımına uğradı'));
      this.isciOldur(proc);
      this.sonrakiIsiCalistir();
    }, this.zamanAsimiMs);
    zamanlayici.unref?.();

    this.aktif = {
      ...siradaki,
      zamanlayici,
      baslangicMs: Date.now(),
    };

    if (!proc.stdin || proc.stdin.destroyed) {
      clearTimeout(zamanlayici);
      this.aktif = undefined;
      siradaki.reject(new Error('dikte işçisi yanıt vermiyor'));
      this.isciOldur(proc);
      this.bekleyenleriReddet(new Error('dikte işçisi yanıt vermiyor'));
      return;
    }
    const satir = `${JSON.stringify({ id: siradaki.id, sesB64: ses.toString('base64'), komut: siradaki.komut, dil: siradaki.dil })}\n`;
    proc.stdin.write(satir, 'utf8');
  }

  private stdoutIsle(parca: string): void {
    this.stdoutTampon += parca;
    const satirlar = this.stdoutTampon.split('\n');
    this.stdoutTampon = satirlar.pop() ?? '';

    for (const ham of satirlar) {
      const satir = ham.trim();
      if (!satir) continue;
      let veri: unknown;
      try {
        veri = JSON.parse(satir);
      } catch {
        this.log(`geçersiz JSON satırı yoksayıldı: ${satir.slice(0, 120)}`);
        continue;
      }
      if (!objeMi(veri)) continue;
      const yanitId = veri.id === undefined || veri.id === null ? '' : String(veri.id);
      if (!this.aktif || yanitId !== this.aktif.id) {
        continue;
      }

      const tamamlanan = this.aktif;
      this.aktif = undefined;
      clearTimeout(tamamlanan.zamanlayici);

      if (typeof veri.hata === 'string' && veri.hata.trim().length > 0) {
        tamamlanan.reject(new Error(veri.hata.trim()));
      } else if (typeof veri.metin === 'string') {
        const sure = typeof veri.sure === 'number' && Number.isFinite(veri.sure)
          ? veri.sure
          : Number(((Date.now() - tamamlanan.baslangicMs) / 1000).toFixed(3));
        tamamlanan.resolve({ metin: veri.metin, sure });
      } else {
        tamamlanan.reject(new Error('dikte işçisi geçersiz yanıt döndürdü'));
      }

      this.sonrakiIsiCalistir();
    }
  }

  private stderrIsle(parca: string): void {
    this.stderrTampon += parca;
    const satirlar = this.stderrTampon.split('\n');
    this.stderrTampon = satirlar.pop() ?? '';
    for (const ham of satirlar) {
      const satir = ham.trim();
      if (satir) this.log(satir);
    }
  }

  private bekleyenleriReddet(hata: Error): void {
    if (this.aktif) {
      const aktif = this.aktif;
      this.aktif = undefined;
      clearTimeout(aktif.zamanlayici);
      aktif.reject(hata);
    }
    while (this.kuyruk.length > 0) {
      const is = this.kuyruk.shift()!;
      is.reject(hata);
    }
  }

  private bostaZamanlayiciKur(): void {
    this.bostaZamanlayiciTemizle();
    if (this.kapali || !this.isci || this.aktif || this.kuyruk.length > 0) return;
    if (this.bostaKapatMs <= 0) return;

    this.bostaZamanlayici = setTimeout(() => {
      this.bostaZamanlayici = undefined;
      if (!this.aktif && this.kuyruk.length === 0 && this.isci) {
        this.log('boşta kalma süresi doldu, işçi kapatılıyor');
        this.isciOldur(this.isci);
      }
    }, this.bostaKapatMs);
    this.bostaZamanlayici.unref?.();
  }

  private bostaZamanlayiciTemizle(): void {
    if (this.bostaZamanlayici) {
      clearTimeout(this.bostaZamanlayici);
      this.bostaZamanlayici = undefined;
    }
  }
}
