// Sahte tarayıcı ortamı + gerçek public/alice.js + gerçek Gemini Live WebSocket +
// gerçek sunucu modülleri (AliceServisi, BilgisayarKatalogServisi, BilgisayarUi,
// EkranGoreviServisi, geminiBeyin, sozDenetle).
// Yalnız bilgisayar (SanalBilgisayar) sahtedir.
import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AliceServisi } from '../../src/server/alice.ts';
import { asistanAyarOku } from '../../src/server/asistan-ayar.ts';
import { operatorSesi } from './operator-sesi.mts';
import {
  beyinBilgisayarTanimi,
  BilgisayarKatalogHatasi,
  BilgisayarKatalogServisi,
} from '../../src/server/bilgisayar-katalog.ts';
import { BilgisayarUiHatasi, uiIptali } from '../../src/server/bilgisayar-ui.ts';
import { EkranGoreviServisi, KATALOG_DISI } from '../../src/server/ekran-gorevi.ts';
import { KaynakKilidi } from '../../src/server/kaynak-kilidi.ts';
import { beyinAraclari, geminiBeyin } from '../../src/server/nova-beyin.ts';
type SozKarari = any; const SozGirdisi: any = { parse: (x: any) => x }; const sozDenetle = async (_: any): Promise<any> => ({ eksik: false });
import { SpotifyCalHatasi } from '../../src/server/spotify-cal.ts';
import type { SanalBilgisayar } from './sanal-pc.mts';

const GercekWebSocket = globalThis.WebSocket;
/** NOVA_IZ=1: modelle alışverişin saniyeli dökümü. */
const izBasi = performance.now();
const izle = (s: string) => { if (process.env.NOVA_IZ) process.stderr.write(`${((performance.now() - izBasi) / 1000).toFixed(2)} ${s}\n`); };
/** Varsayılan: söz mikrofondan gerçek ses olarak gider, Nova'nın sesi gerçek süresince çalar. NOVA_YAZIYLA=1 eski hızlı yol. */
export const SESLI = process.env.NOVA_YAZIYLA !== '1';
/** Nova'nın o an çalan sesinin biteceği an (performance.now). */
let calmaBitisi = 0;

export interface AracKaydi {
  zamanMs: number;
  arac: string;
  istek: unknown;
  sonuc: unknown;
  hata?: string;
}

export interface SozDenetimKaydi {
  zamanMs: number;
  soz: string;
  yanit: string;
  aracSayisi: number;
  karar: SozKarari;
}

export interface TurKaydi {
  soz: string;
  sureSn: number;
  baslatmaSayisi: number;
  araclar: AracKaydi[];
  sozDenetimleri: SozDenetimKaydi[];
  ekranAdimlari: string[];
  novaDedi: string;
  duyulan?: string;
  duyurular: string[];
  canliDuyuruIstekleri?: string[];
  onayKartiAcik: boolean;
  canliAcik: boolean;
  kotaHatasi?: string;
}

class SahteHedef {
  readonly dinleyiciler = new Map<string, Array<{ fn: (...args: unknown[]) => void; capture: boolean }>>();

  addEventListener(tur: string, fn: (...args: unknown[]) => void, opt?: boolean | { capture?: boolean }) {
    const capture = typeof opt === 'boolean' ? opt : Boolean(opt?.capture);
    const liste = this.dinleyiciler.get(tur) ?? [];
    liste.push({ fn, capture });
    this.dinleyiciler.set(tur, liste);
  }

  removeEventListener(tur: string, fn: (...args: unknown[]) => void, opt?: boolean | { capture?: boolean }) {
    const capture = typeof opt === 'boolean' ? opt : Boolean(opt?.capture);
    const liste = this.dinleyiciler.get(tur);
    if (!liste) return;
    this.dinleyiciler.set(tur, liste.filter((k) => !(k.fn === fn && k.capture === capture)));
  }

  dispatchEvent(olay: { type?: string }) {
    const tur = olay.type ?? '';
    for (const { fn } of [...(this.dinleyiciler.get(tur) ?? [])]) fn(olay);
    return true;
  }

  tetikle(tur: string, olay: Record<string, unknown> = {}) {
    for (const { fn } of [...(this.dinleyiciler.get(tur) ?? [])]) fn({ type: tur, ...olay });
  }
}

class SahteEleman extends SahteHedef {
  id = '';
  type = '';
  className = '';
  hidden = false;
  disabled = false;
  checked = false;
  value = '';
  title = '';
  textContent = '';
  scrollTop = 0;
  isConnected = true;
  readonly style: Record<string, string> = {};
  readonly dataset: Record<string, string> = {};
  readonly nitelikler = new Map<string, string>();
  readonly cocuklar = new Set<unknown>();

  setAttribute(ad: string, deger: string) { this.nitelikler.set(ad, deger); }
  getAttribute(ad: string) { return this.nitelikler.get(ad) ?? null; }
  contains(cocuk: unknown) { return this.cocuklar.has(cocuk); }
  replaceChildren(...yeni: unknown[]) {
    this.cocuklar.clear();
    for (const c of yeni) this.cocuklar.add(c);
  }
  append(...yeni: unknown[]) { for (const c of yeni) this.cocuklar.add(c); }
  remove() { this.isConnected = false; }
  focus() {}
  setPointerCapture() {}
  scrollIntoView() {}
  querySelector() { return null; }
  matches() { return false; }
}

class SahteAudioContext {
  state: 'suspended' | 'running' | 'closed' = 'running';
  private readonly t0 = performance.now();
  get currentTime() { return (performance.now() - this.t0) / 1000; }
  destination = {};
  readonly audioWorklet = { addModule: async () => {} };

