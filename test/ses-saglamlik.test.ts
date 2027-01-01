import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm, { runInNewContext } from 'node:vm';
import { deflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error Tarayıcı ES modülüdür (tsconfig allowJs kapalı).
import { aliceKur as aliceKurHam, uyandirmaSozuMu as uyandirmaSozuMuHam } from '../public/alice.js';
// @ts-expect-error Tarayıcı ES modülüdür (tsconfig allowJs kapalı).
import { uyandirmaSonrasi, yerelKomutCoz } from '../public/yerel-komut.js';
// @ts-expect-error Tarayıcı ES modülüdür (tsconfig allowJs kapalı).
import { GORSEL_ONIZLEME_SINIRI, YARDIMCI_HARITA_SINIRI, haritayaSinirliEkle, sohbetKur } from '../public/sohbet.js';
import { EkHatasi, zipGirdileri } from '../src/server/alice-ek.ts';

const aliceKur = aliceKurHam as (secenekler: Record<string, unknown>) => {
  kapat: (yazi?: string, yenidenBaglan?: boolean) => boolean;
  dikteDurumu: (etkin: boolean) => void;
};
const uyandirmaSozuMu = uyandirmaSozuMuHam as (soz: string) => boolean;

const kok = path.resolve(import.meta.dirname, '..');
const appKaynak = readFileSync(path.join(kok, 'public/app.js'), 'utf8');

const oncekiGloballer = new Map<string, PropertyDescriptor | undefined>();
function globalAyarla(ad: string, deger: unknown) {
  if (!oncekiGloballer.has(ad)) oncekiGloballer.set(ad, Object.getOwnPropertyDescriptor(globalThis, ad));
  Object.defineProperty(globalThis, ad, { value: deger, configurable: true, writable: true });
}

afterEach(() => {
  vi.useRealTimers();
  for (const [ad, eski] of oncekiGloballer) {
    if (eski) Object.defineProperty(globalThis, ad, eski);
    else Reflect.deleteProperty(globalThis, ad);
  }
  oncekiGloballer.clear();
});

class SahteHedef {
  readonly dinleyiciler = new Map<string, Array<(...args: unknown[]) => void>>();
  addEventListener(tur: string, fn: (...args: unknown[]) => void) {
    const liste = this.dinleyiciler.get(tur) ?? [];
    liste.push(fn);
    this.dinleyiciler.set(tur, liste);
  }
  removeEventListener(tur: string, fn: (...args: unknown[]) => void) {
    const liste = this.dinleyiciler.get(tur);
    if (liste) this.dinleyiciler.set(tur, liste.filter((f) => f !== fn));
  }
  dispatchEvent(olay: { type?: string }) {
    for (const fn of this.dinleyiciler.get(olay.type ?? '') ?? []) fn(olay);
    return true;
  }
  tetikle(tur: string, olay: Record<string, unknown> = {}) {
    for (const fn of this.dinleyiciler.get(tur) ?? []) fn({ type: tur, ...olay });
  }
}

class SahteEleman extends SahteHedef {
  id = '';
  tagName = 'DIV';
  type = '';
  className = '';
  hidden = false;
  disabled = false;
  textContent = '';
  title = '';
  href = '';
  src = '';
  alt = '';
  value = '';
  innerHTML = '';
  scrollTop = 0;
  scrollHeight = 0;
  clientHeight = 0;
  clientWidth = 800;
  isConnected = true;
  dataset: Record<string, string> = {};
  style = { setProperty() {} };
  children: SahteEleman[] = [];
  parentNode: SahteEleman | null = null;
  classList = { toggle: () => false, add: () => {}, remove: () => {}, contains: () => false };
  readonly nitelikler = new Map<string, string>();
  constructor(tag = 'div') { super(); this.tagName = tag.toUpperCase(); }
  setAttribute(ad: string, deger: string) { this.nitelikler.set(ad, deger); }
  getAttribute(ad: string) { return this.nitelikler.get(ad) ?? null; }
  removeAttribute(ad: string) { this.nitelikler.delete(ad); }
  contains(cocuk: unknown): boolean { return this.children.includes(cocuk as SahteEleman); }
  replaceChildren(...yeni: unknown[]) {
    this.children = yeni as SahteEleman[];
    for (const c of this.children) if (c && typeof c === 'object') c.parentNode = this;
  }
  append(...yeni: unknown[]) {
    for (const c of yeni as SahteEleman[]) {
      if (c && typeof c === 'object') c.parentNode = this;
      this.children.push(c);
    }
  }
  prepend(...yeni: unknown[]) {
    for (const c of [...(yeni as SahteEleman[])].reverse()) {
      if (c && typeof c === 'object') c.parentNode = this;
      this.children.unshift(c);
    }
  }
  insertBefore(yeni: SahteEleman, ref: SahteEleman | null) {
    if (yeni && typeof yeni === 'object') yeni.parentNode = this;
    const eski = this.children.indexOf(yeni);
    if (eski >= 0) this.children.splice(eski, 1);
    const idx = ref ? this.children.indexOf(ref) : -1;
    if (idx >= 0) this.children.splice(idx, 0, yeni);
    else this.children.push(yeni);
    return yeni;
  }
  get firstElementChild(): SahteEleman | null { return this.children[0] ?? null; }
  get nextElementSibling(): SahteEleman | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.children.indexOf(this);
    return idx >= 0 ? (this.parentNode.children[idx + 1] ?? null) : null;
  }
  remove() {}
  focus() {}
  scrollIntoView() {}
  setPointerCapture() {}
  toggleAttribute(ad: string, acik?: boolean) {
    if (acik === false) this.nitelikler.delete(ad);
    else this.nitelikler.set(ad, '');
    return Boolean(acik);
  }
  get firstChild(): { textContent: string } { return this.children[0] ?? { textContent: '' }; }
  querySelector() { return null; }
  querySelectorAll(secici: string): SahteEleman[] {
    const sonuc: SahteEleman[] = [];
    const tara = (dugum: SahteEleman) => {
      for (const c of dugum.children) {
        if (!c || typeof c !== 'object') continue;
        if (secici === 'img' && c.tagName === 'IMG') sonuc.push(c);
        if (secici === 'details' && c.tagName === 'DETAILS') sonuc.push(c);
        if (Array.isArray(c.children)) tara(c);
      }
    };
    tara(this);
    return sonuc;
  }
}

class SahteTanima {
  static son?: SahteTanima;
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  baslamaSayisi = 0;
  iptalSayisi = 0;
  onstart?: () => void;
  onresult?: (olay: { resultIndex: number; results: Array<Array<{ transcript: string }> & { isFinal?: boolean }> }) => void;
  onerror?: (olay: { error: string }) => void;
  onend?: () => void;
  constructor() { SahteTanima.son = this; }
  start() { this.baslamaSayisi++; }
  abort() { this.iptalSayisi++; this.onend?.(); }
}

class SahteWorkletNode {
  static son?: SahteWorkletNode;
  port = { onmessage: null as null | ((olay: { data: unknown }) => void), close() {} };
  constructor() { SahteWorkletNode.son = this; }
  connect() {}
  disconnect() {}
}

class SahteAudioContext {
  static son?: SahteAudioContext;
  state: 'running' | 'suspended' = 'running';
  currentTime = 0;
  destination = {};
  kaynaklar: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; onended: null | (() => void) }> = [];
  readonly audioWorklet = { addModule: async () => {} };
  constructor() { SahteAudioContext.son = this; }
  resume() { return Promise.resolve(); }
  createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
  createAnalyser() { return { fftSize: 512, smoothingTimeConstant: 0, connect() {}, disconnect() {}, getFloatTimeDomainData() {}, getByteFrequencyData() {} }; }
  createGain() {
    return {
      gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect(h: unknown) { return h; },
      disconnect() {},
    };
  }
  createOscillator() { return { frequency: { value: 0 }, connect(h: unknown) { return h; }, start() {}, stop() {}, disconnect() {}, onended: null }; }
  createBuffer(_: number, boyut: number, hiz: number) { return { duration: boyut / hiz, getChannelData: () => new Float32Array(boyut) }; }
  createBufferSource() {
    const kaynak = { buffer: null, connect() {}, disconnect() {}, start: vi.fn(), stop: vi.fn(), onended: null as null | (() => void) };
    this.kaynaklar.push(kaynak);
    return kaynak;
  }
}

