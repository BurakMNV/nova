import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error Tarayıcı ES modülüdür (tsconfig allowJs kapalı).
import * as aramaMod from '../public/arama.js';

const {
  turkceSadelestir,
  aramaKaynagiEkle,
  aramaKaynagiKaldir,
  aramaKaynaklari,
  aramaSuz,
  sonSecimleriOku,
  sonSecimEkle,
  aramaKur,
} = aramaMod as {
  turkceSadelestir: (metin: string) => string;
  aramaKaynagiEkle: (ad: string, islev: (sorgu: string, baglam: unknown) => unknown) => () => boolean;
  aramaKaynagiKaldir: (ad: string) => boolean;
  aramaKaynaklari: () => string[];
  aramaSuz: (ogeler: Array<Record<string, unknown>>, sorgu: string, secenekler?: { sinir?: number; bosGrupSinir?: number }) => { toplam: number; ogeler: Array<Record<string, unknown>> };
  sonSecimleriOku: (depo: unknown) => Array<Record<string, unknown>>;
  sonSecimEkle: (depo: unknown, oge: Record<string, unknown>) => Array<Record<string, unknown>>;
  aramaKur: (secenekler: Record<string, unknown>) => {
    ac: (tetik?: unknown) => void;
    kapat: () => boolean;
    acikMi: () => boolean;
    guncelle: () => void;
    hatalar: () => string[];
    yik: () => void;
  };
};

class SahteDugum {
  nodeType = 1;
  tagName: string;
  id = '';
  className = '';
  title = '';
  placeholder = '';
  type = '';
  value = '';
  autocomplete = '';
  spellcheck = false;
  hidden = false;
  disabled = false;
  open = false;
  isConnected = true;
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  attrs = new Map<string, string>();
  children: SahteDugum[] = [];
  parentNode: SahteDugum | null = null;
  listeners = new Map<string, Array<(e: unknown) => void>>();
  private _text = '';
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase();
  }
  get textContent(): string {
    if (this.children.length) return this.children.map((c) => c.textContent).join('');
    return this._text;
  }
  set textContent(v: string) {
    this._text = String(v ?? '');
    this.children = [];
  }
  get childNodes() { return this.children; }
  append(...ogeler: SahteDugum[]) {
    for (const o of ogeler) {
      if (!o) continue;
      if (o.tagName === 'FRAGMENT') {
        this.append(...o.children);
      } else {
        o.parentNode = this;
        this.children.push(o);
      }
    }
  }
  replaceChildren(...ogeler: SahteDugum[]) {
    this.children = [];
    this._text = '';
    this.append(...ogeler);
  }
  setAttribute(k: string, v: string) {
    this.attrs.set(k, String(v));
    if (k === 'id') this.id = String(v);
    if (k === 'class') this.className = String(v);
    if (k === 'open') this.open = true;
  }
  getAttribute(k: string) {
    return this.attrs.get(k) ?? null;
  }
  removeAttribute(k: string) {
    this.attrs.delete(k);
    if (k === 'open') this.open = false;
  }
  hasAttribute(k: string) {
    return this.attrs.has(k);
  }
  addEventListener(tur: string, fn: (e: unknown) => void) {
    const l = this.listeners.get(tur) ?? [];
    l.push(fn);
    this.listeners.set(tur, l);
  }
  removeEventListener(tur: string, fn: (e: unknown) => void) {
    const l = this.listeners.get(tur);
    if (l) this.listeners.set(tur, l.filter((f) => f !== fn));
  }
  tetikle(tur: string, olay: Record<string, unknown> = {}) {
    const e = {
      type: tur,
      target: this,
      currentTarget: this,
      defaultPrevented: false,
      isComposing: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() {},
      ...olay,
    };
    for (const fn of [...(this.listeners.get(tur) ?? [])]) fn(e);
    return e;
  }
  focus() {
    if (aktifBelge) aktifBelge.activeElement = this;
  }
  select() {}
  scrollIntoView() {}
  showModal() { this.open = true; }
  close() {
    this.open = false;
    this.tetikle('close');
  }
  querySelector(secici: string): SahteDugum | null {
    return this.querySelectorAll(secici)[0] ?? null;
  }
  querySelectorAll(secici: string): SahteDugum[] {
    const sonuc: SahteDugum[] = [];
    const tara = (el: SahteDugum) => {
      for (const c of el.children) {
        if (seciciEslesir(c, secici)) sonuc.push(c);
        tara(c);
      }
    };
    tara(this);
    return sonuc;
  }
  closest(secici: string): SahteDugum | null {
    let cur: SahteDugum | null = this;
    while (cur) {
      if (seciciEslesir(cur, secici)) return cur;
      cur = cur.parentNode;
    }
    return null;
  }
}

