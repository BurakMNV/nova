import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error Tarayıcı ES modülü (tsconfig allowJs kapalı).
import { acilirMenuKur } from '../public/acilir-menu.js';
// @ts-expect-error Tarayıcı ES modülü (tsconfig allowJs kapalı).
import { demoEylem, ornekDurum } from '../public/demo.js';
// @ts-expect-error Tarayıcı ES modülü (tsconfig allowJs kapalı).
import { hazirAyarKur } from '../public/hazir-ayar.js';
// @ts-expect-error Tarayıcı ES modülü (tsconfig allowJs kapalı).
import { kaynaklarKur } from '../public/kaynaklar.js';

const kok = path.resolve(import.meta.dirname, '..');
const oku = (yol: string) => readFileSync(path.join(kok, yol), 'utf8');

class SahteEl extends EventTarget {
  tagName: string;
  id = '';
  className = '';
  type = '';
  name = '';
  value = '';
  title = '';
  placeholder = '';
  autocomplete = '';
  textContent = '';
  required = false;
  disabled = false;
  hidden = false;
  open = false;
  checked = false;
  maxLength = 0;
  isConnected = true;
  offsetWidth = 0;
  offsetHeight = 0;
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  attrs = new Map<string, string>();
  children: SahteEl[] = [];
  parentElement: SahteEl | null = null;
  rect = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  focused = false;
  focusFn?: () => void;

  constructor(tag: string) {
    super();
    this.tagName = tag.toUpperCase();
  }
  setAttribute(k: string, v: string) { this.attrs.set(k, String(v)); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  removeAttribute(k: string) { this.attrs.delete(k); }
  append(...nodes: Array<SahteEl | { textContent?: string }>) {
    for (const n of nodes) {
      if (n instanceof SahteEl) {
        n.parentElement = this;
        this.children.push(n);
      } else if (n && typeof n.textContent === 'string') {
        this.textContent += n.textContent;
      }
    }
  }
  replaceChildren(...nodes: Array<SahteEl | { textContent?: string }>) {
    for (const c of this.children) c.parentElement = null;
    this.children = [];
    this.textContent = '';
    this.append(...nodes);
  }
  remove() {
    if (!this.parentElement) return;
    this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
    this.parentElement = null;
  }
  contains(hedef: unknown): boolean {
    if (hedef === this) return true;
    return this.children.some((c) => c.contains(hedef));
  }
  focus() {
    this.focused = true;
    this.focusFn?.();
  }
  reset() {
    for (const inp of this.querySelectorAll('input')) inp.value = '';
    for (const ta of this.querySelectorAll('textarea')) ta.value = '';
  }
  showModal() { this.open = true; }
  close() {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event('close'));
  }
  click() {
    if (this.disabled) return;
    this.dispatchEvent(new Event('click', { bubbles: true }));
  }
  getBoundingClientRect() { return this.rect; }
  querySelector(sel: string): SahteEl | null { return this.querySelectorAll(sel)[0] ?? null; }
  querySelectorAll(sel: string): SahteEl[] {
    const out: SahteEl[] = [];
    const esles = (e: SahteEl) => {
      if (sel.startsWith('#')) return e.id === sel.slice(1);
      if (sel.startsWith('.')) return e.className.split(/\s+/).includes(sel.slice(1));
      if (sel.startsWith('input[name="')) {
        const m = sel.match(/^input\[name="([^"]+)"\](:checked)?$/);
        if (!m) return false;
        return e.tagName === 'INPUT' && e.name === m[1] && (!m[2] || e.checked);
      }
      return e.tagName === sel.toUpperCase();
    };
    const gez = (n: SahteEl) => {
      for (const c of n.children) {
        if (esles(c)) out.push(c);
        gez(c);
      }
    };
    gez(this);
    return out;
  }
}

