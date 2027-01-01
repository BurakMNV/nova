import { existsSync, readdirSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error Tarayıcı modülünün tür bildirimi yok.
import { adlariYaz as adlariYazHam, aliceKur as aliceKurHam, isSozuMu as isSozuMuHam } from '../public/alice.js';
import { AliceHatasi } from '../src/server/alice.ts';
import type { AsistanAyar } from '../src/server/asistan-ayar.ts';
import { calmaIddiasi, EkranGoreviServisi } from '../src/server/ekran-gorevi.ts';
import type { AracSonucu, Gozlem } from '../src/server/nova-beyin.ts';
import { aynenOkundu, NovaSesi, wavYap } from '../src/server/nova-sesi.ts';
import { geciciKlasor } from './gecici-klasor.ts';

const adlariYaz = adlariYazHam as (metin: string) => string;
const isSozuMu = isSozuMuHam as (metin: string) => boolean;
const aliceKur = aliceKurHam as (secenekler: Record<string, unknown>) => {
  durumAl: (durum: unknown) => void;
  dikteDurumu: (etkin: boolean) => void;
  kapat: (yazi?: string, yenidenBaglan?: boolean) => boolean;
  hedefDegisti: () => void;
  canliMi: () => boolean;
  yaziGonder: (metin: string) => boolean;
};

interface DinleyiciKaydi {
  fn: (...args: unknown[]) => void;
  capture: boolean;
}

class SahteHedef {
  readonly dinleyiciler = new Map<string, DinleyiciKaydi[]>();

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
    for (const { fn } of this.dinleyiciler.get(tur) ?? []) fn(olay);
    return true;
  }

  tetikle(tur: string, olay: Record<string, unknown> = {}) {
    for (const { fn } of this.dinleyiciler.get(tur) ?? []) fn({ type: tur, ...olay });
  }
}

class SahteEleman extends SahteHedef {
  id = '';
  type = '';
  hidden = false;
  textContent = '';
  isConnected = true;
  className = '';
  readonly style: Record<string, string> = {};
  readonly dataset: Record<string, string> = {};
  readonly nitelikler = new Map<string, string>();
  readonly cocuklar = new Set<unknown>();

  setAttribute(ad: string, deger: string) {
    this.nitelikler.set(ad, deger);
  }

  contains(cocuk: unknown) {
    return this.cocuklar.has(cocuk);
  }

  append(...yeni: unknown[]) {
    for (const c of yeni) this.cocuklar.add(c);
  }

  replaceChildren(...yeni: unknown[]) {
    this.cocuklar.clear();
    for (const c of yeni) this.cocuklar.add(c);
  }

  remove() {}
  focus() {}
  setPointerCapture() {}
}

class SahteAudioContext {
  static ornekler: SahteAudioContext[] = [];
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  currentTime = 0;
  destination = {};
  readonly kaynaklar: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; onended: null | (() => void) }> = [];

  readonly audioWorklet = { addModule: async () => {} };

  constructor() {
    SahteAudioContext.ornekler.push(this);
  }

  createBufferSource() {
    const k = { connect() {}, disconnect() {}, start: vi.fn(), stop: vi.fn(), onended: null as null | (() => void) };
    this.kaynaklar.push(k);
    return k;
  }

  createBuffer(_: number, boyut: number, hiz: number) {
    return { duration: boyut / hiz, getChannelData: () => new Float32Array(boyut) };
  }

  resume() {
    this.state = 'running';
    return Promise.resolve();
  }

  close() {
    this.state = 'closed';
    return Promise.resolve();
  }

  createAnalyser() {
    return { fftSize: 0, connect: () => {}, disconnect: () => {}, getFloatTimeDomainData: () => {} };
  }

  createMediaStreamSource() {
    return { connect: () => {}, disconnect: () => {} };
  }

  createOscillator() {
    return {
      frequency: { value: 0 },
      onended: null as null | (() => void),
      connect: (hedef: unknown) => hedef,
      disconnect: () => {},
      start: () => {},
      stop: () => {},
    };
  }

  createGain() {
    return {
      gain: { value: 1, setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {}, linearRampToValueAtTime: () => {}, cancelScheduledValues: () => {} },
      connect: (hedef: unknown) => hedef,
      disconnect: () => {},
    };
  }
}

class SahteWorkletNode {
  static ornekler: SahteWorkletNode[] = [];
  readonly port = { onmessage: null as null | ((olay: { data: unknown }) => void), close: () => {} };

  constructor() {
    SahteWorkletNode.ornekler.push(this);
  }

  disconnect() {}
}

class SahteWebSocket extends SahteHedef {
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static ornekler: SahteWebSocket[] = [];
  readyState = SahteWebSocket.OPEN;
  binaryType = '';
  bufferedAmount = 0;
  readonly giden: Record<string, unknown>[] = [];

  constructor() {
    super();
    SahteWebSocket.ornekler.push(this);
  }

  send(mesaj?: string) {
    if (mesaj) this.giden.push(JSON.parse(mesaj));
  }

  close() {
    this.readyState = 3;
  }
}

class SahteAudio {
  static ornekler: SahteAudio[] = [];
  static otomatikBitis = true;
  static senkronHata?: Error;
  onended: null | (() => void) = null;
  onerror: null | (() => void) = null;
  paused = false;
  playSayisi = 0;
  pauseSayisi = 0;

  constructor(readonly src: string) {
    SahteAudio.ornekler.push(this);
  }

  play() {
    this.playSayisi++;
    if (SahteAudio.senkronHata) throw SahteAudio.senkronHata;
    if (SahteAudio.otomatikBitis) queueMicrotask(() => this.onended?.());
    return Promise.resolve();
  }

  pause() {
    this.paused = true;
    this.pauseSayisi++;
  }
}

const yedekler = new Map<string, PropertyDescriptor | undefined>();

function globalAyarla(ad: string, deger: unknown) {
  if (!yedekler.has(ad)) yedekler.set(ad, Object.getOwnPropertyDescriptor(globalThis, ad));
  Object.defineProperty(globalThis, ad, { value: deger, configurable: true, writable: true });
}