function seciciEslesir(el: SahteDugum, secici: string): boolean {
  if (secici.startsWith('#')) return el.id === secici.slice(1);
  if (secici.startsWith('.')) return el.className.split(/\s+/).includes(secici.slice(1));
  if (secici === '[role="option"]') return el.getAttribute('role') === 'option';
  return el.tagName === secici.toUpperCase();
}

let aktifBelge: SahteBelge | null = null;
class SahteBelge {
  activeElement: SahteDugum | null = null;
  listeners = new Map<string, Array<(e: unknown) => void>>();
  createElement(tag: string) { return new SahteDugum(tag); }
  createElementNS(_ns: string, tag: string) { return new SahteDugum(tag); }
  createDocumentFragment() { return new SahteDugum('fragment'); }
  addEventListener(tur: string, fn: (e: unknown) => void) {
    const l = this.listeners.get(tur) ?? [];
    l.push(fn);
    this.listeners.set(tur, l);
  }
  removeEventListener(tur: string, fn: (e: unknown) => void) {
    const l = this.listeners.get(tur);
    if (l) this.listeners.set(tur, l.filter((f) => f !== fn));
  }
  tetikle(tur: string, olay: Record<string, unknown> = {}) {
    const e = {
      type: tur,
      target: this.activeElement,
      defaultPrevented: false,
      isComposing: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() {},
      ...olay,
    };
    for (const fn of [...(this.listeners.get(tur) ?? [])]) fn(e);
    return e;
  }
}

function sahteDepo() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
    harita: m,
  };
}

function ortamKur(ek: Record<string, unknown> = {}) {
  const belge = new SahteBelge();
  aktifBelge = belge;
  (globalThis as Record<string, unknown>).document = belge;
  const pencere = new SahteDugum('dialog');
  pencere.id = 'arama-pencere';
  const tetikDugme = new SahteDugum('button');
  tetikDugme.id = 'arama-ac';
  const depo = sahteDepo();

  const ekranAc = vi.fn();
  const projeAc = vi.fn();
  const isAc = vi.fn();
  const oturumAc = vi.fn();
  const komutKoy = vi.fn();
  const istek = vi.fn(async (yol: string) => {
    if (yol.startsWith('/api/oturumlar')) {
      return {
        oturumlar: [
          { sessionId: 's-1', baslik: 'Işıklandırma düzeni', mesaj: 4, durum: 'tamam', kaynak: 'panel', model: 'claude-opus-5-5' },
          { sessionId: 's-2', baslik: 'Şehir haritası incelemesi', mesaj: 7, durum: 'calisiyor', kaynak: 'uygulama', model: 'claude-sonnet-4-6' },
        ],
      };
    }
    if (yol.startsWith('/api/yetenekler')) {
      return {
        skiller: [
          { ad: 'kasif', aciklama: 'Kod akışını salt okuma haritalar.', kaynak: 'nova', tur: 'uzman' },
          { ad: 'hata-ayikla', aciklama: 'Kök nedeni bulur.', kaynak: 'nova', tur: 'skill' },
        ],
      };
    }
    return {};
  });

  const durum = {
    projeler: ['C:\\Projeler\\demo-menu', 'C:\\Projeler\\depo-takip'],
    projeKartlari: [
      { yol: 'C:\\Projeler\\demo-menu', ad: 'Demo Menü', grup: 'kendi' },
      { yol: 'C:\\Projeler\\depo-takip', ad: 'Depo Takip', grup: 'musteri' },
    ],
    isler: [
      { id: 'is-aktif', ajan: 'claude', durum: 'calisiyor', gorev: 'Menü fiyatlarını güncelle', proje: 'C:\\Projeler\\demo-menu', model: 'claude-opus-5-5' },
      { id: 'is-biten', ajan: 'gpt', durum: 'tamam', gorev: 'İstatistik çubuğu testi', proje: 'C:\\Projeler\\demo-menu', model: 'gpt-6.2-sol', ozet: 'Tüm testler geçti.' },
    ],
  };

  const kontrol = aramaKur({
    pencere,
    tetikDugme,
    istek,
    durumAl: () => durum,
    projeYolu: () => 'C:\\Projeler\\demo-menu',
    ekranAc,
    projeAc,
    isAc,
    oturumAc,
    komutKoy,
    depo,
    belge,
    ...ek,
  });

  return { belge, pencere, tetikDugme, depo, kontrol, ekranAc, projeAc, isAc, oturumAc, komutKoy, istek };
}