class SahteWebSocket extends SahteHedef {
  static OPEN = 1;
  static CLOSING = 2;
  static son?: SahteWebSocket;
  readyState = 1;
  bufferedAmount = 0;
  binaryType = '';
  giden: Record<string, unknown>[] = [];
  constructor() { super(); SahteWebSocket.son = this; }
  send(veri: string) { this.giden.push(JSON.parse(veri)); }
  close() { this.readyState = 3; }
}

function canliAliceKur({
  istek,
  kartGoster = vi.fn(),
  tanimaVar = true,
  mikrofonIzni = async () => {},
}: {
  istek: (yol: string, govde?: unknown, ayar?: { signal?: AbortSignal }) => Promise<unknown>;
  kartGoster?: ReturnType<typeof vi.fn>;
  tanimaVar?: boolean;
  mikrofonIzni?: () => Promise<void>;
}) {
  const elemanlar = new Map<string, SahteEleman>();
  const $ = (id: string) => {
    let el = elemanlar.get(id);
    if (!el) { el = new SahteEleman(); el.id = id; elemanlar.set(id, el); }
    return el;
  };
  const doc = Object.assign(new SahteHedef(), {
    visibilityState: 'visible',
    body: new SahteEleman('body'),
    createElement: (tag: string) => new SahteEleman(tag),
  });
  const win = Object.assign(new SahteHedef(), {
    AudioContext: SahteAudioContext,
    AudioWorkletNode: SahteWorkletNode,
    ...(tanimaVar ? { webkitSpeechRecognition: SahteTanima } : {}),
  });
  globalAyarla('window', win);
  globalAyarla('document', doc);
  globalAyarla('localStorage', { getItem: () => null, setItem: () => {} });
  globalAyarla('sessionStorage', { getItem: () => null, setItem: () => {} });
  globalAyarla('AudioWorkletNode', SahteWorkletNode);
  globalAyarla('WebSocket', SahteWebSocket);
  globalAyarla('CustomEvent', class { constructor(public type: string, init?: { detail?: unknown }) { this.detail = init?.detail; } detail: unknown; });
  const izler: Array<{ enabled: boolean; stop: ReturnType<typeof vi.fn> }> = [];
  globalAyarla('navigator', {
    userAgent: 'Chrome/130',
    mediaDevices: {
      getUserMedia: async () => {
        await mikrofonIzni();
        const iz = { enabled: true, stop: vi.fn() };
        izler.push(iz);
        return { getTracks: () => [iz], getAudioTracks: () => [iz] };
      },
    },
  });
  SahteTanima.son = undefined;
  SahteWorkletNode.son = undefined;
  SahteAudioContext.son = undefined;
  SahteWebSocket.son = undefined;

  const denetim = aliceKur({
    $,
    yanitToplamaMs: 0,
    demo: false,
    hatirlatmaYokla: false,
    istek,
    baskanaIlet: async () => ({}),
    panelDurumu: () => ({}),
    soruBul: () => undefined,
    mikrofonuBirak: () => {},
    hedefAl: () => ({ isId: undefined, sessionId: undefined, proje: undefined, serit: false }),
    bekleyenPlanId: () => undefined,
    kartGoster,
  });
  return { $, denetim, kartGoster, izler, win };
}

describe('Bulgu 1 — barge-in sonrası yeni tur susturulmaz ve konuşma metni sıradaki tura yazılır', () => {
  it('eski tur turnComplete sonrası hâlâ çalarken kesme yeni turu kesildi işaretlemez', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const kartGoster = vi.fn();
    const { $, denetim } = canliAliceKur({
      kartGoster,
      istek: async () => ({
        belirtec: 'auth_tokens/barge-1',
        model: 'models/gemini-live-test',
        bitis: new Date(Date.now() + 60_000).toISOString(),
      }),
    });
    $('alice-konus').tetikle('click', { detail: 0 });
    await vi.advanceTimersByTimeAsync(0);
    const ws = SahteWebSocket.son!;
    const ses = SahteAudioContext.son!;
    ws.tetikle('open');
    const gelen = (mesaj: unknown) => ws.tetikle('message', { data: JSON.stringify(mesaj) });
    gelen({ setupComplete: {} });

    // Tur 1: ses akışı gelir ve turnComplete olur, ancak WebAudio tamponu hâlâ çalmaktadır (onended olmadı).
    gelen({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: 'AAAAAA==' } }] } } });
    gelen({ serverContent: { turnComplete: true } });
    expect(ses.kaynaklar).toHaveLength(1);

    // Operatör yeni turda konuşmaya başlar -> kayit.tur = tur2 oluşur; hemen ardından "dur" sözü veya 600 ms kesme gelir.
    gelen({ serverContent: { inputTranscription: { text: 'Merhaba' } } });
    gelen({ serverContent: { inputTranscription: { text: 'dur yeni soru' } } });
    expect(ses.kaynaklar[0]!.stop).toHaveBeenCalledOnce();

    // Gemini tur2 için sesli ve yazılı yanıt döner; yeni tur susturulmamalıdır.
    gelen({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: 'AAAAAA==' } }] },
        outputTranscription: { text: 'Yeni sorunun cevabı burada.' },
      },
    });
    gelen({ serverContent: { turnComplete: true } });

    expect(ses.kaynaklar).toHaveLength(2);
    expect(ses.kaynaklar[1]!.start).toHaveBeenCalledOnce();
    expect(kartGoster).toHaveBeenCalledWith(expect.objectContaining({ metin: 'Yeni sorunun cevabı burada.' }));
    denetim.kapat();
  });

  it('kesilmiş eski tur tamamlanmadan gelen inputTranscription sıradaki tura yazılır ve tarayici_oner doğrulanır', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const { $, denetim } = canliAliceKur({
      istek: async () => ({
        belirtec: 'auth_tokens/barge-2',
        model: 'models/gemini-live-test',
        bitis: new Date(Date.now() + 60_000).toISOString(),
      }),
    });
    $('alice-konus').tetikle('click', { detail: 0 });
    await vi.advanceTimersByTimeAsync(0);
    const ws = SahteWebSocket.son!;
    ws.tetikle('open');
    const gelen = (mesaj: unknown) => ws.tetikle('message', { data: JSON.stringify(mesaj) });
    gelen({ setupComplete: {} });

    // Tur 1 çalıyor, turnComplete henüz gelmedi.
    gelen({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: 'AAAAAA==' } }] } } });
    // Operatör "dur" diyerek keser (siradakiTur = tur2 açılır) ve ardından YouTube'u ister.
    gelen({ serverContent: { inputTranscription: { text: 'dur' } } });
    gelen({ serverContent: { inputTranscription: { text: " YouTube'u aç" } } });
    // Eski turun turnComplete mesajı gelince kayit.tur = tur2 olur.
    gelen({ serverContent: { turnComplete: true } });
    // Model tur2 içinde tarayici_oner çağırır.
    gelen({ toolCall: { functionCalls: [{ id: 'c1', name: 'tarayici_oner', args: { site: 'youtube' } }] } });
    await vi.advanceTimersByTimeAsync(0);

    const aracYaniti = ws.giden.find((m) => Boolean(m.toolResponse)) as
      { toolResponse?: { functionResponses?: Array<{ response?: Record<string, unknown> }> } } | undefined;
    expect(aracYaniti?.toolResponse?.functionResponses?.[0]?.response).toMatchObject({ onayBekliyor: true });
    denetim.kapat();
  });
});

