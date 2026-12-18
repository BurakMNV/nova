import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error ses modülü tarayıcı ES modülüdür.
import { aliceKur as aliceKurHam } from '../public/alice.js';
// @ts-expect-error public/kutu.js tarayıcı ES modülüdür.
import { kutuKur } from '../public/kutu.js';

const aliceKur = aliceKurHam as (secenek: Record<string, unknown>) => {
  kapat: () => boolean;
  demoKancasiniKur: () => void;
};

class SahteDugum {
  id = '';
  className = '';
  type = '';
  title = '';
  value = '';
  hidden = false;
  tabIndex = 0;
  textContent = '';
  isConnected = true;
  children: SahteDugum[] = [];
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  readonly attrs = new Map<string, string>();
  readonly listeners = new Map<string, Array<(e: unknown) => void>>();
  contains(el: unknown) { return this.children.includes(el as SahteDugum); }
  setAttribute(ad: string, deger: string) { this.attrs.set(ad, deger); }
  getAttribute(ad: string) { return this.attrs.get(ad); }
  removeAttribute(ad: string) { this.attrs.delete(ad); }
  append(...cocuklar: SahteDugum[]) { this.children.push(...cocuklar); }
  replaceChildren(...cocuklar: SahteDugum[]) { this.children = [...cocuklar]; }
  addEventListener(tur: string, fn: (e: unknown) => void) {
    const l = this.listeners.get(tur) ?? [];
    l.push(fn);
    this.listeners.set(tur, l);
  }
  tetikle(tur: string, olay: Record<string, unknown> = {}) {
    for (const fn of this.listeners.get(tur) ?? []) fn({ type: tur, ...olay });
  }
  focus() {}
  setPointerCapture() {}
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Kutu model listesi', () => {
  function kutuHazirla(modeller: Array<{ id: string; ad: string; ajan?: string }>) {
    const dugme = new SahteDugum();
    dugme.dataset.ayar = 'model';
    const cipler = Object.assign(new SahteDugum(), { querySelectorAll: () => [dugme] });
    const liste = new SahteDugum();
    const digerDugumler = new Map(['#kutu-ust', '#kutu-gorseller', '#gorsel-ekle', '#gorsel-dosya']
      .map((id) => [id, new SahteDugum()]));
    const elemanlar = new Map([...digerDugumler, ['#kutu-cipler', cipler], ['#kutu-liste', liste]]);
    const form = Object.assign(new SahteDugum(), { querySelector: (secici: string) => elemanlar.get(secici) });
    const giris = new SahteDugum();
    vi.stubGlobal('document', { createElement: () => new SahteDugum(), addEventListener: vi.fn(), body: new SahteDugum() });
    const ayarDegistir = vi.fn(async () => true);
    const kutu = kutuKur({ form, giris, istek: async () => ({ modeller }), ayarDegistir });
    return {
      kutu, dugme, liste, ayarDegistir,
      tus: (key: string) => dugme.tetikle('keydown', { key, preventDefault: vi.fn() }),
    };
  }

  it('başlıkları gösterir ve klavyeyle yalnız seçenekler arasında gezer', async () => {
    const { kutu, dugme, liste, ayarDegistir, tus } = kutuHazirla([
      { id: 'gemini-gemini', ad: 'Gemini', ajan: 'gemini' },
      { id: 'claude-opus-5-5', ad: 'Opus 5.5' },
      { id: 'gpt-astra', ad: 'Astra', ajan: 'gpt' },
    ]);
    await kutu.proje('/ornek');
    expect(dugme.textContent).toBe('Opus 5.5 ▾');
    tus('ArrowDown');
    expect(liste.children.filter((el) => el.getAttribute('role') === 'presentation').map((el) => el.textContent))
      .toEqual(['CLAUDE', 'GPT', 'GEMINI']);
    expect(liste.children[0]?.getAttribute('aria-selected')).toBeUndefined();
    tus('ArrowUp');
    expect(liste.children.at(-1)?.getAttribute('aria-selected')).toBe('true');
    tus('ArrowDown');
    tus('ArrowDown');
    tus('Enter');
    await Promise.resolve();
    expect(ayarDegistir).toHaveBeenCalledExactlyOnceWith('model', 'gpt-astra');
    expect(dugme.textContent).toBe('GPT · Astra ▾');
    tus('ArrowDown');
    tus('Escape');
    expect(liste.hidden).toBe(true);
    expect(ayarDegistir).toHaveBeenCalledTimes(1);
  });

  it('eski sunucuda Fable süzüldüğünde tek Claude seçeneğini sabit gösterir', async () => {
    const { kutu, dugme, tus } = kutuHazirla([
      { id: 'claude-fable-5', ad: 'Fable 5' },
      { id: 'claude-opus-5-5', ad: 'Opus 5.5' },
    ]);
    await kutu.proje('/ornek');
    expect(dugme.textContent).toBe('Opus 5.5');
    expect(dugme.getAttribute('aria-disabled')).toBe('true');
    tus('ArrowDown');
    expect(dugme.getAttribute('aria-expanded')).toBeUndefined();
  });
});

