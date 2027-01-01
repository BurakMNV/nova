import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error Tarayıcı ES modülüdür (tsconfig allowJs kapalı).
import { aliceKur as aliceKurHam } from '../public/alice.js';

const aliceKur = aliceKurHam as (secenekler: Record<string, unknown>) => {
  kapat: (yazi?: string, yenidenBaglan?: boolean) => boolean;
};

const kok = path.resolve(import.meta.dirname, '..');
const appKaynak = readFileSync(path.join(kok, 'public/app.js'), 'utf8');
const skydiveKaynak = readFileSync(path.join(kok, 'public/skydive-ayar.js'), 'utf8');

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
    for (const fn of this.dinleyiciler.get(tur) ?? []) fn({ type: tur, currentTarget: this, target: this, preventDefault() {}, ...olay });
  }
}

class SahteEleman extends SahteHedef {
  id = '';
  tagName = 'DIV';
  type = '';
  className = '';
  hidden = false;
  disabled = false;
  checked = false;
  open = false;
  textContent = '';
  title = '';
  value = '';
  innerHTML = '';
  clientWidth = 800;
  isConnected = true;
  dataset: Record<string, string> = {};
  style = { setProperty() {}, removeProperty() {} };
  children: SahteEleman[] = [];
  parentNode: SahteEleman | null = null;
  classList = { toggle: () => false, add: () => {}, remove: () => {}, contains: () => false };
  readonly nitelikler = new Map<string, string>();
  constructor(tag = 'div') { super(); this.tagName = tag.toUpperCase(); }
  setAttribute(ad: string, deger: string) {
    this.nitelikler.set(ad, deger);
    if (ad === 'id') this.id = deger;
    if (ad === 'type') this.type = deger;
  }
  getAttribute(ad: string) { return this.nitelikler.get(ad) ?? null; }
  removeAttribute(ad: string) { this.nitelikler.delete(ad); }
  toggleAttribute(ad: string, acik?: boolean) {
    const sonraki = acik ?? !this.nitelikler.has(ad);
    if (sonraki) this.nitelikler.set(ad, '');
    else this.nitelikler.delete(ad);
    return sonraki;
  }
  contains(cocuk: unknown): boolean { return cocuk === this || this.children.some((c) => c === cocuk || c.contains?.(cocuk)); }
  append(...ogeler: unknown[]) {
    for (const o of ogeler) {
      if (o && typeof o === 'object') {
        (o as SahteEleman).parentNode = this;
        this.children.push(o as SahteEleman);
      }
    }
  }
  before(...ogeler: unknown[]) { this.parentNode?.append(...ogeler); }
  replaceChildren(...yeni: unknown[]) { this.children = []; this.append(...yeni); }
  remove() { this.isConnected = false; }
  focus() {}
  showModal() { this.open = true; }
  close() { this.open = false; this.tetikle('close'); }
  click() { this.tetikle('click', { isTrusted: true }); }
  setPointerCapture() {}
  querySelector(secici: string): SahteEleman | null {
    const match = (e: SahteEleman): boolean => {
      if (secici.startsWith('#')) return e.id === secici.slice(1);
      if (secici === 'button[role="switch"]') return e.tagName === 'BUTTON' && e.getAttribute('role') === 'switch';
      return false;
    };
    for (const c of this.children) {
      if (match(c)) return c;
      const alt = c.querySelector?.(secici);
      if (alt) return alt;
    }
    return null;
  }
}

const bekle = () => new Promise<void>((coz) => setTimeout(coz, 20));