  resume() { this.state = 'running'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
  createBuffer(_ch: number, boyut: number, hiz: number) {
    return { duration: boyut / hiz, getChannelData: () => new Float32Array(boyut) };
  }
  createBufferSource() {
    const ctx = this;
    let saat: ReturnType<typeof setTimeout> | undefined;
    const kaynak = {
      buffer: null as unknown,
      onended: null as null | (() => void),
      connect() { return kaynak; },
      disconnect() {},
      start(ne = 0) {
        const sure = SESLI ? Math.max(0, ne - ctx.currentTime) * 1000 + ((kaynak.buffer as { duration?: number })?.duration ?? 0) * 1000 : 5;
        calmaBitisi = Math.max(calmaBitisi, performance.now() + sure);
        saat = setTimeout(() => kaynak.onended?.(), sure);
      },
      stop() { clearTimeout(saat); kaynak.onended = null; calmaBitisi = performance.now(); },
    };
    return kaynak;
  }
  createAnalyser() {
    return {
      fftSize: 512,
      smoothingTimeConstant: 0.72,
      connect(h: unknown) { return h; },
      disconnect() {},
      getFloatTimeDomainData(d: Float32Array) { d.fill(0); },
      getByteFrequencyData(d: Uint8Array) { d.fill(0); },
    };
  }
  createMediaStreamSource() {
    return { connect() {}, disconnect() {} };
  }
  createOscillator() {
    return {
      frequency: { value: 0 },
      onended: null as null | (() => void),
      connect(h: unknown) { return h; },
      disconnect() {},
      start() {},
      stop() {},
    };
  }
  createGain() {
    return {
      gain: {
        value: 1,
        cancelScheduledValues() {},
        setValueAtTime() {},
        linearRampToValueAtTime() {},
        exponentialRampToValueAtTime() {},
      },
      connect(h: unknown) { return h; },
      disconnect() {},
    };
  }
}

class SahteWorkletNode {
  static ornekler: SahteWorkletNode[] = [];
  readonly port = {
    onmessage: null as null | ((olay: { data: { veri: ArrayBuffer; rms: number } }) => void),
    close() {},
  };
  constructor() { SahteWorkletNode.ornekler.push(this); }
  disconnect() {}
}

export function kotaHatasiMi(metin: string): boolean {
  return /\b(?:1011|1008|429|quota|resource[ _-]exhausted|rate[ _-]limit|overloaded|internal error|service unavailable|unavailable|503)\b/i.test(metin);
}

interface WsGozlem {
  onYeni: () => void;
  onSetupComplete: () => void;
  onServerMesaj: (mesaj: Record<string, unknown>) => void;
  onKapanis: (kod: number, neden: string) => void;
  onGiden: (mesaj: Record<string, unknown>) => void;
}

class IzleyiciWebSocket extends SahteHedef {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static son?: IzleyiciWebSocket;
  static tumu: IzleyiciWebSocket[] = [];
  static gozlem?: WsGozlem;

  readonly gercek: WebSocket;
  binaryType = 'arraybuffer';
  kapandi = false;
  private zorlaKopuk = false;

  constructor(url: string) {
    super();
    IzleyiciWebSocket.son = this;
    IzleyiciWebSocket.tumu.push(this);
    IzleyiciWebSocket.gozlem?.onYeni();
    this.gercek = new GercekWebSocket(url);
    this.gercek.binaryType = 'arraybuffer';
    this.gercek.addEventListener('open', () => {
      if (this.zorlaKopuk) return;
      this.tetikle('open');
    });
    this.gercek.addEventListener('message', async (ev: MessageEvent) => {
      if (this.zorlaKopuk) return;
      let ham: string;
      let aliceVeri: ArrayBuffer | string;
      if (typeof ev.data === 'string') {
        ham = ev.data;
        aliceVeri = ev.data;
      } else if (ev.data instanceof ArrayBuffer) {
        ham = new TextDecoder().decode(ev.data);
        aliceVeri = ev.data;
      } else if (ev.data instanceof Blob) {
        const ab = await ev.data.arrayBuffer();
        ham = new TextDecoder().decode(ab);
        aliceVeri = ab;
      } else {
        ham = String(ev.data ?? '');
        aliceVeri = ham;
      }
      try {
        const obj = JSON.parse(ham) as Record<string, unknown>;
        if (obj.setupComplete) IzleyiciWebSocket.gozlem?.onSetupComplete();
        IzleyiciWebSocket.gozlem?.onServerMesaj(obj);
      } catch { /* JSON değilse geç */ }
      this.tetikle('message', { data: aliceVeri });
    });
    this.gercek.addEventListener('error', (ev: Event) => {
      if (this.zorlaKopuk) return;
      const mesaj = (ev as ErrorEvent).message || 'ws error';
      IzleyiciWebSocket.gozlem?.onKapanis(1006, mesaj);
      this.tetikle('error', { message: mesaj });
    });
    this.gercek.addEventListener('close', (ev: CloseEvent) => {
      this.kapandi = true;
      if (this.zorlaKopuk) return;
      IzleyiciWebSocket.gozlem?.onKapanis(ev.code, ev.reason || '');
      this.tetikle('close', { code: ev.code, reason: ev.reason || '' });
    });
  }

  get readyState(): number {
    if (this.zorlaKopuk) return IzleyiciWebSocket.CLOSED;
    return this.gercek.readyState;
  }

  get bufferedAmount(): number {
    return this.gercek.bufferedAmount ?? 0;
  }

  send(veri: string) {
    if (this.zorlaKopuk || this.gercek.readyState !== GercekWebSocket.OPEN) return;
    try { IzleyiciWebSocket.gozlem?.onGiden(JSON.parse(veri) as Record<string, unknown>); } catch { /* */ }
    this.gercek.send(veri);
  }

