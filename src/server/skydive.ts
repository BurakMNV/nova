// Open Skydive köprüsü (github.com/Valen-Team/open-skydive, Apache-2.0): kod alınmadı, yalnız yerel protokolü konuşulur.
// Skydive ayarında "Allow local MCP auto-discovery" açıkken kullanıcıya özel bridge.json yazar; oradaki
// adlandırılmış kanal (ya da eski sürümde 127.0.0.1 portu) üzerinden paylaşılan alana bakar ve eylem gönderir.
// Tıklama, yazma ve tuş için onayı Skydive'ın kendisi sorar; Nova bu onayı veremez ve atlayamaz.
import { existsSync, lstatSync, readFileSync, statSync } from 'node:fs';
import { request } from 'node:http';
import { homedir } from 'node:os';
import path from 'node:path';
import { BilgisayarUiHatasi } from './bilgisayar-ui.ts';
import { configGuncelle, VERI_KOKU } from './config.ts';

export const SKYDIVE_ZAMAN_ASIMI_MS = 10_000;
const AZAMI_YANIT_BAYT = 25 * 1024 * 1024;
const PIPE_RE = /^\\\\\.\\pipe\\open-skydive-[A-Za-z0-9._-]{8,128}$/;

export type SkydiveEylem =
  | { name: 'click' | 'doubleClick' | 'rightClick'; x: number; y: number; review?: string }
  | { name: 'scroll'; dy: number; x?: number; y?: number }
  | { name: 'type'; text: string; review?: string }
  | { name: 'key'; key: string; review?: string };

export type SkydiveHal =
  | 'hazir' | 'kurulu_degil' | 'kopru_kapali' | 'ulasilamiyor' | 'paylasim_yok' | 'yalniz_isaret' | 'prova' | 'mesgul';

export interface SkydiveDurumu {
  hal: SkydiveHal;
  /** Skydive görev evresi: idle, thinking, running, review, paused, done, error. */
  faz?: string;
}

export const SKYDIVE_MESAJ: Readonly<Record<SkydiveHal, string>> = {
  hazir: 'Skydive bağlı ve hazır.',
  kurulu_degil: 'Open Skydive bu bilgisayarda kurulu değil.',
  kopru_kapali: 'Skydive açık değil ya da yerel MCP bulma ayarı kapalı.',
  ulasilamiyor: 'Skydive yanıt vermiyor. Skydive\'ı kapatıp yeniden aç.',
  paylasim_yok: 'Skydive ekranı paylaşmıyor. Skydive\'da Control desktop ile bir alan seç.',
  yalniz_isaret: 'Skydive\'da Guide only açık, bu yüzden tıklayamıyorum.',
  prova: 'Skydive prova modunda, gerçek tıklama yapmıyor.',
  mesgul: 'Skydive şu an başka bir iş yapıyor.',
};

interface Adres { socketPath?: string; port?: number; token: string; sessionId?: string }

export interface SkydiveSecenek {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  klasor?: string;
  exe?: string;
  zamanAsimiMs?: number;
}