describe('1. Analiz sekmesi şerit tavanı neonSerit ile uyumludur', () => {
  it('durum.plan.neonSerit değerini okur, undefined yazmaz', () => {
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
      durum: { isler: [], plan: { gptSerit: 3, neonSerit: 2 } },
      sureAni: Date.now(),
      gunBasi: (t: number) => t,
      bitis: () => new Date().toISOString(),
      isGorunenDurum: () => 'tamam',
      haftaKayitlari: () => [],
      birlesikBekleyenler: () => [],
      ajanlar: { claude: 'Claude', gpt: 'GPT', neon: 'Gemini' },
      ajanRenkAnahtari: (a: string) => a,
      dugum,
      panoDugme: () => new SahteEleman('button'),
      panoUst: () => new SahteEleman('div'),
      panoNokta: () => new SahteEleman('span'),
      panoGunAdi: { format: () => 'Pzt' },
      yediGunGrafigi: () => '',
      panoBolum: () => new SahteEleman('section'),
      limitDurumu: () => ({ seviye: 'rahat', oran: 0.2, detay: '', yazi: 'rahat' }),
      panoBos: (t: string) => { metinler.push(t); return dugum('p', '', t); },
      hataAcikla: () => ({ ne: '', yap: '' }),
      isSatiri: () => new SahteEleman('div'),
      onceMetni: () => 'az önce',
      panoYaz: () => {},
    }) as () => void;

    orkestraAnaliziYaz();
    expect(metinler.some((m) => m.includes('3 GPT, 2 Gemini'))).toBe(true);
    expect(metinler.some((m) => m.includes('undefined'))).toBe(false);
  });
});

describe('2. Analiz sekmesinde Limitleri yenile düğmesi istek bitince yeniden etkinleşir', () => {
  it('#limit-yenile finally bloğunda aktif panoyu günceller', async () => {
    const bas = appKaynak.indexOf("$('limit-yenile')?.addEventListener('click'");
    const son = appKaynak.indexOf('function ozetleriGuncelle(');
    const kod = appKaynak.slice(bas, son);
    const dugme = new SahteEleman('button');
    const durumEl = new SahteEleman('p');
    const panoGuncelle = vi.fn();
    let istekCoz!: (v: unknown) => void;
    runInNewContext(kod, {
      $: (id: string) => (id === 'limit-yenile' ? dugme : id === 'limit-durum' ? durumEl : null),
      metin: (el: SahteEleman, v: string) => { el.textContent = v; },
      limitDurumYaz: (v: string) => { durumEl.textContent = v; },
      istek: () => new Promise((coz) => { istekCoz = coz; }),
      saatSaniyeBicimi: { format: () => '12:00:00' },
      ajanlar: { claude: 'Claude', gpt: 'GPT', neon: 'Gemini' },
      durum: { limitler: { claude: {}, gpt: {}, neon: {} } },
      orkestraAktifPanoGuncelle: panoGuncelle,
    });

    dugme.tetikle('click');
    expect(dugme.disabled).toBe(true);
    istekCoz({ ok: true, okundu: new Date().toISOString() });
    await bekle();
    expect(dugme.disabled).toBe(false);
    expect(panoGuncelle).toHaveBeenCalledTimes(1);
  });
});