describe('Bulgu 2 — kopan oturumda sonsuz yeniden bağlanma yok; yerel yedek ve uyandırma geri döner', () => {
  it('4 deneme bitince döngü durur, yerel yedek yoksa uyandırma açılır ve internet gelince Hey Nova bağlanır', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    let agAcik = true;
    let oturumIstegi = 0;
    let yerelDurumIstegi = 0;
    const { $, denetim } = canliAliceKur({
      istek: async (yol) => {
        if (yol === '/api/alice/yerel-durum') {
          yerelDurumIstegi++;
          return { hazir: false };
        }
        if (yol === '/api/alice/oturum') {
          oturumIstegi++;
          if (!agAcik) throw new Error('ağ koptu');
          return {
            belirtec: 'auth_tokens/ag-' + oturumIstegi,
            model: 'models/gemini-live-test',
            bitis: new Date(Date.now() + 60_000).toISOString(),
          };
        }
        return {};
      },
    });
    const tanima = SahteTanima.son!;
    $('alice-konus').tetikle('click', { detail: 0 });
    await vi.advanceTimersByTimeAsync(0);
    const ws = SahteWebSocket.son!;
    ws.tetikle('open');
    ws.tetikle('message', { data: JSON.stringify({ setupComplete: {} }) });
    expect(oturumIstegi).toBe(1);

    // İnternet kesilir ve WS kapanır.
    agAcik = false;
    const baslamaOnce = tanima.baslamaSayisi;
    ws.tetikle('close', { code: 1006, reason: '' });

    // 1s + 2s + 5s + 10s denemeleri ve üzerine 60s daha ilerlet; sonsuz döngü olmamalı.
    await vi.advanceTimersByTimeAsync(1000 + 2000 + 5000 + 10000 + 60_000);
    expect(oturumIstegi).toBe(5); // 1 ilk + 4 yeniden bağlanma denemesi
    expect(yerelDurumIstegi).toBe(1);
    expect($('merkez-alt').textContent).toBe('Nova bağlanamadı — Tekrar dene');
    expect(tanima.baslamaSayisi).toBeGreaterThan(baslamaOnce);

    // İnternet geri gelir: "Hey Nova" ile normal oturum açılır.
    agAcik = true;
    tanima.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: 'Hey Nova' }], { isFinal: true })] });
    await vi.advanceTimersByTimeAsync(0);
    expect(oturumIstegi).toBe(6);
    denetim.kapat();
  });

  it('denemeler bitince yerel Ollama hazırsa yerel moda geçer', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    let agAcik = true;
    const yerelSohbet = vi.fn(async (_govde?: unknown) => ({ cevap: 'Yerel yanıt' }));
    const { $, denetim } = canliAliceKur({
      istek: async (yol, govde) => {
        if (yol === '/api/alice/yerel-durum') return { hazir: true };
        if (yol === '/api/alice/yerel-sohbet') return yerelSohbet(govde);
        if (yol === '/api/alice/oturum') {
          if (!agAcik) throw new Error('ağ koptu');
          return { belirtec: 'auth_tokens/y1', model: 'models/gemini-live-test', bitis: new Date(Date.now() + 60_000).toISOString() };
        }
        return {};
      },
    });
    const tanima = SahteTanima.son!;
    $('alice-konus').tetikle('click', { detail: 0 });
    await vi.advanceTimersByTimeAsync(0);
    const ws = SahteWebSocket.son!;
    ws.tetikle('open');
    ws.tetikle('message', { data: JSON.stringify({ setupComplete: {} }) });

    agAcik = false;
    ws.tetikle('close', { code: 1006, reason: '' });
    await vi.advanceTimersByTimeAsync(20_000);
    expect($('merkez-alt').textContent).toContain('yerel moddayım');

    tanima.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: 'Hey Nova hava nasıl' }], { isFinal: true })] });
    await vi.advanceTimersByTimeAsync(0);
    expect(yerelSohbet).toHaveBeenCalledWith({ metin: 'hava nasil' });
    denetim.kapat();
  });
});

describe('Bulgu 3 — GEMINI_API_KEY yokken (503) yerel model denenir', () => {
  it('anahtar yok (503) ve Ollama hazırsa yerel moda geçer', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    let yerelDurumCagrildi = 0;
    const { $, denetim } = canliAliceKur({
      istek: async (yol) => {
        if (yol === '/api/alice/oturum') {
          throw Object.assign(new Error('Nova için GEMINI_API_KEY tanımlı değil'), { status: 503 });
        }
        if (yol === '/api/alice/yerel-durum') {
          yerelDurumCagrildi++;
          return { hazir: true };
        }
        return {};
      },
    });
    $('alice-konus').tetikle('click', { detail: 0 });
    await vi.advanceTimersByTimeAsync(0);
    expect(yerelDurumCagrildi).toBe(1);
    expect($('merkez-alt').textContent).toContain('yerel moddayım');
    denetim.kapat();
  });

  it('anahtar yok (503) ve Ollama hazır değilse bugünkü kurulum mesajı aynen kalır', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    let yerelDurumCagrildi = 0;
    const { $, denetim } = canliAliceKur({
      istek: async (yol) => {
        if (yol === '/api/alice/oturum') {
          throw Object.assign(new Error('Nova için GEMINI_API_KEY tanımlı değil'), { status: 503 });
        }
        if (yol === '/api/alice/yerel-durum') {
          yerelDurumCagrildi++;
          return { hazir: false };
        }
        return {};
      },
    });
    $('alice-konus').tetikle('click', { detail: 0 });
    await vi.advanceTimersByTimeAsync(0);
    expect(yerelDurumCagrildi).toBe(1);
    expect($('merkez-alt').textContent).toBe('Nova anahtarı ya da kotası sorunlu — ayarı kontrol et');
    denetim.kapat();
  });
});

describe('Bulgu 4 — yerel komut ayrıştırıcısı tablo testi (30 cümle: 15 yerel, 15 Nova)', () => {
  const yereldeKalanlar: Array<[string, Record<string, unknown>]> = [
    ["Chrome'u aç", { tur: 'uygulama', ad: 'chrome' }],
    ["Spotify'ı aç", { tur: 'uygulama', ad: 'spotify' }],
    ["Spotify'ı başlat", { tur: 'uygulama', ad: 'spotify' }],
    ['müziği durdur', { tur: 'medya', eylem: 'duraklat' }],
    ['müziği devam ettir', { tur: 'medya', eylem: 'oynat' }],
    ['videoyu durdur', { tur: 'medya', eylem: 'duraklat' }],
    ["Spotify'ı durdur", { tur: 'medya', eylem: 'duraklat', uygulama: 'spotify' }],
    ["YouTube'daki videoyu duraklat", { tur: 'medya', eylem: 'duraklat', uygulama: 'youtube' }],
    ['sesi kıs', { tur: 'ses', yon: 'asagi', adim: 5 }],
    ['sesi yüzde 40 yap', { tur: 'ses', seviye: 40 }],
    ['not defterini aç', { tur: 'uygulama', ad: 'not defteri' }],
    ['hesap makinesini aç', { tur: 'uygulama', ad: 'hesap makinesi' }],
    ["VS Code'u aç", { tur: 'uygulama', ad: 'vs code' }],
    ['ayarları aç', { tur: 'uygulama', ad: 'ayarlar' }],
    ["Chrome'da açık olan diziyi durdurmuştum, başlatsana onu", { tur: 'medya', eylem: 'oynat', uygulama: 'chrome' }],
  ];

  const novayaGidenler: string[] = [
    "Spotify'da Tarkan çal",
    "Spotify'da caz çal",
    'durdur',
    'devam et',
    'duraklat',
    'oynat',
    'terminalde testleri çalıştır',
    'ayarlar dosyasını aç',
    'edge case testini çalıştır',
    "Chrome'da yeni proje aç",
    'yeni video projesini başlat',
    'video işini durdur',
    "YouTube'da komik kedi videosu oynat",
    'pause',
    'resume',
  ];

  it.each(yereldeKalanlar)('yerelde kalır: %s', (soz, beklenen) => {
    expect(yerelKomutCoz(soz)).toEqual(beklenen);
  });

  it.each(novayaGidenler)('Nova’ya gider (yerelde yutulmaz): %s', (soz) => {
    expect(yerelKomutCoz(soz)).toBeUndefined();
  });
});

