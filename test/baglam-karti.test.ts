import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error public tarayıcı modülünde d.ts yok
import { baglamKartiKur, baglamVerisiHazirla } from '../public/baglam-karti.js';

class SahteEleman {
  tagName: string;
  className = '';
  textContent = '';
  title = '';
  type = '';
  hidden = false;
  style: Record<string, string> = {};
  attrs = new Map<string, string>();
  children: Array<SahteEleman | { textContent: string }> = [];
  listeners = new Map<string, Array<(e: unknown) => void>>();
  focused = false;

  constructor(tagName = 'div') {
    this.tagName = tagName.toUpperCase();
  }
  append(...ogeler: Array<SahteEleman | { textContent: string }>) {
    this.children.push(...ogeler);
  }
  replaceChildren(...ogeler: Array<SahteEleman | { textContent: string }>) {
    this.children = [...ogeler];
  }
  setAttribute(ad: string, deger: string) { this.attrs.set(ad, deger); }
  getAttribute(ad: string) { return this.attrs.get(ad) ?? null; }
  addEventListener(tip: string, fn: (e: unknown) => void) {
    const liste = this.listeners.get(tip) ?? [];
    liste.push(fn);
    this.listeners.set(tip, liste);
  }
  dispatch(tip: string, olay: Record<string, unknown> = {}) {
    for (const fn of this.listeners.get(tip) ?? []) fn(olay);
  }
  contains(hedef: unknown): boolean {
    if (hedef === this) return true;
    return this.children.some((c) => c instanceof SahteEleman && c.contains(hedef));
  }
  focus() { this.focused = true; }
  getBoundingClientRect() {
    return { left: 120, top: 20, right: 220, bottom: 50, width: 100, height: 30 };
  }
  querySelector(secici: string): SahteEleman | null {
    return this.querySelectorAll(secici)[0] ?? null;
  }
  querySelectorAll(secici: string): SahteEleman[] {
    const bulunan: SahteEleman[] = [];
    const tara = (el: SahteEleman) => {
      for (const c of el.children) {
        if (!(c instanceof SahteEleman)) continue;
        if (secici.startsWith('.') && c.className.split(' ').includes(secici.slice(1))) bulunan.push(c);
        tara(c);
      }
    };
    tara(this);
    return bulunan;
  }
  tumMetin(): string {
    return [this.textContent, ...this.children.map((c) => (c instanceof SahteEleman ? c.tumMetin() : c.textContent))]
      .filter(Boolean)
      .join(' ');
  }
}

describe('Bağlam kartı veri hazırlama', () => {
  it('ölçülen alanlar ve özetleme eşiği biliniyorsa bölünmüş bar ile eşik çizgisini hesaplar', () => {
    const veri = baglamVerisiHazirla({
      kullanilan: 80_000,
      pencere: 200_000,
      alanlar: { girdi: 20_000, onbellekOkuma: 45_000, onbellekYazma: 10_000, cikti: 5_000 },
      ozetlemeEsigi: 160_000,
    });

    expect(veri.gecerli).toBe(true);
    expect(veri.yuzde).toBe(40);
    expect(veri.kalan).toBe(120_000);
    expect(veri.kirilimVar).toBe(true);
    expect(veri.parcalar.map((p: { anahtar: string }) => p.anahtar)).toEqual([
      'girdi', 'onbellekOkuma', 'onbellekYazma', 'cikti',
    ]);
    expect(veri.ozetleme).toMatchObject({ token: 160_000, yuzde: 80, cizgiYuzde: 80 });
  });

  it('alan kırılımı ve özetleme eşiği bilinmiyorsa uydurma sayı üretmez', () => {
    const veri = baglamVerisiHazirla({ kullanilan: 50_000, pencere: 200_000 });
    expect(veri.gecerli).toBe(true);
    expect(veri.yuzde).toBe(25);
    expect(veri.kirilimVar).toBe(false);
    expect(veri.parcalar).toHaveLength(1);
    expect(veri.parcalar[0]).toMatchObject({ anahtar: 'kullanilan', barYuzde: 25 });
    expect(veri.ozetleme).toBeNull();
  });

  it('oran olarak verilen eşiği (0..1) tokena çevirir, boş/geçersiz veride veri yok döner', () => {
    expect(baglamVerisiHazirla(null)).toMatchObject({ gecerli: false, baslikYazi: 'Veri yok', ozetleme: null });
    expect(baglamVerisiHazirla({ kullanilan: 100, pencere: 0 })).toMatchObject({ gecerli: false });

    const oranli = baglamVerisiHazirla({ kullanilan: 100_000, pencere: 200_000, ozetlemeEsigi: 0.85 });
    expect(oranli.ozetleme).toMatchObject({ token: 170_000, yuzde: 85, cizgiYuzde: 85 });

    const tasan = baglamVerisiHazirla({ kullanilan: 250_000, pencere: 200_000 });
    expect(tasan.kalan).toBe(0);
    expect(tasan.parcalar[0]?.barYuzde).toBeLessThanOrEqual(100);
  });
});