const temizlikler: Array<() => void> = [];
afterEach(() => {
  while (temizlikler.length) temizlikler.pop()?.();
  for (const ad of aramaKaynaklari()) aramaKaynagiKaldir(ad);
  delete (globalThis as Record<string, unknown>).document;
  aktifBelge = null;
});

describe('Türkçe harf duyarsız eşleşme', () => {
  it('İ/I/ı/i, Ş/ş, Ğ/ğ, Ç/ç, Ö/ö, Ü/ü ve birleşik işaretleri doğru katlar', () => {
    expect(turkceSadelestir('İSTANBUL')).toBe('istanbul');
    expect(turkceSadelestir('IĞDIR')).toBe('igdir');
    expect(turkceSadelestir('Işık Şehir Öğretmen Üçgen')).toBe('isik sehir ogretmen ucgen');
    expect(turkceSadelestir('I\u0307stanbul')).toBe('istanbul');
    expect(turkceSadelestir('ŞİŞLİ ÇÖĞÜŞ')).toBe('sisli cogus');
  });

  it('aramaSuz Türkçe karakter farkı gözetmeden eşleştirir', () => {
    const ogeler = [
      { id: '1', baslik: 'Görev merkezi', alt: 'Sabah brifingi', grup: 'Ekranlar' },
      { id: '2', baslik: 'IŞIKLANDIRMA planı', alt: 'Şube 3', grup: 'Projeler' },
      { id: '3', baslik: 'İstatistik çubuğu', alt: 'Ölçüm raporu', grup: 'Biten işler' },
    ];
    expect(aramaSuz(ogeler, 'gorev').ogeler.map((o) => o.id)).toEqual(['1']);
    expect(aramaSuz(ogeler, 'isiklandirma sube').ogeler.map((o) => o.id)).toEqual(['2']);
    expect(aramaSuz(ogeler, 'İSTATİSTİK cubugu').ogeler.map((o) => o.id)).toEqual(['3']);
    expect(aramaSuz(ogeler, 'ığdır').toplam).toBe(0);
  });
});

describe('5.000 öğede performans (< 50 ms)', () => {
  it('5.000 öğeyi Türkçe çoklu kelime sorgusuyla 50 ms altında süzer', () => {
    const gruplar = ['Oturumlar', 'Çalışan işler', 'Biten işler', 'Projeler', '/ Komutları'];
    const ogeler = Array.from({ length: 5000 }, (_, i) => {
      const baslik = i === 4321
        ? 'Şişli İstatistik Öğretmen Projesi Özel Kayıt'
        : `Görev kaydı #${i} · ${i % 2 === 0 ? 'Çalışan' : 'Tamamlanan'} şerit çıktısı`;
      const alt = `C:\\Projeler\\proje-${i % 80}\\dosya-${i}.ts`;
      const grup = gruplar[i % gruplar.length];
      return {
        id: 'o-' + i,
        baslik,
        alt,
        grup,
        _baslik: turkceSadelestir(baslik),
        _aranir: turkceSadelestir(`${baslik} ${alt} ${grup}`),
      };
    });

    // Isınma geçişi
    aramaSuz(ogeler, 'sisli');

    const bas = performance.now();
    const sonuc = aramaSuz(ogeler, 'sisli istatistik ogretmen');
    const gecenMs = performance.now() - bas;

    expect(sonuc.toplam).toBe(1);
    expect(sonuc.ogeler[0]?.id).toBe('o-4321');
    expect(gecenMs).toBeLessThan(50);

    const basGenis = performance.now();
    const genis = aramaSuz(ogeler, 'tamamlanan serit');
    const gecenGenisMs = performance.now() - basGenis;
    expect(genis.toplam).toBe(2499);
    expect(genis.ogeler.length).toBe(80);
    expect(gecenGenisMs).toBeLessThan(50);
  });
});

