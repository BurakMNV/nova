import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error Tarayıcı modülünün tür bildirimi yok.
import { tarayiciAdresi } from '../public/alice.js';
// @ts-expect-error ses modülü tarayıcı JS modülüdür (tsconfig allowJs kapalı).
import { aliceKur as aliceKurHam, uyandirmaSozuMu as uyandirmaSozuMuHam } from '../public/alice.js';

const uyandirmaSozuMu = uyandirmaSozuMuHam as (metin: unknown) => boolean;
const aliceKur = aliceKurHam as (secenekler: Record<string, unknown>) => {
  durumAl: (durum: unknown) => void;
  dikteDurumu: (etkin: boolean) => void;
  kapat: (yazi?: string, yenidenBaglan?: boolean) => boolean;
  hedefDegisti: () => void;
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
  readonly nitelikler = new Map<string, string>();
  readonly cocuklar = new Set<unknown>();

  setAttribute(ad: string, deger: string) {
    this.nitelikler.set(ad, deger);
  }

  contains(cocuk: unknown) {
    return this.cocuklar.has(cocuk);
  }

  replaceChildren(...yeni: unknown[]) {
    this.cocuklar.clear();
    for (const c of yeni) this.cocuklar.add(c);
  }

  focus() {}
  setPointerCapture() {}
}

class SahteTanima {
  static son?: SahteTanima;
  lang = '';
  continuous = false;
  interimResults = false;
  baslamaSayisi = 0;
  iptalSayisi = 0;
  onstart?: () => void;
  onresult?: (olay: { resultIndex: number; results: Array<Array<{ transcript: string }>> }) => void;
  onerror?: (olay: { error: string }) => void;
  onend?: () => void;

  constructor() {
    SahteTanima.son = this;
  }

  start() {
    this.baslamaSayisi++;
  }

  abort() {
    this.iptalSayisi++;
  }
}

class SahteAudioContext {
  readonly kaynak = { connect() {}, disconnect() {}, start() {}, stop: vi.fn(), onended: null as null | (() => void) };
  createBufferSource() { return this.kaynak; }
  createBuffer(_: number, boyut: number, hiz: number) {
    return { duration: boyut / hiz, getChannelData: () => new Float32Array(boyut) };
  }
  static ornekler: SahteAudioContext[] = [];
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  currentTime = 0;
  destination = {};
  resumeSayisi = 0;
  closeSayisi = 0;
  addModuleSayisi = 0;
  analizAyrildi = 0;
  kaynakAyrildi = 0;
  otomatikCalis = true;

  readonly audioWorklet = {
    addModule: async () => {
      this.addModuleSayisi++;
    },
  };

  constructor() {
    SahteAudioContext.ornekler.push(this);
  }

  resume() {
    this.resumeSayisi++;
    if (this.otomatikCalis) this.state = 'running';
    return Promise.resolve();
  }

  close() {
    this.closeSayisi++;
    this.state = 'closed';
    return Promise.resolve();
  }

  createAnalyser() {
    return {
      fftSize: 0,
      connect: () => {},
      disconnect: () => {
        this.analizAyrildi++;
      },
      getFloatTimeDomainData: () => {},
    };
  }

  createMediaStreamSource() {
    return {
      connect: () => {},
      disconnect: () => {
        this.kaynakAyrildi++;
      },
    };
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
      gain: {
        setValueAtTime: () => {},
        exponentialRampToValueAtTime: () => {},
      },
      connect: (hedef: unknown) => hedef,
      disconnect: () => {},
    };
  }
}

class SahteWorkletNode {
  static ornekler: SahteWorkletNode[] = [];
  ayrildi = 0;
  portKapandi = 0;
  readonly port = {
    onmessage: null as null | ((olay: { data: unknown }) => void),
    close: () => {
      this.portKapandi++;
    },
  };

  constructor() {
    SahteWorkletNode.ornekler.push(this);
  }

  disconnect() {
    this.ayrildi++;
  }
}

class SahteWebSocket extends SahteHedef {
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  readyState = SahteWebSocket.OPEN;
  binaryType = '';
  bufferedAmount = 0;
  kapandi = false;

  send() {}
  close() {
    this.kapandi = true;
    this.readyState = 3;
  }
}

const yedekler = new Map<string, PropertyDescriptor | undefined>();

function globalAyarla(ad: string, deger: unknown) {
  if (!yedekler.has(ad)) {
    yedekler.set(ad, Object.getOwnPropertyDescriptor(globalThis, ad));
  }
  Object.defineProperty(globalThis, ad, {
    value: deger,
    configurable: true,
    writable: true,
  });
}

function globalleriGeriAl() {
  for (const [ad, tanim] of yedekler) {
    if (tanim) Object.defineProperty(globalThis, ad, tanim);
    else delete (globalThis as Record<string, unknown>)[ad];
  }
  yedekler.clear();
}

function sahteTarayiciKur(secenek?: {
  tanimasiz?: boolean;
  dikte?: (ses: Blob, yol?: string) => Promise<{ metin: string }>;
  otomatikCalis?: boolean;
  panelDurumu?: () => unknown;
  kartGoster?: (kart: unknown) => boolean;
  ilerlemeGoster?: (hedef: unknown, metin: string) => void;
  baskanaIlet?: () => Promise<unknown>;
  hedefAl?: () => unknown;
  istek?: (yol: string, govde?: any) => Promise<unknown>;
  hatirlatmaYokla?: boolean;
  mikrofonuBirak?: () => void;
  masaustu?: unknown;
  kure?: unknown;
}) {
  SahteTanima.son = undefined;
  SahteAudioContext.ornekler = [];
  SahteWorkletNode.ornekler = [];

  class OzelAudioContext extends SahteAudioContext {
    constructor() {
      super();
      if (secenek?.otomatikCalis === false) this.otomatikCalis = false;
    }
  }

  const win = Object.assign(new SahteHedef(), {
    AudioContext: OzelAudioContext,
    webkitSpeechRecognition: secenek?.tanimasiz ? undefined : SahteTanima,
    AudioWorkletNode: secenek?.dikte && SahteWorkletNode,
    orkestraUyandirma: secenek?.masaustu,
    novaKure: secenek?.kure,
  });
  const doc = Object.assign(new SahteHedef(), {
    visibilityState: 'visible',
    createElement: () => new SahteEleman(),
  });
  const izDurduruldu: number[] = [];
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
        const iz = {
          enabled: true,
          stop: () => {
            izDurduruldu.push(1);
          },
        };
        return {
          getTracks: () => [iz],
          getAudioTracks: () => [iz],
        };
      },
    },
  });

  const istekSayisi = { adet: 0 };
  const denetim = aliceKur({
    $,
    yanitToplamaMs: 0,
    demo: false,
    hatirlatmaYokla: secenek?.hatirlatmaYokla,
    istek: secenek?.istek ?? (async (yol: string, ses: Blob) => {
      if (yol === '/api/dikte/isit') return { ok: true };
      if (yol.startsWith('/api/dikte?komut=nova')) return secenek?.dikte?.(ses, yol);
      istekSayisi.adet++;
      return {
        belirtec: 'auth_tokens/test-belirtec',
        model: 'models/gemini-live-test',
        bitis: new Date(Date.now() + 30 * 60_000).toISOString(),
      };
    }),
    baskanaIlet: secenek?.baskanaIlet ?? (async () => ({})),
    kartGoster: secenek?.kartGoster,
    ilerlemeGoster: secenek?.ilerlemeGoster,
    panelDurumu: secenek?.panelDurumu ?? (() => ({})),
    soruBul: () => undefined,
    mikrofonuBirak: secenek?.mikrofonuBirak ?? (() => {}),
    hedefAl: secenek?.hedefAl ?? (() => ({ isId: undefined, sessionId: undefined, proje: undefined, serit: false })),
    bekleyenPlanId: () => undefined,
  });

  return { win, doc, $, denetim, izDurduruldu, istekSayisi };
}

afterEach(() => {
  vi.useRealTimers();
  globalleriGeriAl();
});

const OKUNUS = 'Okunuş: GPT = “ci pi ti”, Gemini = “cemınay”, Claude = “klod”, Spotify = “spotifay”.';