  close() {
    this.kapandi = true;
    try { this.gercek.close(); } catch { /* */ }
  }

  /** public/alice.js'e konuşma yazısı (inputTranscription) gibi sunucu olayı enjekte eder. */
  sanalSunucuMesaji(obj: Record<string, unknown>) {
    this.tetikle('message', { data: JSON.stringify(obj) });
  }

  /** Gerçek Gemini Live oturumuna kullanıcı metin turu gönderir. */
  gercekMetinGonder(metin: string) {
    if (this.gercek.readyState !== GercekWebSocket.OPEN) throw new Error('WebSocket açık değil');
    const mesaj = { clientContent: { turns: [{ role: 'user', parts: [{ text: metin }] }], turnComplete: true } };
    IzleyiciWebSocket.gozlem?.onGiden(mesaj);
    this.gercek.send(JSON.stringify(mesaj));
  }

  /** Bağlantı kopması senaryosu için soketi aniden düşürür. */
  anidenKopar() {
    this.zorlaKopuk = true;
    this.kapandi = true;
    try { this.gercek.close(); } catch { /* */ }
    this.tetikle('close', { code: 1006, reason: 'network drop' });
  }
}

export interface DuzenegiSecenek {
  pc: SanalBilgisayar;
  masaustuUyandirma?: boolean;
  ekranGoreviSureMs?: number;
}

export async function butunDuzenegiKur(secenek: DuzenegiSecenek) {
  const { pc } = secenek;
  SahteWorkletNode.ornekler = [];
  IzleyiciWebSocket.son = undefined;
  IzleyiciWebSocket.tumu = [];

  const depolama = new Map<string, string>();
  const oturumDepo = new Map<string, string>();
  const elemanlar = new Map<string, SahteEleman>();
  const $ = (id: string) => {
    let el = elemanlar.get(id);
    if (!el) {
      el = new SahteEleman();
      el.id = id;
      if (id === 'alice-tarayici') el.hidden = true;
      elemanlar.set(id, el);
    }
    return el;
  };

  let tepsiDinleFn: ((gizli: boolean) => Promise<void>) | undefined;
  const masaustuOlaylari: string[] = [];
  const masaustu = secenek.masaustuUyandirma
    ? {
        oku: async () => ({ arka: true, mikrofon: true, oturum: false, durum: 'listening', tepside: false }),
        ayarla: async (v: Record<string, unknown>) => ({ arka: true, oturum: false, ...v }),
        goster: () => { masaustuOlaylari.push('goster'); },
        durum: (d: string) => { masaustuOlaylari.push(`durum:${d}`); },
        tepsiyeAl: async () => {
          masaustuOlaylari.push('tepsiyeAl');
          await tepsiDinleFn?.(true);
          return true;
        },
        sunucuHazirla: async () => true,
        tepsideDinle: (fn: (gizli: boolean) => Promise<void>) => { tepsiDinleFn = fn; },
      }
    : undefined;

  const duyurular: string[] = [];
  const kendiSesi: string[] = [];
  const kartlarLog: Array<Record<string, unknown>> = [];

  const win = Object.assign(new SahteHedef(), {
    AudioContext: SahteAudioContext,
    webkitSpeechRecognition: undefined,
    AudioWorkletNode: SahteWorkletNode,
    orkestraUyandirma: masaustu,
    speechSynthesis: {
      speaking: false,
      getVoices: () => [],
      speak: (u: { text?: string }) => { if (u?.text) duyurular.push(u.text); },
      cancel: () => {},
    },
  });
  const body = new SahteEleman();
  const documentElement = new SahteEleman();
  const doc = Object.assign(new SahteHedef(), {
    visibilityState: 'visible',
    body,
    documentElement,
    createElement: () => new SahteEleman(),
  });

  const yedekler = new Map<string, PropertyDescriptor | undefined>();
  const globalAyarla = (ad: string, deger: unknown) => {
    if (!yedekler.has(ad)) yedekler.set(ad, Object.getOwnPropertyDescriptor(globalThis, ad));
    Object.defineProperty(globalThis, ad, { value: deger, configurable: true, writable: true });
  };

  globalAyarla('window', win);
  globalAyarla('document', doc);
  globalAyarla('localStorage', {
    getItem: (k: string) => depolama.get(k) ?? null,
    setItem: (k: string, v: string) => depolama.set(k, v),
  });
  globalAyarla('sessionStorage', {
    getItem: (k: string) => oturumDepo.get(k) ?? null,
    setItem: (k: string, v: string) => oturumDepo.set(k, v),
  });
  globalAyarla('AudioWorkletNode', SahteWorkletNode);
  globalAyarla('WebSocket', IzleyiciWebSocket);
  globalAyarla('SpeechSynthesisUtterance', class {
    lang = 'tr-TR';
    constructor(readonly text: string) {}
  });
  globalAyarla('CustomEvent', class {
    readonly type: string;
    readonly detail: unknown;
    constructor(type: string, init?: { detail?: unknown }) {
      this.type = type;
      this.detail = init?.detail;
    }
  });
  globalAyarla('navigator', {
    userAgent: 'Electron/33.0.0',
    mediaDevices: {
      getUserMedia: async () => {
        const iz = { enabled: true, onended: null as null | (() => void), stop() {} };
        return { getTracks: () => [iz], getAudioTracks: () => [iz] };
      },
    },
  });

  // --- Gerçek sunucu bileşenleri (yalnız PC sanal!) ---
  const aliceServisi = new AliceServisi({
    ayarOku: () => asistanAyarOku(),
    tanimaOku: () => '',
    ekNotlarOku: () => '',
  });
  const bilgisayarUi = pc.bilgisayarUiOlustur();
  const ekranAdimlari: string[] = [];
  let ekranGorevi!: EkranGoreviServisi;
  const bilgisayarKatalog = new BilgisayarKatalogServisi({
    platform: 'win32',
    evKlasoru: pc.evKlasoru,
    projeKokleri: [],
    diskKokleri: [pc.evKlasoru],
    projelerOku: () => [],
    psCalistir: pc.psCalistir,
    ui: bilgisayarUi,
    ekranGorevi: () => ekranGorevi,
    spotifyCalistir: pc.spotifyCalistirOlustur(),
    youtubeAra: pc.youtubeAraOlustur(),
    acilisBekleMs: 0,
    agOnar: async () => ({ ok: true, onarildi: false, mesaj: 'İnternet bağlantısı normal.' } as never),
  });
  const beyinElleri = beyinAraclari(beyinBilgisayarTanimi(KATALOG_DISI));
  const kaynakKilidi = new KaynakKilidi();
  ekranGorevi = new EkranGoreviServisi({
    platform: 'win32',
    kaynakKilidi,
    skydive: pc.skydiveOlustur(),
    acikMi: () => true,
    calanMedya: () => bilgisayarKatalog.calanMedya(),
    uygulamalar: () => bilgisayarKatalog.uygulamaEslemeOku(),
    calistir: (istek, izin, onayli) => bilgisayarKatalog.calistir(istek, { izin, onayli }),
    beyin: geminiBeyin(() => beyinElleri),
    komut: pc.komutEliOlustur(),
    internet: pc.internetEliOlustur(),
    beklemeMs: 150,
    yoklamaMs: 150,
    sureMs: secenek.ekranGoreviSureMs ?? 60_000,
    panelMs: 30_000,
    gunlukYaz: (satir) => { ekranAdimlari.push(satir); },
  });

  // Gerçek api.ts onay kartı haritası
  const onayKartlari = new Map<string, { tekrar: Record<string, unknown>; izin?: string; bitis: number }>();
  const aracLog: AracKaydi[] = [];
  const sozDenetimLog: SozDenetimKaydi[] = [];
  const dikteKuyrugu: string[] = [];
  let aktifSozDenetimSayisi = 0;
  let aktifBilgisayarIstekSayisi = 0;
  let oturumAcmaSayisi = 0;

  async function istek(yol: string, govde?: unknown, istekSecenek?: { signal?: AbortSignal }): Promise<unknown> {
    if (yol === '/api/alice/oturum') {
      oturumAcmaSayisi++;
      return await aliceServisi.oturumAc();
    }
    if (yol === '/api/limitler/yenile' || yol === '/api/alice/arac-gunlugu' || yol === '/api/dikte/isit') {
      return { ok: true };
    }
    if (yol === '/api/alice/limitler') {
      return { ok: true, limitler: { claude: { besSaat: '%12 dolu', hafta: '%21 dolu' }, gpt: { besSaat: '%0 dolu', hafta: '%63 dolu' }, gemini: { besSaat: '%0 dolu', hafta: '%65 dolu' } } };
    }
    if (yol === '/api/alice/seslendir') { kendiSesi.push(String((govde as { metin?: string })?.metin ?? '')); return { ses: '' }; }
    if (yol.startsWith('/api/dikte')) {
      const metin = dikteKuyrugu.shift() ?? '';
      return { metin };
    }
    if (yol === '/api/alice/durdur') {
      const sonuc = await bilgisayarKatalog.durdur();
      aracLog.push({ zamanMs: Date.now(), arac: 'api:durdur', istek: {}, sonuc });
      return { ok: true, ...sonuc, mesaj: 'Durdurdum.' };
    }
    if (yol === '/api/alice/soz-denetle') {
      aktifSozDenetimSayisi++;
      try {
        const parsed = SozGirdisi.parse(govde);
        const karar = await sozDenetle(parsed);
        sozDenetimLog.push({
          zamanMs: Date.now(),
          soz: parsed.soz,
          yanit: parsed.yanit,
          aracSayisi: parsed.araclar.length,
          karar,
        });
        return karar;
      } finally {
        aktifSozDenetimSayisi--;
      }
    }
    if (yol === '/api/alice/bilgisayar') {
      const g = (govde ?? {}) as Record<string, unknown>;
      const durumYoklama = g.eylem === 'ekranda_yap' && g.islem === 'durum';
      if (!durumYoklama) aktifBilgisayarIstekSayisi++;
      try {
        const { onay, kaynak, onayId, konusma: konusmaHam, sohbet: sohbetHam, ...temiz } = g;
        const konusma = typeof konusmaHam === 'string' && konusmaHam.trim() ? konusmaHam.trim().slice(0, 300) : undefined;
        const sohbet = typeof sohbetHam === 'string' && sohbetHam.trim() ? sohbetHam.trim().slice(-1500) : undefined;
        if (konusma) kaynakKilidi.operatorSozuKaydet(konusma);
        const kart = typeof onayId === 'string' ? onayKartlari.get(onayId) : undefined;
        if (typeof onayId === 'string') onayKartlari.delete(onayId);
        const calistir = () => bilgisayarKatalog.calistir(temiz, {
          onayli: Boolean(onay && kaynak === 'kart' && kart),
          izin: kart?.izin,
          konusma,
          ...(sohbet ? { sohbet } : {}),
        });
        const sonuc = istekSecenek?.signal ? await uiIptali.run(istekSecenek.signal, calistir) : await calistir();
        let donen = sonuc;
        if (sonuc.onayGerekli === true && sonuc.tekrar && typeof sonuc.tekrar === 'object') {
          const yeniId = randomUUID();
          const tekrar = { ...temiz, ...(sonuc.tekrar as Record<string, unknown>) };
          onayKartlari.set(yeniId, { tekrar, izin: typeof sonuc.izin === 'string' ? sonuc.izin : undefined, bitis: Date.now() + 120_000 });
          donen = {
            onayGerekli: true,
            onayId: yeniId,
            tekrar,
            islem: String(sonuc.neden ?? temiz.eylem),
            baslik: String(sonuc.ozet ?? 'Bilgisayar işlemi'),
            ozet: String(sonuc.mesaj ?? 'Onay gerekli.'),
          };
        }
        if (!durumYoklama) {
          aracLog.push({ zamanMs: Date.now(), arac: `bilgisayar:${String(temiz.eylem ?? '')}`, istek: temiz, sonuc: donen });
        }
        return donen;
      } catch (err) {
        if (err instanceof BilgisayarUiHatasi || err instanceof BilgisayarKatalogHatasi || err instanceof SpotifyCalHatasi) {
          if (!durumYoklama) {
            aracLog.push({ zamanMs: Date.now(), arac: `bilgisayar:${String(g.eylem ?? '')}`, istek: g, sonuc: null, hata: err.message });
          }
          const e = new Error(err.message) as Error & { status?: number; kod?: string };
          e.status = err.durumKodu;
          e.kod = err.kod;
          throw e;
        }
        throw err;
      } finally {
        if (!durumYoklama) aktifBilgisayarIstekSayisi--;
      }
    }
    if (yol === '/api/alice/ekran-oku') {
      const on = pc.onPencereOku();
      return { cevap: `Öndeki pencere: ${on.baslik} (${on.surec}).` };
    }
    if (yol === '/api/alice/hatirlatmalar/vade') {
      const z = bilgisayarKatalog.zamanlayiciVade();
      return { gelenler: z.gelenler.map((x) => ({ id: `zamanlayici-${x.id}`, metin: x.etiket, zaman: new Date(x.bitisMs).toISOString() })) };
    }
    if (yol === '/api/alice/hatirlatma') {
      return { ok: true, hatirlatmalar: [], bekleyen: 0 };
    }
    if (yol.startsWith('/api/klasor?')) {
      const u = new URL('http://localhost' + yol);
      const hamYol = u.searchParams.get('yol') || pc.evKlasoru;
      const altEsleme: Array<[RegExp, string]> = [
        [/(?:desktop|masa[uü]st[uü])$/i, 'Desktop'],
        [/(?:downloads|indirilenler)$/i, 'Downloads'],
        [/(?:documents|belgeler)$/i, 'Documents'],
        [/(?:pictures|resimler)$/i, 'Pictures'],
        [/(?:music|m[uü]zik)$/i, 'Music'],
        [/(?:videos|videolar)$/i, 'Videos'],
      ];
      let hedefYol = path.resolve(hamYol);
      const goreli = path.relative(path.resolve(pc.evKlasoru), hedefYol);
      const icinde = goreli === '' || (!goreli.startsWith('..') && !path.isAbsolute(goreli));
      if (!icinde) {
        const es = altEsleme.find(([re]) => re.test(hamYol.replace(/[\\/]+$/, '')));
        if (es) hedefYol = path.join(pc.evKlasoru, es[1]);
        else throw Object.assign(new Error('Bu klasör sanal bilgisayarda bulunamadı.'), { status: 404 });
      }
      try {
        const girisler = readdirSync(hedefYol, { withFileTypes: true }).map((g) => ({ ad: g.name, tur: g.isDirectory() ? 'klasor' : 'dosya' }));
        const sonuc = { yol: hedefYol, girisler };
        aracLog.push({ zamanMs: Date.now(), arac: 'api:klasor', istek: { yol: hamYol }, sonuc });
        return sonuc;
      } catch {
        throw Object.assign(new Error('Klasör bulunamadı.'), { status: 404 });
      }
    }
    if (yol.startsWith('/api/dosya?')) {
      const u = new URL('http://localhost' + yol);
      const hedefYol = path.resolve(u.searchParams.get('yol') || '');
      const goreli = path.relative(path.resolve(pc.evKlasoru), hedefYol);
      if (goreli.startsWith('..') || path.isAbsolute(goreli)) {
        throw Object.assign(new Error('Dosya sanal bilgisayarda bulunamadı.'), { status: 404 });
      }
      try {
        const icerik = readFileSync(hedefYol, 'utf8').slice(0, 4000);
        const sonuc = { yol: hedefYol, icerik };
        aracLog.push({ zamanMs: Date.now(), arac: 'api:dosya', istek: { yol: hedefYol }, sonuc });
        return sonuc;
      } catch {
        throw Object.assign(new Error('Dosya okunamadı.'), { status: 404 });
      }
    }
    return { ok: true };
  }

  // Canlı oturum gözlem durumu
  let setupHazirCoz: (() => void) | undefined;
  let setupHazir = false;
  let sonServerOlayMs = 0;
  let turnCompleteSayisi = 0;
  let beklenenDuyuruTurn = 0;
  let bekleyenToolCall = 0;
  let sonKotaHatasi: string | undefined;
  let birikenYazi = '';
  let duyulanYazi = '';
  let novaPcm: Buffer[] = [];
  let kayitNo = 0;
  /** Mikrofon hep açıktır: söz yokken oda uğultusu, varken operatörün sesi 20 ms'lik parçalarla gider. */
  const konusulacak: Int16Array[] = [];
  let mikBasi = performance.now(), mikKare = 0;
  const mikrofon = SESLI ? setInterval(() => {
    const dugum = SahteWorkletNode.ornekler.at(-1);
    const hedef = Math.floor((performance.now() - mikBasi) / 20);
    if (hedef - mikKare > 50) mikKare = hedef - 50;
    for (; mikKare < hedef; mikKare++) {
      const kare = konusulacak.shift() ?? Int16Array.from({ length: 320 }, () => Math.round((Math.random() - 0.5) * 60));
      let t = 0;
      for (const x of kare) t += (x / 32768) ** 2;
      dugum?.port.onmessage?.({ data: { veri: kare.slice().buffer as ArrayBuffer, rms: Math.sqrt(t / 320) } });
    }
  }, 40) : undefined;
  async function sesleSoyle(pcm: Int16Array) {
    for (let i = 0; i + 320 <= pcm.length; i += 320) konusulacak.push(pcm.slice(i, i + 320));
    while (konusulacak.length) await new Promise((r) => setTimeout(r, 40));
  }
  const canliToolCalls: Array<{ id?: string; name: string; args: unknown }> = [];

  const wsOlaylari: string[] = [];
  const canliDuyuruIstekleri: string[] = [];

  IzleyiciWebSocket.gozlem = {
    onYeni() {
      setupHazir = false;
      wsOlaylari.push(`yeni#${IzleyiciWebSocket.tumu.length}`);
    },
    onSetupComplete() {
      setupHazir = true;
      sonServerOlayMs = Date.now();
      wsOlaylari.push('setupComplete');
      setupHazirCoz?.();
      setupHazirCoz = undefined;
    },
    onServerMesaj(mesaj) {
      sonServerOlayMs = Date.now();
      const sc = mesaj.serverContent as Record<string, unknown> | undefined;
      const out = (sc?.outputTranscription as { text?: string } | undefined)?.text;
      if (typeof out === 'string' && out) birikenYazi += out;
      if (out) izle('NOVA ' + out); if (mesaj.toolCall) izle('ÇAĞRI ' + JSON.stringify(mesaj.toolCall).slice(0, 160)); if (sc?.turnComplete) izle('TUR BİTTİ'); if (sc?.interrupted) izle('KESİLDİ'); if (sc?.generationComplete) izle('ÜRETİM BİTTİ');
      const giren = (sc?.inputTranscription as { text?: string } | undefined)?.text;
      if (giren) duyulanYazi += giren;
      for (const p of (sc?.modelTurn as { parts?: Array<{ inlineData?: { data?: string } }> } | undefined)?.parts ?? []) if (p.inlineData?.data) novaPcm.push(Buffer.from(p.inlineData.data, 'base64'));
      const tc = mesaj.toolCall as { functionCalls?: Array<{ id?: string; name: string; args?: unknown }> } | undefined;
      if (tc?.functionCalls?.length) {
        bekleyenToolCall += tc.functionCalls.length;
        for (const f of tc.functionCalls) canliToolCalls.push({ id: f.id, name: f.name, args: f.args ?? {} });
      }
      if (sc?.turnComplete) {
        turnCompleteSayisi++;
      }
      const err = mesaj.error as { code?: number; message?: string; status?: string } | undefined;
      if (err) {
        const m = `${err.code ?? ''} ${err.status ?? ''} ${err.message ?? ''}`.trim();
        if (kotaHatasiMi(m)) sonKotaHatasi = m;
      }
    },
    onGiden(mesaj) {
      const tr = mesaj.toolResponse as { functionResponses?: unknown[] } | undefined;
      if (tr) izle('YANIT ' + JSON.stringify(tr).slice(0, 400)); if ((mesaj.realtimeInput as { text?: string } | undefined)?.text) izle('METİN ' + JSON.stringify(mesaj.realtimeInput).slice(0, 200));
      if (tr?.functionResponses?.length) {
        bekleyenToolCall = Math.max(0, bekleyenToolCall - tr.functionResponses.length);
        sonServerOlayMs = Date.now();
      }
      const rt = mesaj.realtimeInput as { text?: string } | undefined;
      if (typeof rt?.text === 'string' && rt.text) {
        canliDuyuruIstekleri.push(rt.text);
        beklenenDuyuruTurn = turnCompleteSayisi + 1;
        sonServerOlayMs = Date.now();
      }
    },
    onKapanis(kod, neden) {
      setupHazir = false;
      wsOlaylari.push(`kapanis:${kod}:${neden}`);
      const m = `${kod} ${neden}`.trim();
      if (kod === 1011 || kod === 1008 || kotaHatasiMi(m)) {
        sonKotaHatasi = m;
      }
    },
  };

  // Gerçek public/alice.js modülünü yükle (sahte global ortam kurulduktan sonra!)
  // @ts-expect-error Tarayıcı JS modülü
  const { aliceKur } = await import('../../public/alice.js');
  const denetim = aliceKur({
    $,
    demo: false,
    hatirlatmaYokla: false,
    istek,
    baskanaIlet: async (g: Record<string, unknown>) => {
      aracLog.push({ zamanMs: Date.now(), arac: 'baskana_ilet', istek: g, sonuc: { isId: 'is-sanal-1', baslik: 'Sanal iş' } });
      return { isId: 'is-sanal-1', baslik: 'Sanal iş', ajan: 'Claude' };
    },
    kartGoster: (kart: Record<string, unknown>) => {
      kartlarLog.push(kart);
      return true;
    },
    ilerlemeGoster: () => {},
    panelDurumu: () => ({
      metin: 'Aktif iş yok. Claude 5 saatlik %12, haftalık %21. GPT 5 saatlik %0, haftalık %63. Gemini 5 saatlik %0, haftalık %65. Son projeler: Nova, Demo Arayüz, Örnek Video.',
      projeler: [{ ad: 'Nova', yol: 'C:/Projeler/nova' }, { ad: 'Örnek Video', yol: 'C:/Projeler/ornek-video' }],
      oturumlar: [], limitler: [{ ajan: 'claude', mod: 'ok' }, { ajan: 'gpt', mod: 'ok' }, { ajan: 'gemini', mod: 'ok' }],
    }),
    soruBul: () => undefined,
    mikrofonuBirak: () => {},
    hedefAl: () => ({ isId: undefined, sessionId: undefined, proje: undefined, serit: false }),
    bekleyenPlanId: () => undefined,
    hataGoster: () => {},
  });
  if (secenek.masaustuUyandirma) await new Promise((r) => setTimeout(r, 80));

  async function setupBekle(zamanAsimiMs = 20_000): Promise<void> {
    if (setupHazir) return;
    const basi = Date.now();
    await new Promise<void>((coz, red) => {
      const saat = setTimeout(() => red(new Error(sonKotaHatasi || 'Gemini Live bağlantısı zaman aşımına uğradı')), zamanAsimiMs);
      setupHazirCoz = () => { clearTimeout(saat); coz(); };
      const kontrol = setInterval(() => {
        if (setupHazir) { clearInterval(kontrol); clearTimeout(saat); coz(); }
        else if (sonKotaHatasi && Date.now() - basi > 1500) { clearInterval(kontrol); clearTimeout(saat); red(new Error(sonKotaHatasi)); }
      }, 150);
    });
    // Durum bağlamı gönderilsin diye kısa bekleme
    await new Promise((r) => setTimeout(r, 250));
  }

  async function baslat(): Promise<void> {
    setupHazir = false;
    sonKotaHatasi = undefined;
    $('alice-konus').tetikle('click', { detail: 0 });
    await setupBekle();
  }

  /** Konuşma kapalıyken/tepsideyken yerel dikte yoluna ses cümlesi yollar (public/alice.js yerelKomutDinleyici). */
  async function dikteSesGonder(metin: string): Promise<void> {
    dikteKuyrugu.push(metin);
    const dugum = SahteWorkletNode.ornekler.at(-1);
    if (!dugum?.port.onmessage) throw new Error('Aktif yerel uyandırma mikrofon düğümü yok');
    for (let i = 0; i < 8; i++) dugum.port.onmessage({ data: { veri: new ArrayBuffer(640), rms: 0.08 } });
    for (let i = 0; i < 22; i++) dugum.port.onmessage({ data: { veri: new ArrayBuffer(640), rms: 0.0005 } });
    await new Promise((r) => setTimeout(r, 350));
  }

  /** Aktif oturumda bir söz söyler ve tüm akışın (Live + araçlar + soz-denetle + ekranda_yap + duyuru) bitmesini bekler. */
  async function soyle(
    soz: string,
    ayar?: {
      zamanAsimiMs?: number;
      /** Verilirse ekran görevi veya araç başladığında erken döner (yarıda "dur" testi için). */
      ekranBaslayincaDon?: boolean;
      /** Bağlantı kapalıyken mi bekleniyor? */
      kapanmaBekle?: boolean;
    },
  ): Promise<TurKaydi> {
    const pcm = SESLI && !ayar?.kapanmaBekle ? await operatorSesi(soz) : undefined;
    // Nova konuşurken söze girilmez; iş sürerken araya girmek serbesttir.
    for (let k = 0; pcm && k < 150 && performance.now() < calmaBitisi && ekranGorevi.durum()?.durum !== 'calisiyor'; k++) await new Promise((r) => setTimeout(r, 100));
    let baslangic = Date.now();
    const aracBasi = aracLog.length;
    const denetimBasi = sozDenetimLog.length;
    const ekranBasi = ekranAdimlari.length;
    const duyuruBasi = duyurular.length;
    const canliDuyuruBasi = canliDuyuruIstekleri.length;
    const tcBasi = canliToolCalls.length;
    birikenYazi = '';
    duyulanYazi = '';
    novaPcm = [];
    sonKotaHatasi = undefined;

    const ws = IzleyiciWebSocket.son;
    if (!ws || ws.readyState !== IzleyiciWebSocket.OPEN) {
      throw new Error('Canlı oturum açık değil');
    }

    const oncekiTurn = turnCompleteSayisi;
    // 1) Yazıyla denemede alice.js'e konuşma yazısını (inputTranscription) ilet
    if (!pcm) ws.sanalSunucuMesaji({ serverContent: { inputTranscription: { text: soz, finished: true } } });

    // "Nova kapan" gibi yerel kapanış sözü oturumu anında kapatır.
    if (ayar?.kapanmaBekle || !denetim.canliMi() || ws.readyState !== IzleyiciWebSocket.OPEN) {
      await new Promise((r) => setTimeout(r, 400));
      return {
        soz,
        sureSn: Math.round((Date.now() - baslangic) / 100) / 10,
        baslatmaSayisi: (aracLog.length - aracBasi) + (canliToolCalls.length - tcBasi),
        araclar: aracLog.slice(aracBasi),
        sozDenetimleri: sozDenetimLog.slice(denetimBasi),
        ekranAdimlari: ekranAdimlari.slice(ekranBasi),
        novaDedi: birikenYazi.trim(),
        duyurular: duyurular.slice(duyuruBasi),
        onayKartiAcik: ekranGorevi.durum()?.durum === 'onay_bekliyor' || !$('alice-tarayici').hidden,
        canliAcik: denetim.canliMi(),
        ...(sonKotaHatasi ? { kotaHatasi: sonKotaHatasi } : {}),
      };
    }

    // 2) Gerçek Gemini Live modeline metni gönder
    if (pcm) { await sesleSoyle(pcm); baslangic = Date.now(); } else ws.gercekMetinGonder(soz);

    const sinirMs = ayar?.zamanAsimiMs ?? 90_000;
    const duraganBekleMs = 2_400;
    let ekranGoruldu = false;
    let ekranBitisMs = 0;

    while (Date.now() - baslangic < sinirMs) {
      await new Promise((r) => setTimeout(r, 200));
      const ekranDurumu = ekranGorevi.durum();
      const ekranSuruyor = Boolean(ekranDurumu && (ekranDurumu.durum === 'calisiyor' || ekranDurumu.durum === 'onay_bekliyor'));
      if (ekranSuruyor) ekranGoruldu = true;
      if (ayar?.ekranBaslayincaDon && ekranSuruyor && (ekranDurumu!.adim >= 1 || Date.now() - baslangic > 1200)) {
        break;
      }
      if (ekranGoruldu && !ekranSuruyor && !ekranBitisMs) {
        ekranBitisMs = Date.now();
      }
      if (sonKotaHatasi && !ekranSuruyor && aktifBilgisayarIstekSayisi === 0) break;
      if (!denetim.canliMi() && !ekranSuruyor && aktifBilgisayarIstekSayisi === 0) break;

      const enAzBirTur = turnCompleteSayisi > oncekiTurn && turnCompleteSayisi >= beklenenDuyuruTurn;
      const isSuruyor = ekranSuruyor || bekleyenToolCall > 0 || aktifBilgisayarIstekSayisi > 0 || aktifSozDenetimSayisi > 0;
      const ekranSonrasiDuyuru = !ekranGoruldu || (ekranBitisMs > 0 && Date.now() - ekranBitisMs > (beklenenDuyuruTurn > oncekiTurn ? 1500 : 5000));
      // Onay kartı operatörü bekler; Nova sustuysa söz bitmiştir.
      if (enAzBirTur && ekranDurumu?.durum === 'onay_bekliyor' && bekleyenToolCall === 0 && Date.now() - sonServerOlayMs > 4_000) break;
      if (enAzBirTur && !isSuruyor && ekranSonrasiDuyuru && performance.now() > calmaBitisi + 400 && Date.now() - sonServerOlayMs > duraganBekleMs) {
        break;
      }
    }

    if (process.env.NOVA_KAYIT && novaPcm.length) {
      const pcmNova = Buffer.concat(novaPcm), h = Buffer.alloc(44);
      h.write('RIFF', 0); h.writeUInt32LE(36 + pcmNova.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
      h.writeUInt32LE(24_000, 24); h.writeUInt32LE(48_000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcmNova.length, 40);
      mkdirSync(path.dirname(process.env.NOVA_KAYIT), { recursive: true });
      writeFileSync(`${process.env.NOVA_KAYIT}-${++kayitNo}.wav`, Buffer.concat([h, pcmNova]));
    }
    const turAraclari = aracLog.slice(aracBasi);
    const turToolCalls = canliToolCalls.slice(tcBasi);
    for (const f of turToolCalls) ekranAdimlari.push(`SES ARACI ${f.name} ${JSON.stringify(f.args).slice(0, 160)}` as never);
    const ekranBaslangiclar = turAraclari.filter((a) => a.arac === 'bilgisayar:ekranda_yap' && (a.istek as Record<string, unknown>)?.islem !== 'dur').length;
    const baslatmaSayisi = Math.max(turToolCalls.length, turAraclari.length) + (ekranBaslangiclar > 1 ? ekranBaslangiclar - 1 : 0);

    return {
      soz,
      sureSn: Math.round((Date.now() - baslangic) / 100) / 10,
      baslatmaSayisi,
      araclar: turAraclari,
      sozDenetimleri: sozDenetimLog.slice(denetimBasi),
      ekranAdimlari: ekranAdimlari.slice(ekranBasi),
      novaDedi: birikenYazi.trim(),
      duyurular: duyurular.slice(duyuruBasi),
      canliDuyuruIstekleri: canliDuyuruIstekleri.slice(canliDuyuruBasi),
      duyulan: duyulanYazi.trim(),
      onayKartiAcik: ekranGorevi.durum()?.durum === 'onay_bekliyor' || !$('alice-tarayici').hidden,
      canliAcik: denetim.canliMi(),
      ...(sonKotaHatasi ? { kotaHatasi: sonKotaHatasi } : {}),
    };
  }

  async function baglantiyiKoparVeBekle(): Promise<boolean> {
    const oncekiSayi = oturumAcmaSayisi;
    setupHazir = false;
    IzleyiciWebSocket.son?.anidenKopar();
    const basi = Date.now();
    while (Date.now() - basi < 20_000) {
      if (setupHazir && oturumAcmaSayisi > oncekiSayi) {
        await new Promise((r) => setTimeout(r, 300));
        return true;
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    return false;
  }

  async function temizle() {
    clearInterval(mikrofon);
    try { await bilgisayarKatalog.durdur(); } catch { /* */ }
    bilgisayarKatalog.kapat();
    try { denetim.kapat(); } catch { /* */ }
    for (const ws of IzleyiciWebSocket.tumu) ws.close();
    pc.temizle();
    for (const [ad, tanim] of yedekler) {
      if (tanim) Object.defineProperty(globalThis, ad, tanim);
      else delete (globalThis as Record<string, unknown>)[ad];
    }
  }

  return {
    $,
    denetim,
    pc,
    ekranGorevi,
    bilgisayarKatalog,
    masaustuOlaylari,
    duyurular,
    kendiSesi,
    kartlarLog,
    aracLog,
    sozDenetimLog,
    ekranAdimlari,
    wsOlaylari,
    oturumAcmaSayisi: () => oturumAcmaSayisi,
    setupBekle,
    baslat,
    soyle,
    dikteSesGonder,
    baglantiyiKoparVeBekle,
    temizle,
  };
}

export type ButunDuzenegi = Awaited<ReturnType<typeof butunDuzenegiKur>>;