describe('Bağlam kartı etkileşimi', () => {
  it('tıklayınca açılır, veri yok ve eşik çizgisini doğru çizer, Esc ile kapanır', () => {
    const docListeners = new Map<string, Array<(e: unknown) => void>>();
    const g = globalThis as unknown as Record<string, unknown>;
    const oncekiDoc = g.document;
    const oncekiWin = g.window;

    try {
      g.document = {
        createElement: (tag: string) => new SahteEleman(tag),
        createTextNode: (metin: string) => ({ textContent: metin }),
        addEventListener: (tip: string, fn: (e: unknown) => void) => {
          const liste = docListeners.get(tip) ?? [];
          liste.push(fn);
          docListeners.set(tip, liste);
        },
      };
      g.window = {
        innerWidth: 390,
        innerHeight: 844,
        addEventListener: () => {},
      };

      const tetik = new SahteEleman('button');
      tetik.hidden = true;
      const kart = new SahteEleman('div');
      kart.hidden = true;

      const kontrol = baglamKartiKur({ tetik, kart });
      kontrol.guncelle({ kullanilan: 60_000, pencere: 200_000 });
      expect(tetik.hidden).toBe(false);
      expect(tetik.textContent).toBe('Bağlam %30');

      // Tıklayınca kart açılır, eşik bilinmediği için çizgi yok ve "veri yok" yazar
      tetik.dispatch('click', { stopPropagation: vi.fn() });
      expect(kart.hidden).toBe(false);
      expect(tetik.getAttribute('aria-expanded')).toBe('true');
      expect(kart.querySelectorAll('.baglam-esik-cizgi')).toHaveLength(0);
      expect(kart.tumMetin()).toContain('veri yok');
      expect(kart.tumMetin()).toContain('60.000 / 200.000 token');

      // Eşik ve kırılım gelince çizgi ve segmentler güncellenir
      kontrol.guncelle({
        kullanilan: 90_000,
        pencere: 200_000,
        alanlar: { girdi: 30_000, onbellekOkuma: 60_000 },
        ozetlemeEsigi: 160_000,
      });
      expect(kart.querySelectorAll('.baglam-esik-cizgi')).toHaveLength(1);
      expect(kart.querySelectorAll('.baglam-bar-parca')).toHaveLength(2);
      expect(kart.tumMetin()).toContain('%80');

      // Escape ile kapanır ve odak tetiğe döner
      for (const fn of docListeners.get('keydown') ?? []) {
        fn({ key: 'Escape', preventDefault: vi.fn(), stopPropagation: vi.fn() });
      }
      expect(kart.hidden).toBe(true);
      expect(tetik.getAttribute('aria-expanded')).toBe('false');
      expect(tetik.focused).toBe(true);
    } finally {
      g.document = oncekiDoc;
      g.window = oncekiWin;
    }
  });

  it('13) Bağlam kartı canlı güncellemelerde başlık ve kapatma düğmesini korur, klavye odağını düşürmez', () => {
    const g = globalThis as unknown as Record<string, unknown>;
    const oncekiDoc = g.document;
    const oncekiWin = g.window;
    try {
      g.document = {
        createElement: (tag: string) => new SahteEleman(tag),
        createTextNode: (metin: string) => ({ textContent: metin }),
        addEventListener: () => {},
      };
      g.window = { innerWidth: 1440, innerHeight: 900, addEventListener: () => {} };

      const tetik = new SahteEleman('button');
      const kart = new SahteEleman('div');
      kart.hidden = true;
      const kontrol = baglamKartiKur({ tetik, kart });
      kontrol.guncelle({ kullanilan: 60_000, pencere: 200_000 });
      tetik.dispatch('click', { stopPropagation: vi.fn() });

      const ilkKapat = kart.querySelector('.baglam-kart-kapat')!;
      const ilkBaslik = kart.querySelector('.baglam-kart-baslik')!;
      expect(ilkKapat.focused).toBe(true);

      // Aynı veriyle ikinci çizim: kapatma düğümü aynı kalmalı.
      kontrol.guncelle({ kullanilan: 60_000, pencere: 200_000 });
      expect(kart.querySelector('.baglam-kart-kapat')).toBe(ilkKapat);
      expect(kart.querySelector('.baglam-kart-baslik')).toBe(ilkBaslik);

      // Farklı bağlam verisiyle güncelleme: yalnız gövde değerleri değişir, kapatma düğümü korunur.
      kontrol.guncelle({ kullanilan: 84_000, pencere: 200_000, alanlar: { girdi: 24_000, onbellekOkuma: 60_000 } });
      expect(kart.querySelector('.baglam-kart-kapat')).toBe(ilkKapat);
      expect(kart.tumMetin()).toContain('%42');
    } finally {
      g.document = oncekiDoc;
      g.window = oncekiWin;
    }
  });

  it('14) Sohbet üst çubuğunda model ve bağlam tek yatay satırdadır, kaydırma yüzeyi üst çubuğun altına girmez', () => {
    const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
    const ustBas = html.indexOf('id="sohbet-ust"');
    const ustSon = html.indexOf('id="sohbet-ara-cubuk"', ustBas);
    const ustBlok = html.slice(ustBas, ustSon);
    expect(ustBlok).toContain('class="sohbet-alt-satir"');
    const satirBas = ustBlok.indexOf('class="sohbet-alt-satir"');
    const satirSon = ustBlok.indexOf('</div>', satirBas);
    const satirBlok = ustBlok.slice(satirBas, satirSon);
    expect(satirBlok).toContain('id="sohbet-ekip"');
    expect(satirBlok).toContain('id="sohbet-olcum"');

    const css = readFileSync(new URL('../public/nova-sohbet.css', import.meta.url), 'utf8');
    expect(css).toContain('.sohbet-alt-satir');
    const kaydirBas = css.indexOf('#sohbet #sohbet-kaydir {');
    const kaydirSon = css.indexOf('}', kaydirBas);
    expect(css.slice(kaydirBas, kaydirSon)).not.toContain('margin-top: -18px');
  });

  it('15) Pencere bilinmiyorsa kırılım yine gösterilir, pencere ve eşik yerinde veri yok yazar', () => {
    const veri = baglamVerisiHazirla({
      kullanilan: 41_500,
      alanlar: { girdi: 12_000, onbellekOkuma: 25_000, onbellekYazma: 3_000, cikti: 1_500 },
    });
    expect(veri.gecerli).toBe(true);
    expect(veri.pencere).toBeNull();
    expect(veri.yuzde).toBeNull();
    expect(veri.kalan).toBeNull();
    expect(veri.kirilimVar).toBe(true);
    expect(veri.parcalar.map((p: { anahtar: string }) => p.anahtar)).toEqual([
      'girdi', 'onbellekOkuma', 'onbellekYazma', 'cikti',
    ]);
    expect(veri.ozetleme).toBeNull();
    expect(veri.baslikYazi).toContain('veri yok');
  });
});