function sahteDomKur(vw = 390, vh = 844) {
  const body = new SahteEl('body');
  let activeElement: SahteEl | null = null;
  const doc = Object.assign(new EventTarget(), {
    body,
    createElement(tag: string) {
      const el = new SahteEl(tag);
      el.focusFn = () => { activeElement = el; };
      return el;
    },
    createElementNS(_ns: string, tag: string) { return new SahteEl(tag); },
    createTextNode(t: string) { return { textContent: String(t) }; },
    getElementById(id: string) { return body.querySelector('#' + id); },
    querySelector(sel: string) { return body.querySelector(sel); },
  }) as EventTarget & {
    body: SahteEl;
    readonly activeElement: SahteEl | null;
    createElement(tag: string): SahteEl;
    createElementNS(ns: string, tag: string): SahteEl;
    createTextNode(t: string): { textContent: string };
    getElementById(id: string): SahteEl | null;
    querySelector(sel: string): SahteEl | null;
  };
  Object.defineProperty(doc, 'activeElement', { get: () => activeElement });
  const win = Object.assign(new EventTarget(), { innerWidth: vw, innerHeight: vh });
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', win);
  vi.stubGlobal('getComputedStyle', () => ({ position: 'absolute' }));
  return { doc, body, win, setActive: (el: SahteEl | null) => { activeElement = el; } };
}