describe('Genişletilebilir kaynaklar (aramaKaynagiEkle) ve kapsülleme', () => {
  it('window/globalThis üzerine sızmadan Kaynaklar ve Hazır ayarlar eklenir', async () => {
    const kaynakAc = vi.fn();
    const ayarAc = vi.fn();
    const kaldir1 = aramaKaynagiEkle('Kaynaklar', () => [
      { id: 'k1', baslik: 'Logo paketi', alt: 'assets/nova.svg', ac: kaynakAc },
    ]);
    const kaldir2 = aramaKaynagiEkle('Hazır ayarlar', () => [
      { id: 'h1', baslik: 'Hızlı denetim paketi', alt: 'Bağlam paketi', ac: ayarAc },
    ]);
    temizlikler.push(kaldir1, kaldir2);

    expect('aramaKaynagiEkle' in globalThis).toBe(false);
    expect(aramaKaynaklari()).toEqual(['Kaynaklar', 'Hazır ayarlar']);

    const { pencere, kontrol } = ortamKur();
    temizlikler.push(() => kontrol.yik());
    kontrol.ac();
    await new Promise((r) => setTimeout(r, 10));

    const giris = pencere.querySelector('#arama-giris')!;
    giris.value = 'hazir denetim';
    giris.tetikle('input');
    await new Promise((r) => setTimeout(r, 10));

    const secenekler = pencere.querySelectorAll('[role="option"]');
    expect(secenekler.length).toBe(1);
    expect(secenekler[0]?.textContent).toContain('Hızlı denetim paketi');

    giris.tetikle('keydown', { key: 'Enter' });
    expect(ayarAc).toHaveBeenCalledTimes(1);
    expect(kontrol.acikMi()).toBe(false);
  });

  it('geçersiz kayıt parametrelerini reddeder', () => {
    expect(() => aramaKaynagiEkle('', () => [])).toThrow(TypeError);
    expect(() => aramaKaynagiEkle('Kaynaklar', null as unknown as () => unknown)).toThrow(TypeError);
  });
});

describe('Yarış durumu (race condition)', () => {
  it('yavaş dönen eski istek yeni sorgunun sonucunu asla ezmez', async () => {
    let eskiCoz!: (v: unknown) => void;
    let yeniCoz!: (v: unknown) => void;
    let cagri = 0;

    const kaldir = aramaKaynagiEkle('Uzak kaynak', (sorgu) => {
      cagri++;
      if (sorgu === 'eski') {
        return new Promise((coz) => { eskiCoz = coz; });
      }
      if (sorgu === 'yeni') {
        return new Promise((coz) => { yeniCoz = coz; });
      }
      return [];
    });
    temizlikler.push(kaldir);

    const { pencere, kontrol } = ortamKur({ istek: undefined });
    temizlikler.push(() => kontrol.yik());
    kontrol.ac();

    const giris = pencere.querySelector('#arama-giris')!;
    giris.value = 'eski';
    giris.tetikle('input');
    expect(cagri).toBeGreaterThanOrEqual(2);

    giris.value = 'yeni';
    giris.tetikle('input');

    yeniCoz([{ id: 'y1', baslik: 'Yeni sonuç kaydı', alt: 'taze' }]);
    await new Promise((r) => setTimeout(r, 10));
    expect(pencere.querySelectorAll('[role="option"]').map((el) => el.textContent)).toEqual([
      'Yeni sonuç kaydıtaze',
    ]);

    // Şimdi geç kalan eski istek dönsün: ekrandaki yeni sonucu EZMEMELİ.
    eskiCoz([{ id: 'e1', baslik: 'Eski bayat kayıt', alt: 'bayat' }]);
    await new Promise((r) => setTimeout(r, 10));

    const sonMetinler = pencere.querySelectorAll('[role="option"]').map((el) => el.textContent);
    expect(sonMetinler).toEqual(['Yeni sonuç kaydıtaze']);
    expect(sonMetinler.join(' ')).not.toContain('Eski bayat');
  });
});