function surecCanli(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (hata) {
    return (hata as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export class SkydiveKoprusu {
  readonly exe: string;
  private readonly platform: NodeJS.Platform;
  private readonly klasor: string;
  private readonly zamanAsimiMs: number;

  constructor(secenek: SkydiveSecenek = {}) {
    const env = secenek.env ?? process.env;
    this.platform = secenek.platform ?? process.platform;
    const yerel = env.LOCALAPPDATA?.trim() || path.join(homedir(), 'AppData', 'Local');
    this.klasor = secenek.klasor ?? (env.SKYDIVE_MCP_DIR?.trim() || path.join(yerel, 'open-skydive', 'mcp'));
    this.exe = secenek.exe ?? path.join(yerel, 'Programs', 'Open Skydive', 'Open Skydive.exe');
    this.zamanAsimiMs = secenek.zamanAsimiMs ?? SKYDIVE_ZAMAN_ASIMI_MS;
  }

  /** Başka klasöre kurulmuşsa exe görünmez ama bir kez açıldıysa veri klasörü vardır. */
  private varMi(): boolean {
    return this.kurulu() || existsSync(this.klasor);
  }

  kurulu(): boolean {
    return existsSync(this.exe);
  }

  /** bridge.json her çağrıda yeniden okunur: Skydive yeniden açılınca kanal ve belirteç değişir. */
  private adresOku(): Adres | undefined {
    try {
      const dosya = path.join(this.klasor, 'bridge.json');
      const bilgi = lstatSync(dosya);
      if (!bilgi.isFile() || bilgi.size > 4096) return undefined;
      const k = JSON.parse(readFileSync(dosya, 'utf8')) as Record<string, unknown>;
      if (typeof k.token !== 'string' || !/^[\x21-\x7e]{32,256}$/.test(k.token)) return undefined;
      if (typeof k.pid !== 'number' || !Number.isInteger(k.pid) || k.pid <= 0 || !surecCanli(k.pid)) return undefined;
      if (typeof k.expiresAt === 'string' && Date.parse(k.expiresAt) <= Date.now()) return undefined;
      if (k.transport === 'ipc') {
        if (typeof k.socketPath !== 'string' || typeof k.sessionId !== 'string') return undefined;
        // Belirteç yalnız Skydive'ın kendi yerel kanalına gider.
        const uygun = this.platform === 'win32'
          ? PIPE_RE.test(k.socketPath)
          : path.dirname(path.resolve(k.socketPath)) === path.resolve(this.klasor);
        return uygun ? { socketPath: k.socketPath, token: k.token, sessionId: k.sessionId } : undefined;
      }
      if (typeof k.port !== 'number' || !Number.isInteger(k.port) || k.port < 1 || k.port > 65535) return undefined;
      return { port: k.port, token: k.token };
    } catch {
      return undefined;
    }
  }

  private cagir(metot: 'GET' | 'POST', yol: string, govde?: unknown, signal?: AbortSignal): Promise<Record<string, unknown>> {
    const adres = this.adresOku();
    if (!adres) return Promise.reject(new BilgisayarUiHatasi(409, SKYDIVE_MESAJ.kopru_kapali, 'skydive_kopru_kapali'));
    const veri = govde === undefined ? undefined : JSON.stringify(govde);
    const sure = AbortSignal.timeout(this.zamanAsimiMs);
    return new Promise((coz, red) => {
      const ulasilamadi = () => red(signal?.aborted
        ? signal.reason
        : new BilgisayarUiHatasi(504, SKYDIVE_MESAJ.ulasilamiyor, 'skydive_ulasilamiyor'));
      const istek = request({
        ...(adres.socketPath ? { socketPath: adres.socketPath } : { host: '127.0.0.1', port: adres.port }),
        method: metot,
        path: yol,
        agent: false,
        signal: signal ? AbortSignal.any([signal, sure]) : sure,
        headers: {
          authorization: `Bearer ${adres.token}`,
          connection: 'close',
          ...(adres.sessionId ? { 'x-skydive-session': adres.sessionId } : {}),
          ...(veri ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(veri) } : {}),
        },
      }, (yanit) => {
        const parcalar: Buffer[] = [];
        let boyut = 0;
        yanit.on('data', (p: Buffer) => {
          boyut += p.length;
          if (boyut > AZAMI_YANIT_BAYT) istek.destroy();
          else parcalar.push(p);
        });
        yanit.on('error', ulasilamadi);
        yanit.on('aborted', ulasilamadi);
        yanit.on('end', () => {
          let sonuc: Record<string, unknown>;
          try {
            sonuc = JSON.parse(Buffer.concat(parcalar).toString('utf8')) as Record<string, unknown>;
          } catch {
            ulasilamadi();
            return;
          }
          // Skydive'ın hata metni Çince gelir; kullanıcıya kendi açıklamamız döner.
          if ((yanit.statusCode ?? 0) !== 200) {
            red(new BilgisayarUiHatasi(502, 'Skydive bu adımı kabul etmedi.', 'skydive_reddetti'));
          } else coz(sonuc);
        });
      });
      istek.on('error', ulasilamadi);
      istek.end(veri);
    });
  }

  async durum(signal?: AbortSignal): Promise<SkydiveDurumu> {
    if (!this.adresOku()) return { hal: this.varMi() ? 'kopru_kapali' : 'kurulu_degil' };
    let d: Record<string, unknown>;
    try {
      d = await this.cagir('GET', '/v1/status', undefined, signal);
    } catch (hata) {
      if (signal?.aborted) throw hata;
      return { hal: 'ulasilamiyor' };
    }
    const faz = typeof d.phase === 'string' ? d.phase : 'idle';
    const hal: SkydiveHal = d.sharing !== true || d.suspended === true ? 'paylasim_yok'
      : d.guide === true ? 'yalniz_isaret'
        : d.dryRun === true ? 'prova'
          : ['thinking', 'running', 'review'].includes(faz) ? 'mesgul' : 'hazir';
    return { hal, faz };
  }

  /** Yalnız kullanıcının Skydive'da paylaştığı alan; gizlenen uygulamaları Skydive karartır. */
  async gozle(signal?: AbortSignal): Promise<{ mime: string; veri: string }> {
    const { image } = await this.cagir('GET', '/v1/observe', undefined, signal);
    const m = typeof image === 'string' ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(image) : null;
    if (!m) throw new BilgisayarUiHatasi(502, 'Skydive ekran görüntüsü vermedi.', 'skydive_goruntu_yok');
    return { mime: m[1]!, veri: m[2]! };
  }

  /** Eylemi Skydive'a verir ve hemen döner; bitişi `durum().faz` ile izlenir. */
  async yap(eylemler: SkydiveEylem[], amac: string, signal?: AbortSignal): Promise<string> {
    const sonuc = await this.cagir('POST', '/v1/act', { actions: eylemler, goal: amac.slice(0, 200) }, signal);
    const faz = (sonuc.state as { phase?: unknown } | undefined)?.phase;
    return typeof faz === 'string' ? faz : 'running';
  }

  async dur(): Promise<void> {
    await this.cagir('POST', '/v1/stop', { clear: true });
  }
}

let onbellek: { dosya: string; mtime: number; acik: boolean } | undefined;

/** config.json `skydive.acik`: ekran görüntüsü Gemini'ye gittiği için varsayılan kapalı, Ayarlar → Skydive'dan açılır. */
export function skydiveAcikMi(dosya = path.join(VERI_KOKU, 'config.json')): boolean {
  try {
    const mtime = statSync(dosya).mtimeMs;
    if (onbellek?.dosya !== dosya || onbellek.mtime !== mtime) {
      onbellek = { dosya, mtime, acik: JSON.parse(readFileSync(dosya, 'utf8'))?.skydive?.acik === true };
    }
    return onbellek.acik;
  } catch {
    return false;
  }
}

export function skydiveAcikYaz(acik: boolean, dosya = path.join(VERI_KOKU, 'config.json')): void {
  configGuncelle(dosya, (ayar) => { ayar.skydive = { acik }; });
  onbellek = undefined;
}