describe('Bulgu 5 — komutuGonder /api/yonlendir beklerken çift gönderimi engeller', () => {
  it('eşzamanlı ikinci gönderim ikinci /api/komut başlatmaz, tamamlanınca kilit açılır', async () => {
    const komutKodu = appKaynak.slice(
      appKaynak.indexOf('async function komutuGonder('),
      appKaynak.indexOf("document.addEventListener('keydown',", appKaynak.indexOf('async function komutuGonder(')),
    );
    let yonlendirCoz!: (v: unknown) => void;
    const istek = vi.fn((yol: string) => {
      if (yol === '/api/yonlendir') return new Promise((coz) => { yonlendirCoz = coz; });
      return Promise.resolve({ id: 'is-1' });
    });
    const komutMetin = { value: 'Testleri çalıştır' };
    const komutuGonder = runInNewContext(komutKodu + '\nkomutuGonder', {
      komutMetin,
      taslaklar: new Map(),
      taslakModelleri: new Map(),
      aktifTaslakAnahtari: '',
      hedefAnahtari: () => 'proje:/a',
      projeYolu: () => '/a',
      mesajHedefi: () => undefined,
      aliceyeGider: () => false,
      sesliYeniIs: false,
      seciliProje: '',
      demo: false,
      dagit: { value: 'otomatik' },
      durum: { isler: [] },
      kutu: { ekler: () => [], kapat: vi.fn(), ayarlar: () => ({ model: 'claude-opus-5-5' }), ekleriSil: vi.fn() },
      istek,
      yaz: vi.fn(),
      $: () => new SahteEleman('button'),
      komutHata: {},
      hataGoster: vi.fn(),
      hataMesaji: (_s: unknown, v: string) => v,
      taslakModeliniTemizle: vi.fn(),
      sohbetiSec: vi.fn(),
      sohbetiGoster: vi.fn(),
      oturumlar: { proje: vi.fn() },
      islem: async (_d: unknown, _h: unknown, eylem: () => Promise<unknown>, sonuc: (v: unknown) => void) =>
        sonuc(await eylem()),
    }) as () => Promise<unknown>;

    const ilk = komutuGonder();
    const ikinci = komutuGonder(); // /api/yonlendir beklerken ikinci tetik
    yonlendirCoz({ tur: 'genel', model: 'claude-opus-5-5' });
    await Promise.all([ilk, ikinci]);

    expect(istek.mock.calls.filter(([yol]) => yol === '/api/yonlendir')).toHaveLength(1);
    expect(istek.mock.calls.filter(([yol]) => yol === '/api/komut')).toHaveLength(1);

    // Kilit bırakıldı; sonraki gönderim çalışır.
    komutMetin.value = 'İkinci iş';
    const ucuncu = komutuGonder();
    yonlendirCoz({ tur: 'genel', model: 'claude-opus-5-5' });
    await ucuncu;
    expect(istek.mock.calls.filter(([yol]) => yol === '/api/komut')).toHaveLength(2);
  });
});

describe('Bulgu 6 — açık sohbet varken ekip alanı doluysa /api/komut yoluna yeni iş gider', () => {
  it('lider/isci/baglam/baglamPaketi açık sohbette sessizce düşmez, /api/komut ile yeniIs:true gider', async () => {
    const kod = [
      appKaynak.slice(appKaynak.indexOf('function modelKatalogKaydi('), appKaynak.indexOf('function aktif(')),
      appKaynak.slice(appKaynak.indexOf('function modelHatasi('), appKaynak.indexOf('const sohbet = sohbetKur(')),
      appKaynak.slice(appKaynak.indexOf('function aliceBasligi('), appKaynak.indexOf('function alicePanelDurumu(')),
    ].join('\n');
    const istek = vi.fn(async () => ({ id: 'yeni-ekip' }));
    const aliceIlet = runInNewContext(kod + '\naliceIlet', {
      durum: { isler: [{ id: 'panel', sessionId: 's1', proje: '/a', gorev: 'Eski', durum: 'bosta', tur: 'baskan', ajan: 'claude' }] },
      demo: false,
      istek,
      projeKartlari: [{ ad: 'Proje', yol: '/a' }],
      projeListesi: ['/a'],
      kutu: { ayarlar: () => ({ mod: 'acceptEdits' }), modeller: () => [] },
      sohbet: { sesliMesaj: vi.fn() },
      gizliDesenleriTemizle: (m: string) => m,
      MODEL_AJANLARI: { claude: 'Claude', gpt: 'GPT', gemini: 'Gemini' },
      ajanModelAdi: (m: string) => m,
    }) as (args: Record<string, unknown>, secim: Record<string, unknown>, signal: AbortSignal) => Promise<unknown>;

    const signal = new AbortController().signal;
    const secim = { isId: 'panel', proje: '/a' };

    await aliceIlet(
      { talimat: 'İncele', ham: 'GPT lider olsun', lider: 'gpt', isci: ['gemini'], baglam: ['README.md'], baglamPaketi: 'cekirdek' },
      secim,
      signal,
    );
    expect(istek).toHaveBeenLastCalledWith(
      '/api/komut',
      expect.objectContaining({
        proje: '/a',
        lider: 'gpt',
        isci: ['gemini'],
        baglam: ['README.md'],
        baglamPaketi: 'cekirdek',
        yeniIs: true,
        devam: undefined,
      }),
      { signal, aliceAraci: true },
    );

    // Ekip alanı olmayan normal takip yine açık sohbete mesaj olarak gider.
    await aliceIlet({ talimat: 'Devam et', ham: 'Devam et' }, secim, signal);
    expect(istek).toHaveBeenLastCalledWith('/api/is/panel/mesaj', { metin: 'Devam et', kaynak: 'alice' }, { signal });
  });
});