describe('Klavye, son 5 seçim, hâller ve güvenlik kuralları', () => {
  it('Ctrl+K açıp kapatır; ok tuşları ve Enter seçim yapar; Esc kapatır', async () => {
    const { belge, pencere, kontrol, ekranAc, komutKoy, istek } = ortamKur();
    temizlikler.push(() => kontrol.yik());

    const acOlay = belge.tetikle('keydown', { key: 'k', ctrlKey: true });
    expect(acOlay.defaultPrevented).toBe(true);
    expect(kontrol.acikMi()).toBe(true);
    await new Promise((r) => setTimeout(r, 10));

    const giris = pencere.querySelector('#arama-giris')!;
    giris.value = '/kasif';
    giris.tetikle('input');
    await new Promise((r) => setTimeout(r, 10));

    const secenekler = pencere.querySelectorAll('[role="option"]');
    expect(secenekler.length).toBe(1);
    expect(secenekler[0]?.getAttribute('aria-selected')).toBe('true');

    // Enter yalnızca komut kutusuna koyar, iş başlatmaz!
    giris.tetikle('keydown', { key: 'Enter' });
    expect(komutKoy).toHaveBeenCalledWith('kasif');
    expect(kontrol.acikMi()).toBe(false);
    expect(istek).not.toHaveBeenCalledWith('/api/komut', expect.anything());

    // Tekrar aç, ok tuşlarıyla gez ve Esc ile kapat
    belge.tetikle('keydown', { key: 'k', ctrlKey: true });
    expect(kontrol.acikMi()).toBe(true);
    await new Promise((r) => setTimeout(r, 10));

    giris.value = 'a';
    giris.tetikle('input');
    await new Promise((r) => setTimeout(r, 10));

    const coklu = pencere.querySelectorAll('[role="option"]');
    expect(coklu.length).toBeGreaterThan(2);
    expect(coklu[0]?.getAttribute('aria-selected')).toBe('true');

    giris.tetikle('keydown', { key: 'ArrowDown' });
    expect(coklu[1]?.getAttribute('aria-selected')).toBe('true');
    expect(giris.getAttribute('aria-activedescendant')).toBe(coklu[1]?.id);

    giris.tetikle('keydown', { key: 'ArrowUp' });
    expect(coklu[0]?.getAttribute('aria-selected')).toBe('true');

    giris.tetikle('keydown', { key: 'ArrowUp' });
    expect(coklu.at(-1)?.getAttribute('aria-selected')).toBe('true');

    giris.tetikle('keydown', { key: 'Escape' });
    expect(kontrol.acikMi()).toBe(false);
    expect(ekranAc).not.toHaveBeenCalled();
  });

  it('son 5 seçimi tekilleştirerek saklar ve boş sorguda en üstte gösterir', async () => {
    const depo = sahteDepo();
    for (let i = 1; i <= 6; i++) {
      sonSecimEkle(depo, { anahtar: 'ekran:' + i, baslik: 'Ekran ' + i, grup: 'Ekranlar', hedef: { tur: 'ekran', id: 'e' + i } });
    }
    const liste = sonSecimleriOku(depo);
    expect(liste.map((k) => k.anahtar)).toEqual(['ekran:6', 'ekran:5', 'ekran:4', 'ekran:3', 'ekran:2']);

    // Var olanı tekrar seçince en başa taşınır
    sonSecimEkle(depo, { anahtar: 'ekran:3', baslik: 'Ekran 3', grup: 'Ekranlar' });
    expect(sonSecimleriOku(depo).map((k) => k.anahtar)).toEqual(['ekran:3', 'ekran:6', 'ekran:5', 'ekran:4', 'ekran:2']);
  });

  it('boş sonuç, hata, yavaş kaynak, çok uzun ad ve XSS metnini güvenle işler', async () => {
    const kaldirHata = aramaKaynagiEkle('Bozuk kaynak', () => Promise.reject(new Error('ağ hatası')));
    const xss = '<img src=x onerror=alert(1)>';
    const uzunAd = 'Çok uzun görev başlığı '.repeat(15).trim();
    const kaldirVeri = aramaKaynagiEkle('Özel', () => [
      { id: 'x1', baslik: xss, alt: uzunAd },
    ]);
    temizlikler.push(kaldirHata, kaldirVeri);

    const { pencere, kontrol } = ortamKur({ istek: undefined });
    temizlikler.push(() => kontrol.yik());
    kontrol.ac();
    await new Promise((r) => setTimeout(r, 15));

    // Hata durumu gösterilir ama diğer sonuçlar çalışmaya devam eder
    const durumSatir = pencere.querySelector('#arama-durum')!;
    expect(durumSatir.hidden).toBe(false);
    expect(durumSatir.textContent).toContain('Bozuk kaynak okunamadı');
    expect(kontrol.hatalar()).toContain('Bozuk kaynak');

    // XSS düz metin olarak basılır (HTML elemanı oluşturulmaz)
    const giris = pencere.querySelector('#arama-giris')!;
    giris.value = 'onerror';
    giris.tetikle('input');
    await new Promise((r) => setTimeout(r, 15));

    expect(pencere.querySelectorAll('img').length).toBe(0);
    const satir = pencere.querySelectorAll('[role="option"]')[0];
    expect(satir?.textContent).toContain(xss);
    expect(satir?.textContent).toContain(uzunAd);

    // 0 sonuç hâli
    giris.value = 'asla-eslesmeyecek-xyz-999';
    giris.tetikle('input');
    await new Promise((r) => setTimeout(r, 15));

    expect(pencere.querySelector('#arama-bos')!.hidden).toBe(false);
    expect(pencere.querySelector('#arama-sayac')!.textContent).toBe('0 sonuç');
  });

  it('yavaş kaynakta yükleniyor bildirir, 0/1/12 öğe hâllerini ve canlı seçim korumasını yönetir', async () => {
    let yavasCoz!: (v: unknown) => void;
    const kaldir = aramaKaynagiEkle('Yavaş kaynak', () => new Promise((coz) => { yavasCoz = coz; }));
    temizlikler.push(kaldir);

    const { pencere, kontrol, oturumAc } = ortamKur();
    temizlikler.push(() => kontrol.yik());
    kontrol.ac();

    const durumSatir = pencere.querySelector('#arama-durum')!;
    // 120 ms eşiğinden sonra yavaş yükleme uyarısı görünür
    await new Promise((r) => setTimeout(r, 145));
    expect(durumSatir.hidden).toBe(false);
    expect(durumSatir.textContent).toContain('Kaynaklar yükleniyor');

    // 12 öğe ile sonuç gelince uyarı kapanır
    yavasCoz(Array.from({ length: 12 }, (_, i) => ({
      id: 'oniki-' + i,
      baslik: `Toplu öğe #${i + 1}`,
      alt: 'Toplu test grubu',
    })));
    await new Promise((r) => setTimeout(r, 15));
    expect(durumSatir.hidden).toBe(true);

    const giris = pencere.querySelector('#arama-giris')!;
    giris.value = 'Toplu öğe';
    giris.tetikle('input');
    yavasCoz(Array.from({ length: 12 }, (_, i) => ({
      id: 'oniki-' + i,
      baslik: `Toplu öğe #${i + 1}`,
      alt: 'Toplu test grubu',
    })));
    await new Promise((r) => setTimeout(r, 15));
    expect(pencere.querySelector('#arama-sayac')!.textContent).toBe('12 sonuç');
    expect(pencere.querySelectorAll('[role="option"]').length).toBe(12);

    // 1 öğe hâli ve oturum model/durum aktarımı
    giris.value = 'Şehir haritası';
    giris.tetikle('input');
    yavasCoz([]);
    await new Promise((r) => setTimeout(r, 15));
    expect(pencere.querySelector('#arama-sayac')!.textContent).toBe('1 sonuç');
    expect(pencere.querySelectorAll('[role="option"]')[0]?.textContent).toContain('Çalışıyor');

    // guncelle() açıkken mevcut seçimi korur
    kontrol.guncelle();
    yavasCoz([]);
    await new Promise((r) => setTimeout(r, 15));
    giris.tetikle('keydown', { key: 'Enter' });
    expect(oturumAc).toHaveBeenCalledWith({
      sessionId: 's-2',
      proje: 'C:\\Projeler\\demo-menu',
      baslik: 'Şehir haritası incelemesi',
      model: 'claude-sonnet-4-6',
    });
  });
});

