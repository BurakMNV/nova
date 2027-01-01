import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error public/demo.js tarayıcı ES modülüdür.
import { demoEylem as demoEylemHam, ornekDurum as ornekDurumHam } from '../public/demo.js';
// @ts-expect-error public/oturumlar.js tarayıcı ES modülüdür.
import { oturumlarKur as oturumlarKurHam } from '../public/oturumlar.js';
// @ts-expect-error ses modülü tarayıcı ES modülüdür.
import { aliceKur as aliceKurHam } from '../public/alice.js';

const ornekDurum = ornekDurumHam as () => {
  sayac: Record<string, number>;
  isler: Array<Record<string, unknown>>;
  limitler: Record<string, { okundu?: string }>;
  projeler: string[];
  plan?: { baskan?: string };
};
const demoEylem = demoEylemHam as (
  durum: unknown,
  cb: (msg: unknown) => void,
  yol: string,
  govde?: unknown,
) => Record<string, unknown>;

const oturumlarKur = oturumlarKurHam as (secenek: Record<string, unknown>) => {
  durum: (isler?: unknown[], secim?: Record<string, unknown>, bekleyenler?: unknown[]) => void;
};

const aliceKur = aliceKurHam as (secenek: Record<string, unknown>) => {
  kapat: () => boolean;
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
  parent: SahteDugum | null = null;
  children: SahteDugum[] = [];
  dataset: Record<string, string> = {};
  readonly attrs = new Map<string, string>();
  readonly classes = new Set<string>();
  readonly listeners = new Map<string, Array<(e: unknown) => void>>();
  readonly classList = {
    toggle: (ad: string, ac?: boolean) => {
      if (ac === undefined) {
        if (this.classes.has(ad)) this.classes.delete(ad);
        else this.classes.add(ad);
      } else if (ac) this.classes.add(ad);
      else this.classes.delete(ad);
    },
  };
  get childElementCount() { return this.children.length; }
  append(...cocuklar: SahteDugum[]) {
    for (const c of cocuklar) {
      c.parent = this;
      this.children.push(c);
    }
  }
  insertBefore(dugum: SahteDugum, ref?: SahteDugum | null) {
    const idx = this.children.indexOf(dugum);
    if (idx >= 0) this.children.splice(idx, 1);
    dugum.parent = this;
    const hedef = ref ? this.children.indexOf(ref) : -1;
    if (hedef >= 0) this.children.splice(hedef, 0, dugum);
    else this.children.push(dugum);
  }
  remove() {
    if (!this.parent) return;
    const idx = this.parent.children.indexOf(this);
    if (idx >= 0) this.parent.children.splice(idx, 1);
    this.parent = null;
  }
  after() {}
  contains(el: unknown) { return this.children.includes(el as SahteDugum); }
  setAttribute(ad: string, deger: string) { this.attrs.set(ad, deger); }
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

describe('Demo uçları (06, 10, 12, 16)', () => {
  it('POST /api/serit/:id/durdur şeridi durdurur, Şimdi dışına çıkarır ve 404/409 döner', () => {
    vi.stubGlobal('location', { href: 'http://127.0.0.1:4545/?demo=1' });
    const durum = ornekDurum();
    const yayinlar: unknown[] = [];
    const sonuc = demoEylem(durum, (m) => yayinlar.push(m), '/api/serit/gpt-kart/durdur', {});
    expect(sonuc).toEqual({ ok: true });
    const serit = durum.isler.find((is) => is.id === 'gpt-kart');
    expect(serit?.durum).toBe('durduruldu');
    expect(serit?.ozet).toBe('Şerit durduruldu.');
    expect(durum.sayac.gpt).toBe(1);
    expect(yayinlar.length).toBeGreaterThan(0);

    expect(() => demoEylem(durum, () => {}, '/api/serit/gpt-kart/durdur', {})).toThrow(/zaten çalışmıyor/i);
    expect(() => demoEylem(durum, () => {}, '/api/serit/olmayan/durdur', {})).toThrow(/bulunamadı/i);
  });

  it('POST /api/limitler/yenile tüm limitlerin okundu zamanını günceller', () => {
    vi.stubGlobal('location', { href: 'http://127.0.0.1:4545/?demo=1' });
    const durum = ornekDurum();
    const eski = durum.limitler.gpt?.okundu;
    const yanit = demoEylem(durum, () => {}, '/api/limitler/yenile', {});
    expect(yanit.ok).toBe(true);
    expect(typeof yanit.okundu).toBe('string');
    expect(durum.limitler.gpt?.okundu).toBe(yanit.okundu);
    expect(durum.limitler.gpt?.okundu).not.toBe(eski);
  });

  it('POST /api/komut görselleri operator olayında gorselOnizleme ile saklar', () => {
    vi.stubGlobal('location', { href: 'http://127.0.0.1:4545/?demo=1' });
    vi.useFakeTimers();
    try {
      const durum = ornekDurum();
      const olaylar: Array<{ tip?: string; etkinlik?: Record<string, unknown> }> = [];
      demoEylem(durum, (m) => olaylar.push(m as { tip?: string; etkinlik?: Record<string, unknown> }), '/api/komut', {
        proje: durum.projeler[0],
        metin: 'Ekranı kontrol et',
        gorseller: [{ tip: 'image/png', veri: 'AQID' }, { tip: 'image/webp', veri: 'BAUG' }],
      });
      const op = olaylar.find((m) => m.tip === 'akis' && m.etkinlik?.tur === 'operator')?.etkinlik;
      expect(op?.gorsel).toBe(2);
      expect(op?.gorselOnizleme).toEqual([
        { tip: 'image/png', veri: 'AQID', ad: 'görsel-1' },
        { tip: 'image/webp', veri: 'BAUG', ad: 'görsel-2' },
      ]);
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
    }
  });
});

describe('Oturumlar görünür durum, Nova işareti, tr-TR arama ve roving tabindex (09, 14, 15)', () => {
  it('görünür durum metni yazar, Nova durumuna göre işareti değiştirir, tr-TR arar ve tek Tab durağı bırakır', () => {
    const docListeners = new Map<string, Array<(e: unknown) => void>>();
    const storage = new Map<string, string>();
    vi.stubGlobal('document', {
      createElement: () => new SahteDugum(),
      addEventListener: (tur: string, fn: (e: unknown) => void) => {
        const l = docListeners.get(tur) ?? [];
        l.push(fn);
        docListeners.set(tur, l);
      },
      dispatchEvent: (olay: { type: string }) => {
        for (const fn of docListeners.get(olay.type) ?? []) fn(olay);
        return true;
      },
      activeElement: null,
    });
    vi.stubGlobal('window', {
      localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k) },
      sessionStorage: { getItem: (k: string) => storage.get('s:' + k) ?? null, setItem: (k: string, v: string) => storage.set('s:' + k, v), removeItem: (k: string) => storage.delete('s:' + k) },
    });

    const liste = new SahteDugum();
    const bilgi = new SahteDugum();
    const sayac = new SahteDugum();
    const ara = new SahteDugum();
    const oturumlar = oturumlarKur({
      liste, bilgi, sayac, ara,
      istek: async () => ({ oturumlar: [] }),
      sec: vi.fn(),
      klasor: (yol: string) => yol.split('\\').at(-1) || yol,
      modelAdi: (m: string) => m,
    });

    oturumlar.durum([
      { id: 'is-1', tur: 'baskan', proje: 'C:\\Work\\istanbul', gorev: 'İstanbul menü tasarımı', model: 'Opus 5.5', durum: 'calisiyor', basladi: '2026-12-11T10:00:00Z' },
      { id: 'is-2', tur: 'baskan', proje: 'C:\\Work\\nova', gorev: 'Plan sorusu', model: 'Opus 5.5', durum: 'bekliyor', soru: { id: 's1', sorular: [{ question: '?' }] }, basladi: '2026-12-11T10:00:00Z' },
    ], {});

    expect(liste.children).toHaveLength(2);
    const ilkDugme = liste.children[0]!.children[0]!;
    const ikinciDugme = liste.children[1]!.children[0]!;
    expect(ilkDugme.tabIndex).toBe(0);
    expect(ikinciDugme.tabIndex).toBe(-1);

    const ilkDurum = ilkDugme.children[0]!.children[0]!;
    const ikinciDurum = ikinciDugme.children[0]!.children[0]!;
    expect(ilkDurum.className).toBe('oturum-durum');
    expect(ilkDurum.textContent).toBe('Çalışıyor');
    expect(ikinciDurum.textContent).toBe('Karar bekliyor');

    // Nova hedefi uykuda vs dinlerken
    for (const fn of docListeners.get('alice-hedef') ?? []) fn({ detail: { isId: 'is-1', baslik: 'İstanbul' } });
    const aliceEtiket = ilkDugme.children[0]!.children[2]!;
    expect(aliceEtiket.hidden).toBe(false);
    expect(aliceEtiket.textContent).toBe("Nova'nın son hedefi");
    expect(aliceEtiket.dataset.aktif).toBe('false');

    for (const fn of docListeners.get('alice-durum') ?? []) fn({ detail: { etkin: true, durum: 'dinliyor' } });
    expect(aliceEtiket.textContent).toBe('NOVA BURADA');
    expect(aliceEtiket.dataset.aktif).toBe('true');

    for (const fn of docListeners.get('alice-durum') ?? []) fn({ detail: { etkin: false, durum: 'uyku' } });
    expect(aliceEtiket.textContent).toBe("Nova'nın son hedefi");

    // tr-TR arama (küçük 'i' -> büyük 'İ' eşleşir)
    ara.value = 'istanbul';
    ara.tetikle('input');
    expect(liste.children).toHaveLength(1);
    expect(liste.children[0]!.children[0]!.children[0]!.children[1]!.textContent).toBe('İstanbul menü tasarımı');
  });
});