describe('3. Electron #pencere-tepsi tepsiye alış ve hata durumunu doğru yönetir', () => {
  function tepsiKur(tepsiyeAl: () => Promise<boolean>) {
    const bas = appKaynak.indexOf("if (!demo && window.orkestraUyandirma?.tepsiyeAl)");
    const son = appKaynak.indexOf("if (/Electron\\//.test(navigator.userAgent))");
    const kod = appKaynak.slice(bas, son);
    const tepsi = new SahteEleman('button');
    tepsi.hidden = true;
    const komutHata = new SahteEleman('p');
    komutHata.hidden = true;
    runInNewContext(kod, {
      demo: false,
      window: { orkestraUyandirma: { tepsiyeAl } },
      $: (id: string) => (id === 'pencere-tepsi' ? tepsi : null),
      komutHata,
      metin: (el: SahteEleman, v: string) => { el.textContent = v; },
      hataGoster: (el: SahteEleman, v = '') => { el.textContent = v; el.hidden = !v; },
    });
    return { tepsi, komutHata };
  }

  it('tepsiyeAl true dönünce pencere geri geldiğinde düğme kilitli kalmaz', async () => {
    const tepsiyeAl = vi.fn(async () => true);
    const { tepsi } = tepsiKur(tepsiyeAl);
    expect(tepsi.hidden).toBe(false);
    tepsi.click();
    await bekle();
    expect(tepsiyeAl).toHaveBeenCalledTimes(1);
    expect(tepsi.disabled).toBe(false);
    // İkinci basışta tekrar çalışabilmeli
    tepsi.click();
    await bekle();
    expect(tepsiyeAl).toHaveBeenCalledTimes(2);
  });

  it('tepsiyeAl false dönünce #komut-hata görünür biçimde hata mesajı gösterir', async () => {
    const { tepsi, komutHata } = tepsiKur(async () => false);
    tepsi.click();
    await bekle();
    expect(tepsi.disabled).toBe(false);
    expect(komutHata.hidden).toBe(false);
    expect(komutHata.textContent).toMatch(/tepsi/i);
  });
});

describe('4. Canlı seste #alice-tekrar (Tekrar söyle) kesilen yanıtı yeniden okutur', () => {
  it('interrupted sonrası tıklanınca WebSocket üzerinden baştan oku gönderir ve düğmeyi gizler', async () => {
    const elemanlar = new Map<string, SahteEleman>();
    const $ = (id: string) => {
      let el = elemanlar.get(id);
      if (!el) {
        el = new SahteEleman(id.includes('konus') || id.includes('tekrar') || id.includes('kapat') || id.includes('uyandirma') ? 'button' : 'div');
        el.id = id;
        if (id === 'alice-tekrar') el.hidden = true;
        elemanlar.set(id, el);
      }
      return el;
    };
    class SahteAudioContext {
      state = 'running';
      currentTime = 0;
      destination = {};
      audioWorklet = { addModule: async () => {} };
      resume() { return Promise.resolve(); }
      createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
      createAnalyser() { return { fftSize: 512, smoothingTimeConstant: 0, connect() {}, disconnect() {}, getFloatTimeDomainData() {}, getByteFrequencyData() {} }; }
      createGain() { return { gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect(h: unknown) { return h; }, disconnect() {} }; }
      createOscillator() { return { frequency: { value: 0 }, connect(h: unknown) { return h; }, start() {}, stop() {}, disconnect() {} }; }
      createBuffer(_: number, boyut: number, hiz: number) { return { duration: boyut / hiz, getChannelData: () => new Float32Array(boyut) }; }
      createBufferSource() { return { buffer: null, connect() {}, disconnect() {}, start() {}, stop() {}, onended: null }; }
    }
    class SahteWorkletNode {
      port = { onmessage: null, postMessage() {}, close() {} };
      connect() {}
      disconnect() {}
    }
    const gonderilenler: string[] = [];
    let sonSoket: { emit: (veri: unknown) => void } | undefined;
    class SahteSoket extends SahteHedef {
      static OPEN = 1;
      static CLOSING = 2;
      readyState = 1;
      bufferedAmount = 0;
      binaryType = '';
      constructor() { super(); sonSoket = this; }
      emit(veri: unknown) { this.tetikle('message', { data: JSON.stringify(veri) }); }
      send(veri: string) { gonderilenler.push(veri); }
      close() { this.readyState = 3; this.tetikle('close'); }
    }

    const doc = new SahteHedef();
    const win = new SahteHedef();
    globalAyarla('window', Object.assign(win, {
      AudioContext: SahteAudioContext,
      AudioWorkletNode: SahteWorkletNode,
      WebSocket: SahteSoket,
    }));
    globalAyarla('AudioWorkletNode', SahteWorkletNode);
    globalAyarla('WebSocket', SahteSoket);
    globalAyarla('CustomEvent', class { constructor(public type: string, init?: { detail?: unknown }) { this.detail = init?.detail; } detail: unknown; });
    globalAyarla('document', Object.assign(doc, {
      visibilityState: 'visible',
      documentElement: new SahteEleman('html'),
      body: new SahteEleman('body'),
      createElement: (tag: string) => new SahteEleman(tag),
      getElementById: (id: string) => $(id),
    }));
    globalAyarla('sessionStorage', { getItem: () => 'kapali', setItem() {}, removeItem() {} });
    globalAyarla('localStorage', { getItem: () => null, setItem() {}, removeItem() {} });
    globalAyarla('navigator', {
      userAgent: 'Chrome/130',
      mediaDevices: {
        getUserMedia: async () => {
          const iz = { enabled: true, stop() {} };
          return { getTracks: () => [iz], getAudioTracks: () => [iz] };
        },
      },
    });

    const denetim = aliceKur({
      $,
      demo: false,
      hatirlatmaYokla: false,
      istek: async (yol: string) => {
        if (yol === '/api/alice/oturum') {
          return { belirtec: 'auth_tokens/test', model: 'models/gemini-test', bitis: new Date(Date.now() + 60_000).toISOString() };
        }
        return { hazir: false };
      },
      baskanaIlet: async () => ({}),
      panelDurumu: () => ({ limitler: [{}, {}, {}], modeller: {}, projeler: [] }),
      soruBul: () => undefined,
      mikrofonuBirak: () => {},
      hedefAl: () => ({}),
      bekleyenPlanId: () => undefined,
      hataGoster: () => {},
    });

    try {
      // Canlı ses oturumunu aç
      $('alice-ust-konus').click();
      await bekle();
      expect(sonSoket).toBeDefined();
      (sonSoket as unknown as SahteSoket).tetikle('open');
      sonSoket!.emit({ setupComplete: {} });

      // Yanıt gelirken söz kesilir -> #alice-tekrar görünür
      sonSoket!.emit({ serverContent: { outputTranscription: { text: 'Burası kesilen cevaptır.' } } });
      sonSoket!.emit({ serverContent: { interrupted: true } });
      const tekrar = $('alice-tekrar');
      expect(tekrar.hidden).toBe(false);

      // Tekrar söyle düğmesine bas -> realtimeInput metni gönderilir ve düğme gizlenir
      const oncekiSayi = gonderilenler.length;
      tekrar.click();
      expect(tekrar.hidden).toBe(true);
      const yeniler = gonderilenler.slice(oncekiSayi);
      expect(yeniler.some((s) => s.includes('Şunu baştan oku: Burası kesilen cevaptır.'))).toBe(true);
    } finally {
      denetim.kapat();
    }
  });
});