describe('Bulgu 7 — Analiz sekmesinde geminiSerit gösterilir, undefined yazmaz', () => {
  it('orkestraAnaliziYaz durum.plan.geminiSerit değerini yazar', () => {
    const bas = appKaynak.indexOf('function orkestraAnaliziYaz(');
    const son = appKaynak.indexOf('function orkestraSekmeIceriginiYaz(');
    const kod = appKaynak.slice(bas, son);
    const pano = new SahteEleman('div');
    const metinler: string[] = [];
    const dugum = (tag: string, cls = '', text = '') => {
      const el = new SahteEleman(tag);
      el.className = cls;
      el.textContent = text;
      return el;
    };
    const orkestraAnaliziYaz = runInNewContext(kod + '\norkestraAnaliziYaz', {
      $: (id: string) => (id === 'orkestra-pano-analiz' ? pano : null),
      document: {
        createDocumentFragment: () => new SahteEleman('frag'),
        createTextNode: (t: string) => ({ textContent: t }),
      },
      durum: { isler: [], plan: { gptSerit: 3, geminiSerit: 2 } },
      sureAni: Date.now(),
      gunBasi: (t: number) => t,
      bitis: () => new Date().toISOString(),
      isGorunenDurum: () => 'tamam',
      haftaKayitlari: () => [],
      birlesikBekleyenler: () => [],
      ajanlar: { claude: 'Claude', gpt: 'GPT', gemini: 'Gemini' },
      ajanRenkAnahtari: (a: string) => a,
      dugum,
      panoDugme: () => new SahteEleman('button'),
      panoUst: () => new SahteEleman('div'),
      panoNokta: () => new SahteEleman('span'),
      panoGunAdi: { format: () => 'Pzt' },
      yediGunGrafigi: () => '',
      panoBolum: () => new SahteEleman('section'),
      limitDurumu: () => ({ seviye: 'bol', oran: 0.2, detay: '', yazi: 'BOL' }),
      panoBos: (t: string) => { metinler.push(t); return dugum('p', '', t); },
      hataAcikla: () => ({ ne: '', yap: '' }),
      isSatiri: () => new SahteEleman('div'),
      onceMetni: () => '',
      panoYaz: () => {},
    }) as () => void;

    orkestraAnaliziYaz();
    expect(metinler).toContain('Limitler yetsin diye aynı anda en çok 3 GPT, 2 Gemini işi çalışır.');
    expect(metinler.join(' ')).not.toContain('undefined');
  });
});

describe('Bulgu 8 — Web Speech geçici sonuçta "Hey Nova kapan" ve "Hey Nova sesi kıs" bulut oturumu açmaz', () => {
  const sonuc = (transcript: string, isFinal: boolean) => Object.assign([{ transcript }], { isFinal });

  it('geçici "Hey Nova" ardından "Hey Nova kapan" gelince oturum açmadan kapanır', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const istek = vi.fn(async () => ({}));
    const { $, denetim } = canliAliceKur({ istek });
    const tanima = SahteTanima.son!;

    tanima.onresult?.({ resultIndex: 0, results: [sonuc('Hey Nova', false)] });
    await vi.advanceTimersByTimeAsync(200);
    expect(istek).not.toHaveBeenCalled();

    tanima.onresult?.({ resultIndex: 0, results: [sonuc('Hey Nova kapan', false)] });
    await vi.advanceTimersByTimeAsync(1000);
    expect($('alice-ust-durum').textContent).toBe('Nova · Kapalı');
    expect(istek).not.toHaveBeenCalled();
    denetim.kapat();
  });

  it('geçici "Hey Nova" ardından "Hey Nova sesi kıs" gelince yerel komut çalışır, oturum açılmaz', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const istek = vi.fn(async (yol: string) => (yol === '/api/alice/yerel' ? { yerel: true, ok: true, mesaj: 'Sesi kıstım.' } : {}));
    const { denetim } = canliAliceKur({ istek });
    const tanima = SahteTanima.son!;

    tanima.onresult?.({ resultIndex: 0, results: [sonuc('Hey Nova', false)] });
    await vi.advanceTimersByTimeAsync(250);
    expect(istek).not.toHaveBeenCalled();

    tanima.onresult?.({ resultIndex: 0, results: [sonuc('Hey Nova sesi kıs', true)] });
    await vi.advanceTimersByTimeAsync(700);
    expect(istek).toHaveBeenCalledWith('/api/alice/yerel', { metin: 'sesi kis' }, { signal: undefined });
    expect(istek.mock.calls.some(([yol]) => yol === '/api/alice/oturum')).toBe(false);
    denetim.kapat();
  });

  it('yalnız "Hey Nova" diyen kullanıcı 700 ms içinde (kesinleşirse anında) açılır', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const istek = vi.fn(async () => ({
      belirtec: 'auth_tokens/hizli',
      model: 'models/gemini-live-test',
      bitis: new Date(Date.now() + 60_000).toISOString(),
    }));
    const { denetim } = canliAliceKur({ istek });
    const tanima = SahteTanima.son!;

    tanima.onresult?.({ resultIndex: 0, results: [sonuc('Hey Nova', false)] });
    await vi.advanceTimersByTimeAsync(500);
    expect(istek).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(istek).toHaveBeenCalledWith('/api/alice/oturum', expect.anything(), expect.anything());
    denetim.kapat();
  });
});

describe('Bulgu 9 — uyandirmaSonrasi Whisper varyantlarında uyandirmaSozuMu ile uyumludur', () => {
  it.each([
    ['Hey Noah sesi kıs', 'sesi kis'],
    ['He Nova sesi kıs', 'sesi kis'],
    ["Hey Nove Chrome'u aç", 'chrome u ac'],
    ['Hai Nova müziği durdur', 'muzigi durdur'],
    ['Hen Nova saat kaç', 'saat kac'],
    ['Hey Nnova sesi aç', 'sesi ac'],
    ['Ay Nova hesap makinesini aç', 'hesap makinesini ac'],
  ])('%s → uyandirmaSozuMu true ve uyandirmaSonrasi %s', (soz, beklenen) => {
    expect(uyandirmaSozuMu(soz)).toBe(true);
    expect(uyandirmaSonrasi(soz)).toBe(beklenen);
    expect(yerelKomutCoz(uyandirmaSonrasi(soz)!)).toBeDefined();
  });
});

