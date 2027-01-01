import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error Tarayıcı ES modülü (tsconfig allowJs kapalı).
import { DOLULUK_AMBER_ESIGI, TEMPO_ASIM_ESIGI, eksenSayiBicimle, kalanSureBicimle, kullanimModeliKur, sayiBicimle, sureBicimle, tempoAsimiMi, tuketimKur as tuketimKurHam, tuketimOzetiKur, xEksenEtiketIndeksleri } from '../public/tuketim.js';
// @ts-expect-error Tarayıcı ES modülü (tsconfig allowJs kapalı).
import { demoEylem as demoEylemHam, ornekDurum as ornekDurumHam, ornekTuketim as ornekTuketimHam } from '../public/demo.js';

type TuketimApi = {
  kok: El;
  durumGuncelle: (durum: unknown) => void;
  gorunurlukAyarla: (acik: boolean) => void;
  yukle: (secenek?: { sessiz?: boolean }) => Promise<void>;
  veriUygula: (veri: { durum?: unknown; tuketim?: unknown; hata?: string }) => void;
  yokEt: () => void;
  aralik: string;
  kullanimMod: string;
};

const tuketimKur = tuketimKurHam as (secenek?: Record<string, unknown>) => TuketimApi;
const ornekTuketim = ornekTuketimHam as (aralik?: string, hal?: string) => Record<string, unknown>;
const ornekDurum = ornekDurumHam as () => Record<string, unknown>;
const demoEylem = demoEylemHam as (durum: unknown, cb: () => void, yol: string, govde?: unknown) => Record<string, unknown>;

class El {
  tag: string;
  id = '';
  type = '';
  className = '';
  hidden = false;
  title = '';
  clientWidth = 760;
  _text = '';
  parent?: El;
  children: El[] = [];
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  dinleyiciler = new Map<string, Array<(e?: Record<string, unknown>) => void>>();
  styleVars = new Map<string, string>();
  style: Record<string, unknown>;

  constructor(tag: string) {
    this.tag = tag.toLowerCase();
    const self = this;
    this.style = {
      left: '',
      width: '',
      setProperty(ad: string, deger: string) { self.styleVars.set(ad, String(deger)); },
      getPropertyValue(ad: string) { return self.styleVars.get(ad) ?? ''; },
      removeProperty(ad: string) { self.styleVars.delete(ad); },
    };
  }

  get textContent(): string {
    if (this.tag === '#text') return this._text;
    return this.children.map((c) => c.textContent).join('');
  }

  set textContent(v: string) {
    this.children = [];
    if (v !== '' && v !== undefined && v !== null) {
      const t = new El('#text');
      t._text = String(v);
      t.parent = this;
      this.children.push(t);
    }
  }

  append(...ek: El[]) {
    for (const e of ek) {
      if (e.tag === '#fragment') {
        const kopya = [...e.children];
        e.children = [];
        for (const c of kopya) this.append(c);
        continue;
      }
      e.remove();
      e.parent = this;
      this.children.push(e);
    }
  }

  replaceChildren(...yeni: El[]) {
    for (const c of this.children) c.parent = undefined;
    this.children = [];
    this.append(...yeni);
  }

  remove() {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = undefined;
  }

  setAttribute(ad: string, deger: string) {
    this.attrs.set(ad, String(deger));
    if (ad === 'class') this.className = String(deger);
    if (ad === 'id') this.id = String(deger);
    if (ad.startsWith('data-')) {
      const camel = ad.slice(5).replace(/-([a-z])/g, (_, h: string) => h.toUpperCase());
      this.dataset[camel] = String(deger);
    }
  }

  getAttribute(ad: string) {
    if (ad === 'class') return this.className;
    if (ad === 'id') return this.id || null;
    return this.attrs.get(ad) ?? null;
  }

  addEventListener(tur: string, fn: (e?: Record<string, unknown>) => void) {
    const liste = this.dinleyiciler.get(tur) ?? [];
    liste.push(fn);
    this.dinleyiciler.set(tur, liste);
  }