describe('Nova tanıma yokken metin ve üst durum çubuğu (13)', () => {
  it('SpeechRecognition yoksa Konuş düğmesine bas yazar ve üst çubuktaki Konuş düğmesi durumu değiştirir', () => {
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
    const yayinlananDurumlar: Array<{ etkin: boolean; durum: string }> = [];
    vi.stubGlobal('window', { addEventListener: () => {}, dispatchEvent: () => true });
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      createElement: () => new SahteDugum(),
      addEventListener: () => {},
      dispatchEvent: (olay: { type?: string; detail?: { etkin: boolean; durum: string } }) => {
        if (olay.type === 'alice-durum' && olay.detail) yayinlananDurumlar.push(olay.detail);
        return true;
      },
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

    expect($('merkez-alt').textContent).toBe('Konuşmak için dokun');
    expect($('alice-ust-durum').textContent).toBe('Nova · Uyku');

    $('alice-ust-konus').tetikle('click');
    expect($('alice-ust-durum').textContent).toBe('Nova · Dinliyor');
    expect($('alice-ust-konus').attrs.get('aria-pressed')).toBe('true');
    expect(yayinlananDurumlar.at(-1)).toEqual({ etkin: true, durum: 'dinliyor' });

    alice.kapat();
    expect($('alice-ust-durum').textContent).toBe('Nova · Uyku');
    expect($('alice-ust-konus').attrs.get('aria-pressed')).toBe('false');
  });
});