describe('Bulgu 10 — sohbet görsel önizleme ve yardımcı haritaları üst sınırda budar', () => {
  it('haritayaSinirliEkle FIFO sırayla en eski kaydı atar', () => {
    const h = new Map<string, number>();
    for (let i = 1; i <= 5; i++) haritayaSinirliEkle(h, 'k' + i, i, 3);
    expect([...h.keys()]).toEqual(['k3', 'k4', 'k5']);
  });

  it('sohbetKur gorselBekleyen/gorselOnizlemeleri (30) ve sesliBekleyen/hamMetinler (100) haritalarını sınırlar', () => {
    vi.useFakeTimers();
    const elemanlar = new Map<string, SahteEleman>();
    const $ = (id: string) => {
      let el = elemanlar.get(id);
      if (!el) { el = new SahteEleman(); el.id = id; elemanlar.set(id, el); }
      return el;
    };
    globalAyarla('document', {
      createElement: (tag: string) => new SahteEleman(tag),
      createDocumentFragment: () => new SahteEleman('frag'),
      createTextNode: (t: string) => ({ textContent: t }),
      activeElement: null,
    });
    const bekleyenRaf: Array<() => void> = [];
    const cizdir = () => { while (bekleyenRaf.length) bekleyenRaf.shift()!(); };
    globalAyarla('localStorage', { getItem: () => null, setItem: () => {} });
    globalAyarla('ResizeObserver', class { observe() {} disconnect() {} });
    globalAyarla('requestAnimationFrame', (cb: () => void) => { bekleyenRaf.push(cb); return bekleyenRaf.length; });
    globalAyarla('cancelAnimationFrame', () => {});

    const sohbet = sohbetKur({
      $,
      istek: async () => ({ etkinlik: [] }),
      bicimle: (m: string) => { const p = new SahteEleman('p'); p.textContent = m; return p; },
      soruYaz: () => {},
      hataMesaji: () => '',
      sesliOku: () => {},
      katalogAdi: () => '',
    });

    // 1) gorselBekleyen (30 üst sınırı): 35 farklı iş -> ilk 5'i budanır.
    const gorselToplam = GORSEL_ONIZLEME_SINIRI + 5;
    for (let i = 1; i <= gorselToplam; i++) {
      sohbet.gorselKaydet('is-' + i, 'mesaj-' + i, [{ ad: `g${i}.png`, src: `data:image/png;base64,${i}` }]);
    }
    sohbet.sec({ isId: 'is-1', baslik: 'ilk', serit: false });
    sohbet.mesaj({ isId: 'is-1', tip: 'akis', etkinlik: { id: 'o-1', tur: 'operator', metin: 'mesaj-1', gorsel: 1, t: 100 } });
    cizdir();
    expect($('sohbet-olaylar').querySelectorAll('img')).toHaveLength(0);

    sohbet.sec({ isId: 'is-' + gorselToplam, baslik: 'son', serit: false });
    sohbet.mesaj({ isId: 'is-' + gorselToplam, tip: 'akis', etkinlik: { id: 'o-son', tur: 'operator', metin: 'mesaj-' + gorselToplam, gorsel: 1, t: 200 } });
    cizdir();
    expect($('sohbet-olaylar').querySelectorAll('img')).toHaveLength(1);

    // 2) gorselOnizlemeleri (30 üst sınırı): aynı işte 35 görsel işlenir, yeniden açılınca ilki budanmış olur.
    sohbet.sec({ isId: 'oniz', baslik: 'oniz', serit: false });
    for (let i = 1; i <= gorselToplam; i++) {
      sohbet.gorselKaydet('oniz', 'm-' + i, [{ ad: `p${i}.png`, src: `data:image/png;base64,${i}` }]);
      sohbet.mesaj({ isId: 'oniz', tip: 'akis', etkinlik: { id: 'oz-' + i, tur: 'operator', metin: 'm-' + i, gorsel: 1, t: 300 + i } });
      cizdir();
    }
    sohbet.sec({ isId: 'oniz', baslik: 'oniz', serit: false });
    sohbet.mesaj({ isId: 'oniz', tip: 'akis', etkinlik: { id: 'oz-1', tur: 'operator', metin: 'm-1', gorsel: 1, t: 301 } });
    cizdir();
    expect($('sohbet-olaylar').querySelectorAll('img')).toHaveLength(0);
    sohbet.mesaj({ isId: 'oniz', tip: 'akis', etkinlik: { id: 'oz-' + gorselToplam, tur: 'operator', metin: 'm-' + gorselToplam, gorsel: 1, t: 300 + gorselToplam } });
    cizdir();
    expect($('sohbet-olaylar').querySelectorAll('img')).toHaveLength(1);

    // 3) sesliBekleyen (100 üst sınırı): 105 farklı iş -> ilk 5'i budanır.
    const sesliToplam = YARDIMCI_HARITA_SINIRI + 5;
    for (let i = 1; i <= sesliToplam; i++) {
      sohbet.sesliMesaj('ses-' + i, 'talimat-' + i, 'ham-' + i, 10);
    }
    sohbet.sec({ isId: 'ses-1', baslik: 'ses-ilk', serit: false });
    sohbet.mesaj({ isId: 'ses-1', tip: 'akis', etkinlik: { id: 's-1', tur: 'operator', metin: 'talimat-1', t: 20 } });
    cizdir();
    expect($('sohbet-olaylar').querySelectorAll('details')).toHaveLength(0);

    sohbet.sec({ isId: 'ses-' + sesliToplam, baslik: 'ses-son', serit: false });
    sohbet.mesaj({ isId: 'ses-' + sesliToplam, tip: 'akis', etkinlik: { id: 's-son', tur: 'operator', metin: 'talimat-' + sesliToplam, t: 20 } });
    cizdir();
    expect($('sohbet-olaylar').querySelectorAll('details')).toHaveLength(1);

    // 4) hamMetinler (100 üst sınırı): 105 sesli olay işlenir, yeniden açılınca ilki budanmış olur.
    sohbet.sec({ isId: 'ham-is', baslik: 'ham', serit: false });
    for (let i = 1; i <= sesliToplam; i++) {
      sohbet.sesliMesaj('ham-is', 't-' + i, 'h-' + i, 10);
      sohbet.mesaj({ isId: 'ham-is', tip: 'akis', etkinlik: { id: 'hm-' + i, tur: 'operator', metin: 't-' + i, t: 20 + i } });
      cizdir();
    }
    sohbet.sec({ isId: 'ham-is', baslik: 'ham', serit: false });
    sohbet.mesaj({ isId: 'ham-is', tip: 'akis', etkinlik: { id: 'hm-1', tur: 'operator', metin: 't-1', t: 21 } });
    cizdir();
    expect($('sohbet-olaylar').querySelectorAll('details')).toHaveLength(0);
    sohbet.mesaj({ isId: 'ham-is', tip: 'akis', etkinlik: { id: 'hm-' + sesliToplam, tur: 'operator', metin: 't-' + sesliToplam, t: 20 + sesliToplam } });
    cizdir();
    expect($('sohbet-olaylar').querySelectorAll('details')).toHaveLength(1);
  });
});

describe('Bulgu 11 — önerilen dil-en.js satırları gerçek dil.js ile tüm eksik metinleri çevirir', () => {
  it('önerilen anahtarlar eklendiğinde geri alma, hafıza, ses rozeti, kartlar ve havuz özeti çevrilir', () => {
    const sozlukKaynak = readFileSync(path.join(kok, 'public/dil-en.js'), 'utf8');
    const dilKaynak = readFileSync(path.join(kok, 'public/dil.js'), 'utf8');
    const sayfa: Record<string, unknown> = {
      navigator: { language: 'en-US' },
      localStorage: { getItem: () => 'en', setItem: () => {} },
      location: { reload: () => {} },
      Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 },
      MutationObserver: class { observe() {} },
      document: { documentElement: {}, addEventListener: () => {} },
      alert: () => {}, confirm: () => {}, prompt: () => {},
    };
    sayfa.window = sayfa;
    vm.createContext(sayfa);
    vm.runInContext(sozlukKaynak, sayfa);
    Object.assign(sayfa.NOVA_EN as Record<string, string>, {
      '{0} dosya geri dönsün mü? Onayla': 'Restore {0} files? Confirm',
      '{0} dosya son turdan önceki hâline döndü': '{0} files restored to before the last turn',
      '{0} dosyayı son turdan önceki hâline döndürmeyi onayla': 'Confirm restoring {0} files to before the last turn',
      'Eminim, sil': 'Yes, delete',
      'Silindi.': 'Deleted.',
      'Silinemedi.': 'Could not delete.',
      'bildirildi': 'notified',
      "Nova'ya": 'Nova',
      'Nova’ya': 'Nova',
      'Nova’ya dosya ekle': 'Attach file to Nova',
      'Google’da ara': 'Search Google',
      'Spotify’da ara': 'Search Spotify',
      '{0}, gizli kodunu yaz': '{0}, enter your secret code',
      '{0} dolu': '{0} full',
      '{0} bilinmiyor': '{0} unknown',
    });
    vm.runInContext(dilKaynak, sayfa);
    const { cevir } = sayfa.novaDil as { cevir: (s: string) => string };

    expect(cevir('3 dosya geri dönsün mü? Onayla')).toBe('Restore 3 files? Confirm');
    expect(cevir('1 dosya geri dönsün mü? Onayla')).toBe('Restore 1 file? Confirm');
    expect(cevir('3 dosya son turdan önceki hâline döndü')).toBe('3 files restored to before the last turn');
    expect(cevir('2 dosyayı son turdan önceki hâline döndürmeyi onayla')).toBe('Confirm restoring 2 files to before the last turn');
    expect(cevir('Eminim, sil')).toBe('Yes, delete');
    expect(cevir('Silindi.')).toBe('Deleted.');
    expect(cevir('Silinemedi.')).toBe('Could not delete.');
    expect(cevir('12 Nis 14:00 · bildirildi')).toBe('12 Nis 14:00 · notified');
    expect(cevir("Nova'ya")).toBe('Nova');
    expect(cevir("Ses açık: yazdığın Nova'ya gider. Doğrudan iş vermek için tıkla."))
      .toBe('Voice on: what you type goes to Nova. Click to give a job directly.');
    expect(cevir('Nova’ya yaz; dosya, video veya bağlantı ekle')).toBe('Write to Nova; add a file, video or link');
    expect(cevir('Google’da ara · hava')).toBe('Search Google · hava');
    expect(cevir('Spotify’da ara · Tarkan')).toBe('Search Spotify · Tarkan');
    expect(cevir('Alex, gizli kodunu yaz')).toBe('Alex, enter your secret code');
    expect(cevir('Ortak havuz · Otomatik mod: Claude %80 kaldı · GPT dolu · Gemini bilinmiyor'))
      .toBe('Shared pool · Auto mode: Claude 80% left · GPT full · Gemini unknown');
  });
});