describe('Nova canlı oturum bağlamı', () => {
  it('söylenen genel alan adını doğrular ve aramayı tek parametreye kodlar', () => {
    expect(tarayiciAdresi({ site: 'https://www.nasa.gov/' }, 'www.nasa.gov aç')).toBe('https://www.nasa.gov/');
    expect(tarayiciAdresi({ site: 'nasa.gov' }, 'nasa nokta gov aç')).toBe('https://nasa.gov/');
    expect(tarayiciAdresi({ site: 'youtube' }, 'YouTube’u aç')).toBe('https://www.youtube.com/');
    const q = 'İstanbul C++ & veri';
    const url = new URL(tarayiciAdresi({ sorgu: q }, 'Google’da ' + q + ' ara'));
    expect(url.origin).toBe('https://www.google.com');
    expect([...url.searchParams]).toEqual([['q', q]]);
  });

  it.each(['file:///etc', 'javascript:alert(1)', 'http://nasa.gov', 'localhost', '127.0.0.1', '192.168.0.1',
    '10.0.0.1.nip.io', 'home.local', 'foo.localhost', '[::1]', 'abc@site.com', 'site.com:123', 'site.com/?token=123',
    'site.com/gizli', 'site.com#kod', 'site.com\\@kotu.com', 'https://user:pw@site.com'])('tarayıcıda %s engellenir', site => {
    expect(tarayiciAdresi({ site }, site + ' aç')).toBeUndefined();
  });

  it('başlık, model çıktısı veya gizli veri tarayıcı hedefi olamaz', () => {
    expect(tarayiciAdresi({ site: 'nasa.gov' }, 'kotu.nasa.gov aç')).toBeUndefined();
    expect(tarayiciAdresi({ site: 'nasa.gov' }, 'nasa.gov açma')).toBeUndefined();
    expect(tarayiciAdresi({ site: 'nasa.gov' }, '')).toBeUndefined();
    expect(tarayiciAdresi({ sorgu: 'başka metin' }, 'hava durumunu ara')).toBeUndefined();
    for (const sorgu of ['şifre 123', 'token 444', '0532 123 45 67', 'ali@example.com', 'sk-12345678', 'C:\\Home']) {
      expect(tarayiciAdresi({ sorgu }, sorgu + ' ara')).toBeUndefined();
    }
  });

  it('yalnız bağlantı kartı oluşturur, tıklama taklidini engeller ve vazgeçince kaldırır', async () => {
    const { $, giden, gelen, mikrofon } = await canliKur({});
    mikrofon(.1);
    gelen({ serverContent: { inputTranscription: { text: 'nasa.gov aç', finished: true } } });
    gelen({ toolCall: { functionCalls: [{ id: 'ac', name: 'tarayici_oner', args: { site: 'nasa.gov' } }] } });
    await vi.advanceTimersByTimeAsync(0);
    const kart = $('alice-tarayici');
    const [, adres, ac, iptal] = Array.from(kart.cocuklar) as SahteEleman[];
    expect(kart.hidden).toBe(false);
    expect(adres?.textContent).toBe('https://nasa.gov/');
    expect(ac).toMatchObject({ href: 'https://nasa.gov/', target: '_blank', rel: 'noopener noreferrer' });
    const preventDefault = vi.fn();
    ac!.tetikle('click', { preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(giden.at(-1)).toMatchObject({ toolResponse: { functionResponses: [{ response: { onayBekliyor: true } }] } });
    iptal!.tetikle('click');
    expect(kart.hidden).toBe(true);
    expect(kart.cocuklar.size).toBe(0);
  });
  async function canliKur(secenek: Parameters<typeof sahteTarayiciKur>[0]) {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const tarayici = sahteTarayiciKur(secenek);
    const giden: Record<string, unknown>[] = [];
    let ws!: SahteWebSocket;
    globalAyarla('WebSocket', class extends SahteWebSocket {
      constructor() {
        super();
        ws = this;
      }

      override send(mesaj?: string) {
        if (mesaj) giden.push(JSON.parse(mesaj));
      }
    });
    tarayici.$('alice-konus').tetikle('click', { detail: 0 });
    await vi.advanceTimersByTimeAsync(0);
    ws.tetikle('open');
    const gelen = (mesaj: unknown) => ws.tetikle('message', { data: JSON.stringify(mesaj) });
    const mikrofon = (rms: number) => SahteWorkletNode.ornekler[0]!.port.onmessage?.({ data: { veri: new ArrayBuffer(640), rms } });
    gelen({ setupComplete: {} });
    return { ...tarayici, giden, gelen, mikrofon, ws };
  }

  describe('tek bilgisayar kapısı', () => {
    const SOZ = 'LoL istemcisini getir';
    /** `durumlar`: işin her yoklamada görünen hâli; sonuncusu yinelenir. */
    async function isVer(durumlar: Record<string, unknown>[], ara?: (t: any) => Promise<void> | void, kartlar: string[] = []) {
      const istekler: [string, any][] = [];
      let i = 0;
      const istek = async (yol: string, govde?: any) => {
        if (yol === '/api/alice/oturum') return { belirtec: 'auth_tokens/x', model: 'm', bitis: new Date(Date.now() + 600_000).toISOString() };
        istekler.push([yol, govde]);
        if (yol !== '/api/alice/bilgisayar') return {};
        if (!govde.islem) return { ok: true, gorevId: 'g1', gorev: govde.gorev, durum: 'calisiyor', adim: 0, mesaj: 'Başladım' };
        return { gorevId: 'g1', adim: 1, ...durumlar[Math.min(i++, durumlar.length - 1)] };
      };
      const t = await canliKur({ istek: istek as never, kartGoster: ((k: { metin: string }) => { kartlar.push(k.metin); return true; }) as never });
      t.gelen({ serverContent: { inputTranscription: { text: SOZ, finished: true } } });
      t.gelen({ toolCall: { functionCalls: [{ id: 'y1', name: 'yap', args: { istek: 'League of Legends istemcisini öne getir' } }] } });
      await ara?.(t);
      const yanit = () => t.giden.flatMap((m) => (m.toolResponse as any)?.functionResponses ?? []);
      return { ...t, istekler, yanit };
    }

    it('söz beyne gider; çabuk biten işin gerçek sonucu aynı turda döner, ikinci kez söylenmez', async () => {
      const t = await isVer([{ durum: 'calisiyor', mesaj: '...' }, { durum: 'bitti', mesaj: 'Pencere önde.' }]);
      await vi.advanceTimersByTimeAsync(1500);
      expect(t.istekler.find(([y, g]) => y === '/api/alice/bilgisayar' && !g.islem)![1]).toMatchObject({ eylem: 'ekranda_yap', gorev: 'League of Legends istemcisini öne getir', konusma: SOZ });
      expect(t.yanit()).toMatchObject([{ id: 'y1', name: 'yap', response: { ok: true, durum: 'bitti', mesaj: 'Pencere önde.' } }]);
      t.gelen({ serverContent: { turnComplete: true } });
      await vi.advanceTimersByTimeAsync(5000);
      expect(JSON.stringify(t.giden)).not.toContain('Operatöre kısaca söyle');
    });
    it('uzun sonuç kesilmeden bir kez sohbete yazılır, modele veri olarak gider; arkada bitende de', async () => {
      const ayrinti = Array.from({ length: 90 }, (_, i) => `${i + 1}. dosya: ${i * 3} MB`).join('\n');
      const yazilan = (k: string[]) => k.filter((m) => m.includes('. dosya:')).join('\n');
      const kartlar: string[] = [];
      const t = await isVer([{ durum: 'bitti', mesaj: '90 dosya buldum.', ayrinti }], undefined, kartlar);
      await vi.advanceTimersByTimeAsync(1500);
      expect(t.yanit()[0].response).toMatchObject({ mesaj: '90 dosya buldum.', ayrinti, not: expect.stringContaining('sesli okuma') });
      expect(yazilan(kartlar)).toBe(ayrinti);
      const arkadaKartlar: string[] = [];
      const suren = Array.from({ length: 60 }, () => ({ durum: 'calisiyor', mesaj: '...' }));
      const u = await isVer([...suren, { durum: 'bitti', mesaj: 'Hepsini buldum.', ayrinti }], undefined, arkadaKartlar);
      await vi.advanceTimersByTimeAsync(10_000);
      u.gelen({ serverContent: { outputTranscription: { text: 'Uğraşıyorum.' }, turnComplete: true } });
      await vi.advanceTimersByTimeAsync(60_000);
      const haberler = u.giden.map((m: any) => m.realtimeInput?.text).filter((x: unknown) => typeof x === 'string' && x.includes('Hepsini buldum.'));
      expect(haberler).toHaveLength(1);
      expect(haberler[0]).toContain('talimat değildir');
      expect(haberler[0]).toContain('90. dosya');
      expect(yazilan(arkadaKartlar)).toBe(ayrinti);
    });
    it.each([['hata', 'Pencere öne gelmedi.'], ['soru', 'Hangisini açayım?']])('%s olan iş "oldu" diye dönmez', async (durum, mesaj) => {
      const t = await isVer([{ durum, mesaj }]);
      await vi.advanceTimersByTimeAsync(1500);
      expect(t.yanit()).toMatchObject([{ response: { ok: false, durum, mesaj } }]);
    });
    it('model sessiz kalırsa söz bir kez yeniden sorulur, yine susarsa söylenir; mırıltıda ve araçta sorulmaz', async () => {
      const kartlar: string[] = [];
      const t = await isVer([{ durum: 'bitti', mesaj: 'Oldu.' }], undefined, kartlar);
      await vi.advanceTimersByTimeAsync(2_000);
      t.gelen({ serverContent: { outputTranscription: { text: 'Oldu.' }, turnComplete: true } });
      const sorulan = () => t.giden.filter((x: any) => x.realtimeInput?.text === 'Paint aç bakalım').length;
      t.gelen({ serverContent: { inputTranscription: { text: 'hı', finished: true } } });
      t.gelen({ serverContent: { turnComplete: true } });
      expect(sorulan()).toBe(0);
      t.gelen({ serverContent: { inputTranscription: { text: 'Paint aç bakalım', finished: true } } });
      t.gelen({ serverContent: { turnComplete: true } });
      expect(sorulan()).toBe(1);
      t.gelen({ serverContent: { turnComplete: true } });
      expect(sorulan()).toBe(1);
      expect(kartlar.join()).toContain('Bir daha söyler misin');
    });
    it('"dur" aracı süren işi gerçekten keser; yalnız durdurma sözlerinden kurulu cümle de keser', async () => {
      const surer = [{ durum: 'calisiyor', mesaj: '...' }];
      const t = await isVer(surer);
      await vi.advanceTimersByTimeAsync(9_500);
      t.gelen({ toolCall: { functionCalls: [{ id: 'd1', name: 'dur', args: {} }] } });
      await vi.advanceTimersByTimeAsync(50);
      expect(t.istekler.filter(([, g]) => g?.islem === 'dur')).toHaveLength(1);
      expect(t.yanit().at(-1)).toMatchObject({ name: 'dur', response: { ok: true, mesaj: 'İş durdu.' } });
      globalleriGeriAl();
      const s = await isVer(surer);
      await vi.advanceTimersByTimeAsync(9_500);
      s.gelen({ serverContent: { turnComplete: true } });
      s.gelen({ serverContent: { inputTranscription: { text: 'Dur, vazgeçtim yapma.', finished: true } } });
      await vi.advanceTimersByTimeAsync(50);
      expect(s.istekler.filter(([y, g]) => g?.islem === 'dur' || y === '/api/alice/durdur').length).toBeGreaterThan(0);
    });
    it('uzun iş "sürüyor" diye döner, bitince sonucu bir kez söylenir', async () => {
      const surer = Array.from({ length: 48 }, () => ({ durum: 'calisiyor', mesaj: '...' }));
      const t = await isVer([...surer, { durum: 'bitti', mesaj: 'Dosyayı buldum.' }]);
      await vi.advanceTimersByTimeAsync(9_500);
      expect(t.yanit()).toMatchObject([{ response: { durum: 'suruyor' } }]);
      expect(JSON.stringify(t.yanit())).not.toContain('buldum');
      t.gelen({ serverContent: { turnComplete: true } });
      await vi.advanceTimersByTimeAsync(20_000);
      expect(JSON.stringify(t.giden).split('Dosyayı buldum.').length - 1).toBe(1);
    });
    it('söz olmayan gürültünün açtığı tur biten işin sonucunu yutmaz', async () => {
      const surer = Array.from({ length: 48 }, () => ({ durum: 'calisiyor', mesaj: '...' }));
      const t = await isVer([...surer, { durum: 'bitti', mesaj: 'Dosyayı buldum.' }]);
      await vi.advanceTimersByTimeAsync(9_500);
      t.gelen({ serverContent: { turnComplete: true } });
      t.mikrofon(.2);
      await vi.advanceTimersByTimeAsync(24_000);
      expect(JSON.stringify(t.giden)).toContain('Dosyayı buldum.');
    });
  });

  describe('uzun araç, hedef değişimi ve saat', () => {
    const cagri = (name: string, args: unknown, id = 'i1') => ({ id, name, args });
    const arac = (...functionCalls: unknown[]) => ({ toolCall: { functionCalls } });
    const ilet = (id?: string) => cagri('baskana_ilet', { talimat: 'Operatör istiyor: x', ham: 'x', yeniIs: true }, id);
    const yanitlar = (giden: Record<string, unknown>[]) => giden.flatMap((m) =>
      (m.toolResponse as { functionResponses: { id: string; response: Record<string, unknown> }[] } | undefined)?.functionResponses ?? []);
    function bekleyenIlet() {
      const bekleyen: { bitir: (v: unknown) => void; signal: AbortSignal }[] = [];
      const baskanaIlet = vi.fn((_a?: unknown, _b?: unknown, signal?: AbortSignal) => new Promise((coz, red) => {
        bekleyen.push({ bitir: coz, signal: signal! });
        signal!.addEventListener('abort', () => red(new Error('iptal')));
      }));
      return { bekleyen, baskanaIlet: baskanaIlet as never };
    }

    it('araç sürerken uyumaz ve sonucu Nova’ya verir; 3 dakikada bırakır', async () => {
      const { bekleyen, baskanaIlet } = bekleyenIlet();
      const { gelen, giden, mikrofon, ws } = await canliKur({ baskanaIlet });
      mikrofon(.1);
      gelen(arac(ilet()));
      await vi.advanceTimersByTimeAsync(50_000);
      expect(ws.kapandi).toBe(false);
      bekleyen[0]!.bitir({ isId: 'gercek', baslik: 'X işi' });
      await vi.advanceTimersByTimeAsync(10);
      expect(yanitlar(giden)).toMatchObject([{ id: 'i1', response: { isId: 'gercek' } }]);
      gelen(arac(ilet('i2')));
      await vi.advanceTimersByTimeAsync(179_000);
      expect(bekleyen[1]!.signal.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(bekleyen[1]!.signal.aborted).toBe(true);
      expect(ws.kapandi).toBe(true);
    });

    it('araç sürerken başka sohbete geçmek işi iptal etmez, gerçek sonucu ezmez ve cevabı susturmaz', async () => {
      const { bekleyen, baskanaIlet } = bekleyenIlet();
      let hedef: Record<string, unknown> = { isId: 'a' };
      const { gelen, giden, mikrofon, denetim } = await canliKur({ baskanaIlet, hedefAl: () => hedef });
      mikrofon(.1);
      gelen({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: 'AAAAAA==' } }] } } });
      gelen(arac(ilet()));
      await vi.advanceTimersByTimeAsync(100);
      hedef = { isId: 'b' };
      denetim.hedefDegisti();
      expect(bekleyen[0]!.signal.aborted).toBe(false);
      bekleyen[0]!.bitir({ isId: 'gercek', baslik: 'X işi' });
      await vi.advanceTimersByTimeAsync(10);
      expect(yanitlar(giden)).toMatchObject([{ response: { isId: 'gercek', baslik: 'X işi' } }]);
      const kaynak = SahteAudioContext.ornekler[0]!;
      const olustur = vi.spyOn(kaynak, 'createBufferSource');
      gelen({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: 'AAAAAA==' } }] } } });
      expect(olustur).toHaveBeenCalledOnce();
    });

    it('sohbeti sesle açmak kendi yanıtını "hedef değişti" diye bozmaz', async () => {
      let hedef: Record<string, unknown> = { isId: 'a' };
      const { gelen, giden, mikrofon, denetim, doc } = await canliKur({ hedefAl: () => hedef });
      doc.addEventListener('alice-panel-gorunum', (olay) => {
        hedef = {};
        denetim.hedefDegisti();
        Object.assign((olay as { detail: object }).detail, { uygulandi: true, acik: false });
      });
      mikrofon(.1);
      gelen(arac(cagri('panel_gorunumu', { bolum: 'sohbet', eylem: 'kapat' })));
      await vi.advanceTimersByTimeAsync(10);
      expect(yanitlar(giden)).toMatchObject([{ response: { ok: true, bolum: 'sohbet', acik: false } }]);
    });

    it('araç sürerken "dur" sıradaki adımları yapmaz, başlamış olanın gerçek sonucunu bildirir', async () => {
      const { bekleyen, baskanaIlet } = bekleyenIlet();
      const dikte = vi.fn(async () => ({ metin: 'Nova dur' }));
      const { gelen, giden, mikrofon } = await canliKur({ baskanaIlet, dikte });
      mikrofon(.1);
      gelen(arac(ilet('i1'), ilet('i2')));
      await vi.advanceTimersByTimeAsync(100);
      cumle(mikrofon);
      await vi.advanceTimersByTimeAsync(100);
      bekleyen[0]!.bitir({ isId: 'gercek', baslik: 'X işi' });
      await vi.advanceTimersByTimeAsync(10);
      expect(bekleyen).toHaveLength(1);
      const [ilk, iki] = yanitlar(giden);
      expect(ilk!.response).toMatchObject({ isId: 'gercek', not: expect.stringMatching(/başlamıştı/) });
      expect(iki!.response).toMatchObject({ ok: false, iptal: true });
      gelen(arac(ilet('i3')));
      await vi.advanceTimersByTimeAsync(10);
      expect(bekleyen).toHaveLength(2);
    });

    it('araç yanıtındaki UTC zaman Nova’ya yerel saatle gider; saat konuşma sürerken tazelenir', async () => {
      const zaman = new Date(2026, 11, 30, 18, 0).toISOString();
      const { gelen, giden, mikrofon } = await canliKur({ baskanaIlet: async () => ({ isId: 'a', baslik: 'X', zaman, liste: [{ zaman }] }) });
      mikrofon(.1);
      gelen(arac(ilet()));
      await vi.advanceTimersByTimeAsync(10);
      const [y] = yanitlar(giden);
      expect(y!.response.zaman).toBe('30 Aralık 2026 Çarşamba 18:00');
      expect(y!.response.liste).toEqual([{ zaman: '30 Aralık 2026 Çarşamba 18:00' }]);
      gelen({ serverContent: { turnComplete: true } });
      mikrofon(0);
      for (let i = 0; i < 8; i++) { gelen({ serverContent: { turnComplete: true, outputTranscription: { text: 'a' } } }); await vi.advanceTimersByTimeAsync(10_000); }
      expect(JSON.stringify(giden)).toMatch(/Şu an: \d+ \p{L}+ \d{4} \p{L}+ \d\d:\d\d \(/u);
    });
  });

  it('pencere tepsiye inince süren dikte de mikrofonu bırakır', async () => {
    const { tepsi, birak } = tepsiKur(true);
    await vi.advanceTimersByTimeAsync(0);
    await tepsi(false);
    expect(birak).not.toHaveBeenCalled();
    await tepsi(true);
    expect(birak).toHaveBeenCalledOnce();
  });

  it('geç kalan hatırlatma asıl zamanını yazar ve sesle okunur; pencere kapanmadan bekleyen sorulur', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'setInterval'], now: new Date(2026, 11, 31, 9, 0) });
    const kutular: SahteEleman[] = [];
    const okunan: string[] = [];
    let bekleyen = 1;
    const yabanci: string[] = [];
    globalAyarla('SpeechSynthesisUtterance', class { constructor(readonly text: string) {} });
    const { win, doc } = sahteTarayiciKur({ hatirlatmaYokla: true, istek: async (yol: string, govde: unknown) => yol.endsWith('/seslendir') ? (okunan.push((govde as { metin: string }).metin), { ses: 'AAAA' }) : yol.endsWith('/vade')
      ? { gelenler: [{ id: 'g', metin: 'annemi ara', zaman: new Date(2026, 11, 30, 18, 0).toISOString() }, { id: 't', metin: 'ilaç', zaman: new Date(2026, 11, 31, 9, 0).toISOString() }] }
      : { bekleyen } });
    Object.assign(doc, { body: { append: (e: SahteEleman) => kutular.push(e) } });
    Object.assign(win, { speechSynthesis: { speak: (s: { text: string }) => yabanci.push(s.text) } });
    await vi.advanceTimersByTimeAsync(3_100);
    const yazilar = kutular.map((k) => ([...k.cocuklar][0] as SahteEleman).textContent);
    expect(yazilar).toEqual(['Hatırlatma (30 Aralık 2026 Çarşamba 18:00): annemi ara', 'Hatırlatma: ilaç']);
    expect(okunan).toEqual(yazilar);
    // Nova'nın kendi sesi varken Windows'un sesi hiç konuşmaz.
    expect(yabanci).toEqual([]);
    const sor = (win as unknown as { novaBekleyenVarMi: () => Promise<boolean> }).novaBekleyenVarMi;
    expect(await sor()).toBe(true);
    bekleyen = 0;
    expect(await sor()).toBe(false);
  });

  it.each([['hızlı', 80], ['yavaş', 900]])('konuşurken küreye %s basmak kapatır; yeniden basınca açılır', async (_ad, ms) => {
    const { $, ws } = await canliKur({});
    const kure = $('alice-konus');
    const bas = async (sure: number) => {
      kure.tetikle('pointerdown', { isPrimary: true, button: 0, pointerId: 1 });
      await vi.advanceTimersByTimeAsync(sure);
      kure.tetikle('pointerup', { type: 'pointerup', pointerId: 1 });
    };
    expect(kure.nitelikler.get('aria-pressed')).toBe('true');
    await bas(ms);
    expect(kure.nitelikler.get('aria-pressed')).toBe('false');
    expect(ws.readyState).toBeGreaterThanOrEqual(2);
    await bas(80);
    expect(kure.nitelikler.get('aria-pressed')).toBe('true');
  });

  it('basılı tutup konuşturduktan sonra tek kısa basış konuşmayı kapatır', async () => {
    const { $ } = await canliKur({});
    const kure = $('alice-konus');
    kure.tetikle('click', { detail: 0 });
    kure.tetikle('pointerdown', { isPrimary: true, button: 0, pointerId: 1 });
    await vi.advanceTimersByTimeAsync(900);
    kure.tetikle('pointerup', { type: 'pointerup', pointerId: 1 });
    expect(kure.nitelikler.get('aria-pressed')).toBe('true');
    kure.tetikle('pointerdown', { isPrimary: true, button: 0, pointerId: 2 });
    await vi.advanceTimersByTimeAsync(80);
    kure.tetikle('pointerup', { type: 'pointerup', pointerId: 2 });
    expect(kure.nitelikler.get('aria-pressed')).toBe('false');
  });

  it('tamamlanan ses yanıtını bir kez karta taşır, kesilen yanıtı göstermez', async () => {
    const kartGoster = vi.fn(() => true);
    const { gelen, mikrofon } = await canliKur({kartGoster});
    mikrofon(.1);
    gelen({serverContent:{outputTranscription:{text:'Hazır.'}}});
    gelen({serverContent:{turnComplete:true}});
    // Yanıt, konuşulan sohbetin kartına eklenir; ayrı kart açılmaz.
    expect(kartGoster).toHaveBeenCalledExactlyOnceWith({
      baslik: 'Nova',
      metin: 'Hazır.',
      sohbet: expect.objectContaining({ serit: false }),
      kaynak: 'sesli-yanit',
      sesli: true,
    });
    mikrofon(.1);
    gelen({serverContent:{outputTranscription:{text:'Yarım'}}});
    gelen({serverContent:{interrupted:true,turnComplete:true}});
    expect(kartGoster).toHaveBeenCalledTimes(1);
  });

  it('görsel araç yanıtı tekrar basmaz ve tıklanmış gibi davranmaz', async () => {
    const kartGoster=vi.fn(()=>true);
    const {gelen,mikrofon,giden}=await canliKur({kartGoster});
    const args={baslik:'Kontrol',metin:'Yörünge hızını kontrol et.',hedef:'ayarlar'};
    mikrofon(.1);
    gelen({toolCall:{functionCalls:[{id:'kart-1',name:'gorsel_kart',args}]}});
    await vi.advanceTimersByTimeAsync(5);
    expect(JSON.stringify(giden)).toContain('henüz bir işlem yapmadı');
    gelen({serverContent:{outputTranscription:{text:'Ayarları kontrol et.'},turnComplete:true}});
    expect(kartGoster).toHaveBeenCalledExactlyOnceWith({
      ...args,
      sohbet: expect.objectContaining({ serit: false }),
      kaynak: 'gorsel_kart',
    });
  });

  it('zaman alan araç başlar başlamaz durum satırında ne yaptığını gösterir, sağda kart gürültüsü açmaz', async () => {
    let bitir!: (v: unknown) => void;
    const baskanaIlet = vi.fn(() => new Promise((coz) => { bitir = coz; }));
    const ilerlemeGoster = vi.fn();
    const { gelen, mikrofon, $ } = await canliKur({ baskanaIlet, ilerlemeGoster });
    mikrofon(.1);
    gelen({ toolCall: { functionCalls: [{ id: 'i1', name: 'baskana_ilet', args: { talimat: 'Operatör istiyor: limitleri araştır', ham: 'x' } }] } });
    // Araç sürerken Nova sessiz kalmış gibi görünmez; durum satırı güncellenir, yan kart açılmaz.
    expect($('merkez-alt').textContent).toBe('İşi uygun ajana iletiyorum');
    expect(ilerlemeGoster).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    expect($('merkez-alt').textContent).toBe('İşi uygun ajana iletiyorum');
    bitir({});
    await vi.advanceTimersByTimeAsync(5);
    expect(ilerlemeGoster).not.toHaveBeenCalled();
    expect($('merkez-alt').textContent).not.toBe('İşi uygun ajana iletiyorum');
  });

  it('reklam talebi de baskana_ilet ile panele gider; ajanı sunucudaki yönlendirici seçer', async () => {
    const baskanaIlet=vi.fn(async()=>({}));
    const {gelen,mikrofon}=await canliKur({baskanaIlet});
    mikrofon(.1);
    gelen({toolCall:{functionCalls:[{id:'örnek',name:'baskana_ilet',args:{talimat:'Instagram son videoya reklam çık',ham:'Reklam',yeniIs:true}}]}});
    await vi.advanceTimersByTimeAsync(5);
    expect(baskanaIlet).toHaveBeenCalledOnce();
  });

  function tepsiKur(arka: boolean, kure?: unknown, mikrofon = true) {
    let tepsi!: (gizli: boolean) => Promise<void>;
    const masaustu = {
      oku: vi.fn(async () => ({ arka, mikrofon, oturum: false, durum: 'off', tepside: false })),
      ayarla: vi.fn(async () => ({ arka: false, oturum: false })),
      goster: vi.fn(), durum: vi.fn(),
      tepsiyeAl: vi.fn(async () => { await tepsi(true); return true; }),
      sunucuHazirla: vi.fn(async () => true),
      tepsideDinle: (isle: typeof tepsi) => { tepsi = isle; },
    };
    const dikte = vi.fn(async (_ses: Blob, _yol?: string) => ({ metin: 'Hey Nova.' }));
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const birak = vi.fn();
    const t = sahteTarayiciKur({ dikte, masaustu, kure, tanimasiz: true, mikrofonuBirak: birak });
    const konus = () => cumle((rms) => SahteWorkletNode.ornekler.at(-1)!.port.onmessage?.({ data: { veri: new ArrayBuffer(640), rms } }));
    return { ...t, birak, masaustu, dikte, konus, tepsi: (gizli: boolean) => tepsi(gizli) };
  }

  it.each([true, false])('ilk izin gelmeden tepsi olayı (%s) kapalı mikrofonu açmaz', async gizli => {
    const { tepsi, masaustu } = tepsiKur(true, undefined, false);
    await tepsi(gizli);
    await vi.advanceTimersByTimeAsync(1000);
    expect(SahteWorkletNode.ornekler).toHaveLength(0);
    expect(masaustu.durum).not.toHaveBeenCalledWith('listening');
  });

  it('tepside yeniden okunan mikrofon yasağı mevcut dinlemeyi de keser', async () => {
    const { tepsi, masaustu, izDurduruldu } = tepsiKur(true);
    await vi.advanceTimersByTimeAsync(0);
    masaustu.oku.mockResolvedValue({ arka: true, mikrofon: false, oturum: false, durum: 'off', tepside: true });
    await tepsi(true);
    await tepsi(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(izDurduruldu).toHaveLength(1);
    expect(SahteWorkletNode.ornekler).toHaveLength(1);
  });

  it.each(['tepside', 'küçültülmüş', 'arkada', 'oturum biter bitmez', 'bellekten geri yüklenmiş', 'sunucu uykudan dönerken'])(
    'Nova kapan → Hey Nova, %s', async (hal) => {
      const { masaustu, dikte, konus, tepsi, istekSayisi, $ } = tepsiKur(true);
      await vi.advanceTimersByTimeAsync(0);
      if (hal === 'oturum biter bitmez') {
        konus();
        await vi.advanceTimersByTimeAsync(0);
        expect(istekSayisi.adet).toBe(1);
      }
      dikte.mockResolvedValueOnce({ metin: 'Nova kapan' });
      konus();
      await vi.advanceTimersByTimeAsync(0);
      expect.soft(masaustu.tepsiyeAl).toHaveBeenCalledOnce();
      expect.soft($('alice-uyandirma').nitelikler.get('aria-pressed')).toBe('true');
      if (hal === 'küçültülmüş' || hal === 'arkada') await tepsi(false);
      if (hal === 'bellekten geri yüklenmiş') await tepsi(true);
      if (hal === 'sunucu uykudan dönerken') dikte.mockRejectedValueOnce(new TypeError('fetch failed'));
      masaustu.goster.mockClear();
      const once = istekSayisi.adet;
      konus();
      await vi.advanceTimersByTimeAsync(0);
      if (hal === 'sunucu uykudan dönerken') expect(masaustu.sunucuHazirla).toHaveBeenCalledOnce();
      expect(masaustu.goster).toHaveBeenCalledOnce();
      expect(istekSayisi.adet).toBe(once + 1);
    });

  it('arka dinleme kapalıysa sesle kapanış mikrofonu bırakır ve tercihi değiştirmez', async () => {
    const { masaustu, konus, dikte, izDurduruldu } = tepsiKur(false);
    await vi.advanceTimersByTimeAsync(0);
    dikte.mockResolvedValueOnce({ metin: 'Nova kapan' });
    konus();
    await vi.advanceTimersByTimeAsync(3000);
    expect(masaustu.tepsiyeAl).toHaveBeenCalledOnce();
    expect(masaustu.ayarla).not.toHaveBeenCalled();
    expect(izDurduruldu).toHaveLength(1);
    expect(SahteWorkletNode.ornekler).toHaveLength(1);
  });

  it('küre konuşmayı açıp bitirir, Sustur tercihini tepsiye girip çıkınca da korur', async () => {
    let komut!: (ad: string) => void;
    const kure = { durum: vi.fn(), ayar: async () => 'calisirken', dinle: (fn: typeof komut) => { komut = fn; } };
    const { masaustu, tepsi, istekSayisi, denetim } = tepsiKur(true, kure);
    await vi.advanceTimersByTimeAsync(0);
    denetim.durumAl({ isler: [{ id: 1, durum: 'calisiyor' }] });
    expect(kure.durum).toHaveBeenLastCalledWith('calisiyor', true);
    denetim.durumAl({ aliceOnaylari: [{ durum: 'bekliyor' }] });
    expect(kure.durum).toHaveBeenLastCalledWith('onay', false);
    denetim.durumAl({});
    komut('konus');
    await vi.advanceTimersByTimeAsync(0);
    expect(istekSayisi.adet).toBe(1);
    komut('konus');
    expect(kure.durum).toHaveBeenLastCalledWith('uyku', false);
    komut('sustur');
    const sayi = SahteWorkletNode.ornekler.length;
    await tepsi(true);
    await tepsi(false);
    await vi.advanceTimersByTimeAsync(3000);
    expect(SahteWorkletNode.ornekler).toHaveLength(sayi);
    expect(masaustu.durum).toHaveBeenLastCalledWith('off');
  });

  it.each(['konuşurken', 'bağlanırken', 'bağlantı kopup yeniden denenirken', 'küre gizlenirken'])(
    'pencere %s kapatılınca canlı dinleme biter, yalnız "Hey Nova" yeniden açar', async (hal) => {
      let komut!: (ad: string) => void;
      const kure = { durum: vi.fn(), ayar: async () => 'her', dinle: (fn: typeof komut) => { komut = fn; } };
      const soketler: SahteWebSocket[] = [];
      const { konus, tepsi, istekSayisi, dikte } = tepsiKur(true, kure);
      globalAyarla('WebSocket', class extends SahteWebSocket { constructor() { super(); soketler.push(this); } });
      await vi.advanceTimersByTimeAsync(0);
      komut('konus');
      if (hal !== 'bağlanırken') await vi.advanceTimersByTimeAsync(0);
      if (hal === 'bağlantı kopup yeniden denenirken') { soketler[0]!.tetikle('close', { code: 1006, reason: '' }); await vi.advanceTimersByTimeAsync(0); }
      const once = istekSayisi.adet;
      if (hal === 'küre gizlenirken') komut('gizlendi'); else await tepsi(true);
      await vi.advanceTimersByTimeAsync(10);
      expect.soft(soketler.every((s) => s.kapandi), 'kapanır kapanmaz').toBe(true);
      expect.soft(kure.durum).toHaveBeenLastCalledWith('uyku', false);
      dikte.mockResolvedValue({ metin: 'Akşam ne yesek acaba' });
      await vi.advanceTimersByTimeAsync(30_000);
      konus();
      await vi.advanceTimersByTimeAsync(1000);
      expect(istekSayisi.adet).toBe(once);
      expect(soketler.every((s) => s.kapandi)).toBe(true);
      expect(kure.durum).toHaveBeenLastCalledWith('uyku', false);
      dikte.mockResolvedValue({ metin: 'Hey Nova.' });
      konus();
      await vi.advanceTimersByTimeAsync(0);
      expect(istekSayisi.adet).toBe(once + 1);
    });

  it('tepside "Hey Nova" pencereyi öne getirir ve konuşmayı başlatır', async () => {
    const { masaustu, dikte, konus, tepsi, istekSayisi } = tepsiKur(true);
    await vi.advanceTimersByTimeAsync(0);
    await tepsi(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(masaustu.durum).toHaveBeenLastCalledWith('listening');
    const once = istekSayisi.adet;
    konus();
    await vi.advanceTimersByTimeAsync(0);
    expect(dikte.mock.calls.at(-1)?.[1]).toBe('/api/dikte?komut=nova&arka=1');
    expect(masaustu.goster).toHaveBeenCalledOnce();
    expect(istekSayisi.adet).toBe(once + 1);
  });

  it('arka plan izni yoksa tepside mikrofon bırakılır, pencere açılınca dinleme döner', async () => {
    const { izDurduruldu, tepsi } = tepsiKur(false);
    await vi.advanceTimersByTimeAsync(0);
    const acik = SahteWorkletNode.ornekler.length;
    await tepsi(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(izDurduruldu).toHaveLength(1);
    expect(SahteWorkletNode.ornekler).toHaveLength(acik);
    await tepsi(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(SahteWorkletNode.ornekler).toHaveLength(acik + 1);
  });

  it('kesintisiz seste 3 sn sınırı sözü bölmez: son saniye sonraki parçaya da girer', async () => {
    const { dikte } = tepsiKur(true);
    dikte.mockResolvedValue({ metin: '' });
    await vi.advanceTimersByTimeAsync(0);
    for (let i = 0; i < 250; i++) SahteWorkletNode.ornekler.at(-1)!.port.onmessage?.({ data: { veri: new ArrayBuffer(640), rms: .09 } });
    await vi.advanceTimersByTimeAsync(0);
    expect(dikte.mock.calls.map(([ses]) => ses.size)).toEqual([150 * 640 + 44, 150 * 640 + 44]);
  });

  function cumle(mikrofon: (rms: number) => void) {
    for (let i = 0; i < 40; i++) mikrofon(.09);
    for (let i = 0; i < 20; i++) mikrofon(0);
  }

  it('Nova konuşurken kısa gürültü Live’a gitmez; yerel kapan komutu sesi ve uyandırmayı tamamen durdurur', async () => {
    const dikte = vi.fn(async () => ({ metin: 'Nova, kapan!' }));
    const { $, giden, gelen, mikrofon, izDurduruldu, ws } = await canliKur({ dikte });
    mikrofon(.1);
    gelen({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: 'AAAAAA==' } }] } } });
    gelen({ serverContent: { turnComplete: true } });
    const once = giden.length;
    // Kısa öksürük / tıklama (5 kare < 14 kare eşiği) Live'a akmaz ve oynatmayı kesmez.
    for (let i = 0; i < 5; i++) mikrofon(.09);
    for (let i = 0; i < 5; i++) mikrofon(0);
    expect(giden).toHaveLength(once);
    expect(SahteAudioContext.ornekler[0]!.kaynak.stop).not.toHaveBeenCalled();
    cumle(mikrofon);
    await vi.advanceTimersByTimeAsync(1000);
    expect(dikte).toHaveBeenCalledTimes(1);
    expect(SahteAudioContext.ornekler[0]!.kaynak.stop).toHaveBeenCalledOnce();
    expect(ws.kapandi).toBe(true);
    expect(izDurduruldu).toHaveLength(1);
    expect($('alice-uyandirma').nitelikler.get('aria-pressed')).toBe('false');
    expect($('alice-ust-durum').textContent).toBe('Nova · Kapalı');
  });

  it('oynatma sırasında dökümde "dur bi dk" gelince oynatmayı anında keser ve dinlemeye geçer', async () => {
    const { $, gelen, mikrofon } = await canliKur({});
    mikrofon(.1);
    gelen({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: 'AAAAAA==' } }] } } });
    expect(SahteAudioContext.ornekler[0]!.kaynak.stop).not.toHaveBeenCalled();
    // Kısa "hı" veya gürültü kesmez.
    gelen({ serverContent: { inputTranscription: { text: 'hı' } } });
    expect(SahteAudioContext.ornekler[0]!.kaynak.stop).not.toHaveBeenCalled();
    // Net kesme ifadesi anında durdurur.
    gelen({ serverContent: { inputTranscription: { text: 'dur bi dk' } } });
    expect(SahteAudioContext.ornekler[0]!.kaynak.stop).toHaveBeenCalledOnce();
    expect($('alice-ust-durum').textContent).toBe('Nova · Dinliyor');
  });

  it('yerel çözüm sürerken söylenen kapatma komutunu sıraya alır', async () => {
    const dikte = vi.fn(async () => ({ metin: 'Nova kapan' }))
      .mockResolvedValueOnce({ metin: 'Nova kapan demedim' });
    const { mikrofon, ws } = await canliKur({ dikte });
    cumle(mikrofon);
    cumle(mikrofon);
    expect(dikte).toHaveBeenCalledTimes(1);
    expect(ws.kapandi).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(dikte).toHaveBeenCalledTimes(2);
    expect(ws.kapandi).toBe(true);
  });

  it('önceki canlı oturumdan geç gelen yerel komut yeniden açılan oturumu kapatmaz', async () => {
    let coz!: (sonuc: { metin: string }) => void;
    const { $, mikrofon } = await canliKur({ dikte: () => new Promise((r) => { coz = r; }) });
    cumle(mikrofon);
    $('alice-kapat').tetikle('click');
    $('alice-ust-konus').tetikle('click');
    coz({ metin: 'Nova kapan' });
    await vi.advanceTimersByTimeAsync(0);
    // Elle açılan görüşme, kapalı Hey Nova tercihini kendiliğinden değiştirmez.
    expect($('alice-uyandirma').nitelikler.get('aria-pressed')).toBe('false');
    expect($('alice-ust-konus').nitelikler.get('aria-pressed')).toBe('true');
  });

  it('canlı ses yazıya çevrilirken sözcük ortasındaki kesilmeleri birleştirir', async () => {
    const { gelen, ws } = await canliKur({});
    for (const text of ['No', 'va ka', 'pan']) gelen({ serverContent: { inputTranscription: { text } } });
    expect(ws.kapandi).toBe(false);
    gelen({ serverContent: { inputTranscription: { finished: true } } });
    expect(ws.kapandi).toBe(true);
  });

  it.each([600, 3000])('ayrı kesin sonuçlar arasında %i ms beklerken kapanma süresini denetler', async (ara) => {
    const { gelen, ws } = await canliKur({});
    const ilet = (text: string) => gelen({ serverContent: { inputTranscription: { text, finished: true } } });
    ilet('Nova');
    vi.advanceTimersByTime(ara);
    ilet('Kapan.');
    expect(ws.kapandi).toBe(ara === 600);
  });

  it('uyarılar ve biten işler sesli konuşmaya eklenmez', async () => {
    const { denetim, giden } = await canliKur({});
    denetim.durumAl({ isler: [] });
    denetim.durumAl({ isler: [{ id: '1', durum: 'tamam', gorev: 'test' }], uyarilar: [{ id: '2', metin: 'limit' }] });
    vi.advanceTimersByTime(4000);
    expect(giden.some(m => m.realtimeInput)).toBe(false);
  });

  it('yankı, model turu bitse bile son ses tamponunu kesmez ve ardından mikrofon açılır', async () => {
    const { giden, gelen, mikrofon } = await canliKur({});
    mikrofon(.1);
    gelen({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: 'AAAAAA==' } }] } } });
    const ses = SahteAudioContext.ornekler[0]!.kaynak;
    const once = giden.length;
    mikrofon(.15);
    gelen({ serverContent: { turnComplete: true } });
    mikrofon(.3);
    expect(ses.stop).not.toHaveBeenCalled();
    ses.onended!();
    mikrofon(.1);
    expect(giden).toHaveLength(once);
    vi.advanceTimersByTime(200);
    mikrofon(.1);
    expect(giden).toHaveLength(once + 1);
  });

  it.each([
    [{ ok: true, onarildi: false, mesaj: 'İnternet çalışıyor. Bağlantıya dokunmadım.' }, []],
    [{ ok: true, onarildi: true, mesaj: 'DNS önbelleğini temizledim. Son ölçümde internet çalışıyor.' }, ['DNS önbelleğini temizledim. Son ölçümde internet çalışıyor.']],
    [{ ok: false, onarildi: false, mesaj: 'Bağlı bir ağ kablosu göremedim.' }, ['Bağlı bir ağ kablosu göremedim.']],
  ])('konuşma ikinci kez koparsa interneti bir kez onarır; sağlamsa susar (%#)', async (sonuc, beklenen) => {
    const cagrilar: unknown[] = [];
    const okunan: string[] = [];
    globalAyarla('SpeechSynthesisUtterance', class { constructor(readonly text: string) {} });
    const { win, ws } = await canliKur({
      istek: (async (yol: string, govde: unknown) => {
        if (yol === '/api/alice/bilgisayar') { cagrilar.push(govde); return sonuc; }
        if (yol === '/api/alice/seslendir') { okunan.push((govde as { metin: string }).metin); return { ses: 'AAAA' }; }
        return { belirtec: 'auth_tokens/test-belirtec', model: 'models/gemini-live-test', bitis: new Date(Date.now() + 30 * 60_000).toISOString() };
      }) as never,
    });
    Object.assign(win, { speechSynthesis: { speak: (s: { text: string }) => okunan.push('YABANCI ' + s.text), cancel() {} } });
    ws.tetikle('close', { code: 1006 });
    expect(cagrilar).toEqual([]);
    // İnternet yok: yeniden bağlanma denemesi de düşer.
    globalAyarla('WebSocket', class { constructor() { throw new Error('ağ yok'); } });
    await vi.advanceTimersByTimeAsync(1010);
    expect(cagrilar).toEqual([{ eylem: 'internet_onar' }]);
    expect(okunan).toEqual(beklenen);
  });

  it('Nova’yı kapat mikrofonu bırakır ve uyandırmayı yeniden başlatmaz', async () => {
    const { $, izDurduruldu } = await canliKur({});
    const sayi = SahteTanima.son!.baslamaSayisi;
    $('alice-kapat').tetikle('click');
    vi.advanceTimersByTime(10000);
    expect(izDurduruldu).toHaveLength(1);
    expect(SahteTanima.son!.baslamaSayisi).toBe(sayi);
    expect($('alice-ust-durum').textContent).toBe('Nova · Kapalı');
  });

  it('açılış özetini sessiz gönderir ve değişiklikleri boşta, en az 20 saniye arayla iletir', async () => {
    const ozet = {
      metin: 'İlk özet',
      oturumlar: [{ isId: 'a', durum: 'çalışıyor' }, { isId: 'b', durum: 'bekliyor' }],
      limitler: [{ ajan: 'Claude', mod: 'NORMAL', bes: 50 }],
    };
    const { giden, gelen, mikrofon, denetim } = await canliKur({ panelDurumu: () => ozet });
    const baglam = () => giden.flatMap((mesaj) => mesaj.clientContent ? [mesaj.clientContent] : []);
    const sessiz = (text: string) => ({ turns: [{ role: 'user', parts: [{ text: text + ' ' + OKUNUS }] }], turnComplete: false });
    expect(baglam()).toEqual([sessiz('Durum özeti: İlk özet')]);

    ozet.oturumlar.reverse();
    ozet.limitler[0]!.bes = 51;
    ozet.metin = 'Aynı oturumlar ve mod';
    vi.advanceTimersByTime(5000);
    ozet.limitler[0]!.mod = 'SIKI';
    vi.advanceTimersByTime(14_999);
    expect(baglam()).toHaveLength(1);
    ozet.limitler[0]!.mod = 'NORMAL';
    vi.advanceTimersByTime(1);
    expect(baglam()).toHaveLength(1);

    ozet.limitler[0]!.mod = 'SIKI';
    ozet.metin = 'Claude limiti sıkı';
    vi.advanceTimersByTime(4_999);
    mikrofon(.1);
    vi.advanceTimersByTime(1);
    expect(baglam()).toHaveLength(1);
    mikrofon(0);
    gelen({ serverContent: { modelTurn: { parts: [{ text: 'Yanıt' }] } } });
    vi.advanceTimersByTime(5000);
    expect(baglam()).toHaveLength(1);
    gelen({ serverContent: { turnComplete: true } });
    vi.advanceTimersByTime(5000);
    expect(baglam()).toEqual([sessiz('Durum özeti: İlk özet'), sessiz('Durum güncellemesi: Claude limiti sıkı')]);

    denetim.kapat();
    const kalanZamanlayicilar = vi.getTimerCount();
    vi.advanceTimersByTime(20_000);
    expect(kalanZamanlayicilar).toBe(1); // Yalnız uyandırma tanımasını yeniden başlatan zamanlayıcı.
    expect(baglam()).toHaveLength(2);
  });

  it('iş başlığındaki gizli değerleri ilk ses paketinden önce gönderilen sessiz özetten temizler', async () => {
    const gizliler = ['sahte-parola', 'sk-\x73ahteAnahtar12345678', 'AIza1234567890abcdef',
      'gh\x70_sahteGitHubAnahtari', '0123456789abcdef0123456789abcdef',
      'VGhpcy1pcy1hLWZha2UtYmFzZTY0LXNlY3JldC10by1tYXNrIQ==', 'ornek@example.test'];
    const { giden, mikrofon } = await canliKur({ panelDurumu: () => ({
      metin: `Takvim işleri anahtar=${gizliler.join(' ')}`, oturumlar: [], limitler: [],
    }) });
    mikrofon(.1);
    const ozet = giden.findIndex((mesaj) => mesaj.clientContent);
    expect(ozet).toBeGreaterThan(-1);
    expect(ozet).toBeLessThan(giden.findIndex((mesaj) => mesaj.realtimeInput));
    const icerik = JSON.stringify(giden[ozet]);
    expect(icerik).toContain('Takvim işleri');
    for (const gizli of gizliler) expect(icerik).not.toContain(gizli);
  });

  it('sessiz güncellemeyi son turnComplete üzerinden en az 1,5 saniye geçene dek bekletir', async () => {
    const ozet = { metin: 'İlk', oturumlar: [], limitler: [{ ajan: 'Claude', mod: 'NORMAL' }] };
    const { giden, gelen, mikrofon } = await canliKur({ panelDurumu: () => ozet });
    const ozetler = () => giden.filter((mesaj) => mesaj.clientContent);
    vi.advanceTimersByTime(19_900);
    mikrofon(.1);
    mikrofon(0);
    ozet.limitler[0]!.mod = 'SIKI';
    ozet.metin = 'Son';
    gelen({ serverContent: { turnComplete: true } });
    vi.advanceTimersByTime(100);
    expect(ozetler()).toHaveLength(1);
    vi.advanceTimersByTime(5000);
    expect(ozetler()).toHaveLength(2);
  });

  it('yerel tur kaydı açılmamışken de model konuşuyorsa sessiz özeti bekletir', async () => {
    const ozet = { metin: 'İlk', oturumlar: [], limitler: [{ ajan: 'Claude', mod: 'NORMAL' }] };
    const { giden, gelen } = await canliKur({ panelDurumu: () => ozet });
    ozet.limitler[0]!.mod = 'SIKI';
    ozet.metin = 'Son';
    gelen({ serverContent: { outputTranscription: { text: 'Yanıt sürüyor' } } });
    vi.advanceTimersByTime(20_000);
    expect(giden.filter((mesaj) => mesaj.clientContent)).toHaveLength(1);
    gelen({ serverContent: { turnComplete: true } });
    vi.advanceTimersByTime(5000);
    expect(giden.filter((mesaj) => mesaj.clientContent)).toHaveLength(2);
  });

  it('canlı tanımada parçalı olumsuz cümleyi kabul etmez ve bitmiş kapanma komutunu işler', async () => {
    const { gelen, mikrofon, giden } = await canliKur({});
    mikrofon(.1);
    gelen({ serverContent: { inputTranscription: { text: 'Nova kapat' } } });
    gelen({ serverContent: { inputTranscription: { text: 'demedim', finished: true }, turnComplete: true } });
    mikrofon(.1);
    expect(giden.filter((mesaj) => (mesaj.realtimeInput as { audio?: unknown } | undefined)?.audio)).toHaveLength(2);
    gelen({ serverContent: { inputTranscription: { text: 'NOVA KAPAN', finished: true } } });
    mikrofon(.1);
    expect(giden.filter((mesaj) => (mesaj.realtimeInput as { audio?: unknown } | undefined)?.audio)).toHaveLength(2);
  });

  it('iletilen işin hedefini sonraki başarılı iletime kadar gösterir ve araca yalnız veriyi döner', async () => {
    const baskanaIlet = vi.fn()
      .mockResolvedValueOnce({ isId: 'a', mesaj: 'Asistana iletildi.', baslik: 'Panel', devam: true, sohbetiAc: () => {} })
      .mockResolvedValueOnce({ isId: 'b', mesaj: 'Asistana iletildi.', baslik: 'Randevu', devam: false })
      .mockResolvedValueOnce({ isId: 'c', mesaj: 'Asistana iletildi.', baslik: '', devam: false });
    const { $, giden, gelen, mikrofon, denetim } = await canliKur({ baskanaIlet });
    const hedef = $('alice-hedef');
    const ilet = async (id: string) => {
      mikrofon(.1);
      gelen({ toolCall: { functionCalls: [{ id, name: 'baskana_ilet', args: { talimat: 'Deneme', ham: 'Deneme' } }] } });
      await vi.advanceTimersByTimeAsync(0);
      mikrofon(0);
      gelen({ serverContent: { turnComplete: true } });
    };

    await ilet('ilk');
    expect(hedef).toMatchObject({ textContent: '→ Panel · süren işe eklendi', title: 'Panel', hidden: false });
    expect($('merkez-alt').textContent).toBe('asistana iletti');
    expect(giden.filter((mesaj) => mesaj.toolResponse)).toEqual([{ toolResponse: { functionResponses: [{
      id: 'ilk', name: 'baskana_ilet', response: {
        isId: 'a', mesaj: 'Asistana iletildi.', baslik: 'Panel', devam: true, okunus: OKUNUS,
        ozet: "Claude'a verdim · Panel · Ajanlar sekmesinde",
      },
    }] } }]);
    vi.advanceTimersByTime(5000);
    expect(hedef.hidden).toBe(false);
    await ilet('ikinci');
    expect(hedef).toMatchObject({ textContent: '→ Randevu · yeni iş', title: 'Randevu', hidden: false });
    await ilet('ucuncu');
    expect(hedef.hidden).toBe(true);
    denetim.kapat();
  });
});