describe('Ara kayıt doğrulamaları: + menüsü, açılır menü konumu, Ctrl+F ızgarası, kaynak geri alma', () => {
  it('Kaynaklar ve Hazır ayarlar alt kutuda ayrı düğme değildir; + menüsünden açılır', () => {
    const html = oku('public/index.html');
    const appJs = oku('public/app.js');
    const kutuJs = oku('public/kutu.js');
    expect(html).not.toContain('id="kaynak-ac"');
    expect(html).not.toContain('id="hazir-ayar-ac"');
    expect(html).toContain('id="gorsel-ekle"');
    expect(appJs).toContain("id: 'komut-ekle-menu'");
    expect(appJs).toContain("ad: 'Kaynaklar'");
    expect(appJs).toContain("ad: 'Hazır ayarlar'");
    expect(kutuJs).not.toContain('gorselDugmesi.addEventListener');
  });

  it('Ctrl+F arama çubuğu sohbet başlığına binmez; ızgarada ayrı satırdadır', () => {
    const sohbetCss = oku('public/nova-sohbet.css');
    const aramaCss = oku('public/arama.css');
    expect(sohbetCss).toContain('grid-template-rows: auto auto minmax(0, 1fr);');
    expect(sohbetCss).toMatch(/#sohbet-ust\s*\{[\s\S]*grid-row:\s*1;/);
    expect(sohbetCss).toMatch(/#sohbet-kaydir\s*\{[\s\S]*grid-row:\s*3;/);
    expect(aramaCss).toMatch(/#sohbet-ara-cubuk\s*\{[^}]*position:\s*relative;[^}]*grid-row:\s*2;/);
    expect(aramaCss).not.toMatch(/#sohbet-ara-cubuk\s*\{[^}]*position:\s*absolute;/);
  });

  it('acilirMenuKur 390 px sol kenarda açılırken menüyü soldan kesmez ve transformOrigin’i sola yaslar', () => {
    const { doc, body } = sahteDomKur(390, 844);
    try {
      const kapsayici = doc.createElement('div');
      body.append(kapsayici);
      const menu = acilirMenuKur({ kapsayici, id: 'test-ekle-menu', etiket: 'Ekle' });
      const menuEl = menu.el as unknown as SahteEl;
      menuEl.offsetWidth = 240;
      menuEl.offsetHeight = 148;
      // Açılış dönüşümü getBoundingClientRect'i kaydırsa bile sabit işaretçi 0,0 verir.
      menuEl.rect = { left: -40, top: 20, right: 200, bottom: 168, width: 240, height: 148 };

      const tetik = doc.createElement('button');
      tetik.rect = { left: 14, top: 760, right: 50, bottom: 796, width: 36, height: 36 };
      body.append(tetik);

      menu.ac(tetik, [{ ad: 'Görsel ekle' }, { ad: 'Kaynaklar' }, { ad: 'Hazır ayarlar' }]);
      expect(menu.acikMi()).toBe(true);
      expect(Number.parseInt(menuEl.style.left ?? '', 10)).toBeGreaterThanOrEqual(12);
      expect(menuEl.style.transformOrigin).toBe('bottom left');
      menu.kapat();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('demo kaynak çıkarma geriAlId döndürür, geri alma tek kullanımlıktır ve çakışmada 409 verir', () => {
    const durum = ornekDurum();
    const cb = vi.fn();
    const ilk = demoEylem(durum, cb, '/api/kaynaklar') as { kaynaklar: Array<{ id: string; yol: string; proje: string }> };
    const hedef = ilk.kaynaklar[0]!;
    const sil = demoEylem(durum, cb, `/api/kaynaklar/${hedef.id}`, undefined, 'DELETE') as { geriAlId: string };
    expect(sil.geriAlId).toEqual(expect.any(String));
    const sonra = demoEylem(durum, cb, '/api/kaynaklar') as { kaynaklar: Array<{ id: string }> };
    expect(sonra.kaynaklar.some((k) => k.id === hedef.id)).toBe(false);

    // Aynı yol tekrar eklenirse geri alma 409 ile reddedilir.
    const yeniden = demoEylem(durum, cb, '/api/kaynaklar', { yol: hedef.yol, proje: hedef.proje }, 'POST') as { kaynak: { id: string } };
    expect(() => demoEylem(durum, cb, '/api/kaynaklar/geri-al', { geriAlId: sil.geriAlId }, 'POST')).toThrow(/zaten kayıtlı/i);
    demoEylem(durum, cb, `/api/kaynaklar/${yeniden.kaynak.id}`, undefined, 'DELETE');

    const geri = demoEylem(durum, cb, '/api/kaynaklar/geri-al', { geriAlId: sil.geriAlId }, 'POST') as { kaynak: { id: string } };
    expect(geri.kaynak.id).toBe(hedef.id);
    expect(() => demoEylem(durum, cb, '/api/kaynaklar/geri-al', { geriAlId: sil.geriAlId }, 'POST')).toThrow(/bulunamadı/i);
  });
});

describe('Son kullanıcı denemesi bulguları (kırmızı → yeşil)', () => {
  it('Hazır ayar Kutuya koy tıklandığında odağı tetik düğmeye geri çalmaz ve panel sekmesindeyse Nova görünümüne geçer', async () => {
    const { doc, body } = sahteDomKur(1440, 900);
    try {
      const tetik = doc.createElement('button');
      tetik.id = 'projeler-hazir-ayar-ac';
      const komut = doc.createElement('textarea');
      komut.id = 'komut-metin';
      body.append(tetik, komut);

      const ayar = {
        id: 'ha-1', ad: 'Hızlı kontrol', model: 'en-uygun', efor: '', calismaModu: 'otomatik',
        izinModu: 'plan', yonerge: 'Kontrol et.', kaynakIds: [], paketAdlari: [], projeSecimi: 'sor',
      };
      const istek = vi.fn(async (yol: string) => {
        if (yol === '/api/hazir-ayarlar') return { revizyon: 1, ayarlar: [ayar] };
        if (yol === '/api/hazir-ayarlar/ha-1/onizle') {
          return { ayar, model: { durum: 'en-uygun', mesaj: 'Otomatik' }, kaynaklar: [], paketler: [], proje: { secimi: 'sor', durum: 'sor', mesaj: 'Sor' }, uyarilar: [] };
        }
        return {};
      });

      const pencere = hazirAyarKur({
        istek,
        klasor: (y: string) => y,
        modellerOku: () => [],
        projelerOku: () => [],
        calismaModuOku: () => 'otomatik',
        kaynakVerileriOku: async () => ({ kaynaklar: [], paketler: {} }),
        kutuyaKoy: () => { komut.focus(); },
      });

      pencere.ac(tetik);
      await vi.waitFor(() => expect(body.querySelector('.kp-satir-ac')).toBeTruthy());
      body.querySelector('.kp-satir-ac')!.click();
      await vi.waitFor(() => expect(doc.getElementById('hazir-ayar-kutuya-koy')).toBeTruthy());
      doc.getElementById('hazir-ayar-kutuya-koy')!.click();

      // Dialog kapandıktan sonra odak komut kutusunda kalmalı, tetik düğmeye dönmemeli.
      expect((doc.getElementById('hazir-ayar-pencere') as SahteEl).open).toBe(false);
      expect(doc.activeElement).toBe(komut);

      // app.js içindeki kutuyaKoy, Projeler/Ajanlar/Analiz sekmesindeyken komut kutusunu görünür kılmalı.
      const appJs = oku('public/app.js');
      const bas = appJs.indexOf('  kutuyaKoy: (onizleme) => {');
      const son = appJs.indexOf('const ekleDugmesi', bas);
      const kod = appJs.slice(bas, son).trim().replace(/^kutuyaKoy: /, '').replace(/,\s*\}\);\s*$/, '');
      const orkestraSekmeAc = vi.fn();
      const kapsam: Record<string, unknown> = {
        aktifOrkestraSekme: 'projeler',
        orkestraSekmeAc,
        yeniIsModu: false, projeSec() {}, taslakHedefiniGecir() {}, taslakModelleri: new Map(), hedefAnahtari: () => 'yeni:P',
        isAyarlari: () => ({}), komutMetin: { value: '', dispatchEvent() {}, focus() {} }, komutuGonder: {},
        dagit: { value: 'otomatik' }, taslagiKaydet() {}, metin() {}, $: () => ({}), Event,
        kutu: { ayarlar: () => ({ mod: 'plan' }), ayarlariYaz() {}, taslakAyarSec() {}, modeller: () => [], baglamEkle() {} },
      };
      const koy = runInNewContext(`(${kod})`, kapsam);
      koy({ ayar });
      expect(orkestraSekmeAc).toHaveBeenCalledWith('orkestra');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Kaynak ekleme formu ve "Bu işe ekle" düğmesi çift tetiklemede isteği yinelemez', async () => {
    const { body } = sahteDomKur(1440, 900);
    try {
      let cozEkle!: (v: unknown) => void;
      let cozKullanim!: (v: unknown) => void;
      const postIstekler: string[] = [];
      const putIstekler: string[] = [];
      const k1 = { id: 'k-1', ad: 'Logo', tur: 'logo', yol: 'D:\\p\\logo.png', proje: 'D:\\p', durum: 'guncel', durumMetni: 'Güncel', kullanimSayisi: 0 };
      const istek = vi.fn((yol: string, govde?: unknown, sec?: { method?: string }) => {
        const yontem = sec?.method || (govde === undefined ? 'GET' : 'POST');
        if (yol === '/api/kaynaklar' && yontem === 'GET') return Promise.resolve({ revizyon: 1, kaynaklar: [k1] });
        if (yol === '/api/baglam-paketleri') return Promise.resolve({ paketler: {} });
        if (yol === '/api/kaynaklar' && yontem === 'POST') {
          postIstekler.push(yol);
          return new Promise((r) => { cozEkle = r; });
        }
        if (yol === '/api/kaynaklar/k-1' && yontem === 'PUT') {
          putIstekler.push(yol);
          return new Promise((r) => { cozKullanim = r; });
        }
        return Promise.resolve({});
      });
      const iseEkle = vi.fn();
      const pencere = kaynaklarKur({
        istek, token: 't', demo: true,
        projelerOku: () => [{ yol: 'D:\\p', ad: 'P' }],
        seciliProjeOku: () => 'D:\\p',
        iseEkle,
        klasor: (y: string) => y,
      });
      pencere.ac(body);
      await vi.waitFor(() => expect(body.querySelector('.kp-satir')).toBeTruthy());

      // Form çift submit (ör. Enter iki kez basılırsa)
      const form = body.querySelector('.kp-form')!;
      form.querySelector('input[name="yol"]')!.value = 'D:\\p\\not.md';
      form.dispatchEvent(new Event('submit'));
      form.dispatchEvent(new Event('submit'));
      expect(postIstekler).toHaveLength(1);
      cozEkle({ revizyon: 2, kaynak: { ...k1, id: 'k-2', ad: 'not.md' } });
      await new Promise((r) => setTimeout(r, 10));

      // "Bu işe ekle" çift tıklama -> kullanım sayacı yalnız 1 kez artmalı
      const ekleBtn = body.querySelector('.kp-eylemler')!.querySelector('button')!;
      ekleBtn.click();
      ekleBtn.click();
      expect(putIstekler).toHaveLength(1);
      cozKullanim({ revizyon: 3, kaynak: { ...k1, kullanimSayisi: 1 } });
      await new Promise((r) => setTimeout(r, 10));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('demo hazır ayar çoğaltma iki kez çalıştırılınca benzersiz ad üretir', () => {
    const durum = ornekDurum();
    const cb = vi.fn();
    const k1 = demoEylem(durum, cb, '/api/hazir-ayarlar/ornek-site-incelemesi/cogalt', {}, 'POST') as { ayar: { ad: string } };
    const k2 = demoEylem(durum, cb, '/api/hazir-ayarlar/ornek-site-incelemesi/cogalt', {}, 'POST') as { ayar: { ad: string } };
    expect(k1.ayar.ad).toBe('Site incelemesi (kopya)');
    expect(k2.ayar.ad).not.toBe(k1.ayar.ad);
  });
});