function globalleriGeriAl() {
  for (const [ad, tanim] of yedekler) {
    if (tanim) Object.defineProperty(globalThis, ad, tanim);
    else delete (globalThis as Record<string, unknown>)[ad];
  }
  yedekler.clear();
}

function tarayiciKur(secenek?: {
  istek?: (yol: string, govde?: unknown) => Promise<unknown>;
  baskanaIlet?: (args: unknown, hedef: unknown, signal?: AbortSignal) => Promise<unknown>;
  kartGoster?: (kart: unknown) => boolean;
  hedefAl?: () => unknown;
  hatirlatmaYokla?: boolean;
  yanitToplamaMs?: number;
  kure?: { durum: ReturnType<typeof vi.fn>; yazi?: ReturnType<typeof vi.fn>; dinle: () => void };
}) {
  SahteAudioContext.ornekler = [];
  SahteWorkletNode.ornekler = [];
  SahteWebSocket.ornekler = [];
  SahteAudio.ornekler = [];
  SahteAudio.otomatikBitis = true;
  SahteAudio.senkronHata = undefined;

  const konusulanWindows: string[] = [];
  const win = Object.assign(new SahteHedef(), {
    AudioContext: SahteAudioContext,
    Audio: SahteAudio,
    novaKure: secenek?.kure,
    speechSynthesis: {
      speak: vi.fn((u: { text: string; onend?: () => void }) => {
        konusulanWindows.push(u.text);
        queueMicrotask(() => u.onend?.());
      }),
      cancel: vi.fn(),
    },
  });
  const doc = Object.assign(new SahteHedef(), {
    visibilityState: 'visible',
    body: { append: () => {} },
    createElement: () => new SahteEleman(),
  });
  const elemanlar = new Map<string, SahteEleman>();
  const $ = (id: string) => {
    let el = elemanlar.get(id);
    if (!el) {
      el = new SahteEleman();
      el.id = id;
      elemanlar.set(id, el);
    }
    return el;
  };

  globalAyarla('window', win);
  globalAyarla('document', doc);
  globalAyarla('localStorage', { getItem: () => null, setItem: () => {} });
  globalAyarla('sessionStorage', { getItem: () => null, setItem: () => {} });
  globalAyarla('AudioWorkletNode', SahteWorkletNode);
  globalAyarla('WebSocket', SahteWebSocket);
  globalAyarla('SpeechSynthesisUtterance', class {
    lang = '';
    onend: null | (() => void) = null;
    onerror: null | (() => void) = null;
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
    mediaDevices: {
      getUserMedia: async () => {
        const iz = { enabled: true, stop: () => {} };
        return { getTracks: () => [iz], getAudioTracks: () => [iz] };
      },
    },
  });

  const denetim = aliceKur({
    $,
    demo: false,
    yanitToplamaMs: secenek?.yanitToplamaMs ?? 120,
    hatirlatmaYokla: secenek?.hatirlatmaYokla ?? false,
    istek: secenek?.istek ?? (async (yol: string) => {
      if (yol === '/api/alice/oturum') {
        return { belirtec: 'auth_tokens/test', model: 'models/gemini-live-test', bitis: new Date(Date.now() + 600_000).toISOString() };
      }
      return {};
    }),
    baskanaIlet: secenek?.baskanaIlet ?? (async () => ({ isId: 'is-1', baslik: 'Test işi' })),
    kartGoster: secenek?.kartGoster ?? (() => true),
    panelDurumu: () => ({}),
    soruBul: () => undefined,
    mikrofonuBirak: () => {},
    hedefAl: secenek?.hedefAl ?? (() => ({ isId: 'a', sessionId: undefined, proje: undefined, serit: false })),
    bekleyenPlanId: () => undefined,
  });

  return { win, doc, $, denetim, konusulanWindows };
}

async function canliBaslat(secenek?: Parameters<typeof tarayiciKur>[0]) {
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  const t = tarayiciKur(secenek);
  t.$('alice-konus').tetikle('click', { detail: 0 });
  await vi.advanceTimersByTimeAsync(0);
  const ws = SahteWebSocket.ornekler.at(-1)!;
  ws.tetikle('open');
  const gelen = (mesaj: unknown, hedefWs = SahteWebSocket.ornekler.at(-1)!) =>
    hedefWs.tetikle('message', { data: JSON.stringify(mesaj) });
  gelen({ setupComplete: {} }, ws);
  return { ...t, ws, gelen };
}

const toolResponselar = (ws: SahteWebSocket) =>
  ws.giden.filter((m) => 'toolResponse' in m).map((m) => (m.toolResponse as { functionResponses: Array<{ id: string; name: string; response: Record<string, unknown> }> }).functionResponses);

afterEach(() => {
  vi.useRealTimers();
  globalleriGeriAl();
});