describe('Bulgu 12 — zipGirdileri sahte uncompressedSize=0 başlıklarında gerçek açılmış baytı sınırlar', () => {
  function sahteZipYap(girdiler: Array<{ ad: string; icerik: Buffer; yontem: 0 | 8; bildirilenAcik: number }>): Buffer {
    const yereller: Buffer[] = [];
    const merkez: Buffer[] = [];
    let konum = 0;
    for (const { ad, icerik, yontem, bildirilenAcik } of girdiler) {
      const adB = Buffer.from(ad);
      const sikisik = yontem === 8 ? deflateRawSync(icerik) : icerik;
      const y = Buffer.alloc(30);
      y.writeUInt32LE(0x04034b50, 0);
      y.writeUInt16LE(yontem, 8);
      y.writeUInt32LE(sikisik.length, 18);
      y.writeUInt32LE(bildirilenAcik, 22);
      y.writeUInt16LE(adB.length, 26);
      const m = Buffer.alloc(46);
      m.writeUInt32LE(0x02014b50, 0);
      m.writeUInt16LE(yontem, 10);
      m.writeUInt32LE(sikisik.length, 20);
      m.writeUInt32LE(bildirilenAcik, 24);
      m.writeUInt16LE(adB.length, 28);
      m.writeUInt32LE(konum, 42);
      yereller.push(y, adB, sikisik);
      merkez.push(m, adB);
      konum += 30 + adB.length + sikisik.length;
    }
    const merkezB = Buffer.concat(merkez);
    const son = Buffer.alloc(22);
    son.writeUInt32LE(0x06054b50, 0);
    son.writeUInt16LE(girdiler.length, 8);
    son.writeUInt16LE(girdiler.length, 10);
    son.writeUInt32LE(merkezB.length, 12);
    son.writeUInt32LE(konum, 16);
    return Buffer.concat([...yereller, merkezB, son]);
  }

  it('başlıkta 0 bildirilen çoklu deflate girdisi toplam sınırı aşınca 413 fırlatır', () => {
    const veri = sahteZipYap([
      { ad: 'ppt/slides/slide1.xml', icerik: Buffer.alloc(500, 'a'), yontem: 8, bildirilenAcik: 0 },
      { ad: 'ppt/slides/slide2.xml', icerik: Buffer.alloc(500, 'b'), yontem: 8, bildirilenAcik: 0 },
      { ad: 'ppt/slides/slide3.xml', icerik: Buffer.alloc(500, 'c'), yontem: 8, bildirilenAcik: 0 },
    ]);
    expect(() => zipGirdileri(veri, () => true, 1000)).toThrow(EkHatasi);
    try {
      zipGirdileri(veri, () => true, 1000);
    } catch (err) {
      expect((err as EkHatasi).durumKodu).toBe(413);
    }
  });

  it('başlıkta 0 bildirilen depolanmış girdi sınırı aşınca 413 fırlatır, sınır içindeki normal ZIP açılır', () => {
    const buyuk = sahteZipYap([
      { ad: 'a.xml', icerik: Buffer.alloc(1200, 'x'), yontem: 0, bildirilenAcik: 0 },
    ]);
    expect(() => zipGirdileri(buyuk, () => true, 1000)).toThrow(EkHatasi);

    const gecerli = sahteZipYap([
      { ad: 'a.xml', icerik: Buffer.alloc(400, 'a'), yontem: 8, bildirilenAcik: 400 },
      { ad: 'b.xml', icerik: Buffer.alloc(400, 'b'), yontem: 8, bildirilenAcik: 400 },
    ]);
    const acilan = zipGirdileri(gecerli, () => true, 1000);
    expect(acilan.get('a.xml')?.length).toBe(400);
    expect(acilan.get('b.xml')?.length).toBe(400);
  });
});

describe('Sıralı konuşma (canlı olmayan anahtar) küreyle kapanır', () => {
  it('küreye basınca biter; bağlanırken vazgeçilince geç gelen yanıt konuşmayı yeniden açmaz', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    let bekletme: Promise<void> | undefined;
    const { $, denetim } = canliAliceKur({
      istek: async (yol) => {
        if (yol === '/api/alice/yerel-durum') { await bekletme; return { hazir: true, bulut: true, ad: 'Deneme' }; }
        if (yol === '/api/alice/oturum') throw Object.assign(new Error('canlı ses yok'), { status: 503, code: 'anahtar_yok' });
        return {};
      },
    });
    const konus = $('alice-konus');
    konus.tetikle('click', { detail: 0 });
    await vi.advanceTimersByTimeAsync(0);
    expect(konus.nitelikler.get('aria-pressed')).toBe('true');
    konus.tetikle('click', { detail: 0 });
    expect(konus.nitelikler.get('aria-pressed')).toBe('false');
    expect(denetim.kapat()).toBe(false);

    let birak!: () => void;
    bekletme = new Promise((coz) => { birak = coz; });
    konus.tetikle('click', { detail: 0 });
    await vi.advanceTimersByTimeAsync(0);
    denetim.kapat();
    birak();
    await vi.advanceTimersByTimeAsync(0);
    expect(konus.nitelikler.get('aria-pressed')).toBe('false');
    expect(denetim.kapat()).toBe(false);
  });
});