describe('Denetim düzeltmeleri (7-8)', () => {
  it('7) WS güncellemeleri bekleyen API isteklerini çoğaltmaz, değişmeyen listeyi korur ve yavaş zamanlayıcıyı iptal etmez', async () => {
    let oturumCoz!: (v: unknown) => void;
    let yetenekCoz!: (v: unknown) => void;
    const istek = vi.fn((yol: string) => {
      if (yol.startsWith('/api/oturumlar')) return new Promise((coz) => { oturumCoz = coz; });
      if (yol.startsWith('/api/yetenekler')) return new Promise((coz) => { yetenekCoz = coz; });
      return Promise.resolve({});
    });

    const { pencere, kontrol } = ortamKur({ istek });
    temizlikler.push(() => kontrol.yik());
    kontrol.ac();

    const ilkDugumler = pencere.querySelectorAll('[role="option"]');
    expect(ilkDugumler.length).toBeGreaterThan(0);

    // Açılış yanıtı beklerken iki WS durum güncellemesi gelsin.
    kontrol.guncelle();
    kontrol.guncelle();

    // Aynı proje için yalnızca 1 oturum + 1 yetenek = 2 istek olmalı (6 değil).
    expect(istek).toHaveBeenCalledTimes(2);
    // Sonuçlar değişmediği için liste DOM düğümleri korunmalı.
    expect(pencere.querySelectorAll('[role="option"]')[0]).toBe(ilkDugumler[0]);

    oturumCoz({ oturumlar: [] });
    yetenekCoz({ skiller: [] });
    await new Promise((r) => setTimeout(r, 10));

    // Zamanlayıcı yarışı: ilk sorgu hızlı dönünce ikinci sorgunun "Kaynaklar yükleniyor…" zamanlayıcısını iptal etmemeli.
    let hizliCoz!: (v: unknown) => void;
    let yavasCoz!: (v: unknown) => void;
    const kaldir = aramaKaynagiEkle('Zaman testi', (sorgu) => {
      if (sorgu === 'ilk') return new Promise((coz) => { hizliCoz = coz; });
      if (sorgu === 'ikinci') return new Promise((coz) => { yavasCoz = coz; });
      return [];
    });
    temizlikler.push(kaldir);

    const giris = pencere.querySelector('#arama-giris')!;
    giris.value = 'ilk';
    giris.tetikle('input');
    giris.value = 'ikinci';
    giris.tetikle('input');

    // Eski sorgu hemen çözülsün; güncel sorgunun zamanlayıcısı çalışmaya devam etmeli.
    hizliCoz([]);
    await new Promise((r) => setTimeout(r, 150));

    const durumSatir = pencere.querySelector('#arama-durum')!;
    expect(durumSatir.hidden).toBe(false);
    expect(durumSatir.textContent).toContain('Kaynaklar yükleniyor');

    yavasCoz([]);
    await new Promise((r) => setTimeout(r, 10));
  });

  it('8) Analiz sekmesindeyken /komut seçimi önce komut kutusunun göründüğü Nova sekmesini açar', () => {
    const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
    const bas = app.indexOf('komutKoy(ad) {');
    const son = app.indexOf('});', bas);
    const blok = app.slice(bas, son);
    expect(blok).toContain('orkestraSekmePanel');
    expect(blok).toContain("orkestraSekmeAc('orkestra')");
    expect(blok.indexOf("orkestraSekmeAc('orkestra')")).toBeLessThan(blok.indexOf('komutMetin.focus()'));
  });
});