describe('Nova tek ses ve oturum akışı', () => {
  it('iki ayrı toolCall peş peşe gelince tek toolResponse içinde birleşir ve zatenSoyledin eklenir', async () => {
    let sayac = 0;
    const { ws, gelen } = await canliBaslat({
      yanitToplamaMs: 120,
      baskanaIlet: async () => ({ isId: `is-${++sayac}`, baslik: `İş ${sayac}` }),
    });
    gelen({ serverContent: { outputTranscription: { text: 'Hemen ilgileniyorum.' } } });
    gelen({ toolCall: { functionCalls: [{ id: 'c1', name: 'baskana_ilet', args: { talimat: 'ilk iş', ham: 'ilk', yeniIs: true } }] } });
    await vi.advanceTimersByTimeAsync(30);
    gelen({ toolCall: { functionCalls: [{ id: 'c2', name: 'baskana_ilet', args: { talimat: 'ikinci iş', ham: 'ikinci', yeniIs: true } }] } });
    await vi.advanceTimersByTimeAsync(200);

    const yanitlar = toolResponselar(ws);
    expect(yanitlar).toHaveLength(1);
    expect(yanitlar[0]!.map((r) => r.id)).toEqual(['c1', 'c2']);
    expect(yanitlar[0]![1]!.response).toMatchObject({
      zatenSoyledin: 'Hemen ilgileniyorum.',
      soylerken: expect.stringContaining('tekrar etme'),
    });
  });

  it('suruyor + önceden konuşma varsa o turun sesi çalınmaz; sonraki gerçek cevap çalınır', async () => {
    const kartlar: unknown[] = [];
    let isBitti = false;
    const { gelen } = await canliBaslat({
      yanitToplamaMs: 0,
      kartGoster: (k) => { kartlar.push(k); return true; },
      istek: async (yol: string, govde?: unknown) => {
        if (yol === '/api/alice/oturum') return { belirtec: 'auth_tokens/test', model: 'models/m', bitis: new Date(Date.now() + 600_000).toISOString() };
        if (yol === '/api/alice/bilgisayar') {
          const g = govde as Record<string, unknown>;
          if (!g.islem) return { ok: true, gorevId: 'g1', gorev: g.gorev, durum: 'calisiyor', adim: 0, mesaj: 'Başladım' };
          return isBitti
            ? { gorevId: 'g1', adim: 2, durum: 'bitti', mesaj: 'Şarkı açıldı.' }
            : { gorevId: 'g1', adim: 1, durum: 'calisiyor', mesaj: 'Devam ediyor' };
        }
        return {};
      },
    });
    const sesCtx = SahteAudioContext.ornekler[0]!;
    gelen({ serverContent: { inputTranscription: { text: 'Spotify aç', finished: true } } });
    // Model araçtan önce konuştu.
    gelen({ serverContent: { outputTranscription: { text: 'Bakıyorum.' } } });
    gelen({ toolCall: { functionCalls: [{ id: 'y1', name: 'yap', args: { istek: 'Spotify aç' } }] } });
    await vi.advanceTimersByTimeAsync(9_500);

    // sessizTur etkin: modelin tekrar konuşması çalınmaz ve karta düşmez.
    const oncekiKaynakSayisi = sesCtx.kaynaklar.length;
    gelen({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: 'AAAAAA==' } }] }, outputTranscription: { text: 'Uğraşıyorum, bitince söylerim.' } } });
    expect(sesCtx.kaynaklar.length).toBe(oncekiKaynakSayisi);
    gelen({ serverContent: { turnComplete: true } });

    // İş bitip sonraki gerçek cevap geldiğinde ses çalınır.
    isBitti = true;
    await vi.advanceTimersByTimeAsync(1_000);
    gelen({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: 'AAAAAA==' } }] }, outputTranscription: { text: 'Şarkı açıldı.' } } });
    expect(sesCtx.kaynaklar.length).toBe(oncekiKaynakSayisi + 1);
    gelen({ serverContent: { turnComplete: true } });
    expect(JSON.stringify(kartlar)).toContain('Şarkı açıldı.');
  });

  it('operatör kapatınca bekleyen haber için ne Nova ne Windows konuşur', async () => {
    const sesIstekleri: string[] = [];
    const { gelen, denetim, konusulanWindows } = await canliBaslat({
      hatirlatmaYokla: true,
      istek: async (yol: string, govde?: unknown) => {
        if (yol === '/api/alice/oturum') return { belirtec: 'auth_tokens/test', model: 'models/m', bitis: new Date(Date.now() + 600_000).toISOString() };
        if (yol === '/api/alice/seslendir') { sesIstekleri.push((govde as { metin: string }).metin); return { ses: 'AAAA' }; }
        if (yol === '/api/alice/hatirlatmalar/vade') return { gelenler: [{ id: 'h1', metin: 'Toplantı vakti', zaman: new Date().toISOString() }] };
        return {};
      },
    });
    // Aktif tur açıkken hatırlatma bekleyenDuyurular kuyruğuna alınır.
    gelen({ serverContent: { inputTranscription: { text: 'Durum ne' } } });
    await vi.advanceTimersByTimeAsync(3_100);

    // Operatör konuşmayı kapatır.
    denetim.kapat();
    await vi.advanceTimersByTimeAsync(2_000);

    expect(sesIstekleri).toEqual([]);
    expect(SahteAudio.ornekler).toEqual([]);
    expect(konusulanWindows).toEqual([]);
  });

  it('kopan bağlantıda bekleyen haber yeni oturumda tam bir kez söylenir', async () => {
    const sesIstekleri: string[] = [];
    let vadeVerildi = false;
    const { ws, gelen, konusulanWindows } = await canliBaslat({
      hatirlatmaYokla: true,
      istek: async (yol: string, govde?: unknown) => {
        if (yol === '/api/alice/oturum') return { belirtec: 'auth_tokens/test', model: 'models/m', bitis: new Date(Date.now() + 600_000).toISOString() };
        if (yol === '/api/alice/seslendir') { sesIstekleri.push((govde as { metin: string }).metin); return { ses: 'AAAA' }; }
        if (yol === '/api/alice/hatirlatmalar/vade') {
          if (vadeVerildi) return { gelenler: [] };
          vadeVerildi = true;
          return { gelenler: [{ id: 'h2', metin: 'İlacını al', zaman: new Date().toISOString() }] };
        }
        return {};
      },
    });
    // Aktif tur sürerken hatırlatma kuyruğa girer.
    gelen({ serverContent: { inputTranscription: { text: 'Bir saniye' } } });
    await vi.advanceTimersByTimeAsync(3_100);
    expect(JSON.stringify(ws.giden)).not.toContain('İlacını al');

    // Bağlantı beklenmedik biçimde kopar → yeniden bağlanma başlar.
    ws.tetikle('close', { code: 1006, reason: 'network' });
    await vi.advanceTimersByTimeAsync(1_100);
    const yeniWs = SahteWebSocket.ornekler.at(-1)!;
    expect(yeniWs).not.toBe(ws);
    yeniWs.tetikle('open');
    gelen({ setupComplete: {} }, yeniWs);
    await vi.advanceTimersByTimeAsync(200);

    const gidenMetin = JSON.stringify(yeniWs.giden);
    expect(gidenMetin.split('Hatırlatma: İlacını al').length - 1).toBe(1);
    expect(sesIstekleri).toEqual([]);
    expect(konusulanWindows).toEqual([]);
  });

  it('konuşma kapalıyken haberler Nova sesiyle sırayla çalınır; Windows sesi yalnız anahtar_yok olunca çıkar', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'setInterval'] });
    const sesIstekleri: string[] = [];
    let hataModu: 'yok' | 'gecici' | 'anahtar_yok' = 'yok';
    let vadeNo = 0;
    const { konusulanWindows } = tarayiciKur({
      hatirlatmaYokla: true,
      istek: async (yol: string, govde?: unknown) => {
        if (yol === '/api/alice/hatirlatmalar/vade') {
          vadeNo++;
          if (vadeNo === 1) return { gelenler: [{ id: 'a1', metin: 'İlk haber', zaman: new Date().toISOString() }, { id: 'a2', metin: 'İkinci haber', zaman: new Date().toISOString() }] };
          if (vadeNo === 2) return { gelenler: [{ id: 'a3', metin: 'Geçici hata haberi', zaman: new Date().toISOString() }] };
          if (vadeNo === 3) return { gelenler: [{ id: 'a4', metin: 'Anahtarsız haber', zaman: new Date().toISOString() }] };
          return { gelenler: [] };
        }
        if (yol === '/api/alice/seslendir') {
          sesIstekleri.push((govde as { metin: string }).metin);
          if (hataModu === 'gecici') throw Object.assign(new Error('Ses üretilemedi'), { status: 502, code: 'belirtec_hatasi' });
          if (hataModu === 'anahtar_yok') throw Object.assign(new Error('Anahtar yok'), { status: 503, code: 'anahtar_yok' });
          return { ses: 'UklGRg==' };
        }
        return {};
      },
    });

    // 1) Normal durumda iki haber sırayla Nova WAV ile çalınır.
    await vi.advanceTimersByTimeAsync(3_100);
    expect(sesIstekleri).toEqual(['Hatırlatma: İlk haber', 'Hatırlatma: İkinci haber']);
    expect(SahteAudio.ornekler).toHaveLength(2);
    expect(konusulanWindows).toEqual([]);

    // 2) Geçici 502 hatasında Windows erkek sesi devreye girmez.
    hataModu = 'gecici';
    await vi.advanceTimersByTimeAsync(30_000);
    expect(konusulanWindows).toEqual([]);

    // 3) Yalnız code === 'anahtar_yok' olunca Windows sesi konuşur.
    hataModu = 'anahtar_yok';
    await vi.advanceTimersByTimeAsync(30_000);
    expect(konusulanWindows).toEqual(['Hatırlatma: Anahtarsız haber']);
  });
});