describe('HTML, CSS ve terim sözleşmeleri (01, 02, 11, 12, 14, 16)', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  const ajanlarJs = readFileSync(new URL('../public/ajanlar.js', import.meta.url), 'utf8');
  const appJs = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const sohbetJs = readFileSync(new URL('../public/sohbet.js', import.meta.url), 'utf8');

  it('index.html gerekli erişilebilirlik ve kullanım düzeltme öğelerini içerir', () => {
    expect(html).toContain('Komut kutusuna geç');
    expect(html).toContain('Bekleyen kararlara geç');
    expect(html).toContain('id="komut-hedef"');
    expect(html).toContain('id="komut-yeni-is"');
    expect(html).toContain('id="alice-ust-durum"');
    expect(html).toContain('id="alice-ust-konus"');
    expect(html).toContain('id="oturumlar-ara"');
    expect(html).toContain('title="Kapalı oturumları aç/kapat: K"');
    expect(html).toContain('accept="image/png,image/jpeg,image/webp,image/gif"');
    expect(html).toContain('title="Dosya seç veya Ctrl+V · en çok 6 görsel, 5 MB"');
    expect(html).toContain('aria-label="Bu uyarıyı gizle (2 sa)"');
    expect(html).toContain('id="uyari-geri-al"');
    expect(html).toContain('id="limit-durum"');
    expect(html).toContain('id="sohbet-durdur" type="button" hidden>Bu turu durdur</button>');
    expect(html).not.toContain('id="sohbet-durdur" type="button" aria-keyshortcuts="Escape"');
  });

  it('terim düzeltmeleri ve sohbet rAF+250ms yedeği korunur', () => {
    expect(ajanlarJs).toContain("dugum('dt', '', 'Model')");
    expect(ajanlarJs).toContain("dugum('dt', '', 'Çalışan iş payı')");
    expect(ajanlarJs).not.toContain("'Zekâ'");
    expect(ajanlarJs).not.toContain("'Ağırlık'");
    expect(readFileSync(new URL('../public/is-durumu.js', import.meta.url), 'utf8')).toContain("ihlal: 'Yetki alanı dışına yazdı'");
    expect(appJs).not.toContain('OWNS dışına yazdı');
    expect(sohbetJs).toContain('requestAnimationFrame(ciz)');
    expect(sohbetJs).toContain('}, 250);');
    expect(css).toContain('/* ---- kullanım düzeltmeleri ---- */');
  });
});