describe('Yön B Kokpit ses kancası (window.orkestraSes)', () => {
  it('demo modunda uyku/dinliyor/konusuyor durumlarında kaynak, seviye ve frekans verisi üretir', () => {
    const elemanlar = new Map<string, SahteDugum>();
    const $ = (id: string) => {
      let el = elemanlar.get(id);
      if (!el) {
        el = new SahteDugum();
        el.id = id;
        elemanlar.set(id, el);
      }
      return el;
    };
    const win: Record<string, unknown> = { addEventListener: () => {}, dispatchEvent: () => true };
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      createElement: () => new SahteDugum(),
      addEventListener: () => {},
      dispatchEvent: () => true,
    });
    vi.stubGlobal('CustomEvent', class {
      readonly type: string;
      readonly detail: unknown;
      constructor(type: string, init?: { detail?: unknown }) {
        this.type = type;
        this.detail = init?.detail;
      }
    });
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });

    const alice = aliceKur({
      $, demo: true, istek: async () => ({}), baskanaIlet: async () => ({}),
      panelDurumu: () => ({}), soruBul: () => undefined, mikrofonuBirak: () => {},
      hedefAl: () => ({}), bekleyenPlanId: () => undefined, hataGoster: () => {},
    });
    alice.demoKancasiniKur();

    const ses = win.orkestraSes as {
      kaynak: 'operator' | 'alice' | null;
      seviye: () => number;
      frekans: (hedef: Uint8Array) => Uint8Array;
    };
    expect(ses).toBeDefined();
    expect(ses.kaynak).toBeNull();
    expect(ses.seviye()).toBe(0);

    const buf = new Uint8Array(96);
    ses.frekans(buf);
    expect(buf.every((v) => v === 0)).toBe(true);

    // Dinliyor -> operator sesi + sıfırdan büyük seviye ve spektrum
    const demoDurum = win.__aliceDemoDurum as (d: string) => void;
    demoDurum('dinliyor');
    expect(ses.kaynak).toBe('operator');
    const opSeviye = ses.seviye();
    expect(opSeviye).toBeGreaterThan(0);
    expect(opSeviye).toBeLessThanOrEqual(1);
    ses.frekans(buf);
    expect(buf.some((v) => v > 10)).toBe(true);

    // Konuşuyor -> Nova sesi + spektrum
    demoDurum('konusuyor');
    expect(ses.kaynak).toBe('alice');
    const aliceSeviye = ses.seviye();
    expect(aliceSeviye).toBeGreaterThan(0);
    expect(aliceSeviye).toBeLessThanOrEqual(1);
    ses.frekans(buf);
    expect(buf.some((v) => v > 10)).toBe(true);

    // Uyku -> sessizlik
    demoDurum('uyku');
    expect(ses.kaynak).toBeNull();
    expect(ses.seviye()).toBe(0);
    ses.frekans(buf);
    expect(buf.every((v) => v === 0)).toBe(true);
  });
});

describe('Yön B Kokpit tasarım ve çekirdek sözleşmeleri', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  const canli = readFileSync(new URL('../public/canli.js', import.meta.url), 'utf8');

  it('panelin tüm CSS dosyaları hatasız ayrıştırılır (yetim blok bir sonraki kuralı yutar)', () => {
    for (const ad of ['style.css', 'gunes.css', 'inci.css', 'solbolum.css']) {
      const kod = readFileSync(new URL(`../public/${ad}`, import.meta.url), 'utf8');
      let derinlik = 0;
      let enDusuk = 0;
      for (const harf of kod.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/(["'])(?:\\.|(?!\1).)*\1/gu, '')) {
        if (harf === '{') derinlik++;
        if (harf === '}') enDusuk = Math.min(enDusuk, --derinlik);
      }
      expect([enDusuk, derinlik], ad).toEqual([0, 0]);
    }
  });

  it('Nova uses the local typefaces and cobalt textures', () => {
    const theme = readFileSync(new URL('../public/inci.css', import.meta.url), 'utf8');
    const kobalt = readFileSync(new URL('../public/kobalt.css', import.meta.url), 'utf8');
    expect(html).toContain('/s/inci.css');
    expect(html).toContain('/s/kobalt.css');
    expect(html).not.toContain('fonts.googleapis.com');
    expect(theme).toContain('./pearl/PlusJakartaSans.woff2');
    expect(readFileSync(new URL('../public/pearl/PlusJakartaSans.woff2', import.meta.url)).length).toBeGreaterThan(1024);
    expect(readFileSync(new URL('../public/fonts/nova-sans.woff2', import.meta.url)).length).toBeGreaterThan(1024);
    for (const file of ['astral-v3.webp', 'nova-v2.webp']) {
      expect(kobalt).toContain('./kobalt/' + file);
      expect(readFileSync(new URL('../public/kobalt/' + file, import.meta.url)).length).toBeGreaterThan(1024);
    }
    expect(css).not.toContain('Chakra Petch');
    expect(css).not.toContain('Inter Tight');
    expect(css).not.toMatch(/@media\s*\([^)]*prefers-reduced-motion/i);
  });

  it('cam kartlar, ışık hatları, veri noktaları bileşenlerini barındırır; eski 3B çekirdek yok', () => {
    expect(html).toContain('id="kokpit-hatlar"');
    expect(html).toContain('class="veri-akisi"');
    expect(css).toContain('backdrop-filter: blur(14px)');
    expect(css).toContain('#05070d');
    expect(css).toContain('#0b1020');
    expect(css).toContain('#7cf5ff');
    expect(css).toContain('#b18cff');
    expect(canli).toContain('kokpit-hatlar');
    expect(html).not.toContain('importmap');
    expect(existsSync(new URL('../public/cekirdek3d.js', import.meta.url))).toBe(false);
  });
});