  tetikle(tur: string, olay: Record<string, unknown> = {}) {
    for (const fn of this.dinleyiciler.get(tur) ?? []) {
      fn({ type: tur, target: this, currentTarget: this, preventDefault() {}, ...olay });
    }
  }

  click() { this.tetikle('click'); }
  focus() { this.tetikle('focus'); }

  tum(): El[] {
    return this.children.flatMap((c) => [c, ...c.tum()]);
  }

  querySelectorAll(secici: string): El[] {
    return this.tum().filter((e) => {
      if (secici.startsWith('.')) return e.className.split(/\s+/).includes(secici.slice(1));
      if (secici.startsWith('#')) return e.id === secici.slice(1);
      if (secici.startsWith('[') && secici.endsWith(']')) {
        const ic = secici.slice(1, -1);
        const [k, v] = ic.split('=');
        if (!k) return false;
        const val = e.getAttribute(k) ?? (k.startsWith('data-') ? e.dataset[k.slice(5).replace(/-([a-z])/g, (_, h: string) => h.toUpperCase())] : undefined);
        if (v === undefined) return val !== null && val !== undefined;
        return val === v.replace(/^["']|["']$/g, '');
      }
      return e.tag === secici.toLowerCase();
    });
  }

  querySelector(secici: string): El | null {
    return this.querySelectorAll(secici)[0] ?? null;
  }
}

const eskiDoc = Object.getOwnPropertyDescriptor(globalThis, 'document');
const eskiRaf = Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame');
let belge: EventTarget & { hidden: boolean };

beforeEach(() => {
  belge = Object.assign(new EventTarget(), {
    hidden: false,
    createElement: (tag: string) => new El(tag),
    createElementNS: (_ns: string, tag: string) => new El(tag),
    createTextNode: (metin: string) => { const t = new El('#text'); t._text = String(metin); return t; },
    createDocumentFragment: () => new El('#fragment'),
  });
  Object.defineProperty(globalThis, 'document', { value: belge, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'requestAnimationFrame', { value: (fn: () => void) => { fn(); return 1; }, configurable: true, writable: true });
});

afterEach(() => {
  vi.useRealTimers();
  if (eskiDoc) Object.defineProperty(globalThis, 'document', eskiDoc);
  else Reflect.deleteProperty(globalThis, 'document');
  if (eskiRaf) Object.defineProperty(globalThis, 'requestAnimationFrame', eskiRaf);
  else Reflect.deleteProperty(globalThis, 'requestAnimationFrame');
});

describe('Sayı ve süre biçimlendirme', () => {
  it('büyük sayıları Türkçe biçimde yazar, null asla 0 olmaz', () => {
    expect(sayiBicimle(1_840_000)).toBe('1,84 milyon');
    expect(sayiBicimle(824_000)).toBe('824 bin');
    expect(sayiBicimle(12_400)).toBe('12,4 bin');
    expect(sayiBicimle(0)).toBe('0');
    expect(sayiBicimle(null)).toBe('veri yok');
    expect(sayiBicimle(undefined)).toBe('veri yok');
    expect(sayiBicimle(Number.NaN)).toBe('veri yok');
  });

  it('süreleri ve kalan yenilenme zamanını doğru biçimler', () => {
    expect(sureBicimle(3 * 3_600_000 + 24 * 60_000)).toBe('3 sa 24 dk');
    expect(sureBicimle(45 * 60_000)).toBe('45 dk');
    expect(sureBicimle(0)).toBe('0 dk');
    expect(sureBicimle(null)).toBe('veri yok');

    const simdi = Date.parse('2026-12-29T18:00:00.000Z');
    expect(kalanSureBicimle('2026-12-29T18:42:00.000Z', simdi)).toBe('42 dk');
    expect(kalanSureBicimle('2026-12-29T19:24:00.000Z', simdi)).toBe('1 sa 24 dk');
    expect(kalanSureBicimle('2026-12-31T18:00:00.000Z', simdi)).toBe('2 gün');
    expect(kalanSureBicimle('', simdi)).toBe('');
  });
});

describe('1) Kullanım: 5 saat + haftalık barlar, tempo çizgisi ve sonraki yenilenme', () => {
  const simdi = Date.parse('2026-12-29T18:00:00.000Z');
  const ornekLimitler = {
    claude: {
      mod: 'NORMAL',
      bes: { kullanilan: 68, sifir: '2026-12-29T19:24:00.000Z' },
      hafta: { kullanilan: 81, sifir: '2026-12-31T18:00:00.000Z', gecen: 50 },
      okundu: '2026-12-29T17:58:00.000Z',
    },
    gpt: {
      mod: 'BOL',
      bes: { kullanilan: 27, sifir: '2026-12-29T21:10:00.000Z' },
      hafta: { kullanilan: 36, sifir: '2027-01-01T18:00:00.000Z', gecen: 48 },
      okundu: '2026-12-29T17:58:00.000Z',
    },
    neon: {
      mod: 'SIKI',
      bes: { kullanilan: 89, sifir: '2026-12-29T18:42:00.000Z' },
      hafta: { kullanilan: 53, sifir: '2026-12-30T18:00:00.000Z', gecen: 50 },
      okundu: '2026-12-29T17:58:00.000Z',
    },
  };

  it('haftalık dolgu tempo çizgisini belirgin aşarsa yalnız amber olur', () => {
    expect(tempoAsimiMi(81, 50)).toBe(true);
    expect(tempoAsimiMi(50 + TEMPO_ASIM_ESIGI - 1, 50)).toBe(false);
    expect(tempoAsimiMi(36, 48)).toBe(false);

    const model = kullanimModeliKur(ornekLimitler, { mod: 'simdi', simdi });
    const claudeHafta = model.saglayicilar[0]!.pencereler[1]!;
    const gptHafta = model.saglayicilar[1]!.pencereler[1]!;
    const geminiHafta = model.saglayicilar[2]!.pencereler[1]!;
    expect(claudeHafta.amber).toBe(true);
    expect(gptHafta.amber).toBe(false);
    expect(geminiHafta.amber).toBe(false); // 53 vs 50 (+3 puan) belirgin aşım değil
  });

  it('Sonraki yenilenme yalnız bilinen en yakın yenilenmeyi boşaltır ve tek cümle yazar', () => {
    const model = kullanimModeliKur(ornekLimitler, { mod: 'sonraki', simdi });
    const claudeBes = model.saglayicilar[0]!.pencereler[0]!;
    const claudeHafta = model.saglayicilar[0]!.pencereler[1]!;
    const geminiBes = model.saglayicilar[2]!.pencereler[0]!;

    expect(geminiBes.yenilenir).toBe(true);
    expect(geminiBes.gorunenYuzde).toBe(0);
    // Diğer barlar tahmin edilmez, aynen kalır
    expect(claudeBes.yenilenir).toBe(false);
    expect(claudeBes.gorunenYuzde).toBe(68);
    expect(claudeHafta.gorunenYuzde).toBe(81);

    expect(model.yenilenmeCumlesi).toContain('42 dk sonra Gemini 5 saatlik yenilenir');
    expect(model.yenilenmeCumlesi).toContain('Claude haftalık (%81)');
  });

  it('DOM üzerinde Şimdi / Sonraki yenilenme geçişi barları yerinde günceller ve sökmez', () => {
    const ui = tuketimKur({ simdiAl: () => simdi });
    ui.durumGuncelle({ limitler: ornekLimitler });

    const ilkDolgular = ui.kok.querySelectorAll('.tuketim-bar-dolgu');
    expect(ilkDolgular).toHaveLength(6); // 3 sağlayıcı × 2 pencere
    const tempoCizgileri = ui.kok.querySelectorAll('.tuketim-tempo-cizgi');
    expect(tempoCizgileri).toHaveLength(3);
    expect(tempoCizgileri[0]!.style.left).toBe('50%');

    // İkinci WS güncellemesi aynı DOM düğümlerini korur
    ui.durumGuncelle({ limitler: ornekLimitler });
    expect(ui.kok.querySelectorAll('.tuketim-bar-dolgu')[0]).toBe(ilkDolgular[0]);

    // Sonraki yenilenme düğmesine bas
    const sonrakiDugme = ui.kok.querySelector('[data-kullanim-mod="sonraki"]')!;
    sonrakiDugme.click();
    expect(ui.kullanimMod).toBe('sonraki');
    expect(ui.kok.querySelectorAll('.tuketim-bar-dolgu')[4]!.styleVars.get('--oran')).toBe('0');
    expect(ui.kok.textContent).toContain('42 dk sonra Gemini 5 saatlik yenilenir');

    // Erişilebilirlik metinleri
    const meterlar = ui.kok.querySelectorAll('[role="meter"]');
    expect(meterlar.length).toBeGreaterThanOrEqual(6);
    expect(meterlar[0]!.getAttribute('aria-label')).toContain('Claude 5 saat');
    expect(meterlar[1]!.getAttribute('aria-valuetext')).toContain('tempo aşıldı');
    ui.yokEt();
  });
});

describe('2) Tüketim ve 3) Kazanç: etkileşimler, ayrı ton ve dolar yasağı', () => {
  it('Bugün / 7 gün / 30 gün geçişi, SVG gün seçimi, proje ve kırılım açılışı çalışır', async () => {
    const istek = vi.fn(async (yol: string) => {
      const aralik = new URL(yol, 'https://test.invalid').searchParams.get('aralik') || '7';
      return ornekTuketim(aralik);
    });
    const ui = tuketimKur({ istek });
    ui.gorunurlukAyarla(true);
    await vi.waitFor(() => expect(istek).toHaveBeenCalledWith('/api/tuketim?aralik=7'));

    expect(ui.kok.textContent).toContain('61,5 milyon');
    expect(ui.kok.textContent).toContain('Yeni işlenen');
    expect(ui.kok.textContent).toContain('Önbellekten okunan');
    expect(ui.kok.textContent).toContain('1,51 milyar');
    expect(ui.kok.textContent).toContain('40 şerit');
    // Önbellek ayrı ton özniteliği
    expect(ui.kok.querySelectorAll('[data-ton="onbellek"]').length).toBeGreaterThan(0);
    expect(ui.kok.querySelectorAll('[data-ton="yeni"]').length).toBeGreaterThan(0);

    // SVG gün sütununa tıklayınca o günün sayıları detay şeridine gelir (ilk günde gemini null = veri yok)
    const sutunlar = ui.kok.querySelectorAll('.tuketim-gun-sutun');
    expect(sutunlar).toHaveLength(7);
    sutunlar[0]!.click();
    expect(ui.kok.querySelector('.tuketim-grafik-ayrinti')!.textContent).toContain('Gemini veri yok');

    // Proje satırını aç (0 olan sağlayıcı yazılmaz)
    const projeSatirlari = ui.kok.querySelectorAll('.tuketim-proje-satir');
    const projeSatir = projeSatirlari[0]!;
    expect(projeSatir.getAttribute('aria-expanded')).toBe('false');
    projeSatir.click();
    expect(projeSatir.getAttribute('aria-expanded')).toBe('true');

    // Atlas Peyzaj'da Gemini = 0: ayrıntıda Gemini yazılmamalı
    const atlasOge = ui.kok.querySelectorAll('.tuketim-proje-oge')[3]!;
    expect(atlasOge.querySelector('.tuketim-proje-detay')!.textContent).not.toContain('Gemini');

    // Girdi / çıktı / önbellek ve modeller + Neleri sayıyor? + Hesaba giren işler açılırları
    const tetikler = ui.kok.querySelectorAll('.tuketim-acilir-tetik');
    const kirilimTetik = tetikler[0]!;
    kirilimTetik.click();
    expect(kirilimTetik.getAttribute('aria-expanded')).toBe('true');
    expect(ui.kok.textContent).toContain('Girdi (önbelleksiz)');
    expect(ui.kok.textContent).toContain('Önbelleğe yazılan');
    expect(ui.kok.textContent).toContain('claude-opus-5-5');

    // Kapsam notu açılır "Neleri sayıyor?" olarak durur
    const kapsamTetik = ui.kok.querySelector('[data-kapsam-tetik="true"]')!;
    expect(kapsamTetik.textContent).toContain('Neleri sayıyor?');
    kapsamTetik.click();
    expect(kapsamTetik.getAttribute('aria-expanded')).toBe('true');
    expect(ui.kok.querySelector('.tuketim-not-liste')!.querySelectorAll('li').length).toBeGreaterThanOrEqual(2);

    // Kazanç bölümü: örtüşen çalışma süresi, tek cümle açıklama, iki ince bar, arka token, açılır iş listesi, dolar YOK
    expect(ui.kok.textContent).toContain('Örtüşen çalışma süresi');
    expect(ui.kok.textContent).toContain('3 sa 24 dk');
    expect(ui.kok.textContent).toContain('Aynı anda çalışan ajanların bekletmediği süre.');
    expect(ui.kok.textContent).toContain('Toplam iş süresi');
    expect(ui.kok.textContent).toContain('Gerçekte geçen süre');
    expect(ui.kok.textContent).toContain('Arka ajanlara giden token');
    expect(ui.kok.textContent).not.toMatch(/\$|\bUSD\b|\bdolar\b/i);

    const isListesiTetik = tetikler.at(-1)!;
    isListesiTetik.click();
    expect(isListesiTetik.getAttribute('aria-expanded')).toBe('true');
    expect(ui.kok.querySelectorAll('.tuketim-is-satir').length).toBeGreaterThan(0);

    // Yeni işlenen <-> Önbellek dahil geçişi ve sol eksen payı kontrolü
    ui.kok.querySelector('[data-tuketim-gorunum="tumu"]')!.click();
    const eksenYazilari = ui.kok.querySelectorAll('.tuketim-eksen-yazi');
    const enYuksekY = eksenYazilari.find((e) => /mn|mlr/.test(e.textContent));
    expect(enYuksekY).toBeDefined();
    expect(Number(enYuksekY!.getAttribute('x'))).toBeGreaterThanOrEqual(50);
    expect(eksenSayiBicimle(480_000_000)).toBe('480 mn');
    expect(eksenSayiBicimle(1_550_000_000)).toBe('1,55 mlr');

    // 30 gün aralığına geç
    ui.kok.querySelector('[data-aralik="30"]')!.click();
    await vi.waitFor(() => expect(istek).toHaveBeenCalledWith('/api/tuketim?aralik=30'));
    expect(ui.kok.querySelectorAll('.tuketim-gun-sutun')).toHaveLength(30);

    ui.yokEt();
  });

  it('5 saatlik bar %95 ve üstünde amber olur; bilinen yenilenme varsa çelişen dakika notu gizlenir', () => {
    const simdi = Date.parse('2026-12-29T18:00:00.000Z');
    const model = kullanimModeliKur({
      claude: { mod: 'DUR', bes: { kullanilan: 99, sifir: '2026-12-29T20:00:00.000Z' }, hafta: { kullanilan: 27, gecen: 40 }, okundu: '2026-12-29T17:58:00.000Z' },
      gpt: { mod: 'DUR', bes: { kullanilan: 100, sifir: '2026-12-29T22:33:00.000Z' }, hafta: { kullanilan: 18, gecen: 40 }, okundu: '2026-12-29T17:58:00.000Z', not: 'Codex kotası bitti, 60 dk sonra açılır' },
      neon: { mod: 'NORMAL', bes: { kullanilan: DOLULUK_AMBER_ESIGI - 1 }, hafta: { kullanilan: 20, gecen: 40 }, okundu: '2026-12-29T17:58:00.000Z' },
    }, { mod: 'simdi', simdi });

    expect(model.saglayicilar[0]!.pencereler[0]!.amber).toBe(true);
    expect(model.saglayicilar[1]!.pencereler[0]!.amber).toBe(true);
    expect(model.saglayicilar[1]!.not).not.toContain('60 dk');
    expect(model.saglayicilar[2]!.pencereler[0]!.amber).toBe(false);
  });
});

describe('Altı sınır hâli: boş, hata, taranıyor, tek sağlayıcı, uzun proje adı, 30 günün 25i boş', () => {
  it('boş hâlde null alanlar "veri yok" yazar, 0 uydurmaz', () => {
    const bos = ornekTuketim('7', 'bos');
    const ozet = tuketimOzetiKur(bos);
    expect(ozet.toplam).toBeNull();
    expect(ozet.onbellekOkuma).toBeNull();

    const ui = tuketimKur();
    ui.veriUygula({ durum: { limitler: {} }, tuketim: bos });
    expect(ui.kok.textContent).toContain('Limit verisi yok.');
    expect(ui.kok.textContent).toContain('veri yok');
    expect(ui.kok.textContent).not.toContain('NaN');
    ui.yokEt();
  });

  it('hata hâlinde sakin uyarı ve çalışan Yeniden dene düğmesi gösterir', async () => {
    let deneme = 0;
    const istek = vi.fn(async () => {
      deneme += 1;
      if (deneme === 1) throw new Error('sunucu kapalı');
      return ornekTuketim('7');
    });
    const ui = tuketimKur({ istek });
    ui.gorunurlukAyarla(true);
    await vi.waitFor(() => expect(ui.kok.textContent).toContain('sunucu kapalı'));

    const yeniden = ui.kok.querySelector('.pano-dugme')!;
    expect(yeniden.textContent).toBe('Yeniden dene');
    yeniden.click();
    await vi.waitFor(() => expect(ui.kok.textContent).toContain('61,5 milyon'));
    ui.yokEt();
  });

  it('taranıyor hâlinde "Geçmiş okunuyor · 120/343 dosya" çizgisini ve gelen veriyi gösterir', async () => {
    vi.useFakeTimers();
    const istek = vi.fn(async () => ornekTuketim('7', 'taraniyor'));
    const ui = tuketimKur({ istek, taramaAralikMs: 2000 });
    ui.gorunurlukAyarla(true);
    await vi.advanceTimersByTimeAsync(10);

    const serit = ui.kok.querySelector('.tuketim-tarama')!;
    expect(serit.hidden).toBe(false);
    expect(serit.textContent).toContain('Geçmiş okunuyor · 120/343 dosya');
    expect(ui.kok.textContent).toContain('61,5 milyon');

    // Tarama sürerken sakin yoklama çalışır
    await vi.advanceTimersByTimeAsync(2100);
    expect(istek).toHaveBeenCalledTimes(2);
    ui.yokEt();
  });

  it('tek sağlayıcı hâlinde diğer ikisi "veri yok" olur, arkaToken null ise "veri yok" yazar', () => {
    const tek = ornekTuketim('7', 'tek');
    const ui = tuketimKur();
    ui.veriUygula({
      durum: { limitler: { claude: { mod: 'BOL', bes: { kullanilan: 24 }, hafta: { kullanilan: 40, gecen: 50 } } } },
      tuketim: tek,
    });
    expect(ui.kok.querySelectorAll('.tuketim-saglayici')).toHaveLength(1);
    const payKalemleri = ui.kok.querySelectorAll('.tuketim-pay-kalem');
    expect(payKalemleri[0]!.textContent).toContain('%100');
    expect(payKalemleri[1]!.textContent).toContain('veri yok');
    expect(payKalemleri[2]!.textContent).toContain('veri yok');
    expect(ui.kok.querySelector('.tuketim-kazanc-arka-deger')!.textContent).toBe('veri yok');
    ui.yokEt();
  });

  it('çok uzun proje adı kısaltma sınıfı ve tam title ile taşmadan yerleşir', () => {
    const uzun = ornekTuketim('7', 'uzun');
    const ui = tuketimKur();
    ui.veriUygula({ durum: ornekDurum(), tuketim: uzun });
    const ilkSatir = ui.kok.querySelector('.tuketim-proje-satir')!;
    expect(ilkSatir.title.length).toBeGreaterThan(60);
    expect(ilkSatir.querySelector('.tuketim-kes')).not.toBeNull();
    ui.yokEt();
  });

  it('30 günün 25i boş hâlinde 25 boş iz, 5 dolu sütun ve seyreltilmiş X ekseni çizer', () => {
    const seyrek = ornekTuketim('30', 'seyrek');
    const ui = tuketimKur();
    ui.veriUygula({ durum: ornekDurum(), tuketim: seyrek });

    const sutunlar = ui.kok.querySelectorAll('.tuketim-gun-sutun');
    expect(sutunlar).toHaveLength(30);
    expect(ui.kok.querySelectorAll('.tuketim-gun-bos-iz')).toHaveLength(25);
    expect(xEksenEtiketIndeksleri(30, 390).size).toBeLessThanOrEqual(7);

    // Boş güne tıklayınca veri yok gösterir
    sutunlar[0]!.click();
    expect(ui.kok.querySelector('.tuketim-grafik-ayrinti')!.textContent).toContain('veri yok');
    ui.yokEt();
  });
});

describe('Demo ucu ve tasarım kuralları', () => {
  it('demoEylem GET /api/tuketim sözleşmesine uygun örnek veri döndürür', () => {
    const d = ornekDurum();
    const yanit = demoEylem(d, () => {}, '/api/tuketim?aralik=7');
    expect(yanit).toHaveProperty('aralik');
    expect(yanit).toHaveProperty('tarama');
    expect(yanit).toHaveProperty('saglayicilar');
    expect(yanit).toHaveProperty('gunler');
    expect(yanit).toHaveProperty('projeler');
    expect(yanit).toHaveProperty('modeller');
    expect(yanit).toHaveProperty('kazanc');
    expect(yanit).toHaveProperty('notlar');
  });

  it('tuketim.css prefers-reduced-motion ve backdrop-filter kullanmaz, 13px altı yazı yazmaz', () => {
    const css = readFileSync(new URL('../public/tuketim.css', import.meta.url), 'utf8');
    expect(css).not.toMatch(/prefers-reduced-motion/);
    expect(css).not.toMatch(/backdrop-filter/);
    expect(css).toMatch(/tabular-nums/);
    expect(css).toMatch(/data-hareket=az/);
    for (const m of css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) {
      expect(Number(m[1]), m[0]).toBeGreaterThanOrEqual(13);
    }
  });

  it('app.js Analiz sekmesinde eski Kullanım limitleri bloğunu tekrar göstermez', () => {
    const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
    const bas = app.indexOf('function orkestraAnaliziYaz(');
    const son = app.indexOf('function orkestraSekmeIceriginiYaz(');
    const blok = app.slice(bas, son);
    expect(blok).not.toContain('Kullanım limitleri');
    expect(blok).toContain('tuketimPaneli');
  });
});

describe('Denetim düzeltmeleri (1-3)', () => {
  it('1) 30 gün isteği başarısız olunca önceki 7 günlük veri ve sütunlar ekranda kalmaz', async () => {
    const istek = vi.fn(async (yol: string) => {
      const aralik = new URL(yol, 'https://test.invalid').searchParams.get('aralik') || '7';
      if (aralik === '30') throw new Error('zaman aşımı');
      return ornekTuketim('7');
    });
    const ui = tuketimKur({ istek });
    ui.gorunurlukAyarla(true);
    await vi.waitFor(() => expect(ui.kok.querySelectorAll('.tuketim-gun-sutun')).toHaveLength(7));

    ui.kok.querySelector('[data-aralik="30"]')!.click();
    await vi.waitFor(() => expect(ui.kok.textContent).toContain('zaman aşımı'));

    expect(ui.aralik).toBe('30');
    expect(ui.kok.querySelectorAll('.tuketim-gun-sutun')).toHaveLength(0);
    expect(ui.kok.querySelector('.tuketim-kapsam')!.textContent).toBe('30 gün');
    expect(ui.kok.querySelector('.tuketim-kazanc')!.textContent).toContain('Kazanç hesabı için veri alınamadı.');
    ui.yokEt();
  });

  it('2) Analiz sekmesine dönünce hazır durumdaki tüketim verisi sessizce yenilenir', async () => {
    const istek = vi.fn(async () => ornekTuketim('7'));
    const ui = tuketimKur({ istek });
    ui.gorunurlukAyarla(true);
    await vi.waitFor(() => expect(istek).toHaveBeenCalledTimes(1));

    ui.gorunurlukAyarla(false);
    ui.gorunurlukAyarla(true);
    await vi.waitFor(() => expect(istek).toHaveBeenCalledTimes(2));
    ui.yokEt();
  });

  it('3) Geçmişteki kota yenilenmesi sonraki yenilenme görünümünde gelecekte sayılmaz', () => {
    const simdi = Date.parse('2026-12-29T18:00:00.000Z');
    const model = kullanimModeliKur({
      claude: {
        mod: 'NORMAL',
        bes: { kullanilan: 100, sifir: '2026-12-29T17:00:00.000Z' },
        hafta: { kullanilan: 42, sifir: '2026-12-29T19:00:00.000Z', gecen: 50 },
        okundu: '2026-12-29T17:58:00.000Z',
      },
    }, { mod: 'sonraki', simdi });

    const bes = model.saglayicilar[0]!.pencereler[0]!;
    const hafta = model.saglayicilar[0]!.pencereler[1]!;
    expect(bes.yenilenir).toBe(false);
    expect(bes.gorunenYuzde).toBeNull();
    expect(bes.amber).toBe(false);
    expect(hafta.yenilenir).toBe(true);
    expect(hafta.gorunenYuzde).toBe(0);
    expect(model.yenilenmeCumlesi).not.toContain('5 saatlik yenilenir');
    expect(model.yenilenmeCumlesi).toContain('Claude haftalık yenilenir');
  });

  it('Bölüm 5.6: Kullanım geçmiş pencereyi ölçüm bekleniyor olarak gösterir', () => {
    const ui = tuketimKur({ simdiAl: () => Date.parse('2026-12-30T12:00:00Z') });
    try {
      ui.durumGuncelle({ limitler: { gpt: { mod: 'DUR', not: 'Codex kotası doldu',
        bes: { kullanilan: 100, sifir: '2026-12-30T12:00:00Z' }, hafta: { kullanilan: 25 } } } });
      expect(ui.kok.textContent).toContain('yenilendi, ölçüm bekleniyor');
      expect(ui.kok.textContent).not.toMatch(/%100|doldu/);
    } finally {
      ui.yokEt();
    }
  });

  it('Bölüm 5.10: panel gerçek saati verir; gizliyken duran sayaç gece yarısını kaçırır', () => {
    const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
    expect(app).toMatch(/tuketimKur\(\{ istek, simdiAl: \(\) => Date\.now\(\) \}\)/);
  });

  it('Bölüm 5.10: açık Bugün ekranı gece yarısında yenilenir, gizliyken istek atmaz', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59));
    const istek = vi.fn(async () => ornekTuketim('bugun'));
    const ui = tuketimKur({ istek });
    const gorunurluk = (hidden: boolean) => {
      belge.hidden = hidden;
      belge.dispatchEvent(new Event('visibilitychange'));
    };
    try {
      ui.veriUygula({ tuketim: ornekTuketim('bugun') });
      ui.gorunurlukAyarla(true);
      await vi.advanceTimersByTimeAsync(1000);
      expect(istek.mock.calls).toEqual([['/api/tuketim?aralik=bugun'], ['/api/tuketim?aralik=bugun']]);

      gorunurluk(true);
      vi.setSystemTime(new Date(2027, 0, 1, 23, 59, 59));
      await vi.advanceTimersByTimeAsync(1000);
      expect(istek).toHaveBeenCalledTimes(2);
      gorunurluk(false);
      expect(istek).toHaveBeenCalledTimes(3);

      ui.gorunurlukAyarla(false);
      vi.setSystemTime(new Date(2027, 0, 2, 23, 59, 59));
      await vi.advanceTimersByTimeAsync(1000);
      expect(istek).toHaveBeenCalledTimes(3);
    } finally {
      ui.yokEt();
    }
  });
});