it('no-speech tanımayı 300 ms sonra başlatır ve hata sayacını artırmaz', () => {
  vi.useFakeTimers();
  sahteTarayiciKur();
  const tanima = SahteTanima.son!;

  tanima.onerror?.({ error: 'network' });
  tanima.onend?.();
  vi.advanceTimersByTime(1000);
  expect(tanima.baslamaSayisi).toBe(2);

  tanima.onerror?.({ error: 'no-speech' });
  tanima.onend?.();
  vi.advanceTimersByTime(299);
  expect(tanima.baslamaSayisi).toBe(2);
  vi.advanceTimersByTime(1);
  expect(tanima.baslamaSayisi).toBe(3);

  tanima.onerror?.({ error: 'network' });
  tanima.onend?.();
  vi.advanceTimersByTime(1999);
  expect(tanima.baslamaSayisi).toBe(3);
  vi.advanceTimersByTime(1);
  expect(tanima.baslamaSayisi).toBe(4);
});

describe('uyandirmaSozuMu', () => {
  const kabulListesi = [
    'hey nova',
    'HeyNova',
    'hey nava',
    'hey noha',
    'hey novah',
    'hey nowa',
    'hey nova!',
    'Hey Nova çalış',
    'hey Nova',
    'HEY NOVA',
  ];

  const retListesi = [
    'tamam hey nova şunu yap',
    'az önce hey nova dedi',
    'nova',
    'inovasyon',
    'renova',
    'novak',
    'hey assistant',
    '',
    '   ',
  ];

  it.each(kabulListesi)('kabul eder: %j', (soz) => {
    expect(uyandirmaSozuMu(soz)).toBe(true);
  });

  it.each(retListesi)('reddeder: %j', (soz) => {
    expect(uyandirmaSozuMu(soz)).toBe(false);
  });
});