describe('Nova sesini iptal etme', () => {
  const token = () => ({
    belirtec: 'auth_tokens/iptal', model: 'models/gemini-live-test', bitis: new Date(Date.now() + 60_000).toISOString(),
  });
  const canliYok = () => Object.assign(new Error('Canlı ses yok'), { status: 503, code: 'anahtar_yok' });
  const zaman = () => vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  function beklet<T>() {
    let resolve!: (deger: T) => void;
    const promise = new Promise<T>((coz) => { resolve = coz; });
    return { promise, resolve };
  }
  const pointer = { isPrimary: true, button: 0, pointerId: 1 };
  const tikla = (dugme: SahteEleman) => {
    dugme.tetikle('pointerdown', pointer);
    dugme.tetikle('pointerup', pointer);
  };

  it.each(['küre', 'üst düğme', 'durdur', 'Esc', 'dikte'])('yerel seçenek sorgusu beklerken %s geç gelen konuşmayı engeller', async (yol) => {
    zaman();
    const bekleyen = beklet<unknown>();
    const istek = vi.fn(async (yol: string, _govde?: unknown, _ayar?: { signal?: AbortSignal }) => {
      if (yol === '/api/alice/oturum') throw canliYok();
      if (yol === '/api/alice/yerel-durum') return bekleyen.promise;
      return {};
    });
    const { $, denetim } = canliAliceKur({ istek });
    tikla($('alice-konus'));
    await vi.advanceTimersByTimeAsync(0);
    const sorgu = istek.mock.calls.find(([yol]) => yol === '/api/alice/yerel-durum');
    expect(sorgu).toBeDefined();
    if (yol === 'küre') tikla($('alice-konus'));
    if (yol === 'üst düğme') $('alice-ust-konus').tetikle('click');
    if (yol === 'durdur') $('alice-kapat').tetikle('click');
    if (yol === 'Esc') expect(denetim.kapat()).toBe(true);
    if (yol === 'dikte') denetim.dikteDurumu(true);

    expect(sorgu?.[2]?.signal?.aborted).toBe(true);
    bekleyen.resolve({ hazir: true, bulut: true, ad: 'Deneme' });
    await vi.advanceTimersByTimeAsync(0);
    expect($('alice-konus').getAttribute('aria-pressed')).toBe('false');
    expect($('alice-ust-durum').getAttribute('data-durum')).toBe(yol === 'durdur' ? 'kapali' : 'uyku');
    expect(istek.mock.calls.filter(([yol]) => yol === '/api/alice/oturum')).toHaveLength(1);
  });

  it.each(['küre', 'dikte'])('sıralı konuşmayı %s bitirince eski yanıt yeni oturuma düşmez', async (yol) => {
    zaman();
    const eski = beklet<unknown>();
    const yeni = beklet<unknown>();
    let sira = 0;
    const istek = vi.fn(async (yol: string, _govde?: unknown, _ayar?: { signal?: AbortSignal }) => {
      if (yol === '/api/alice/oturum') throw canliYok();
      if (yol === '/api/alice/yerel-durum') return { hazir: true, bulut: true, ad: 'Deneme' };
      if (yol.startsWith('/api/dikte?')) return { metin: 'Gökyüzü neden mavi?' };
      if (yol === '/api/alice/yerel-sohbet') return (++sira === 1 ? eski : yeni).promise;
      return {};
    });
    const { $, denetim, izler, kartGoster } = canliAliceKur({ istek });
    const soruSor = async () => {
      tikla($('alice-konus'));
      await vi.advanceTimersByTimeAsync(0);
      const port = SahteWorkletNode.son!.port;
      for (let i = 0; i < 52; i++) port.onmessage?.({ data: { veri: new Int16Array(320), rms: i < 7 ? 0.05 : 0 } });
      await vi.advanceTimersByTimeAsync(0);
    };
    await soruSor();
    const eskiIstek = istek.mock.calls.find(([yol]) => yol === '/api/alice/yerel-sohbet');
    expect(eskiIstek).toBeDefined();
    if (yol === 'küre') tikla($('alice-konus'));
    else { denetim.dikteDurumu(true); denetim.dikteDurumu(false); }
    expect(eskiIstek?.[2]?.signal?.aborted).toBe(true);
    expect(izler[0]?.stop).toHaveBeenCalledOnce();
    expect($('alice-konus').getAttribute('aria-pressed')).toBe('false');
    await soruSor();
    eski.resolve({ cevap: 'Eski yanıt' });
    await vi.advanceTimersByTimeAsync(0);
    expect(kartGoster).not.toHaveBeenCalledWith(expect.objectContaining({ metin: 'Eski yanıt' }));
    expect($('alice-ust-durum').getAttribute('data-durum')).toBe('dusunuyor');
    yeni.resolve({ cevap: 'Yeni yanıt' });
    await vi.advanceTimersByTimeAsync(0);
    expect(kartGoster).toHaveBeenCalledWith(expect.objectContaining({ metin: 'Yeni yanıt' }));
    expect(denetim.kapat()).toBe(true);
  });

  it('mikrofon izni beklerken çift basış geç gelen izi durdurur ve sonraki basış bağlanır', async () => {
    zaman();
    const izin = beklet<void>();
    const istek = vi.fn(async () => token());
    const { $, denetim, izler } = canliAliceKur({ istek, mikrofonIzni: () => izin.promise });
    const dugme = $('alice-konus');
    tikla(dugme);
    await vi.advanceTimersByTimeAsync(0);
    tikla(dugme);
    izin.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(izler[0]?.stop).toHaveBeenCalledOnce();
    expect(SahteWebSocket.son).toBeUndefined();
    expect(dugme.getAttribute('aria-pressed')).toBe('false');
    tikla(dugme);
    await vi.advanceTimersByTimeAsync(0);
    expect(SahteWebSocket.son?.readyState).toBe(1);
    expect(dugme.getAttribute('aria-pressed')).toBe('true');
    denetim.kapat();
  });

  it('küreye başlayan dokunma iptal olunca ses oturumu da iptal olur', async () => {
    zaman();
    const bekleyen = beklet<unknown>();
    const istek = vi.fn(async (_yol: string, _govde?: unknown, _ayar?: { signal?: AbortSignal }) => bekleyen.promise);
    const { $, denetim } = canliAliceKur({ istek });
    const dugme = $('alice-konus');
    dugme.tetikle('pointerdown', pointer);
    dugme.tetikle('pointercancel', pointer);
    expect(istek.mock.calls[0]?.[2]?.signal?.aborted).toBe(true);
    bekleyen.resolve(token());
    await vi.advanceTimersByTimeAsync(0);
    expect(dugme.getAttribute('aria-pressed')).toBe('false');
    expect(SahteWebSocket.son).toBeUndefined();
    expect(denetim.kapat()).toBe(false);
  });

  it('sayfadan ayrılırken sıra ile konuşan Nova etkin izini bırakır', async () => {
    zaman();
    const { $, izler, win } = canliAliceKur({
      istek: async (yol) => {
        if (yol === '/api/alice/oturum') throw canliYok();
        if (yol === '/api/alice/yerel-durum') return { hazir: true, bulut: true, ad: 'Deneme' };
        return {};
      },
    });
    tikla($('alice-konus'));
    await vi.advanceTimersByTimeAsync(0);
    expect($('alice-konus').getAttribute('aria-pressed')).toBe('true');
    win.tetikle('pagehide');
    expect(izler[0]?.stop).toHaveBeenCalledOnce();
    expect($('alice-konus').getAttribute('aria-pressed')).toBe('false');
  });

  it.each(['dinliyor', 'konusuyor', 'dusunuyor'])('%s durumunda kapatma sesi, soketi ve mikrofonu bırakır', async (durum) => {
    zaman();
    const istek = vi.fn(async (_yol: string, _govde?: unknown, _ayar?: { signal?: AbortSignal }) => token());
    const { $, denetim, izler, kartGoster } = canliAliceKur({ istek });
    tikla($('alice-konus'));
    await vi.advanceTimersByTimeAsync(0);
    const ws = SahteWebSocket.son!;
    const mesaj = (govde: unknown) => ws.tetikle('message', { data: JSON.stringify(govde) });
    mesaj({ setupComplete: {} });
    if (durum === 'konusuyor') mesaj({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: 'AAAAAA==' } }] } } });
    if (durum === 'dusunuyor') mesaj({ serverContent: { modelTurn: { parts: [{ thought: true, text: 'Taslak' }] } } });
    await vi.advanceTimersByTimeAsync(40);
    expect($('alice-ust-durum').getAttribute('data-durum')).toBe(durum);
    if (durum === 'dinliyor') $('alice-ust-konus').tetikle('click');
    if (durum === 'konusuyor') tikla($('alice-konus'));
    if (durum === 'dusunuyor') expect(denetim.kapat()).toBe(true);
    expect(ws.readyState).toBe(3);
    expect(izler[0]?.stop).toHaveBeenCalledOnce();
    expect(istek.mock.calls[0]?.[2]?.signal?.aborted).toBe(true);
    expect($('alice-konus').getAttribute('aria-pressed')).toBe('false');
    expect($('alice-ust-konus').textContent).toBe('Konuş');
    if (durum === 'konusuyor') expect(SahteAudioContext.son?.kaynaklar[0]?.stop).toHaveBeenCalledOnce();
    mesaj({ serverContent: { outputTranscription: { text: 'Geç yanıt' }, turnComplete: true } });
    expect(kartGoster).not.toHaveBeenCalledWith(expect.objectContaining({ metin: 'Geç yanıt' }));
  });
});
