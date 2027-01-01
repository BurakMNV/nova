// Nova'ya gömülü Skydive motoru (skydive-motor/, Open Skydive v0.6.6, Apache-2.0). Ayrı program kurulmaz:
// Nova motoru iş başlayınca kendi alt süreci olarak açar, onayı kendi kartında sorar, iş bitince kapatır.
import { fork, type ChildProcess } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { cleanEnv } from './runner/env.ts';
import { statSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BilgisayarUiHatasi } from './bilgisayar-ui.ts';
import { configGuncelle, VERI_KOKU } from './config.ts';

export const SKYDIVE_ZAMAN_ASIMI_MS = 10_000;
const MOTOR = fileURLToPath(new URL('./skydive-motor/motor.mjs', import.meta.url));

export type SkydiveEylem =
  | { name: 'click' | 'doubleClick' | 'rightClick'; x: number; y: number }
  | { name: 'scroll'; dy: number; x?: number; y?: number }
  | { name: 'type'; text: string }
  | { name: 'key'; key: string };

/** idle: onaylanmadı ya da durduruldu; paused: kontrolü kullanıcı aldı; yasak: öndeki pencere artık dokunulmaz. */
export type SkydiveFaz = 'idle' | 'running' | 'review' | 'paused' | 'yasak' | 'degisti' | 'done' | 'error';
export type SkydiveHal = 'hazir' | 'desteklenmiyor' | 'acilmadi' | 'mesgul';
export interface SkydiveDurumu { hal: SkydiveHal; faz: SkydiveFaz }

export const SKYDIVE_MESAJ: Readonly<Record<SkydiveHal, string>> = {
  hazir: 'Ekran kontrolü hazır.',
  desteklenmiyor: 'Ekranda iş yapma şimdilik yalnız Windows\'ta çalışır.',
  acilmadi: 'Ekran kontrolü açılamadı. Nova\'yı kapatıp yeniden aç.',
  mesgul: 'Ekranda başka bir adım sürüyor.',
};

type Yanit = Record<string, unknown> & { id?: number; olay?: string; tamam?: boolean; kod?: string };
export type MotorSureci = Pick<ChildProcess, 'send' | 'kill' | 'on' | 'connected' | 'disconnect'>;

export interface SkydiveSecenek {
  platform?: NodeJS.Platform;
  /** Testte sahte motor. */
  baslat?: () => MotorSureci;
  zamanAsimiMs?: number;
}

export interface OnPencere { baslik: string; surec: string; kimlik?: string }
type UygunMu = (pencere: OnPencere) => boolean | Promise<boolean | 'degisti'>;
interface Onay { no: number; amac: string; eylemler: SkydiveEylem[]; uygunMu: UygunMu; son: number }
const pencereCoz = (y: Yanit): OnPencere => ({
  baslik: String(y.baslik ?? ''), surec: String(y.surec ?? ''),
  kimlik: typeof y.kimlik === 'string' ? y.kimlik : undefined,
});

/** Harfler tek tek gider; uzun metin adımın süresini uzatır. */
export const yaziSuresiMs = (eylemler: readonly SkydiveEylem[]) => eylemler.reduce((n, e) => n + (e.name === 'type' ? e.text.length * 30 : 0), 0);

export class SkydiveMotoru {
  private surec?: MotorSureci;
  private acilis?: Promise<void>;
  private readonly bekleyen = new Map<number, { coz: (y: Yanit) => void; red: (h: Error) => void }>();
  private sira = 0;
  // Sunucu yeniden başlasa da eski panelin ilk kartı yeni işle eşleşmesin.
  private onayNo = randomInt(1, 2 ** 47);
  private adimNo = 0;
  private faz: SkydiveFaz = 'idle';
  private onay?: Onay;
  private readonly platform: NodeJS.Platform;
  /** Kullanıcı herhangi bir uygulamada iki kez Esc'e basınca. */
  onEsc?: () => void;

  constructor(private readonly s: SkydiveSecenek = {}) {
    this.platform = s.platform ?? process.platform;
  }

