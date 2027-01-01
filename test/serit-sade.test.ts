import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { defterKatla, seritBasligiCoz } from '../src/server/kaynaklar/defter.ts';
import { DurumMerkezi } from '../src/server/durum.ts';
import type { Is } from '../src/shared/model.ts';
// @ts-expect-error Tarayıcı ES modülü
import { sohbetKur } from '../public/sohbet.js';
// @ts-expect-error Tarayıcı ES modülü
import { saatBulunmaEki, seritDurumCumlesi, seritSonAdimiOzetle } from '../public/serit-sade.js';

const geciciKlasorler: string[] = [];

afterEach(() => {
  while (geciciKlasorler.length > 0) {
    rmSync(geciciKlasorler.pop()!, { recursive: true, force: true });
  }
});

class SahteEl {
  tag: string;
  id = '';
  className = '';
  hidden = false;
  open = false;
  title = '';
  tabIndex = 0;
  scrollTop = 0;
  scrollHeight = 100;
  clientHeight = 100;
  _text = '';
  children: SahteEl[] = [];
  parent?: SahteEl;
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  listeners = new Map<string, Array<(e?: Record<string, unknown>) => void>>();

  constructor(tag = 'div') {
    this.tag = tag.toLowerCase();
  }

  get textContent(): string {
    if (this.tag === '#text') return this._text;
    return this.children.map((c) => c.textContent).join('');
  }

  set textContent(v: string) {
    this.children = [];
    if (v !== '' && v !== undefined && v !== null) {
      const t = new SahteEl('#text');
      t._text = String(v);
      t.parent = this;
      this.children.push(t);
    }
  }

  get firstChild(): SahteEl | null { return this.children[0] ?? null; }
  get firstElementChild(): SahteEl | null { return this.children.find((c) => c.tag !== '#text') ?? null; }
  get lastElementChild(): SahteEl | null { return [...this.children].reverse().find((c) => c.tag !== '#text') ?? null; }
  get nextElementSibling(): SahteEl | null {
    if (!this.parent) return null;
    const i = this.parent.children.indexOf(this);
    return this.parent.children.slice(i + 1).find((c) => c.tag !== '#text') ?? null;
  }

  hasChildNodes() { return this.children.length > 0; }
  contains(node: unknown): boolean { return node === this || this.children.some((c) => c.contains(node)); }
  remove() {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = undefined;
  }
  append(...ogeler: SahteEl[]) {
    for (const o of ogeler) {
      if (o.tag === '#fragment') {
        const k = [...o.children];
        o.children = [];
        for (const c of k) this.append(c);
        continue;
      }
      o.remove();
      o.parent = this;
      this.children.push(o);
    }
  }
  prepend(...ogeler: SahteEl[]) {
    for (const o of [...ogeler].reverse()) {
      o.remove();
      o.parent = this;
      this.children.unshift(o);
    }
  }
  before(...ogeler: SahteEl[]) {
    if (!this.parent) return;
    const i = this.parent.children.indexOf(this);
    for (const o of ogeler) {
      o.remove();
      o.parent = this.parent;
      this.parent.children.splice(i, 0, o);
    }
  }
  insertBefore(yeni: SahteEl, ref: SahteEl | null) {
    yeni.remove();
    yeni.parent = this;
    if (!ref) { this.children.push(yeni); return; }
    const i = this.children.indexOf(ref);
    if (i < 0) this.children.push(yeni);
    else this.children.splice(i, 0, yeni);
  }
  replaceChildren(...ogeler: SahteEl[]) {
    for (const c of this.children) c.parent = undefined;
    this.children = [];
    this.append(...ogeler);
  }
  setAttribute(k: string, v: string) {
    this.attrs.set(k, String(v));
    if (k === 'class') this.className = String(v);
    if (k === 'id') this.id = String(v);
    if (k.startsWith('data-')) this.dataset[k.slice(5)] = String(v);
  }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  hasAttribute(k: string) { return this.attrs.has(k); }
  toggleAttribute(k: string, force?: boolean) {
    const varMi = this.attrs.has(k);
    const sonraki = force === undefined ? !varMi : Boolean(force);
    if (sonraki) this.attrs.set(k, '');
    else this.attrs.delete(k);
    return sonraki;
  }
  addEventListener(tur: string, fn: (e?: Record<string, unknown>) => void) {
    const l = this.listeners.get(tur) ?? [];
    l.push(fn);
    this.listeners.set(tur, l);
  }
  click() {
    for (const fn of this.listeners.get('click') ?? []) fn({ type: 'click', target: this, preventDefault() {} });
  }
  focus() {}
  scrollIntoView() {}
  dispatchEvent() {}
  classList = {
    toggle: () => {},
    add: () => {},
    remove: () => {},
    contains: () => false,
  };
  tum(): SahteEl[] {
    return this.children.flatMap((c) => [c, ...c.tum()]);
  }
  querySelectorAll(sel: string): SahteEl[] {
    return this.tum().filter((e) => {
      if (sel.startsWith('.')) return e.className.split(/\s+/).includes(sel.slice(1));
      if (sel.startsWith('#')) return e.id === sel.slice(1);
      return e.tag === sel.toLowerCase();
    });
  }
  querySelector(sel: string) { return this.querySelectorAll(sel)[0] ?? null; }
}