describe('NovaSesi önbelleği ve okuma doğrulaması', () => {
  it('aynı sözü diskten okur, ses/ton değişince yeniden üretir, eşzamanlı istekte tek üretim yapar', async () => {
    const klasor = geciciKlasor('nova-sesi-');
    let ayar: AsistanAyar = { ses: 'Aoede', ton: 'sakin' };
    const uret = vi.fn(async (metin: string) => {
      await new Promise((coz) => setTimeout(coz, 10));
      return { pcm: Buffer.from([1, 2, 3, 4]), yazi: metin };
    });
    const servis = new NovaSesi(klasor, () => ayar, uret);

    const [a, b] = await Promise.all([servis.seslendir('Durdurdum.'), servis.seslendir('Durdurdum.')]);
    expect(uret).toHaveBeenCalledTimes(1);
    expect(a.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(a.equals(b)).toBe(true);
    expect(a.equals(wavYap(Buffer.from([1, 2, 3, 4])))).toBe(true);

    // İkinci çağrı disk önbelleğinden gelir.
    const c = await servis.seslendir('  Durdurdum.  ');
    expect(uret).toHaveBeenCalledTimes(1);
    expect(c.equals(a)).toBe(true);

    // Ses veya ton değişince yeni önbellek anahtarıyla yeniden üretilir.
    ayar = { ses: 'Kore', ton: 'sakin' };
    await servis.seslendir('Durdurdum.');
    expect(uret).toHaveBeenCalledTimes(2);
    ayar = { ses: 'Kore', ton: 'enerjik' };
    await servis.seslendir('Durdurdum.');
    expect(uret).toHaveBeenCalledTimes(3);
  });

  it('metni okumak yerine cevap veren sesi reddeder; ikinci deneme tutarsa kabul eder, ikisi de tutmazsa hata verir', async () => {
    const klasor = geciciKlasor('nova-sesi-red-');
    let deneme = 0;
    const uret = vi.fn(async (metin: string) => {
      deneme++;
      if (deneme === 1) return { pcm: Buffer.from([9, 9]), yazi: 'Tabii hemen yardımcı olayım sana!' };
      return { pcm: Buffer.from([5, 6, 7, 8]), yazi: metin };
    });
    const servis = new NovaSesi(klasor, () => ({}), uret);
    const wav = await servis.seslendir('Ekrandaki adım için onayını bekliyorum.');
    expect(uret).toHaveBeenCalledTimes(2);
    expect(wav.equals(wavYap(Buffer.from([5, 6, 7, 8])))).toBe(true);

    // Her iki deneme de yanlış okursa hata atar ve diske dosya yazmaz.
    const klasor2 = geciciKlasor('nova-sesi-fail-');
    const kotu = vi.fn(async () => ({ pcm: Buffer.from([1, 2]), yazi: 'Anladım, başka bir isteğin var mı?' }));
    const servis2 = new NovaSesi(klasor2, () => ({}), kotu);
    await expect(servis2.seslendir('Durdurdum.')).rejects.toMatchObject({ name: 'AliceHatasi', durumKodu: 502, kod: 'belirtec_hatasi' });
    expect(kotu).toHaveBeenCalledTimes(2);
    expect(existsSync(klasor2) ? readdirSync(klasor2) : []).toEqual([]);
  });

  it('boş veya yalnız boşluk içeren metni reddeder', async () => {
    const servis = new NovaSesi(geciciKlasor('nova-sesi-bos-'), () => ({}), vi.fn());
    await expect(servis.seslendir('   ')).rejects.toBeInstanceOf(AliceHatasi);
  });
});

describe('calmaIddiasi (gerçek Türkçe cümleler)', () => {
  it.each<[string, string, 'calmali' | 'susmali' | undefined]>([
    // Çalmalı
    ["Spotify'dan Tarkan çal", 'Tarkan açtım.', 'calmali'],
    ['Müzik aç', 'Açtım.', 'calmali'],
    ['Şarkıyı açsana', 'Tamam.', 'calmali'],
    ['Bu parçayı açar mısın', 'Hazır.', 'calmali'],
    ["YouTube'da Lo-Fi müzik çalar mısın", 'Başladı.', 'calmali'],
    ['Kaldığım yerden podcasti devam ettir', 'Tamam.', 'calmali'],
    ['Radyoyu oynat', 'Açtım.', 'calmali'],
    ['Spotify aç', 'Tarkan şu an çalıyor.', 'calmali'],
    ['YouTube aç', 'Videoyu oynattım.', 'calmali'],
    ['Müzik listemi aç', 'İlk şarkıyı başlattım.', 'calmali'],
    ['Şarkıyı devam ettir', 'Devam ettirdim.', 'calmali'],
    // Susmalı
    ['Müziği durdur', 'Müziği durdurdum.', 'susmali'],
    ['Spotify şarkıyı duraklat', 'Duraklattım.', 'susmali'],
    ['Videoyu kapat', 'Videoyu kapattım.', 'susmali'],
    ['Radyoyu sustur', 'Susturdum.', 'susmali'],
    // Medya oynatma gerektirmez
    ['Şarkı sözlerini aç', 'Sözleri açtım.', undefined],
    ['Spotify çalma listesini göster', 'Listeyi gösterdim.', undefined],
    ["Spotify'ı aç", 'Spotify penceresini açtım.', undefined],
    ['Video düzenleme uygulamasını aç', 'Uygulamayı açtım.', undefined],
    ['Hesap makinesini aç ve 12 ile 8 çarp', '96 çıktı.', undefined],
  ])('"%s" / "%s" → %s', (gorev, ozet, beklenen) => {
    expect(calmaIddiasi(gorev, ozet)).toBe(beklenen);
  });
});

describe('medyaCeliskisi: çalmıyorken "başlattım" diyen beyin başarı sayılmaz', () => {
  function beyinKur(turlar: Array<{ c: Array<[string, Record<string, unknown>]> }>, calanMedya: () => Promise<readonly string[]>) {
    const on = { baslik: 'Spotify', surec: 'spotify', kimlik: '1:2' };
    const girdiler: Array<{ sonuclar?: readonly AracSonucu[]; gozlem?: Gozlem; not?: string }> = [];
    let sira = 0;
    const skydive = {
      onEsc: undefined,
      pencere: async () => ({ ...on, girdiMs: 99_999 }),
      gozle: async () => ({ mime: 'image/png', veri: 'AAAA', pencereler: [], alan: { x: 0, y: 0, en: 1000, boy: 1000 }, ...on }),
      durum: async () => ({ hal: 'hazir', faz: 'done' }),
      yap: async () => 'done',
      dur: async () => {},
      kapat: () => {},
      bekleyenOnay: () => undefined,
      fareBos: async () => true,
    };
    const servis = new EkranGoreviServisi({
      skydive: skydive as never,
      acikMi: () => true,
      platform: 'win32',
      beklemeMs: 1,
      yoklamaMs: 1,
      onayMs: 500,
      calanMedya,
      calistir: async (i) => {
        if (i.eylem === 'incele') return { ok: true, ogeler: [{ tip: 'Button', ad: 'Oynat' }], kesildi: false };
        if (i.eylem === 'pencereler') return { ok: true, pencereler: [on] };
        return { ok: true, degisti: true };
      },
      beyin: () => ({
        guclen: () => false,
        sonraki: async (g) => {
          girdiler.push(g);
          const t = turlar[Math.min(sira++, turlar.length - 1)]!;
          return { dusunce: 'deniyorum', cagrilar: t.c.map(([ad, args]) => ({ ad, args })) };
        },
      }),
    });
    return {
      girdiler,
      async calis(gorev: string) {
        await servis.basla(gorev);
        await vi.waitFor(() => expect(['bitti', 'soru', 'durdu', 'hata']).toContain(servis.durum()!.durum), { timeout: 3000, interval: 2 });
        return servis.durum()!;
      },
    };
  }

  it('hiçbir şey çalmıyorken "başlattım" diyen beyin reddedilir ve hata döner; gerçekten çalınca bitti olur', async () => {
    const yalanci = beyinKur([
      { c: [['tikla', { hedef: 'Oynat' }]] },
      { c: [['bitti', { basarili: true, ozet: 'Tarkan şarkısını başlattım.' }]] },
    ], async () => []);
    const sonuc = await yalanci.calis("Spotify'dan Tarkan çal");
    expect(sonuc).toMatchObject({ durum: 'hata', mesaj: 'Denedim ama çalmaya başlamadı.' });
    expect(JSON.stringify(yalanci.girdiler[2]!.sonuclar)).toContain('hiçbir şey çalmıyor');

    const gercek = beyinKur([
      { c: [['tikla', { hedef: 'Oynat' }]] },
      { c: [['bitti', { basarili: true, ozet: 'Tarkan şarkısını başlattım.' }]] },
    ], async () => ['Spotify: Tarkan - Kuzu Kuzu']);
    expect(await gercek.calis("Spotify'dan Tarkan çal")).toMatchObject({ durum: 'bitti', mesaj: 'Tarkan şarkısını başlattım.' });
  });
});

describe('adlariYaz', () => {
  it('yabancı adların Türkçe okunuşlarını doğru yazıma çevirir, ilgisiz kelimeleri bozmaz', () => {
    expect(adlariYaz('Cemınay ve ceminay yanıt verdi.')).toBe('Gemini ve Gemini yanıt verdi.');
    expect(adlariYaz('Ci Pi Ti, ci-pi-ti ve Cipiti hazır.')).toBe('GPT, GPT ve GPT hazır.');
    expect(adlariYaz("Klod'a verdim, Klod'un işi bitti, klod tamam.")).toBe("Claude'a verdim, Claude'un işi bitti, Claude tamam.");
    expect(adlariYaz("Spotifay'da spotifay çalıyor.")).toBe("Spotify'da Spotify çalıyor.");
    // Kelime içi eşleşme bozulmamalı.
    expect(adlariYaz('klodikasyon ve niklod kelimeleri değişmez.')).toBe('klodikasyon ve niklod kelimeleri değişmez.');
  });
});

describe('kırılan gerçek senaryolar (kodda saptanan hatalar)', () => {
  it('HATA-1: önceki turdan kalan soylenen <1500 ms içinde yeni turda sessizTur açıp ilk yanıtı yutar', async () => {
    const { gelen } = await canliBaslat({
      yanitToplamaMs: 0,
      istek: async (yol: string, govde?: unknown) => {
        if (yol === '/api/alice/oturum') return { belirtec: 'auth_tokens/test', model: 'models/m', bitis: new Date(Date.now() + 600_000).toISOString() };
        if (yol === '/api/alice/bilgisayar') {
          const g = govde as Record<string, unknown>;
          if (!g.islem) return { ok: true, gorevId: 'g1', gorev: g.gorev, durum: 'calisiyor', adim: 0, mesaj: 'Başladım' };
          return { gorevId: 'g1', adim: 1, durum: 'calisiyor', mesaj: 'Devam' };
        }
        return {};
      },
    });
    const sesCtx = SahteAudioContext.ornekler[0]!;
    // Tur 1: Nova bir önceki soruyu cevapladı ve tur bitti.
    gelen({ serverContent: { inputTranscription: { text: 'Saat kaç?', finished: true } } });
    gelen({ serverContent: { outputTranscription: { text: 'Saat üç.' } } });
    gelen({ serverContent: { turnComplete: true } });

    // 800 ms sonra operatör yepyeni bir istek söyler; model konuşmadan doğrudan yap çağırır.
    await vi.advanceTimersByTimeAsync(800);
    gelen({ serverContent: { inputTranscription: { text: "Spotify'da Tarkan aç", finished: true } } });
    gelen({ toolCall: { functionCalls: [{ id: 'y1', name: 'yap', args: { istek: 'Spotify Tarkan aç' } }] } });
    await vi.advanceTimersByTimeAsync(9_500);

    // Model bu yeni istek için İLK kez konuşuyor: yutulmamalı!
    const once = sesCtx.kaynaklar.length;
    gelen({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: 'AAAAAA==' } }] }, outputTranscription: { text: 'Uğraşıyorum, bitince söylerim.' } } });
    expect(sesCtx.kaynaklar.length).toBe(once + 1);
  });

  it('HATA-2: yap çalışırken operatör "dur" deyince sonucBekle undefined döner, sessizTur durdurma cevabını yutar', async () => {
    const { gelen } = await canliBaslat({
      yanitToplamaMs: 0,
      istek: async (yol: string, govde?: unknown) => {
        if (yol === '/api/alice/oturum') return { belirtec: 'auth_tokens/test', model: 'models/m', bitis: new Date(Date.now() + 600_000).toISOString() };
        if (yol === '/api/alice/bilgisayar') {
          const g = govde as Record<string, unknown>;
          if (!g.islem) return { ok: true, gorevId: 'g1', gorev: g.gorev, durum: 'calisiyor', adim: 0, mesaj: 'Başladım' };
          if (g.islem === 'dur') return { gorevId: 'g1', durum: 'durdu', mesaj: 'Durdurdum.' };
          return { gorevId: 'g1', adim: 1, durum: 'calisiyor', mesaj: 'Devam' };
        }
        return {};
      },
    });
    const sesCtx = SahteAudioContext.ornekler[0]!;
    gelen({ serverContent: { inputTranscription: { text: 'Spotify aç', finished: true } } });
    gelen({ serverContent: { outputTranscription: { text: 'Bakıyorum.' } } });
    gelen({ toolCall: { functionCalls: [{ id: 'y1', name: 'yap', args: { istek: 'Spotify aç' } }] } });
    await vi.advanceTimersByTimeAsync(500);

    // Operatör durdurur; modelin durdurma cevabı yutulmamalı.
    gelen({ serverContent: { inputTranscription: { text: 'Dur.', finished: true } } });
    await vi.advanceTimersByTimeAsync(50);
    const once = sesCtx.kaynaklar.length;
    gelen({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: 'AAAAAA==' } }] }, outputTranscription: { text: 'Tamam, durdurdum.' } } });
    expect(sesCtx.kaynaklar.length).toBe(once + 1);
  });

  it('HATA-3: yeniden bağlanma beklenirken operatör kapatırsa tasinanDuyurular temizlenmiyor, sonraki yeni oturumda okunuyor', async () => {
    let vadeVerildi = false;
    const { ws, gelen, denetim, $ } = await canliBaslat({
      hatirlatmaYokla: true,
      istek: async (yol: string) => {
        if (yol === '/api/alice/oturum') return { belirtec: 'auth_tokens/test', model: 'models/m', bitis: new Date(Date.now() + 600_000).toISOString() };
        if (yol === '/api/alice/hatirlatmalar/vade') {
          if (vadeVerildi) return { gelenler: [] };
          vadeVerildi = true;
          return { gelenler: [{ id: 'h3', metin: 'Eski bekleyen haber', zaman: new Date().toISOString() }] };
        }
        return {};
      },
    });
    gelen({ serverContent: { inputTranscription: { text: 'Dinle' } } });
    await vi.advanceTimersByTimeAsync(3_100);

    // Bağlantı kopar → 1 sn yeniden bağlanma zamanlayıcısı kurulur, haber tasinanDuyurular'a geçer.
    ws.tetikle('close', { code: 1006 });
    await vi.advanceTimersByTimeAsync(300);
    // Operatör yeniden bağlanmayı iptal edip kapatır.
    denetim.kapat();
    await vi.advanceTimersByTimeAsync(5_000);

    // Sonradan operatör yeni bir oturum açar; iptal edilen eski haber söylenmemeli.
    $('alice-konus').tetikle('click', { detail: 0 });
    await vi.advanceTimersByTimeAsync(0);
    const yeniWs = SahteWebSocket.ornekler.at(-1)!;
    yeniWs.tetikle('open');
    gelen({ setupComplete: {} }, yeniWs);
    await vi.advanceTimersByTimeAsync(200);
    expect(JSON.stringify(yeniWs.giden)).not.toContain('Eski bekleyen haber');
  });

  it('HATA-4: ikinci araç çağrısı nullish hata ile reddedince tutulan ilk yanıt da dahil hiçbir toolResponse gönderilmez', async () => {
    const { ws, gelen } = await canliBaslat({
      yanitToplamaMs: 120,
      baskanaIlet: async () => ({ isId: 'is-1', baslik: 'Birinci iş' }),
      istek: async (yol: string) => {
        if (yol === '/api/alice/oturum') return { belirtec: 'auth_tokens/test', model: 'models/m', bitis: new Date(Date.now() + 600_000).toISOString() };
        if (yol === '/api/alice/hava') return Promise.reject(undefined);
        return {};
      },
    });
    gelen({ toolCall: { functionCalls: [{ id: 'c1', name: 'baskana_ilet', args: { talimat: 'iş 1', ham: '1', yeniIs: true } }] } });
    await vi.advanceTimersByTimeAsync(20);
    gelen({ toolCall: { functionCalls: [{ id: 'c2', name: 'bilgi_oku', args: { konu: 'hava', sehir: 'Ankara' } }] } });
    await vi.advanceTimersByTimeAsync(300);

    const gonderilenIdler = toolResponselar(ws).flat().map((r) => r.id);
    expect(gonderilenIdler).toEqual(['c1', 'c2']);
  });

  it('HATA-5: yanitToplamaMs beklemesinde hedefDegisti() kuyruktaki ikinci aracın turunu iptal eder', async () => {
    let hedef: Record<string, unknown> = { isId: 'sohbet-1' };
    let n = 0;
    const { ws, gelen, denetim } = await canliBaslat({
      yanitToplamaMs: 120,
      hedefAl: () => hedef,
      baskanaIlet: async () => ({ isId: `is-${++n}`, baslik: `İş ${n}` }),
    });
    gelen({ toolCall: { functionCalls: [{ id: 'c1', name: 'baskana_ilet', args: { talimat: 'iş 1', ham: '1', yeniIs: true } }] } });
    await vi.advanceTimersByTimeAsync(20);
    gelen({ toolCall: { functionCalls: [{ id: 'c2', name: 'baskana_ilet', args: { talimat: 'iş 2', ham: '2', yeniIs: true } }] } });
    hedef = { isId: 'sohbet-2' };
    denetim.hedefDegisti();
    await vi.advanceTimersByTimeAsync(200);

    const yanitlar = toolResponselar(ws).flat();
    expect(yanitlar).toMatchObject([
      { id: 'c1', response: { isId: 'is-1' } },
      { id: 'c2', response: { isId: 'is-2' } },
    ]);
  });

  it('HATA-6: kapalıyken çalan kendiSesimle sesi yeni canlı oturum açılınca kesilmiyor', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    let vadeVerildi = false;
    const { $ } = tarayiciKur({
      hatirlatmaYokla: true,
      istek: async (yol: string) => {
        if (yol === '/api/alice/oturum') return { belirtec: 'auth_tokens/test', model: 'models/m', bitis: new Date(Date.now() + 600_000).toISOString() };
        if (yol === '/api/alice/seslendir') return { ses: 'UklGRg==' };
        if (yol === '/api/alice/hatirlatmalar/vade') {
          if (vadeVerildi) return { gelenler: [] };
          vadeVerildi = true;
          return { gelenler: [{ id: 'h4', metin: 'Uzun hatırlatma metni', zaman: new Date().toISOString() }] };
        }
        return {};
      },
    });
    SahteAudio.otomatikBitis = false;
    await vi.advanceTimersByTimeAsync(3_100);
    expect(SahteAudio.ornekler).toHaveLength(1);
    expect(SahteAudio.ornekler[0]!.paused).toBe(false);

    // Operatör canlı konuşma başlatır; arka plandaki WAV oynatımı kesilmelidir.
    $('alice-konus').tetikle('click', { detail: 0 });
    await vi.advanceTimersByTimeAsync(0);
    expect(SahteAudio.ornekler[0]!.paused).toBe(true);
  });

  it('HATA-7: sesCal içinde Audio.play senkron hata atarsa okuyor/küre konusuyor durumunda takılı kalır', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'setInterval'] });
    const kure = { durum: vi.fn(), yazi: vi.fn(), dinle: () => {} };
    tarayiciKur({
      hatirlatmaYokla: true,
      kure,
      istek: async (yol: string) => {
        if (yol === '/api/alice/seslendir') return { ses: 'UklGRg==' };
        if (yol === '/api/alice/hatirlatmalar/vade') return { gelenler: [{ id: 'h5', metin: 'Deneme', zaman: new Date().toISOString() }] };
        return {};
      },
    });
    SahteAudio.senkronHata = new Error('senkron oynatma hatası');
    await vi.advanceTimersByTimeAsync(3_100);

    const sonDurum = kure.durum.mock.calls.at(-1)?.[0];
    expect(sonDurum).not.toBe('konusuyor');
  });

  it('HATA-8: calmaIddiasi oynatma olmayan medya işini calmali sayar, video açma ve ekli fiilleri kaçırır', () => {
    expect(calmaIddiasi('Spotify uygulamasında en son çalınan şarkıyı oynat.', 'Son dinlenen şarkıyı başlattım.')).toBe('calmali');
    expect(calmaIddiasi('Spotify uygulamasını başlat', 'Spotify açıldı.')).toBeUndefined();
    expect(calmaIddiasi('Film indirmeyi başlat', 'Film indirmesini başlattım.')).toBeUndefined();
    expect(calmaIddiasi("YouTube'dan komik video aç", 'Videoyu açtım.')).toBe('calmali');
    expect(calmaIddiasi('Müziği oynatır mısın', 'Tamam.')).toBe('calmali');
  });

  it('HATA-9: başka uygulama çalarken YouTube durdurulunca medyaCeliskisi işi hatalı sayar', async () => {
    const on = { baslik: 'YouTube', surec: 'chrome', kimlik: '1:2' };
    const servis = new EkranGoreviServisi({
      skydive: {
        onEsc: undefined,
        pencere: async () => ({ ...on, girdiMs: 99_999 }),
        gozle: async () => ({ mime: 'image/png', veri: 'AAAA', pencereler: [], alan: { x: 0, y: 0, en: 1000, boy: 1000 }, ...on }),
        durum: async () => ({ hal: 'hazir', faz: 'done' }),
        yap: async () => 'done',
        dur: async () => {},
        kapat: () => {},
        bekleyenOnay: () => undefined,
        fareBos: async () => true,
      } as never,
      acikMi: () => true,
      platform: 'win32',
      beklemeMs: 1,
      yoklamaMs: 1,
      onayMs: 500,
      calanMedya: async () => ['Spotify: Tarkan'],
      calistir: async (i) => (i.eylem === 'incele' ? { ok: true, ogeler: [{ tip: 'Button', ad: 'Duraklat' }], kesildi: false } : { ok: true, degisti: true }),
      beyin: () => {
        let s = 0;
        return {
          guclen: () => false,
          sonraki: async () => ({
            dusunce: 'YouTube durduruluyor',
            cagrilar: s++ === 0
              ? [{ ad: 'tikla', args: { hedef: 'Duraklat' } }]
              : [{ ad: 'bitti', args: { basarili: true, ozet: 'YouTube videosunu durdurdum.' } }],
          }),
        };
      },
    });
    await servis.basla('YouTube videosunu durdur');
    await vi.waitFor(() => expect(['bitti', 'soru', 'durdu', 'hata']).toContain(servis.durum()!.durum), { timeout: 3000, interval: 2 });
    expect(servis.durum()!.durum).toBe('bitti');
  });

  it('HATA-10: NovaSesi maskelenmeyen gizli bilgiyi (telefon/şifre) üreticiye gönderir ve diske .wav önbellekler', async () => {
    const klasor = geciciKlasor('nova-sesi-gizli-');
    const gidenler: string[] = [];
    const servis = new NovaSesi(klasor, () => ({}), async (metin) => {
      gidenler.push(metin);
      return { pcm: Buffer.from([1, 2, 3, 4]), yazi: metin };
    });
    await servis.seslendir('Kart şifresi 482910 telefon 0532 123 45 67');
    expect(gidenler[0]).not.toContain('482910');
    expect(gidenler[0]).not.toContain('0532 123 45 67');
    expect(existsSync(klasor) ? readdirSync(klasor) : []).toEqual([]);
  });

  it('HATA-11: aynenOkundu kısa metinde sohbet cevabını kabul eder, OKUNUS telaffuzunu reddeder', () => {
    expect(aynenOkundu('Durdurdum.', 'Durdurdum ama neyi durdurdum?')).toBe(false);
    expect(aynenOkundu('Claude, GPT ve Gemini.', 'Klod, ci pi ti ve cemınay.')).toBe(true);
  });
});