  private ac(): Promise<void> {
    if (this.acilis) return this.acilis;
    const surec = this.s.baslat?.() ?? fork(MOTOR, [], { env: cleanEnv(), execArgv: [], stdio: 'ignore', windowsHide: true } as Parameters<typeof fork>[2]);
    this.surec = surec;
    const acilis = new Promise<void>((coz, red) => {
      const sure = setTimeout(() => { red(new Error('zaman aşımı')); if (this.surec === surec) this.kapat(); }, this.s.zamanAsimiMs ?? SKYDIVE_ZAMAN_ASIMI_MS);
      const bitti = () => {
        clearTimeout(sure);
        red(new Error('motor kapandı'));
        if (this.surec !== surec) return;
        this.surec = undefined;
        this.acilis = undefined;
        if (this.faz === 'running') this.faz = 'error';
        for (const b of this.bekleyen.values()) b.red(new BilgisayarUiHatasi(504, SKYDIVE_MESAJ.acilmadi, 'skydive_acilmadi'));
        this.bekleyen.clear();
      };
      surec.on('error', bitti);
      surec.on('exit', bitti);
      surec.on('message', (ham) => {
        if (this.surec !== surec) return; // kapatılan motordan geç gelen ileti yeni işe karışmasın
        const y = ham as Yanit;
        if (y.olay === 'hazir') { clearTimeout(sure); coz(); return; }
        if (y.olay === 'esc') { this.onEsc?.(); return; }
        const b = this.bekleyen.get(Number(y.id));
        this.bekleyen.delete(Number(y.id));
        b?.coz(y);
      });
    });
    this.acilis = acilis;
    return acilis;
  }

  private async cagir(komut: string, girdi: Record<string, unknown> = {}, signal?: AbortSignal, sureMs = this.s.zamanAsimiMs ?? SKYDIVE_ZAMAN_ASIMI_MS): Promise<Yanit> {
    signal?.throwIfAborted();
    try { await this.ac(); } catch { throw new BilgisayarUiHatasi(504, SKYDIVE_MESAJ.acilmadi, 'skydive_acilmadi'); }
    signal?.throwIfAborted();
    const surec = this.surec;
    if (!surec?.connected) throw new BilgisayarUiHatasi(504, SKYDIVE_MESAJ.acilmadi, 'skydive_acilmadi');
    const id = ++this.sira;
    return await new Promise<Yanit>((coz, red) => {
      const birak = () => { clearTimeout(sure); signal?.removeEventListener('abort', iptal); this.bekleyen.delete(id); };
      const iptal = () => { birak(); red(signal!.reason as Error); };
      const sure = setTimeout(() => {
        birak();
        if (this.surec === surec) this.kapat(); // donan motor arkada tıklamaya devam etmesin
        red(new BilgisayarUiHatasi(504, SKYDIVE_MESAJ.acilmadi, 'skydive_acilmadi'));
      }, sureMs);
      signal?.addEventListener('abort', iptal, { once: true });
      this.bekleyen.set(id, { coz: (y) => { birak(); coz(y); }, red: (h) => { birak(); red(h); } });
      try {
        surec.send({ id, komut, ...girdi });
      } catch {
        birak();
        red(new BilgisayarUiHatasi(504, SKYDIVE_MESAJ.acilmadi, 'skydive_acilmadi'));
      }
    });
  }

  async durum(signal?: AbortSignal): Promise<SkydiveDurumu> {
    if (this.platform !== 'win32') return { hal: 'desteklenmiyor', faz: this.faz };
    let iptal: (() => void) | undefined;
    try {
      // "dur" motorun açılmasını beklemez.
      await Promise.race([this.ac(), new Promise<never>((_, red) => {
        iptal = () => red(signal!.reason as Error);
        if (signal?.aborted) iptal();
        signal?.addEventListener('abort', iptal, { once: true });
      })]);
    } catch {
      signal?.throwIfAborted();
      return { hal: 'acilmadi', faz: this.faz };
    } finally {
      if (iptal) signal?.removeEventListener('abort', iptal);
    }
    return { hal: this.faz === 'running' || this.faz === 'review' ? 'mesgul' : 'hazir', faz: this.faz };
  }

  /** Kimlik verilirse öndeki değil, arkada kalmış o pencere. */
  async pencere(signal?: AbortSignal, kimlik?: string): Promise<OnPencere & { girdiMs?: number }> {
    const y = await this.cagir('pencere', kimlik ? { kimlik } : {}, signal);
    if (!y.tamam) throw new BilgisayarUiHatasi(502, 'Öndeki pencere okunamadı.', 'skydive_pencere_yok');
    return { ...pencereCoz(y), ...(typeof y.girdiMs === 'number' ? { girdiMs: y.girdiMs } : {}) };
  }

  async fareBos(signal: AbortSignal): Promise<boolean> {
    const y = await this.cagir('fare', {}, signal);
    return y.tamam === true && y.bos === true;
  }