describe('5. Ekran kontrolü (#skydive-ayar) demo modunda sunucuya yazmaz ve anahtarı değiştirir', () => {
  it('demo modunda /api/skydive/ayar isteği atmadan aç/kapa yapar', async () => {
    const ayarlar = new SahteEleman('div');
    ayarlar.id = 'ayarlar';
    const deneme = new SahteEleman('button');
    deneme.id = 'deneme-ac';
    ayarlar.append(deneme);
    const body = new SahteEleman('body');
    body.append(ayarlar);

    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ acik: true }) }));
    const elFn = (etiket: string, ozellik: Record<string, unknown> = {}, ...cocuklar: unknown[]) => {
      const d = new SahteEleman(etiket);
      for (const [k, v] of Object.entries(ozellik)) {
        if (k === 'class') d.className = String(v);
        else if (k.startsWith('on')) d.addEventListener(k.slice(2), v as (...a: unknown[]) => void);
        else if (v !== undefined && v !== false) d.setAttribute(k, v === true ? '' : String(v));
      }
      for (const c of cocuklar) {
        if (typeof c === 'string') d.textContent += c;
        else if (c && typeof c === 'object') d.append(c);
      }
      return d;
    };

    const kod = skydiveKaynak.replace(/^import .*?;\r?\n/mu, '');
    runInNewContext(kod, {
      el: elFn,
      t: (tr: string) => tr,
      location: { search: '?demo=1' },
      URLSearchParams,
      fetch: fetchMock,
      document: {
        readyState: 'complete',
        body,
        querySelector: (s: string) => (s.includes('orkestra-token') ? { content: 'tok' } : null),
        getElementById: (id: string) => body.querySelector('#' + id),
        addEventListener() {},
      },
    });

    const acDugme = body.querySelector('#skydive-ac');
    expect(acDugme).not.toBeNull();
    acDugme!.click();
    await bekle();

    const dlg = body.querySelector('#skydive-ayar');
    expect(dlg?.open).toBe(true);
    const anahtar = dlg!.querySelector('button[role="switch"]')!;
    expect(anahtar.getAttribute('aria-checked')).toBe('false');

    anahtar.click();
    await bekle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(anahtar.getAttribute('aria-checked')).toBe('true');

    anahtar.click();
    await bekle();
    expect(anahtar.getAttribute('aria-checked')).toBe('false');
  });
});