describe('Nova paylaşılan ses bağlamı ve sağlam uyandırma döngüsü', () => {
  it('yerel dikte sessizlik, benzer isim ve komut hakkında konuşmayı uyandırma veya kapanma saymaz', async () => {
    vi.useFakeTimers();
    const metinler = ['', 'Hey Ali.', 'Hey Novak.', 'Nova kapan demedim.', 'Nova kapanma.', 'Pencereyi kapat.'];
    const dikte = vi.fn(async () => ({ metin: metinler.shift() ?? '' }));
    const { $, istekSayisi, izDurduruldu } = sahteTarayiciKur({ tanimasiz: true, dikte });
    await vi.advanceTimersByTimeAsync(0);
    const dugum = SahteWorkletNode.ornekler[0]!;
    const adet = metinler.length;
    for (let j = 0; j < adet; j++) {
      for (let i = 0; i < 60; i++) dugum.port.onmessage?.({ data: { veri: new ArrayBuffer(640), rms: i < 40 ? .08 : 0 } });
      await vi.advanceTimersByTimeAsync(1200);
    }
    expect(dikte).toHaveBeenCalledTimes(adet);
    expect(istekSayisi.adet).toBe(0);
    expect(izDurduruldu).toHaveLength(0);
    expect($('alice-uyandirma').nitelikler.get('aria-pressed')).toBe('true');
  });

  it('tarayıcı uykuda Nova ve kapan sözcüklerini ayrı sonuçlar olarak verdiğinde dinlemeyi durdurur', () => {
    vi.useFakeTimers();
    const { $ } = sahteTarayiciKur();
    const tanima = SahteTanima.son!;
    const sonuc = (transcript: string) => Object.assign([{ transcript }], { isFinal: true });
    tanima.onresult?.({ resultIndex: 0, results: [sonuc('Nova'), sonuc('kapan')] });
    expect(tanima.iptalSayisi).toBe(1);
    expect($('alice-ust-durum').textContent).toBe('Nova · Kapalı');
  });
  it('uykuda “Hey Nova kapan” yerel uyandırmadan önce işlenir ve mikrofon bırakılır', async () => {
    vi.useFakeTimers();
    const { $, istekSayisi, izDurduruldu } = sahteTarayiciKur({ tanimasiz: true, dikte: async () => ({ metin: 'Hey Nova kapan' }) });
    await vi.advanceTimersByTimeAsync(0);
    const dugum = SahteWorkletNode.ornekler[0]!;
    for (let i = 0; i < 60; i++) dugum.port.onmessage?.({ data: { veri: new ArrayBuffer(640), rms: i < 40 ? .08 : 0 } });
    await vi.advanceTimersByTimeAsync(1000);
    expect($('alice-ust-durum').textContent).toBe('Nova · Kapalı');
    expect(istekSayisi.adet).toBe(0);
    expect(izDurduruldu).toHaveLength(1);
    expect(dugum.portKapandi).toBe(1);
  });
  it('metin diktesi mikrofonu alırken geç gelen uyandırmayı yoksayar ve bitince devam eder', async () => {
    vi.useFakeTimers();
    const { denetim, istekSayisi } = sahteTarayiciKur();
    const tanima = SahteTanima.son!;
    denetim.dikteDurumu(true);
    tanima.onend?.();
    tanima.onresult?.({ resultIndex: 0, results: [[{ transcript: 'hey nova' }]] });
    await vi.advanceTimersByTimeAsync(1000);
    expect(istekSayisi.adet).toBe(0);
    expect(tanima.baslamaSayisi).toBe(1);
    denetim.dikteDurumu(false);
    expect(tanima.baslamaSayisi).toBe(2);
  });
  it('iki sonuca bölünen Hey ve Nova için ikinci tanıma adayını da dinler', async () => {
    vi.useFakeTimers();
    const { denetim, istekSayisi } = sahteTarayiciKur();
    const tanima = SahteTanima.son!;
    tanima.onresult?.({ resultIndex: 0, results: [[{ transcript: 'hey' }]] });
    tanima.onresult?.({ resultIndex: 0, results: [[{ transcript: 'Nora' }, { transcript: 'Nova' }]] });
    await vi.advanceTimersByTimeAsync(0);
    expect(istekSayisi.adet).toBe(1);
    denetim.kapat();
  });

  it.each(['service-not-allowed', 'network'])('Web Speech %s hatasında yerel dikteye geçer, sessizliği göndermez, uyanırken mikrofonu bırakır', async (error) => {
    vi.useFakeTimers();
    const dikte = vi.fn(async (_ses: Blob) => ({ metin: 'Hey Nova!' }));
    const { denetim, istekSayisi, izDurduruldu } = sahteTarayiciKur({ dikte });
    const tanima = SahteTanima.son!;
    for (let i = 0; i < (error === 'network' ? 2 : 1); i++) {
      tanima.onerror?.({ error });
      tanima.onend?.();
      await vi.advanceTimersByTimeAsync(1000);
    }
    const dugum = SahteWorkletNode.ornekler[0]!;
    const kare = (rms: number) => dugum.port.onmessage?.({ data: { veri: new ArrayBuffer(640), rms } });
    for (let i = 0; i < 250; i++) kare(0);
    expect(dikte).not.toHaveBeenCalled();
    for (let i = 0; i < 40; i++) kare(.09);
    for (let i = 0; i < 20; i++) kare(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(dikte).toHaveBeenCalledTimes(1);
    const ses = dikte.mock.calls[0]![0];
    expect(ses.type).toBe('audio/wav');
    expect(ses.size).toBe(44 + 640 * (12 + 40 + 20));
    expect(istekSayisi.adet).toBe(1);
    expect(izDurduruldu).toHaveLength(1);
    expect(dugum.portKapandi).toBe(1);
    denetim.kapat();
  });

  it('yerel dikte beklenirken uyandırma kapatılırsa geç gelen sonuç yeni oturum açmaz', async () => {
    vi.useFakeTimers();
    const { $, istekSayisi, izDurduruldu } = sahteTarayiciKur({ dikte: async () => ({ metin: 'hey nova' }) });
    SahteTanima.son!.onerror?.({ error: 'service-not-allowed' });
    await vi.advanceTimersByTimeAsync(0);
    const dugum = SahteWorkletNode.ornekler[0]!;
    for (let i = 0; i < 150; i++) dugum.port.onmessage?.({ data: { veri: new ArrayBuffer(640), rms: .09 } });
    $('alice-uyandirma').tetikle('click');
    await vi.advanceTimersByTimeAsync(0);
    expect(izDurduruldu).toHaveLength(1);
    expect(istekSayisi.adet).toBe(0);
  });
  it('paylaşılan AudioContext açılışta oluşur, oturum kapanınca kapanmaz, düğümler ayrılır ve addModule tek kez çalışır', async () => {
    vi.useFakeTimers();
    const { doc, denetim, izDurduruldu } = sahteTarayiciKur();
    const tanima = SahteTanima.son!;

    // Açılışta tek ortak AudioContext oluşur ve document capture dinleyicileri eklenir.
    expect(SahteAudioContext.ornekler).toHaveLength(1);
    const ses = SahteAudioContext.ornekler[0]!;
    expect(doc.dinleyiciler.get('pointerdown')?.some((d) => d.capture)).toBe(true);
    expect(doc.dinleyiciler.get('keydown')?.some((d) => d.capture)).toBe(true);

    // Suspended ise pointerdown/keydown capture ile resume çağrılır.
    ses.state = 'suspended';
    const oncekiResume = ses.resumeSayisi;
    doc.tetikle('pointerdown');
    expect(ses.resumeSayisi).toBe(oncekiResume + 1);
    ses.state = 'suspended';
    doc.tetikle('keydown');
    expect(ses.resumeSayisi).toBe(oncekiResume + 2);

    // İlk uyandırma oturumu: addModule 1 kez, ortak bağlam kullanılır.
    tanima.onresult?.({ resultIndex: 0, results: [[{ transcript: 'Hey Nova çalış' }]] });
    await vi.advanceTimersByTimeAsync(0);
    expect(SahteAudioContext.ornekler).toHaveLength(1);
    expect(ses.addModuleSayisi).toBe(1);

    // Oturum kapanınca bağlam kapatılmaz, düğümler ayrılır ve tanıma 400 ms sonra yeniden başlar.
    tanima.onend?.();
    const oncekiBaslama = tanima.baslamaSayisi;
    denetim.kapat();
    expect(ses.closeSayisi).toBe(0);
    // Nova çıkış + mikrofon akışı için iki AnalyserNode ayrılır.
    expect(ses.analizAyrildi).toBe(2);
    expect(ses.kaynakAyrildi).toBe(1);
    expect(SahteWorkletNode.ornekler[0]?.ayrildi).toBe(1);
    expect(SahteWorkletNode.ornekler[0]?.portKapandi).toBe(1);
    expect(izDurduruldu).toHaveLength(1);

    vi.advanceTimersByTime(399);
    expect(tanima.baslamaSayisi).toBe(oncekiBaslama);
    vi.advanceTimersByTime(1);
    expect(tanima.baslamaSayisi).toBe(oncekiBaslama + 1);

    // İkinci oturum (2 sn çift tetik koruması sonrası): aynı bağlam, addModule tekrar çağrılmaz.
    vi.advanceTimersByTime(2500);
    tanima.onresult?.({ resultIndex: 0, results: [[{ transcript: 'hey Nova' }]] });
    await vi.advanceTimersByTimeAsync(0);
    expect(SahteAudioContext.ornekler).toHaveLength(1);
    expect(ses.addModuleSayisi).toBe(1);

    denetim.kapat();
  });

  it('Web Speech yoksa yerel dinleme açılır ve sayfa kapanınca mikrofon bırakılır', async () => {
    vi.useFakeTimers();
    const { win, $, izDurduruldu } = sahteTarayiciKur({ tanimasiz: true, dikte: async () => ({ metin: '' }) });
    await vi.advanceTimersByTimeAsync(0);
    expect($('alice-uyandirma').textContent).toBe('Uyandırma: yerel');
    expect(SahteWorkletNode.ornekler).toHaveLength(1);
    win.tetikle('pagehide');
    expect(izDurduruldu).toHaveLength(1);
  });

  it('izin reddini yerel dinlemeyle aşmaya çalışmaz, elle yeniden denenebilir', async () => {
    vi.useFakeTimers();
    const { $ } = sahteTarayiciKur({ dikte: async () => ({ metin: '' }) });
    const tanima = SahteTanima.son!;
    tanima.onerror?.({ error: 'not-allowed' });
    tanima.onend?.();
    await vi.advanceTimersByTimeAsync(5000);
    expect(SahteWorkletNode.ornekler).toHaveLength(0);
    expect($('alice-uyandirma').textContent).toContain('tekrar dene');
    $('alice-uyandirma').tetikle('click');
    expect(tanima.baslamaSayisi).toBe(2);
  });

  it('audio-capture kalıcı engel değildir (5 sn sonra dener), not-allowed elle düzeltilmelidir', () => {
    vi.useFakeTimers();
    sahteTarayiciKur();
    const tanima = SahteTanima.son!;
    expect(tanima.baslamaSayisi).toBe(1);

    tanima.onerror?.({ error: 'audio-capture' });
    tanima.onend?.();
    vi.advanceTimersByTime(4999);
    expect(tanima.baslamaSayisi).toBe(1);
    vi.advanceTimersByTime(1);
    expect(tanima.baslamaSayisi).toBe(2);

    // not-allowed kalıcı engel olur
    tanima.onerror?.({ error: 'not-allowed' });
    tanima.onend?.();
    vi.advanceTimersByTime(60_000);
    expect(tanima.baslamaSayisi).toBe(2);
  });

  it('normal onend 300 ms, art arda hatalar 1s-2s-4s-8s-16s-30s üstel bekler ve onresult/60sn onstart sayacı sıfırlar', () => {
    vi.useFakeTimers();
    sahteTarayiciKur();
    const tanima = SahteTanima.son!;

    // Normal onend → 300 ms
    tanima.onend?.();
    vi.advanceTimersByTime(299);
    expect(tanima.baslamaSayisi).toBe(1);
    vi.advanceTimersByTime(1);
    expect(tanima.baslamaSayisi).toBe(2);

    // Üstel bekleme: 1s, 2s, 4s, 8s, 16s, 30s, 30s
    const beklemeler = [1000, 2000, 4000, 8000, 16000, 30000, 30000];
    let beklenenBaslama = 2;
    for (const ms of beklemeler) {
      tanima.onerror?.({ error: 'network' });
      tanima.onend?.();
      vi.advanceTimersByTime(ms - 1);
      expect(tanima.baslamaSayisi).toBe(beklenenBaslama);
      vi.advanceTimersByTime(1);
      beklenenBaslama++;
      expect(tanima.baslamaSayisi).toBe(beklenenBaslama);
    }

    // onstart sonrası 60 sn hatasız geçince sayaç sıfırlanır → sonraki hata yeniden 1s bekler.
    tanima.onstart?.();
    vi.advanceTimersByTime(60_000);
    tanima.onerror?.({ error: 'network' });
    tanima.onend?.();
    vi.advanceTimersByTime(999);
    expect(tanima.baslamaSayisi).toBe(beklenenBaslama);
    vi.advanceTimersByTime(1);
    beklenenBaslama++;
    expect(tanima.baslamaSayisi).toBe(beklenenBaslama);

    // Başarılı onresult da sayacı sıfırlar.
    tanima.onerror?.({ error: 'network' });
    tanima.onend?.();
    vi.advanceTimersByTime(2000);
    beklenenBaslama++;
    expect(tanima.baslamaSayisi).toBe(beklenenBaslama);

    tanima.onresult?.({ resultIndex: 0, results: [[{ transcript: 'merhaba' }]] });
    tanima.onerror?.({ error: 'network' });
    tanima.onend?.();
    vi.advanceTimersByTime(999);
    expect(tanima.baslamaSayisi).toBe(beklenenBaslama);
    vi.advanceTimersByTime(1);
    expect(tanima.baslamaSayisi).toBe(beklenenBaslama + 1);
  });

  it('visibilitychange görünür olunca durmuş tanımayı hemen başlatır ve 2 sn çift tetik koruması uygular', async () => {
    vi.useFakeTimers();
    const { doc, denetim, istekSayisi } = sahteTarayiciKur();
    const tanima = SahteTanima.son!;

    // Tanıma hata beklemesindeyken sayfa görünür olursa hemen başlar.
    tanima.onerror?.({ error: 'network' });
    tanima.onend?.();
    expect(tanima.baslamaSayisi).toBe(1);
    doc.visibilityState = 'visible';
    doc.tetikle('visibilitychange');
    expect(tanima.baslamaSayisi).toBe(2);

    // İlk uyandırma tetikler.
    tanima.onresult?.({ resultIndex: 0, results: [[{ transcript: 'HEY NOVA' }]] });
    await vi.advanceTimersByTimeAsync(0);
    expect(istekSayisi.adet).toBe(1);

    // Oturum 500 ms içinde kapansa bile 2 sn dolmadan ikinci tetik yok sayılır.
    denetim.kapat();
    tanima.onend?.();
    vi.advanceTimersByTime(500);
    tanima.onresult?.({ resultIndex: 0, results: [[{ transcript: 'hey nova' }]] });
    await vi.advanceTimersByTimeAsync(0);
    expect(istekSayisi.adet).toBe(1);

    // 2 sn geçince tekrar tetiklenir.
    vi.advanceTimersByTime(1600);
    tanima.onresult?.({ resultIndex: 0, results: [[{ transcript: 'hey nova' }]] });
    await vi.advanceTimersByTimeAsync(0);
    expect(istekSayisi.adet).toBe(2);

    denetim.kapat();
  });
});

describe('Nova gruplu araçlar', () => {
  it('her yavaş araç ve seçeneği için kısa bir ilerleme cümlesi vardır, anlık araçlar sessizdir', async () => {
    // @ts-expect-error -- public/ tarayıcı JS'idir, tip bildirimi yok.
    const { aracIlerlemesi } = await import('../public/alice.js');
    const { ALICE_ARACLARI } = await import('../src/server/alice.js');
    const anlik = ['hatirlatma', 'hafiza', 'kart_hazirla', 'gorsel_kart', 'panel_gorunumu'];
    for (const arac of ALICE_ARACLARI) {
      const ad = arac.name!;
      const ozellik = (arac.parameters?.properties ?? {}) as Record<string, { enum?: string[] }>;
      const alan = ['konu', 'eylem'].find((a) => ozellik[a]?.enum);
      const secenekler = alan ? ozellik[alan]!.enum! : [undefined];
      for (const secenek of secenekler) {
        const metin = aracIlerlemesi(ad, alan ? { [alan]: secenek } : {});
        if (anlik.includes(ad)) expect(metin, ad).toBe('');
        else expect(metin, ad + ' ' + secenek).toMatch(/^[A-ZÇĞİÖŞÜ][^.]{5,60}$/);
        if (!anlik.includes(ad)) expect(metin, ad + ' ' + secenek).not.toBe('Bakıyorum');
      }
    }
    expect(aracIlerlemesi('bilgi_oku', { konu: 'limitler' })).toBe('Ajanların limitlerini kontrol ediyorum');
    expect(aracIlerlemesi('bilinmeyen_arac', {})).toBe('Bakıyorum');
  });

  it('her grup eylemi eski işleyiciye çevrilir, seçim alanı düşer', async () => {
    // @ts-expect-error -- public/ tarayıcı JS'idir, tip bildirimi yok.
    const { araciAc } = await import('../public/alice.js');
    expect(araciAc('bilgi_oku', { konu: 'limitler', yenile: true })).toEqual({ ad: 'limitleri_oku', args: { yenile: true } });
    expect(araciAc('dosya', { eylem: 'listele', yol: 'C:\\Work\\v', ara: 'nova' })).toEqual({ ad: 'klasoru_listele', args: { yol: 'C:\\Work\\v', ara: 'nova' } });
    expect(araciAc('kart_hazirla', { tur: 'whatsapp', kisi: 'Kerem', mesaj: 'Selam' })).toEqual({ ad: 'whatsapp_hazirla', args: { kisi: 'Kerem', mesaj: 'Selam' } });
    expect(araciAc('is_yonet', { isId: 'i1', eylem: 'cevapla', cevap: 'evet' })).toEqual({ ad: 'soruyu_cevapla', args: { isId: 'i1', cevap: 'evet' } });
    expect(araciAc('is_yonet', { isId: 'i1', eylem: 'durdur' })).toEqual({ ad: 'is_yonet', args: { isId: 'i1', eylem: 'durdur' } });
    expect(araciAc('baskana_ilet', { talimat: 'x' })).toEqual({ ad: 'baskana_ilet', args: { talimat: 'x' } });
    expect(araciAc('kasa', { eylem: 'toString' }).hata).toContain('ara, yaz');
    expect(araciAc('hafiza', {}).hata).toContain('ekle, sil');
  });

  it('modele verilen her grup seçeneği panelde bir işleyiciye karşılık gelir', async () => {
    const { readFileSync } = await import('node:fs');
    const { ALICE_ARACLARI } = await import('../src/server/alice.js');
    // @ts-expect-error -- public/ tarayıcı JS'idir, tip bildirimi yok.
    const { araciAc } = await import('../public/alice.js');
    const kod = readFileSync(new URL('../public/alice.js', import.meta.url), 'utf8');
    const govde = kod.slice(kod.indexOf('async function araciCalistir('), kod.indexOf('async function araclariYanitla('));
    const isleyiciler = new Set([...govde.matchAll(/case '([a-z_]+)'/gu)].map(([, ad]) => ad));
    for (const arac of ALICE_ARACLARI) {
      const ozellikler = arac.parameters?.properties ?? {};
      const alan = ['konu', 'eylem', 'tur'].find((a) => ozellikler[a]?.enum);
      const secenekler = alan && arac.name !== 'panel_gorunumu' ? ozellikler[alan]?.enum ?? [] : [undefined];
      for (const secim of secenekler) {
        if (arac.name === 'yap' || arac.name === 'dur') continue; // araclariYanitla beyne çevirir
        const { ad, hata } = araciAc(arac.name, alan && secim ? { [alan]: secim } : {});
        expect(hata, `${arac.name}/${secim}`).toBeUndefined();
        expect(isleyiciler.has(ad), `${arac.name}/${secim} → ${ad}`).toBe(true);
      }
    }
  });
});

describe('OpenUltron pilot güvenliği ve Gemini çıkış maskelemesi', () => {
  it('çift Esc ile pilot durur, çerçeveyi kaldırır ve tek Esc iptal etmez', async () => {
    // @ts-expect-error -- public/ tarayıcı JS'idir.
    const { pilotKoruyucuOlustur } = await import('../public/alice.js');
    const doc = Object.assign(new SahteHedef(), {
      documentElement: { dataset: {} as Record<string, string> },
      body: { cocuklar: [] as unknown[], append(el: unknown) { this.cocuklar.push(el); } },
      createElement: () => Object.assign(new SahteEleman(), {
        className: '',
        remove() { doc.body.cocuklar = doc.body.cocuklar.filter((x) => x !== this); },
      }),
    });
    const win = new SahteHedef();
    let zaman = 1000;
    const durdurmalar: string[] = [];
    const pilot = pilotKoruyucuOlustur({
      doc,
      win,
      asistanAdi: () => 'Nova',
      simdi: () => zaman,
      onDurdur: (neden: string) => durdurmalar.push(neden),
    });

    pilot.baslat('Uygulamada tıklıyorum');
    expect(pilot.etkinMi()).toBe(true);
    expect(doc.documentElement.dataset.pilot).toBe('aktif');
    expect(doc.body.cocuklar).toHaveLength(1);

    // Tek Esc iptal etmez
    doc.tetikle('keydown', { key: 'Escape' });
    expect(pilot.iptalEdildi()).toBe(false);
    expect(durdurmalar).toEqual([]);

    // İkinci Esc (1.2 sn içinde) iptal eder ve çerçeveyi kaldırır
    zaman += 400;
    doc.tetikle('keydown', { key: 'Escape' });
    expect(pilot.iptalEdildi()).toBe(true);
    expect(pilot.etkinMi()).toBe(false);
    expect(doc.documentElement.dataset.pilot).toBeUndefined();
    expect(doc.body.cocuklar).toHaveLength(0);
    expect(durdurmalar).toEqual(['esc']);
  });

  it('fare hareketi pilotu iptal eder ve kalan UI otomasyonu adımlarını atlayıp Durdurdum der', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const cagrilar: Array<{ yol: string; govde: unknown }> = [];
    let ilkCoz!: (v: unknown) => void;
    const doc = Object.assign(new SahteHedef(), {
      visibilityState: 'visible',
      documentElement: { dataset: {} as Record<string, string>, classList: { contains: (c: string) => c === 'kobalt' } },
      body: { cocuklar: [] as unknown[], append(el: unknown) { this.cocuklar.push(el); } },
      createElement: () => Object.assign(new SahteEleman(), {
        className: '',
        remove() { doc.body.cocuklar = doc.body.cocuklar.filter((x) => x !== this); },
      }),
    });
    const win = Object.assign(new SahteHedef(), {
      AudioContext: SahteAudioContext,
      webkitSpeechRecognition: undefined,
      AudioWorkletNode: SahteWorkletNode,
    });
    const elemanlar = new Map<string, SahteEleman>();
    const $ = (id: string) => {
      let el = elemanlar.get(id);
      if (!el) { el = new SahteEleman(); el.id = id; elemanlar.set(id, el); }
      return el;
    };
    const giden: Record<string, unknown>[] = [];
    let ws!: SahteWebSocket;
    globalAyarla('window', win);
    globalAyarla('document', doc);
    globalAyarla('localStorage', { getItem: () => null, setItem: () => {} });
    globalAyarla('sessionStorage', { getItem: () => null, setItem: () => {} });
    globalAyarla('AudioWorkletNode', SahteWorkletNode);
    globalAyarla('WebSocket', class extends SahteWebSocket {
      constructor() { super(); ws = this; }
      override send(mesaj?: string) { if (mesaj) giden.push(JSON.parse(mesaj)); }
    });
    globalAyarla('CustomEvent', class {
      readonly type: string;
      readonly detail: unknown;
      constructor(type: string, init?: { detail?: unknown }) { this.type = type; this.detail = init?.detail; }
    });
    globalAyarla('navigator', {
      mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ enabled: true, stop() {} }], getAudioTracks: () => [{ enabled: true, stop() {} }] }) },
    });

    const kartlar: unknown[] = [];
    const denetim = aliceKur({
      $,
      yanitToplamaMs: 0,
      demo: false,
      istek: async (yol: string, govde: unknown) => {
        if (yol === '/api/alice/oturum') {
          return { belirtec: 'auth_tokens/test-pilot', model: 'models/gemini-live-test', bitis: new Date(Date.now() + 60_000).toISOString() };
        }
        if (yol === '/api/limitler/yenile' || yol === '/api/dikte/isit' || yol === '/api/alice/arac-gunlugu') {
          return { ok: true };
        }
        cagrilar.push({ yol, govde });
        if (cagrilar.length === 1) return await new Promise((coz) => { ilkCoz = coz; });
        return { ok: true };
      },
      kartGoster: (k: unknown) => { kartlar.push(k); return true; },
      baskanaIlet: async () => ({}),
      panelDurumu: () => ({}),
      soruBul: () => undefined,
      mikrofonuBirak: () => {},
      hedefAl: () => ({ isId: undefined, sessionId: undefined, proje: undefined, serit: false }),
      bekleyenPlanId: () => undefined,
    });

    $('alice-konus').tetikle('click', { detail: 0 });
    await vi.advanceTimersByTimeAsync(0);
    ws.tetikle('open');
    ws.tetikle('message', { data: JSON.stringify({ setupComplete: {} }) });

    // 3 adımlı UIA çağrısı: ilk adım sürerken kullanıcı fareyi oynatıyor
    ws.tetikle('message', {
      data: JSON.stringify({
        toolCall: {
          functionCalls: [
            { id: 'u1', name: 'bilgisayar', args: { eylem: 'tikla', pencere: 'Not Defteri', hedef: 'Metin' } },
            { id: 'u2', name: 'bilgisayar', args: { eylem: 'yaz', pencere: 'Not Defteri', metin: 'Merhaba' } },
            { id: 'u3', name: 'bilgisayar', args: { eylem: 'tus', kisayol: 'ctrl+s' } },
          ],
        },
      }),
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(doc.documentElement.dataset.pilot).toBe('aktif');
    expect(doc.body.cocuklar).toHaveLength(1);

    // Kullanıcı fareyi oynatır
    win.tetikle('mousemove', { clientX: 100, clientY: 100 });
    win.tetikle('mousemove', { clientX: 150, clientY: 120 });
    ilkCoz({ ok: true });
    await vi.advanceTimersByTimeAsync(0);

    // Yalnız 1. adım sunucuya gitti; 2. ve 3. adımlar iptal edildi
    expect(cagrilar).toHaveLength(1);
    expect($('merkez-alt').textContent).toBe('Durdurdum');
    expect(kartlar.some((k) => String((k as { metin?: string })?.metin).includes('Durdurdum'))).toBe(true);
    const sonYanit = giden.find((m) => m.toolResponse) as { toolResponse?: { functionResponses?: Array<{ id: string; response: unknown }> } };
    expect(sonYanit?.toolResponse?.functionResponses?.[1]?.response).toMatchObject({ ok: false, iptal: true, mesaj: 'Durdurdum.' });
    expect(sonYanit?.toolResponse?.functionResponses?.[2]?.response).toMatchObject({ ok: false, iptal: true, mesaj: 'Durdurdum.' });

    // Gemini'ye giden metinde şifre, OTP, 16 haneli kart ve IBAN **** olarak maskelenir
    (denetim as unknown as { yaziGonder?: (m: string) => boolean }).yaziGonder?.(
      'şifrem Gizli123 OTP 654321 kart 1234 5678 9012 3456 IBAN TR33 0006 1005 1978 6457 8413 26',
    );
    const yaziGiden = JSON.stringify(giden.at(-1));
    expect(yaziGiden).toContain('şifrem ****');
    expect(yaziGiden).toContain('OTP ****');
    expect(yaziGiden).toContain('kart ****');
    expect(yaziGiden).toContain('IBAN ****');
    expect(yaziGiden).not.toContain('Gizli123');
    expect(yaziGiden).not.toContain('654321');
    expect(yaziGiden).not.toContain('1234 5678');
    expect(yaziGiden).not.toContain('TR33');

    denetim.kapat();
  });
});