function sohbetOrtamiKur(istekFn: (yol: string) => Promise<unknown>, limitler?: Record<string, unknown>) {
  const eskiDoc = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const eskiRaf = Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame');
  const eskiCaf = Object.getOwnPropertyDescriptor(globalThis, 'cancelAnimationFrame');
  const eskiRO = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');

  const ogeler = new Map<string, SahteEl>();
  const $ = (id: string) => {
    let el = ogeler.get(id);
    if (!el) {
      el = new SahteEl('div');
      el.id = id;
      ogeler.set(id, el);
    }
    return el;
  };
  const icerik = new SahteEl('div');
  icerik.className = 'sohbet-icerik';
  $('sohbet-kaydir').append(icerik);
  icerik.append($('sohbet-todo'), $('sohbet-bilgi'), $('sohbet-gunluk'), $('sohbet-olaylar'), $('sohbet-soru'), $('sohbet-dusunuyor'));
  $('sohbet').append($('sohbet-ust'), $('sohbet-kaydir'), $('sohbet-yeni'), $('sohbet-duyuru'));
  $('sohbet-todo').append($('sohbet-todo-liste'));
  $('sohbet-ust').append($('sohbet-baslik'), $('sohbet-ekip'), $('sohbet-sira'), $('sohbet-ayrinti'), $('sohbet-durdur'), $('sohbet-geri-al'));
  $('sohbet-olcum').append($('sohbet-baglam'), $('sohbet-maliyet'));

  Object.defineProperty(globalThis, 'document', {
    value: {
      createElement: (t: string) => new SahteEl(t),
      createTextNode: (m: string) => { const n = new SahteEl('#text'); n._text = String(m); return n; },
      activeElement: null,
    },
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'requestAnimationFrame', { value: (fn: () => void) => { fn(); return 1; }, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'cancelAnimationFrame', { value: () => {}, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'ResizeObserver', { value: class { observe() {} disconnect() {} }, configurable: true, writable: true });

  const sohbet = sohbetKur({
    $,
    istek: istekFn,
    bicimle: (metin: string) => { const p = new SahteEl('p'); p.textContent = metin; return p; },
    soruYaz: () => {},
    hataMesaji: (_s: unknown, y: string) => y,
    limitlerAl: () => limitler,
  });

  const temizle = () => {
    if (eskiDoc) Object.defineProperty(globalThis, 'document', eskiDoc); else Reflect.deleteProperty(globalThis, 'document');
    if (eskiRaf) Object.defineProperty(globalThis, 'requestAnimationFrame', eskiRaf); else Reflect.deleteProperty(globalThis, 'requestAnimationFrame');
    if (eskiCaf) Object.defineProperty(globalThis, 'cancelAnimationFrame', eskiCaf); else Reflect.deleteProperty(globalThis, 'cancelAnimationFrame');
    if (eskiRO) Object.defineProperty(globalThis, 'ResizeObserver', eskiRO); else Reflect.deleteProperty(globalThis, 'ResizeObserver');
  };

  return { sohbet, $, temizle };
}

describe('HATA A: Arka şerit başlığı, kota durumu ve sade ekran', () => {
  const simdi = Date.parse('2026-12-29T18:00:00.000Z');

  it('talimat gibi görünen gorev alanı yerine brief HEDEF/GOAL cümlesini, yoksa şerit adını kısa başlık yapar', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-serit-baslik-'));
    geciciKlasorler.push(dir);
    const briefYolu = path.join(dir, 'tuketim-ui.brief.md');
    writeFileSync(
      briefYolu,
      'ŞERİT SÖZLEŞMESİ\n---\nÖnce .orkestra/pano.md ve docs/TASARIM-CAM.md oku.\nGOAL: Analiz ekranında günlük kullanım grafiğini çiz. Ayrıntılar aşağıda.\n',
      'utf8',
    );

    const isler = defterKatla([
      JSON.stringify({
        t: '2026-12-29T17:50:00.000Z',
        tur: 'basla',
        id: 'neon-tuketim-ui-2618',
        ajan: 'neon',
        model: 'gemini-4-neon-high',
        rol: 'kod',
        gorev: 'Önce .orkestra/pano.md, .orkestra/rapor-fikir.md oku. Rapor Türkçe; sonunda PANO: ve DERS: satırları.',
        proje: dir,
        brief: briefYolu,
        pid: 1111,
      }),
      JSON.stringify({
        t: '2026-12-29T17:52:00.000Z',
        tur: 'basla',
        id: 'gpt-sema-2816',
        ajan: 'gpt',
        model: 'gpt-6.3-astra',
        rol: 'kod',
        gorev: 'Önce .orkestra/pano.md, .orkestra/rapor-fikir.md oku.',
        proje: dir,
        pid: 2222,
      }),
    ], { simdi, pidYasiyor: () => true, dosyaVar: () => false, logOku: () => [] });

    const tuketimIs = isler.find((i) => i.id === 'neon-tuketim-ui-2618')!;
    const semaIs = isler.find((i) => i.id === 'gpt-sema-2816')!;

    expect(tuketimIs.gorev).not.toContain('.orkestra/pano.md');
    expect(tuketimIs.gorev).toContain('Analiz ekranında günlük kullanım grafiğini çiz');
    expect(semaIs.gorev).toBe('Şema');
  });

  it('limitle duran şerit (cikis 9 / durum kota) hata veya başarısız değil kota olarak görünür', () => {
    const isler = defterKatla([
      JSON.stringify({
        t: '2026-12-29T17:30:00.000Z',
        tur: 'basla',
        id: 'neon-arama-3193',
        ajan: 'neon',
        model: 'gemini-4-neon-high',
        rol: 'kod',
        gorev: 'Arama ekle',
        proje: 'C:/Projeler/oz-arama',
      }),
      JSON.stringify({
        t: '2026-12-29T17:40:00.000Z',
        tur: 'bitir',
        id: 'neon-arama-3193',
        cikis: 9,
        durum: 'kota',
        degisen: ['public/arama.js'],
      }),
    ], { simdi, dosyaVar: () => false });

    expect(isler[0]?.durum).toBe('kota');

    const merkez = new DurumMerkezi({
      config: { projeKokleri: [], bitenSaat: 48 },
      baskanlar: () => [],
      baskanCanliMi: () => false,
      defterIsleri: () => isler,
      oturumIsleri: () => [],
      limitler: () => ({}),
      plan: () => undefined,
    });
    const durum = merkez.anlik(simdi);
    expect(durum.uyarilar.some((u) => u.tur === 'serit-basarisiz' && u.isId === 'neon-arama-3193')).toBe(false);
    expect(durum.uyarilar.some((u) => u.tur === 'limit' && u.ajan === 'gemini')).toBe(true);
    merkez.kapat();
  });

  it('şerit açıldığında varsayılan görünümde ham günlük gizlidir, sade özet görünür; ham günlük yalnız Ayrıntılar açılınca gelir', async () => {
    const hamSatirlar = [
      'apply_patch public/sohbet.js',
      '@@ -10,3 +10,5 @@',
      '+const soru = {',
      'Test Files  2 passed (2)',
      'Tests       14 passed (14)',
    ];
    const is: Is = {
      id: 'gpt-sema-2816',
      ajan: 'gpt',
      tur: 'serit',
      model: 'gpt-6.2-sol',
      rol: 'kod',
      gorev: 'Önce .orkestra/pano.md oku.',
      proje: 'C:/Projeler/oz-sema',
      durum: 'kota',
      cikis: 9,
      basladi: '2026-12-29T17:50:00.000Z',
      bitti: '2026-12-29T17:56:00.000Z',
      degisen: ['public/sema.js', 'public/sema.css'],
      sonSatirlar: hamSatirlar,
    };

    const { sohbet, $, temizle } = sohbetOrtamiKur(
      async (yol) => {
        if (yol.endsWith('/akis')) return { etkinlik: hamSatirlar.map((metin, i) => ({ id: String(i), metin })) };
        return { metin: '' };
      },
      { gpt: { mod: 'DUR', bes: { kullanilan: 100, sifir: '2026-12-29T21:14:00.000Z' }, hafta: { kullanilan: 40 }, okundu: '2026-12-29T17:56:00.000Z' } },
    );
    try {
      sohbet.sec({ isId: is.id, proje: is.proje, baslik: is.gorev, is, serit: true });
      await sohbet.yenile();

      // Varsayılan görünümde ham kod farkı görünmez, sade kart görünür.
      expect($('sohbet-gunluk').hidden).toBe(true);
      const seritAlani = $('sohbet-kaydir').querySelector('.sohbet-serit');
      expect(seritAlani).not.toBeNull();
      expect(seritAlani!.hidden).toBe(false);
      expect(seritAlani!.textContent).toContain('Limit doldu');
      expect(seritAlani!.textContent).toContain('2 dosya');
      expect(seritAlani!.textContent).not.toContain('+const soru = {');
      expect($('sohbet-baslik').textContent).not.toContain('.orkestra/pano.md');

      // Ayrıntılar açılınca ham günlük görünür.
      $('sohbet-ayrinti').click();
      expect($('sohbet-gunluk').hidden).toBe(false);
      expect($('sohbet-gunluk').textContent).toContain('+const soru = {');
    } finally {
      temizle();
    }
  });

  it('seritBasligiCoz tüm başlık kurallarını tek işlevde uygular; seritDurumCumlesi ve seritSonAdimiOzetle uydurma yapmaz', () => {
    expect(seritBasligiCoz({ gorev: 'GOAL: Görev çubuğu simgesini düzelt. Ayrıntı.', id: 'gpt-simge-1' }))
      .toBe('Görev çubuğu simgesini düzelt');
    expect(seritBasligiCoz({ gorev: 'Önce docs/TASARIM-CAM.md oku.', id: 'neon-tuketim-ui-99', briefMetni: 'HEDEF: Kullanım grafiğini yenile.' }))
      .toBe('Kullanım grafiğini yenile');
    expect(seritBasligiCoz({ gorev: 'TASK: .orkestra/pano.md oku', id: 'gpt-sema-2816' })).toBe('Şema');
    expect(seritBasligiCoz({ gorev: 'Ürün kartı bileşeni', id: 'gpt-kart-1' })).toBe('Ürün kartı bileşeni');

    expect(saatBulunmaEki('00:14')).toBe("'te");
    expect(saatBulunmaEki('00:20')).toBe("'de");
    expect(saatBulunmaEki('00:30')).toBe("'da");
    expect(saatBulunmaEki('00:40')).toBe("'ta");

    const simdi = Date.parse('2026-12-29T18:00:00.000Z');
    expect(seritDurumCumlesi({ durum: 'calisiyor', basladi: '2026-12-29T17:54:00.000Z' }, undefined, simdi)).toBe('Çalışıyor, 6 dk');
    expect(seritDurumCumlesi({ durum: 'kota', cikis: 9, ajan: 'gpt' }, undefined, simdi)).toBe('Limit doldu');
    // Bulgu 20(b): haftalık limit doluyken 5 saatlik değil haftalık açılış saati gösterilir.
    const besSaatSifir = '2026-12-29T19:15:00.000Z';
    const haftaSifir = '2027-01-02T09:30:00.000Z';
    const haftaSaati = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(Date.parse(haftaSifir));
    expect(seritDurumCumlesi(
      { durum: 'kota', cikis: 9, ajan: 'gpt' },
      { gpt: { mod: 'DUR', bes: { kullanilan: 12, sifir: besSaatSifir }, hafta: { kullanilan: 100, sifir: haftaSifir } } },
      simdi,
    )).toBe(`Limit doldu, ${haftaSaati}${saatBulunmaEki(haftaSaati)} açılıyor`);
    expect(seritDurumCumlesi({ durum: 'tamam', basladi: '2026-12-29T17:50:00.000Z', bitti: '2026-12-29T17:55:00.000Z' }, undefined, simdi)).toBe('Bitti · 5 dk');

    expect(seritSonAdimiOzetle(['apply_patch public/app.js', 'Tests  12 passed (12)']))
      .toBe('Dosya değiştirdi (app.js) · Test çalıştırdı: 12 test geçti');
    expect(seritSonAdimiOzetle(['+const a = 1;', '@@ -1,2 +1,2 @@'])).toBe('');
  });
});

describe('Denetim düzeltmeleri (4-5)', () => {
  it('4) Şerit sohbetinde açık Ayrıntılı rapor WS durum güncellemesinde kapanmaz ve düğüm korunur', async () => {
    const uzunRapor = [
      'DURUM: tamam',
      'YAPILAN: Özet cümlesi burada yer alır.',
      'DEĞİŞEN DOSYALAR: public/serit-sade.js',
      'SORULAR: yok',
    ].join('\n\n');
    const is: Is = {
      id: 'gemini-rapor-acik',
      ajan: 'gemini',
      tur: 'serit',
      model: 'gemini-4-neon-high',
      rol: 'kod',
      gorev: 'Rapor denemesi',
      proje: 'C:/Projeler/oz-duzelt',
      durum: 'tamam',
      basladi: '2026-12-29T17:50:00.000Z',
      bitti: '2026-12-29T17:56:00.000Z',
      raporVar: true,
      sonSatirlar: ['Tests  4 passed (4)'],
    };

    const { sohbet, $, temizle } = sohbetOrtamiKur(async (yol) => {
      if (yol.endsWith('/akis')) return { etkinlik: [{ id: '1', metin: 'Tests  4 passed (4)' }] };
      if (yol.endsWith('/rapor')) return { metin: uzunRapor };
      return { metin: '' };
    });

    try {
      sohbet.sec({ isId: is.id, proje: is.proje, baslik: is.gorev, is, serit: true });
      await sohbet.yenile();

      const seritAlani = $('sohbet-kaydir').querySelector('.sohbet-serit')!;
      const details = seritAlani.querySelector('details')!;
      expect(details).not.toBeNull();

      details.open = true;
      for (const fn of details.listeners.get('toggle') ?? []) fn({ type: 'toggle', target: details });

      // Aynı veriyle WS durum güncellemesi gelsin: açık details düğümü korunmalı.
      sohbet.durum({ ...is });
      const sonrakiDetails = seritAlani.querySelector('details')!;
      expect(sonrakiDetails).toBe(details);
      expect(sonrakiDetails.open).toBe(true);

      // Süre veya değişen alanı değişse bile aynı işin açık details düğümü ve açık durumu korunmalı.
      sohbet.durum({ ...is, degisen: ['public/serit-sade.js'] });
      const guncelDetails = seritAlani.querySelector('details')!;
      expect(guncelDetails).toBe(details);
      expect(guncelDetails.open).toBe(true);
    } finally {
      temizle();
    }
  });

  it('5) Salt okunur diff --git çıktısı dosya değişikliği değil inceleme olarak özetlenir', () => {
    const diffCiktisi = [
      'diff --git a/public/app.js b/public/app.js',
      '--- a/public/app.js',
      '+++ b/public/app.js',
      '@@ -1,3 +1,3 @@',
    ];
    const ozet = seritSonAdimiOzetle(diffCiktisi);
    expect(ozet).not.toContain('Dosya değiştirdi');
    expect(ozet).toBe('Proje dosyalarını inceledi');

    // Doğrulanmış degisen boşsa yazma satırı bile dosya değiştirdi iddiası üretmez.
    expect(seritSonAdimiOzetle(['apply_patch public/app.js'], { degisen: [] })).not.toContain('Dosya değiştirdi');
  });
});
