import { spawn, type ChildProcessByStdio } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { Readable, Writable } from 'node:stream';
import { cleanEnv } from './runner/env.ts';

type Surec = ChildProcessByStdio<Writable, Readable, null>;
type Yanit = Record<string, unknown>;
type Is = {
  id: string;
  veri: string;
  eylem: string;
  denetle: boolean;
  signal?: AbortSignal;
  bitir: (hata?: IsciHatasi, yanit?: Yanit) => void;
};

export class IsciHatasi extends Error {
  constructor(readonly kod: 'iptal' | 'zaman_asimi' | 'gecersiz_json' | 'calistirma_hatasi') {
    super(kod);
  }
}

function gecerli(is: Is, r: Yanit): boolean {
  if (r?.ok === false) return typeof r.kod === 'string' && typeof r.hata === 'string';
  if (r?.denetim === true) return ['yaz', 'tus'].includes(is.eylem) && typeof r.kimlik === 'string'
    && typeof r.terminal === 'boolean' && typeof r.surec === 'string' && typeof r.pencere === 'string';
  if (is.denetle || r?.ok !== true) return false;
  switch (is.eylem) {
    case 'pencereler': return Array.isArray(r.pencereler);
    case 'incele': return Array.isArray(r.ogeler) && !!r.pencere && typeof r.pencere === 'object';
    case 'tikla': return typeof r.degisti === 'boolean' && typeof r.yontem === 'string' && typeof r.hedef === 'string';
    case 'yaz': return typeof r.uzunluk === 'number' && typeof r.yontem === 'string';
    case 'tus': return typeof r.kisayol === 'string';
    case 'ses': return typeof r.seviye === 'number' && typeof r.sessiz === 'boolean';
    default: return false;
  }
}

// Tek istek uçuşta. Kuyruktakiler henüz boruya yazılmadığı için işçiyi
// öldürmek sadece etkin isteği iptal eder. Gönderilmiş iş asla tekrarlanmaz.
export class PcIsci {
  private surec?: Surec;
  private bos?: NodeJS.Timeout;
  private aktif?: Is;
  private readonly kuyruk = new Set<Is>();

  constructor(private readonly baslat: () => Surec, private readonly bosMs = 180_000) {}

  calistir(istek: { eylem: string; denetle?: boolean }, sureMs: number, signal?: AbortSignal): Promise<Yanit> {
    if (signal?.aborted) return Promise.reject(new IsciHatasi('iptal'));
    return new Promise((coz, red) => {
      const is: Is = {
        id: randomUUID(),
        veri: Buffer.from(JSON.stringify(istek)).toString('base64'),
        eylem: istek.eylem,
        denetle: !!istek.denetle,
        signal,
        bitir: (hata, yanit) => {
          clearTimeout(saat);
          signal?.removeEventListener('abort', iptal);
          this.kuyruk.delete(is);
          if (this.aktif === is) {
            this.aktif = undefined;
            if (hata) this.kapat();
          }
          if (hata) red(hata);
          else coz(yanit!);
          this.siradaki();
        },
      };
      const iptal = () => is.bitir(new IsciHatasi('iptal'));
      const saat = setTimeout(() => is.bitir(new IsciHatasi('zaman_asimi')), sureMs);
      signal?.addEventListener('abort', iptal, { once: true });
      this.kuyruk.add(is);
      this.siradaki();
    });
  }

  private siradaki(): void {
    if (this.aktif) return;
    clearTimeout(this.bos);
    const is = this.kuyruk.values().next().value;
    if (!is) {
      if (this.surec) this.bos = setTimeout(this.kapat, this.bosMs).unref();
      return;
    }
    // Aynı "dur" bekleyenleri de iptal eder: sıradaki bir an bile gönderilmez.
    if (is.signal?.aborted) return is.bitir(new IsciHatasi('iptal'));
    this.aktif = is;
    try {
      if (!this.surec) this.ac();
      this.surec!.stdin.write(is.id + ' ' + is.veri + '\n');
    } catch {
      is.bitir(new IsciHatasi('calistirma_hatasi'));
    }
  }

  private readonly kapat = (): void => {
    const p = this.surec;
    this.surec = undefined;
    clearTimeout(this.bos);
    process.off('exit', this.kapat);
    if (p) {
      p.kill();
      p.stdin.destroy();
      p.stdout.destroy();
    }
  };

  private ac(): void {
    const p = this.surec = this.baslat();
    process.once('exit', this.kapat);
    // Yalnız etkin isteklerin zamanlayıcıları Node'u hayatta tutsun.
    p.unref();
    for (const pipe of [p.stdin, p.stdout]) (pipe as { unref?: () => void }).unref?.();
    const hata = (kod: IsciHatasi['kod']) => {
      if (this.surec !== p) return;
      if (this.aktif) this.aktif.bitir(new IsciHatasi(kod));
      else this.kapat();
    };
    const koptu = () => hata('calistirma_hatasi');
    p.on('error', koptu).on('exit', koptu);
    p.stdin.on('error', koptu);
    p.stdout.on('error', koptu).on('end', koptu);
    let tampon = '';
    p.stdout.setEncoding('utf8').on('data', (parca: string) => {
      if (this.surec !== p) return;
      tampon += parca;
      const son = tampon.indexOf('\n');
      const is = this.aktif;
      if (!is || tampon.length > 2 * 1024 * 1024) return hata('gecersiz_json');
      if (son < 0) return;
      if (son !== tampon.length - 1) return hata('gecersiz_json');
      try {
        const r = JSON.parse(tampon);
        tampon = '';
        if (r.id !== is.id || r.eylem !== is.eylem || !gecerli(is, r.sonuc)) return hata('gecersiz_json');
        is.bitir(undefined, r.sonuc);
      } catch {
        hata('gecersiz_json');
      }
    });
  }
}

export function uiIscisi(betik: string): PcIsci {
  return new PcIsci(() => spawn('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', betik, '-SunucuPid', String(process.pid),
  ], { windowsHide: true, env: cleanEnv(), stdio: ['pipe', 'pipe', 'ignore'] }));
}