describe('6. Electron uyandırma köprüsü doğru kanal ve değerlerle çağrılır', () => {
  it('alice-arka-dinle, alice-oturumda-dinle ve alice-bekle uyandırma tercihlerini iletir', async () => {
    const bas = appKaynak.length; // kaynak doğrulaması değil, alice.js masaüstü bloğu yürütülür
    expect(bas).toBeGreaterThan(0);
    const aliceKaynak = readFileSync(path.join(kok, 'public/alice.js'), 'utf8');
    const blokBas = aliceKaynak.indexOf('function masaustuAyarlarYaz(');
    const blokSon = aliceKaynak.indexOf('if (!demo) sesAl();');
    const kod = aliceKaynak.slice(blokBas, blokSon);

    const elemanlar = new Map<string, SahteEleman>();
    for (const id of ['uyandirma-masaustu', 'alice-arka-dinle', 'alice-oturumda-dinle', 'alice-bekle', 'panel-kapat', 'alice-arka-bilgi']) {
      const el = new SahteEleman(id.includes('dinle') ? 'input' : 'button');
      el.id = id;
      elemanlar.set(id, el);
    }
    const cagrilar: unknown[] = [];
    let durum = { arka: false, oturum: false, tepside: false };
    let kapandi = 0;
    const masaustuUyandirma = {
      oku: async () => ({ ...durum }),
      ayarla: async (ayar: Record<string, boolean>) => {
        cagrilar.push(ayar);
        durum = { ...durum, ...ayar };
        return { ...durum };
      },
      tepsiyeAl: async () => true,
    };

    runInNewContext(kod, {
      $: (id: string) => elemanlar.get(id) ?? null,
      demo: false,
      masaustuUyandirma,
      ilkTercih: () => {}, arkaDinle: false,
      tepsiDegisti: () => {},
      window: { close: () => { kapandi++; } },
    });
    await bekle();

    expect(elemanlar.get('uyandirma-masaustu')!.hidden).toBe(false);
    expect(elemanlar.get('panel-kapat')!.textContent).toBe('Tepsiye al');
    expect(elemanlar.get('alice-oturumda-dinle')!.disabled).toBe(true);

    const arka = elemanlar.get('alice-arka-dinle')!;
    arka.checked = true;
    arka.tetikle('change');
    await bekle();
    expect(cagrilar).toContainEqual({ arka: true });
    expect(elemanlar.get('alice-oturumda-dinle')!.disabled).toBe(false);

    const oturum = elemanlar.get('alice-oturumda-dinle')!;
    oturum.checked = true;
    oturum.tetikle('change');
    await bekle();
    expect(cagrilar).toContainEqual({ oturum: true });

    elemanlar.get('alice-bekle')!.click();
    await bekle();
    expect(kapandi).toBe(1);
  });
});