  /** Ön plandaki pencerenin bulunduğu ekran ve o andaki pencere. Görüntü diske yazılmaz. */
  async gozle(signal?: AbortSignal, kimlik?: string): Promise<{ mime: string; veri: string; pencereler?: OnPencere[]; alan?: { x: number; y: number; en: number; boy: number } } & OnPencere> {
    const y = await this.cagir('gozle', kimlik ? { kimlik } : {}, signal);
    if (!y.tamam || !y.surec || typeof y.veri !== 'string' || !Array.isArray(y.pencereler)) {
      throw new BilgisayarUiHatasi(502, 'Pencereleri doğrulayamadım. Görüntü göndermedim.', 'skydive_goruntu_yok');
    }
    return { mime: String(y.mime), veri: y.veri, ...pencereCoz(y),
      pencereler: y.pencereler as OnPencere[] | undefined,
      alan: y.alan as { x: number; y: number; en: number; boy: number } | undefined };
  }

  /** `uygunMu` onaydan sonra, tıklamadan hemen önce öndeki pencereyle sorulur (sayfa bu arada bankaya geçmiş olabilir). Hemen döner; bitişi `durum().faz` ile izlenir. `onayGerek` ise kullanıcı Nova'nın kartında onaylayana dek hiçbir şey yapmaz. */
  async yap(eylemler: SkydiveEylem[], amac: string, onayGerek: boolean, uygunMu: UygunMu = () => true, onayMs = 90_000): Promise<SkydiveFaz> {
    if (this.faz === 'running' || this.faz === 'review') throw new BilgisayarUiHatasi(409, SKYDIVE_MESAJ.mesgul, 'skydive_mesgul');
    if (onayGerek) {
      this.onay = { no: ++this.onayNo, amac, eylemler, uygunMu, son: Date.now() + onayMs };
      this.faz = 'review';
    } else this.yurut(eylemler, uygunMu);
    return this.faz;
  }

  private yurut(eylemler: SkydiveEylem[], uygunMu: UygunMu): void {
    this.faz = 'running';
    // "dur"dan sonra başlayan başka bir adımın evresine dokunma.
    const adim = ++this.adimNo;
    const suruyor = () => this.faz === 'running' && this.adimNo === adim;
    void (async () => {
      const uygun = await uygunMu(await this.pencere());
      if (!suruyor()) return;
      if (uygun === 'degisti') { this.faz = 'degisti'; return; }
      if (!uygun) { this.faz = 'yasak'; return; }
      // Yalnız onay beklenmişse motora görüntüsüz bir fare/klavye isteği gitmez.
      if (eylemler.length === 0) { this.faz = 'done'; return; }
      const y = await this.cagir('yap', { eylemler }, undefined, 60_000 + yaziSuresiMs(eylemler));
      if (!suruyor()) return;
      this.faz = y.tamam ? 'done' : y.kod === 'pencere_degisti' ? 'degisti' : y.kod === 'kullanici' ? 'paused' : y.kod === 'durduruldu' ? 'idle' : 'error';
    })().catch(() => { if (suruyor()) this.faz = 'error'; });
  }

  bekleyenOnay(): { no: number; amac: string } | undefined {
    return this.onay && { no: this.onay.no, amac: this.onay.amac };
  }

  /** Yalnız kullanıcının kartındaki düğmeden çağrılır; numara eski bir kartın yeni adımı onaylamasını önler. */
  onayla(no: number, kabul: boolean): boolean {
    const onay = this.onay;
    if (this.faz !== 'review' || onay?.no !== no || Date.now() >= onay.son) return false;
    this.onay = undefined;
    if (kabul) this.yurut(onay.eylemler, onay.uygunMu);
    else this.faz = 'idle';
    return true;
  }

  async dur(): Promise<void> {
    this.onay = undefined;
    this.faz = 'idle';
    if (this.surec?.connected) this.surec.send({ id: ++this.sira, komut: 'dur' });
  }

  kapat(): void {
    const surec = this.surec;
    this.onay = undefined;
    this.faz = 'idle';
    if (!surec) return;
    this.surec = undefined;
    this.acilis = undefined;
    for (const b of this.bekleyen.values()) b.red(new BilgisayarUiHatasi(504, SKYDIVE_MESAJ.acilmadi, 'skydive_acilmadi'));
    this.bekleyen.clear();
    // Bağlantı kopunca motor basılı düğmeyi bırakıp çıkar; çıkmazsa öldürülür.
    if (surec.connected) surec.disconnect();
    const zorla = setTimeout(() => surec.kill(), 1000);
    zorla.unref();
    surec.on('exit', () => clearTimeout(zorla));
  }
}

let onbellek: { dosya: string; mtime: number; acik: boolean } | undefined;

/** config.json `skydive.acik`: ekran görüntüsü Gemini'ye gittiği için varsayılan kapalı, Ayarlar → Ekran kontrolü'nden açılır. */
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
