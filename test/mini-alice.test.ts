import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error Tarayıcı modülü, sunucuya bağlı değildir.
import { sky } from '../public/sky.js';
// @ts-expect-error Tarayıcı modülü, sunucuya bağlı değildir.
import { yorungeDurumu } from '../public/cekirdek.js';

// Yörüngedeki küçük Nova'ler: her açık iş bir inci küre, üstüne gelince hangi iş olduğu görünür.
class El {
  children: El[] = []; parent?: El; className = ''; _text = ''; type = '';
  dataset: Record<string, string> = {}; attrs = new Map<string, string>(); style: Record<string, string> = {};
  dinleyici = new Map<string, (e?: unknown) => void>();
  classList = { toggle: (c: string, v: boolean) => { const s = new Set(this.className.split(' ').filter(Boolean)); if (v) s.add(c); else s.delete(c); this.className = [...s].join(' '); } };
  constructor(public tag: string) {}
  get textContent(): string { return this._text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v: string) { this._text = String(v); this.children = []; }
  append(...ek: El[]) { for (const e of ek) { e.parent = this; this.children.push(e); } }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); }
  setAttribute(a: string, v: string) { this.attrs.set(a, String(v)); }
  getAttribute(a: string) { return this.attrs.get(a) ?? null; }
  toggleAttribute(a: string, v: boolean) { if (v) this.attrs.set(a, ''); else this.attrs.delete(a); }
  addEventListener(t: string, fn: (e?: unknown) => void) { this.dinleyici.set(t, fn); }
  contains(e: unknown): boolean { return e === this || this.children.some((c) => c.contains(e)); }
  closest() { return { hidden: false }; }
  getBoundingClientRect() { return { width: 800, height: 600 }; }
  getContext() { return new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true }); }
}

let katman: El;
const g = globalThis as Record<string, unknown>;
const anahtarlar = ['document', 'window', 'ResizeObserver', 'IntersectionObserver', 'requestAnimationFrame', 'devicePixelRatio'];
beforeEach(() => {
  const bos = class { observe() {} };
  Object.assign(g, {
    document: { createElement: (t: string) => new El(t), getElementById: () => ({ value: '1', addEventListener() {} }), addEventListener() {}, hidden: false },
    window: { orkestraHareket: { matches: true, addEventListener() {} }, addEventListener() {} },
    ResizeObserver: bos, IntersectionObserver: bos, requestAnimationFrame: () => 1, devicePixelRatio: 1,
  });
  katman = new El('div');
});
afterEach(() => { for (const k of anahtarlar) delete g[k]; });

function kur() {
  return sky({ kutu: new El('div'), tuval: new El('canvas'), katman, sec() {}, altYazi: (j: { durumYazi?: string }) => j.durumYazi || '' });
}

describe('Yörüngedeki küçük Nova\'ler', () => {
  it('her açık iş bir küçük Nova; durumu, ajanı ve işi üstüne gelince görünür', () => {
    const c = kur();
    c.guncelle([
      { id: 'a', ajan: 'claude', gorev: 'Ana sayfa başlığını düzelt', proje: '/p/kuafor', profilDurum: 'calisiyor', durumYazi: 'Dosyaları okuyor' },
      { id: 'b', ajan: 'gpt', gorev: 'Reklam taslağı', proje: '/p/market', profilDurum: 'bekliyor', cakisma: true },
    ]);
    expect(katman.children).toHaveLength(2);
    const [a, b] = katman.children as [El, El];
    expect(a.dataset.state).toBe('calisiyor');
    expect(b.dataset.state).toBe('bekliyor');
    expect(b.attrs.has('data-karar')).toBe(true);
    expect(a.getAttribute('aria-label')).toBe('Claude, Ana sayfa başlığını düzelt, Çalışıyor, kuafor · Dosyaları okuyor');
    a.dinleyici.get('pointerenter')?.({ pointerType: 'mouse' });
    expect(a.getAttribute('aria-expanded')).toBe('true');
    expect(a.textContent).toContain('Ana sayfa başlığını düzelt');
    a.dinleyici.get('pointerleave')?.({ pointerType: 'mouse' });
    expect(a.getAttribute('aria-expanded')).toBe('false');
  });

  it('iş bitince küçük Nova yörüngeden ayrılır; iş yoksa yörünge boş ve sakin', () => {
    const c = kur();
    c.guncelle([{ id: 'a', ajan: 'gemini', gorev: 'x', profilDurum: 'calisiyor' }]);
    c.guncelle([]);
    expect(katman.children).toHaveLength(0);
  });

  it('görünüm nova küre kullanır; hareket azaltılınca animasyon yok', () => {
    const css = readFileSync(new URL('../public/inci.css', import.meta.url), 'utf8');
    const mini = css.slice(css.indexOf('/* Yörüngedeki küçük küreler'));
    expect(mini).toMatch(/\.profil \.yildiz\{[^}]*url\(\.\/kobalt\/nova-v2\.webp\)/);
    for (const kural of mini.match(/[^}]*animation:mini-alice[^}]*/g) ?? []) expect(kural).toContain(':not([data-hareket=az])');
    // Küçük Nova belirgin: en az 24px, koyu+açık çift halka; güneşin arkasındayken de seçilir.
    expect(mini).toMatch(/\.profil \.yildiz\{[^}]*width:24px[^}]*box-shadow:0 0 0 2px #[0-9a-f]+,0 0 0 3\.5px/);
    expect(css).toMatch(/\.profil\.behind:not\(\[aria-expanded=true\]\)\{opacity:\.4;/);
    // Gemini mavi ve mor ajan ışıkları artık küçük Nova'lerde yok.
    expect(mini).not.toMatch(/#92bfff|#d499ff/i);
    const sky = readFileSync(new URL('../public/sky.js', import.meta.url), 'utf8');
    expect(sky).toContain("n.button.dataset.state !== 'calisiyor'");
    expect(sky).not.toMatch(/146, 191, 255|212, 153, 255/);
  });

  it('yörüngede yalnız şu an çalışan ya da karar bekleyen iş döner; boşta bekleyen eski iş dönmez', () => {
    expect(yorungeDurumu({ durum: 'calisiyor' })).toBe('calisiyor');
    expect(yorungeDurumu({ durum: 'bekliyor' }, { kararBekliyor: true })).toBe('bekliyor');
    // Günler önce bitmiş GPT/Gemini denemesi panelde "bekliyor" görünür ama çalışmıyor.
    expect(yorungeDurumu({ durum: 'bekliyor', basladi: '2026-12-12T10:00:00Z' })).toBeUndefined();
    expect(yorungeDurumu({ durum: 'bosta' })).toBeUndefined();
    expect(yorungeDurumu({ durum: 'calisiyor', tur: 'oturum' }, { sessiz: true })).toBeUndefined();
    expect(yorungeDurumu({ durum: 'hata' })).toBeUndefined();
    const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
    expect(app).toContain('yorungeDurumu(is, { kararBekliyor: kararBekliyorMu(is), sessiz: sessizOturum(is) })');
  });
});