describe('"yapıyorum" deyip araç çağırmamak', () => {
  const giden = (ws: SahteWebSocket) => ws.giden.map((m) => JSON.stringify(m));
  const sozVer = async (gelen: (m: unknown) => void, soz: string, cevap: string) => {
    await vi.advanceTimersByTimeAsync(3_000);
    gelen({ serverContent: { inputTranscription: { text: soz, finished: true } } });
    gelen({ serverContent: { outputTranscription: { text: cevap } } });
    gelen({ serverContent: { turnComplete: true } });
  };

  it('iş sözünü sohbetten ayırır', () => {
    expect(['Ses seviyesini yüzde 60\'a çıkardım ve Not Defteri\'ni açıyorum.', "yap(istek='İndirilenler klasörü')", 'Anlaşıldı, hemen ses seviyesini yüzde ona çekiyorum.', 'Hemen bakıyorum.', 'Spotify\'da şarkıyı başlattım.', 'Tamam, kapatıyorum.', 'Notunu kaydettim.', 'Bilgisayarı yeniden başlatıyorum.', 'Sesi kıstım.', 'Chrome\'u öne getiriyorum.', 'Ekibe iletiyorum.', 'Dosyayı arıyorum.', 'Hatırlatmayı ekledim.', 'Hallettim.', 'Kotaları kontrol ediyorum.', 'Karanlık temaya geçtim.'].filter((c) => !isSozuMu(c))).toEqual([]);
    expect(['Rica ederim, ne zaman istersen buradayım.', 'Anladım, prova yapıyoruz. Hava güzel dediğinde şarkıyı açacağım. Hazırım, bekliyorum.', 'Seni dinliyorum.', 'Ben Claude\'u tercih ediyorum.', 'Bence direkt uyu, çok yorulmuşsun.', 'Hangi şarkıyı açayım?', 'Anlıyorum, zor bir gün olmuş.', 'Şu an saat beşi çeyrek geçiyor.', 'Spotify daha iyi bir seçim.', 'Bu konuda emin değilim.', 'Chrome\'u tavsiye ediyorum.', 'Açık söyleyeyim, yürüyüş iyi gelir.', 'Teşekkür ederim.'].filter((c) => isSozuMu(c))).toEqual([]);
  });

  it('söz bir kez geri verilir; ikinci tur sessizdir ve yine yapmazsa yapamadığını söyler', async () => {
    const { ws, gelen } = await canliBaslat({ yanitToplamaMs: 0 });
    await sozVer(gelen, 'Sesi yüzde altmış yap', 'Sesi yüzde altmışa çıkarıyorum.');
    expect(giden(ws).filter((m) => m.includes('hiçbir şey yapılmadı'))).toHaveLength(1);
    const ses = SahteAudioContext.ornekler[0]!.kaynaklar.length;
    gelen({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: 'AAAAAA==' } }] }, outputTranscription: { text: 'Hemen ayarlıyorum.' } } });
    expect(SahteAudioContext.ornekler[0]!.kaynaklar.length).toBe(ses);
    gelen({ serverContent: { turnComplete: true } });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(giden(ws).filter((m) => m.includes('hiçbir şey yapılmadı'))).toHaveLength(1);
    expect(giden(ws).filter((m) => m.includes('Bunu yapamadım'))).toHaveLength(1);
  });

  it('sohbet cevabı geri verilmez', async () => {
    const { ws, gelen } = await canliBaslat({ yanitToplamaMs: 0 });
    await sozVer(gelen, 'Bugün çok yoruldum ya', 'Zor bir gün olmuş, biraz dinlen istersen.');
    await vi.advanceTimersByTimeAsync(3_000);
    expect(giden(ws).filter((m) => m.includes('hiçbir şey yapılmadı'))).toEqual([]);
  });
});