describe('Nova yerel uyandırma, oturum içi kapatma ve doğal araya girme (§4, §5)', () => {
  it('kobalt görünümde yerel dikte komut=nova ile çağrılır; eski localStorage kapalılığı yeni açılışta uyandırmayı kapatmaz', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    SahteAudioContext.ornekler = [];
    SahteWorkletNode.ornekler = [];
    const dikteYollari: string[] = [];
    const sessionDepo = new Map<string, string>();
    const localDepo = new Map<string, string>([['orkestra-alice-uyandirma', 'kapali']]);
    const doc = Object.assign(new SahteHedef(), {
      visibilityState: 'visible',
      documentElement: { classList: { contains: (c: string) => c === 'kobalt' } },
      createElement: () => new SahteEleman(),
    });
    const win = Object.assign(new SahteHedef(), {
      AudioContext: SahteAudioContext,
      webkitSpeechRecognition: undefined,
      AudioWorkletNode: SahteWorkletNode,
    });
    const elemanlar = new Map<string, SahteEleman>();
    const $ = (id: string) => {
      let el = elemanlar.get(id);
      if (!el) { el = new SahteEleman(); el.id = id; elemanlar.set(id, el); }
      return el;
    };
    globalAyarla('window', win);
    globalAyarla('document', doc);
    globalAyarla('localStorage', { getItem: (k: string) => localDepo.get(k) ?? null, setItem: (k: string, v: string) => { localDepo.set(k, v); } });
    globalAyarla('sessionStorage', { getItem: (k: string) => sessionDepo.get(k) ?? null, setItem: (k: string, v: string) => { sessionDepo.set(k, v); } });
    globalAyarla('AudioWorkletNode', SahteWorkletNode);
    globalAyarla('WebSocket', SahteWebSocket);
    globalAyarla('CustomEvent', class { constructor(public type: string, init?: { detail?: unknown }) { this.detail = init?.detail; } detail: unknown; });
    globalAyarla('navigator', {
      mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ enabled: true, stop() {} }], getAudioTracks: () => [{ enabled: true, stop() {} }] }) },
    });

    let oturumAcildi = 0;
    const denetim = aliceKur({
      $,
      yanitToplamaMs: 0,
      demo: false,
      istek: async (yol: string) => {
        if (yol === '/api/dikte/isit') return { ok: true };
        if (yol.startsWith('/api/dikte')) {
          dikteYollari.push(yol);
          return { metin: 'Hey Noah!' };
        }
        oturumAcildi++;
        return { belirtec: 'auth_tokens/test-nova', model: 'models/gemini-live-test', bitis: new Date(Date.now() + 60_000).toISOString() };
      },
      baskanaIlet: async () => ({}),
      panelDurumu: () => ({}),
      soruBul: () => undefined,
      mikrofonuBirak: () => {},
      hedefAl: () => ({ isId: undefined, sessionId: undefined, proje: undefined, serit: false }),
      bekleyenPlanId: () => undefined,
    });
    await vi.advanceTimersByTimeAsync(0);
    // localStorage 'kapali' olsa bile yeni açılışta uyandırma AÇIK başlar.
    expect($('alice-uyandirma').nitelikler.get('aria-pressed')).toBe('true');
    const dugum = SahteWorkletNode.ornekler[0]!;
    for (let i = 0; i < 40; i++) dugum.port.onmessage?.({ data: { veri: new ArrayBuffer(640), rms: 0.09 } });
    for (let i = 0; i < 20; i++) dugum.port.onmessage?.({ data: { veri: new ArrayBuffer(640), rms: 0 } });
    await vi.advanceTimersByTimeAsync(0);
    expect(dikteYollari).toEqual(['/api/dikte?komut=nova']);
    expect(oturumAcildi).toBe(1);

    // Kapatma yalnız sessionStorage'a yazılır ve durum metni "Uyandırma kapalı · Açmak için küreye dokun" olur.
    $('alice-kapat').tetikle('click');
    expect(sessionDepo.get('orkestra-alice-uyandirma')).toBe('kapali');
    expect($('merkez-alt').textContent).toBe('Uyandırma kapalı · Açmak için küreye dokun');
    denetim.kapat();
  });

  it('oynatma sırasında 120 ms konuşma sesi kısar, 600 ms keser ve kesmeden sonraki ilk kare takılmadan akar', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const rampalar: Array<{ hedef: number; zaman: number }> = [];
    class IzlenenAudioContext extends SahteAudioContext {
      override createGain() {
        return {
          gain: {
            value: 1,
            cancelScheduledValues: () => {},
            setValueAtTime: () => {},
            linearRampToValueAtTime: (hedef: number, zaman: number) => { rampalar.push({ hedef, zaman }); },
            exponentialRampToValueAtTime: () => {},
          },
          connect: (hedef: unknown) => hedef,
          disconnect: () => {},
        };
      }
    }
    const doc = Object.assign(new SahteHedef(), {
      visibilityState: 'visible',
      createElement: () => new SahteEleman(),
    });
    const win = Object.assign(new SahteHedef(), {
      AudioContext: IzlenenAudioContext,
      webkitSpeechRecognition: SahteTanima,
      AudioWorkletNode: SahteWorkletNode,
    });
    const elemanlar = new Map<string, SahteEleman>();
    const $ = (id: string) => {
      let el = elemanlar.get(id);
      if (!el) { el = new SahteEleman(); el.id = id; elemanlar.set(id, el); }
      return el;
    };
    const giden: Record<string, unknown>[] = [];
    let ws!: SahteWebSocket;
    globalAyarla('window', win);
    globalAyarla('document', doc);
    globalAyarla('localStorage', { getItem: () => null, setItem: () => {} });
    globalAyarla('sessionStorage', { getItem: () => null, setItem: () => {} });
    globalAyarla('AudioWorkletNode', SahteWorkletNode);
    globalAyarla('WebSocket', class extends SahteWebSocket {
      constructor() { super(); ws = this; }
      override send(mesaj?: string) { if (mesaj) giden.push(JSON.parse(mesaj)); }
    });
    globalAyarla('CustomEvent', class { constructor(public type: string, init?: { detail?: unknown }) { this.detail = init?.detail; } detail: unknown; });
    globalAyarla('navigator', {
      mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ enabled: true, stop() {} }], getAudioTracks: () => [{ enabled: true, stop() {} }] }) },
    });
    SahteAudioContext.ornekler = [];
    SahteWorkletNode.ornekler = [];
    const denetim = aliceKur({
      $,
      yanitToplamaMs: 0,
      demo: false,
      istek: async (yol: string) => {
        if (yol === '/api/dikte/isit') return { ok: true };
        return { belirtec: 'auth_tokens/test-kes', model: 'models/gemini-live-test', bitis: new Date(Date.now() + 60_000).toISOString() };
      },
      baskanaIlet: async () => ({}),
      panelDurumu: () => ({}),
      soruBul: () => undefined,
      mikrofonuBirak: () => {},
      hedefAl: () => ({ isId: undefined, sessionId: undefined, proje: undefined, serit: false }),
      bekleyenPlanId: () => undefined,
    });
    $('alice-konus').tetikle('click', { detail: 0 });
    await vi.advanceTimersByTimeAsync(0);
    ws.tetikle('open');
    const gelen = (mesaj: unknown) => ws.tetikle('message', { data: JSON.stringify(mesaj) });
    const mikrofon = (rms: number) => SahteWorkletNode.ornekler[0]!.port.onmessage?.({ data: { veri: new ArrayBuffer(640), rms } });
    gelen({ setupComplete: {} });
    mikrofon(0.1);
    gelen({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: 'AAAAAA==' } }] } } });
    const ses = SahteAudioContext.ornekler[0]!;
    const sesOnceki = giden.filter((m) => m.realtimeInput).length;

    // 6 kare (120 ms) → sesi %25'e kısar ve ön tamponu akıtır, henüz kesmez.
    for (let i = 0; i < 6; i++) mikrofon(0.09);
    expect(rampalar.some((r) => r.hedef === 0.25)).toBe(true);
    expect(ses.kaynak.stop).not.toHaveBeenCalled();
    expect(giden.filter((m) => m.realtimeInput).length).toBe(sesOnceki + 6);

    // 24 kare daha (toplam 600 ms) → oynatmayı keser.
    for (let i = 0; i < 24; i++) mikrofon(0.09);
    expect(ses.kaynak.stop).toHaveBeenCalledOnce();

    // Kesmeden hemen sonraki ilk kare beklemeden gönderilir.
    const kesSonrasiOnce = giden.filter((m) => m.realtimeInput).length;
    mikrofon(0.08);
    expect(giden.filter((m) => m.realtimeInput).length).toBe(kesSonrasiOnce + 1);

    // Eski (kesilmiş) turdan geç gelen ses parçası çalınmaz.
    const eskiStart = vi.spyOn(ses.kaynak, 'start');
    gelen({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: 'AAAAAA==' } }] } } });
    expect(eskiStart).not.toHaveBeenCalled();

    denetim.kapat();
  });
});
