import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error Tarayıcı ES modülüdür (tsconfig allowJs kapalı).
import * as sohbetAraMod from '../public/sohbet-ara.js';
// @ts-expect-error Tarayıcı ES modülüdür (tsconfig allowJs kapalı).
import { seritSadeYaz } from '../public/serit-sade.js';

const { metinEslestir, sohbetAraKur } = sohbetAraMod as {
  metinEslestir: (metin: string, sorgu: string) => Array<{ bas: number; son: number }>;
  sohbetAraKur: (secenekler: Record<string, unknown>) => {
    ac: (baslangic?: string) => boolean;
    kapat: (secenek?: { odakla?: boolean }) => boolean;
    acikMi: () => boolean;
    git: (adim: number) => void;
    tara: (sorgu: string, secenek?: { siraKoru?: boolean; kaydirilsin?: boolean }) => number;
    yenile: (secenek?: { akis?: boolean }) => void;
    durum: () => { acik: boolean; toplam: number; sira: number; sayac: string };
    yik: () => void;
  };
};

class SahteMetin {
  nodeType = 3;
  nodeValue: string;
  parentNode: SahteEl | null = null;
  constructor(yazi: string) {
    this.nodeValue = String(yazi);
  }
  get textContent() { return this.nodeValue; }
  set textContent(v: string) { this.nodeValue = String(v); }
}

class SahteEl {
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
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  childNodes: Array<SahteEl | SahteMetin> = [];
  parentNode: SahteEl | null = null;
  listeners = new Map<string, Array<(e: unknown) => void>>();
  olay?: Record<string, unknown>;
  __aramaIcerik?: string;
  scrollIntoView = vi.fn();
  focus = vi.fn();
  select = vi.fn();

  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase();
  }
  get textContent(): string {
    return this.childNodes.map((c) => c.textContent).join('');
  }
  set textContent(v: string) {
    this.childNodes = [];
    if (v !== '' && v !== null && v !== undefined) {
      const m = new SahteMetin(String(v));
      m.parentNode = this;
      this.childNodes.push(m);
    }
  }
  get children(): SahteEl[] {
    return this.childNodes.filter((c): c is SahteEl => c instanceof SahteEl);
  }
  get firstElementChild(): SahteEl | null {
    return this.children[0] ?? null;
  }
  get lastElementChild(): SahteEl | null {
    for (let i = this.childNodes.length - 1; i >= 0; i--) {
      const c = this.childNodes[i];
      if (c instanceof SahteEl) return c;
    }
    return null;
  }
  hasChildNodes() { return this.childNodes.length > 0; }
  append(...ogeler: Array<SahteEl | SahteMetin>) {
    for (const o of ogeler) {
      if (!o) continue;
      if (o instanceof SahteEl && o.tagName === 'FRAGMENT') {
        this.append(...o.childNodes);
      } else {
        o.parentNode = this;
        this.childNodes.push(o);
      }
    }
  }
  replaceChildren(...ogeler: Array<SahteEl | SahteMetin>) {
    this.childNodes = [];
    this.append(...ogeler);
  }
  replaceChild(yeni: SahteEl | SahteMetin, eski: SahteEl | SahteMetin) {
    const i = this.childNodes.indexOf(eski);
    if (i === -1) return;
    eski.parentNode = null;
    if (yeni instanceof SahteEl && yeni.tagName === 'FRAGMENT') {
      const ekler = [...yeni.childNodes];
      for (const e of ekler) e.parentNode = this;
      this.childNodes.splice(i, 1, ...ekler);
    } else {
      yeni.parentNode = this;
      this.childNodes.splice(i, 1, yeni);
    }
  }
  normalize() {
    const sonuc: Array<SahteEl | SahteMetin> = [];
    for (const c of this.childNodes) {
      const son = sonuc.at(-1);
      if (c instanceof SahteMetin && son instanceof SahteMetin) {
        son.nodeValue += c.nodeValue;
      } else {
        sonuc.push(c);
      }
    }
    this.childNodes = sonuc;
  }
  setAttribute(k: string, v: string) {
    this.attrs.set(k, String(v));
    if (k === 'id') this.id = String(v);
    if (k === 'class') this.className = String(v);
  }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  removeAttribute(k: string) { this.attrs.delete(k); }
  hasAttribute(k: string) { return this.attrs.has(k); }
  addEventListener(tur: string, fn: (e: unknown) => void) {
    const l = this.listeners.get(tur) ?? [];
    l.push(fn);
    this.listeners.set(tur, l);
  }
  removeEventListener(tur: string, fn: (e: unknown) => void) {
    const l = this.listeners.get(tur);
    if (l) this.listeners.set(tur, l.filter((f) => f !== fn));
  }
  dispatchEvent(olay: Record<string, unknown>) {
    const tur = String(olay.type || '');
    for (const fn of [...(this.listeners.get(tur) ?? [])]) fn(olay);
    return true;
  }
  tetikle(tur: string, olay: Record<string, unknown> = {}) {
    const e = {
      type: tur,
      target: this,
      defaultPrevented: false,
      isComposing: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() {},
      ...olay,
    };
    this.dispatchEvent(e);
    return e;
  }
  querySelector(secici: string): SahteEl | null {
    return this.querySelectorAll(secici)[0] ?? null;
  }
  querySelectorAll(secici: string): SahteEl[] {
    const sonuc: SahteEl[] = [];
    const tara = (el: SahteEl) => {
      for (const c of el.childNodes) {
        if (c instanceof SahteEl) {
          if (esles(c, secici)) sonuc.push(c);
          tara(c);
        }
      }
    };
    tara(this);
    return sonuc;
  }
  closest(secici: string): SahteEl | null {
    let cur: SahteEl | null = this;
    while (cur) {
      if (esles(cur, secici)) return cur;
      cur = cur.parentNode;
    }
    return null;
  }
}

function esles(el: SahteEl, secici: string): boolean {
  if (secici === '[hidden]') return el.hidden;
  if (secici === 'dialog[open]') return el.tagName === 'DIALOG' && el.open;
  if (secici === 'mark.sohbet-ara-iz') return el.tagName === 'MARK' && el.className.split(/\s+/).includes('sohbet-ara-iz');
  if (secici.startsWith('#')) return el.id === secici.slice(1);
  if (secici.startsWith('.')) return el.className.split(/\s+/).includes(secici.slice(1));
  return el.tagName === secici.toUpperCase();
}

class SahteBelge {
  documentElement = new SahteEl('html');
  listeners = new Map<string, Array<(e: unknown) => void>>();
  diyalogAcik = false;
  createElement(tag: string) { return new SahteEl(tag); }
  createElementNS(_ns: string, tag: string) { return new SahteEl(tag); }
  createTextNode(yazi: string) { return new SahteMetin(yazi); }
  createDocumentFragment() { return new SahteEl('fragment'); }
  querySelector(secici: string) {
    if (secici === 'dialog[open]' && this.diyalogAcik) return new SahteEl('dialog');
    return null;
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

function sohbetOrtami({ acik = true } = {}) {
  const belge = new SahteBelge();
  const panel = new SahteEl('div');
  panel.id = 'sohbet';
  panel.hidden = !acik;

  const cubuk = new SahteEl('div');
  cubuk.id = 'sohbet-ara-cubuk';
  cubuk.hidden = true;

  const kaydir = new SahteEl('div');
  kaydir.id = 'sohbet-kaydir';

  const icerik = new SahteEl('div');
  icerik.id = 'sohbet-olaylar';

  const gunluk = new SahteEl('div');
  gunluk.id = 'sohbet-gunluk';
  gunluk.hidden = true;

  kaydir.append(gunluk, icerik);
  panel.append(cubuk, kaydir);

  const mesajEkle = (metin: string, ek: { ic?: boolean; tur?: string } = {}) => {
    const satir = new SahteEl('article');
    satir.className = 'sohbet-olay';
    satir.dataset.tur = ek.tur || 'metin';
    if (ek.ic) satir.setAttribute('data-ic', '');
    const p = new SahteEl('p');
    p.textContent = metin;
    satir.append(p);
    icerik.append(satir);
    return satir;
  };

  const kontrol = sohbetAraKur({
    panel,
    kaydir,
    icerik,
    gunluk,
    cubuk,
    acikMi: () => !panel.hidden,
    belge,
  });

  return { belge, panel, cubuk, kaydir, icerik, gunluk, mesajEkle, kontrol };
}

const temizlikler: Array<() => void> = [];
afterEach(() => {
  while (temizlikler.length) temizlikler.pop()?.();
});

describe('metinEslestir Türkçe konum eşleştirme', () => {
  it('İ/I/ı/ş/ğ farkını gözetmeden özgün konumları döndürür', () => {
    const yazi = 'IŞIK ve İSTANBUL ışığı';
    const sonuc = metinEslestir(yazi, 'isik');
    expect(sonuc).toEqual([{ bas: 0, son: 4 }]);
    expect(yazi.slice(sonuc[0]!.bas, sonuc[0]!.son)).toBe('IŞIK');

    const ist = metinEslestir(yazi, 'istanbul');
    expect(yazi.slice(ist[0]!.bas, ist[0]!.son)).toBe('İSTANBUL');
  });

  it('özel regex karakterlerini düz metin olarak eşleştirir', () => {
    const sonuc = metinEslestir('sonuç: (a+b)*[1] tamam', '(a+b)*[1]');
    expect(sonuc).toEqual([{ bas: 7, son: 16 }]);
  });
});

describe('Ctrl+F etkileşim kuralları', () => {
  it('sohbet kapalıyken tarayıcının Ctrl+F davranışına karışmaz', () => {
    const { belge, kontrol, cubuk } = sohbetOrtami({ acik: false });
    temizlikler.push(() => kontrol.yik());

    const olay = belge.tetikle('keydown', { key: 'f', ctrlKey: true });
    expect(olay.defaultPrevented).toBe(false);
    expect(kontrol.acikMi()).toBe(false);
    expect(cubuk.hidden).toBe(true);
  });

  it('üstte açık diyalog varken Ctrl+F sohbet aramasını açmaz', () => {
    const { belge, kontrol } = sohbetOrtami({ acik: true });
    temizlikler.push(() => kontrol.yik());
    belge.diyalogAcik = true;

    const olay = belge.tetikle('keydown', { key: 'f', ctrlKey: true });
    expect(olay.defaultPrevented).toBe(false);
    expect(kontrol.acikMi()).toBe(false);
  });

  it('açık sohbette 1/8 sayacı, Enter/Shift+Enter gezinme ve Esc kapatma çalışır', () => {
    const { belge, cubuk, kaydir, icerik, mesajEkle, kontrol } = sohbetOrtami({ acik: true });
    temizlikler.push(() => kontrol.yik());

    for (let i = 1; i <= 8; i++) {
      mesajEkle(`Fiyat satırı ${i} doğrulandı.`);
    }

    const ac = belge.tetikle('keydown', { key: 'f', ctrlKey: true });
    expect(ac.defaultPrevented).toBe(true);
    expect(kontrol.acikMi()).toBe(true);

    const giris = cubuk.querySelector('#sohbet-ara-giris')!;
    giris.value = 'fiyat';
    giris.tetikle('input');

    expect(kontrol.durum()).toMatchObject({ acik: true, toplam: 8, sira: 0, sayac: '1/8' });

    // Enter -> 2/8
    giris.tetikle('keydown', { key: 'Enter' });
    expect(kontrol.durum()).toMatchObject({ sira: 1, sayac: '2/8' });

    // Shift+Enter -> 1/8 -> tekrar Shift+Enter -> 8/8 (başa/sona sarar)
    giris.tetikle('keydown', { key: 'Enter', shiftKey: true });
    expect(kontrol.durum().sayac).toBe('1/8');
    giris.tetikle('keydown', { key: 'Enter', shiftKey: true });
    expect(kontrol.durum().sayac).toBe('8/8');

    // Enter 8/8'den 1/8'e sarar
    giris.tetikle('keydown', { key: 'Enter' });
    expect(kontrol.durum().sayac).toBe('1/8');

    // Esc kapatır ve tüm mark izlerini temizler
    giris.tetikle('keydown', { key: 'Escape' });
    expect(kontrol.acikMi()).toBe(false);
    expect(icerik.querySelectorAll('mark.sohbet-ara-iz').length).toBe(0);
    expect(kaydir.focus).toHaveBeenCalled();
  });
});

describe('Kapalı (katlanmış) adımları açma', () => {
  it('gizli iç adımı (data-ic) ve tembel araç detayını (<details>) açar, Esc ile geri kapatır', () => {
    const { icerik, cubuk, kontrol } = sohbetOrtami({ acik: true });
    temizlikler.push(() => kontrol.yik());

    // 1) Katlanmış iç adım + tembel araç <details>
    const satir = new SahteEl('article');
    satir.className = 'sohbet-olay';
    satir.setAttribute('data-ic', '');
    satir.olay = {
      tur: 'arac',
      arac: { ad: 'Grep', ozet: 'src/menu.ts', girdi: 'fiyat', cikti: 'Özel şifre değil: ŞİŞLİ menü fiyatı 120' },
    };
    const detay = new SahteEl('details');
    detay.className = 'sohbet-arac';
    const ozet = new SahteEl('summary');
    ozet.textContent = 'Grep · src/menu.ts';
    const govde = new SahteEl('div');
    govde.className = 'sohbet-arac-govde';
    detay.append(ozet, govde);
    detay.addEventListener('toggle', () => {
      if (detay.open && !govde.hasChildNodes()) {
        const pre = new SahteEl('pre');
        pre.textContent = String((satir.olay!.arac as { cikti: string }).cikti);
        govde.append(pre);
      }
    });
    satir.append(detay);
    icerik.append(satir);

    // 2) Tembel ayrıntılı rapor <details>
    const raporSatir = new SahteEl('article');
    raporSatir.className = 'sohbet-olay';
    const raporDetay = new SahteEl('details');
    raporDetay.className = 'sohbet-rapor-tam';
    raporDetay.__aramaIcerik = 'Tam raporda gizli Şişli detayı bulunur.';
    const raporGovde = new SahteEl('div');
    raporDetay.append(new SahteEl('summary'), raporGovde);
    raporDetay.addEventListener('toggle', () => {
      if (raporDetay.open && !raporGovde.hasChildNodes()) {
        const p = new SahteEl('p');
        p.textContent = raporDetay.__aramaIcerik!;
        raporGovde.append(p);
      }
    });
    raporSatir.append(raporDetay);
    icerik.append(raporSatir);

    // 3) Kullanıcının zaten açtığı details (kapanmamalı!)
    const kullaniciDetay = new SahteEl('details');
    kullaniciDetay.open = true;
    const kp = new SahteEl('p');
    kp.textContent = 'Şişli açık detay';
    kullaniciDetay.append(kp);
    icerik.append(kullaniciDetay);

    kontrol.ac();
    const giris = cubuk.querySelector('#sohbet-ara-giris')!;
    giris.value = 'sisli';
    giris.tetikle('input');

    expect(kontrol.durum().toplam).toBe(3);
    expect(kontrol.durum().sayac).toBe('1/3');
    expect(satir.hasAttribute('data-arama-acik')).toBe(true);
    expect(detay.open).toBe(true);
    expect(raporDetay.open).toBe(true);

    // Kapatınca otomatik açılanlar kapanır, kullanıcının açık bıraktığı açık kalır
    kontrol.kapat();
    expect(satir.hasAttribute('data-arama-acik')).toBe(false);
    expect(detay.open).toBe(false);
    expect(raporDetay.open).toBe(false);
    expect(kullaniciDetay.open).toBe(true);
  });
});

describe('Akan yanıt (streaming) ve XSS güvenliği', () => {
  it('akan yanıtta yeni parçalar geldikçe bozulmadan eşleşmeleri günceller', async () => {
    const { panel, cubuk, icerik, kontrol } = sohbetOrtami({ acik: true });
    temizlikler.push(() => kontrol.yik());

    const akan = new SahteEl('article');
    akan.className = 'sohbet-olay';
    akan.setAttribute('data-akiyor', '');
    const p = new SahteEl('p');
    p.textContent = 'İlk fiyat satırı geldi.';
    akan.append(p);
    icerik.append(akan);

    kontrol.ac();
    const giris = cubuk.querySelector('#sohbet-ara-giris')!;
    giris.value = 'fiyat';
    giris.tetikle('input');
    expect(kontrol.durum().sayac).toBe('1/1');

    // Akan yanıt DOM'u yeniler (sohbet.js replaceChildren davranışı)
    const p2 = new SahteEl('p');
    p2.textContent = 'İlk fiyat satırı geldi. İkinci fiyat ve üçüncü FİYAT da eklendi.';
    akan.replaceChildren(p2);
    panel.dispatchEvent({ type: 'sohbet:guncellendi', detail: { akis: true } });

    await new Promise((r) => setTimeout(r, 80));
    expect(kontrol.durum()).toMatchObject({ toplam: 3, sira: 0, sayac: '1/3' });
    expect(icerik.querySelectorAll('mark.sohbet-ara-iz').length).toBe(3);

    // Sonuç bulunamadığında 0/0 gösterir
    giris.value = 'bulunmayan-ifade';
    giris.tetikle('input');
    expect(kontrol.durum().sayac).toBe('0/0');
  });

  it('kullanıcı metnindeki HTML etiketlerini düz metin olarak işler', () => {
    const { cubuk, icerik, mesajEkle, kontrol } = sohbetOrtami({ acik: true });
    temizlikler.push(() => kontrol.yik());

    mesajEkle('Örnek <script>alert(1)</script> metni');
    kontrol.ac();
    const giris = cubuk.querySelector('#sohbet-ara-giris')!;
    giris.value = 'script';
    giris.tetikle('input');

    expect(kontrol.durum().toplam).toBe(2);
    expect(icerik.querySelectorAll('script').length).toBe(0);
  });
});

describe('Denetim düzeltmeleri (9-10)', () => {
  it('9) Sohbet araması şerit özetini ve tembel ayrıntılı raporu tarar', () => {
    const { belge, panel, cubuk, kaydir, icerik, gunluk, kontrol } = sohbetOrtami({ acik: true });
    temizlikler.push(() => kontrol.yik());

    // Şerit alanı sohbet-olaylar ile kardeş düğüm olarak eklenir.
    const eskiDoc = Object.getOwnPropertyDescriptor(globalThis, 'document');
    Object.defineProperty(globalThis, 'document', { value: belge, configurable: true, writable: true });
    try {
      const serit = new SahteEl('div');
      serit.id = 'sohbet-serit';
      serit.className = 'sohbet-serit';
      kaydir.append(serit);

      const rapor = [
        'DURUM: tamam',
        'YAPILAN: Özet bölümünde benzersiz zümrüt sözcüğü var.',
        'DEĞİŞEN DOSYALAR: public/sohbet-ara.js',
        'SORULAR: Ayrıntılı raporda gizli yakut detayı bulunur.',
      ].join('\n\n');

      seritSadeYaz(serit, {
        is: { id: 'neon-ara-1', ajan: 'neon', model: 'gemini-4-neon-high', durum: 'tamam', degisen: ['safir-dosya.js'], basladi: '2026-12-29T18:00:00.000Z', bitti: '2026-12-29T18:05:00.000Z' },
        raporMetin: rapor,
        raporOzetiFn: () => ({ ozet: 'Özet bölümünde benzersiz zümrüt sözcüğü var.', durum: 'tamam' }),
        bicimle: (metin: string) => { const p = new SahteEl('p'); p.textContent = metin; return p; },
      });

      kontrol.ac();
      const giris = cubuk.querySelector('#sohbet-ara-giris')!;

      // Şerit özetindeki benzersiz sözcük bulunmalı (rapor açılmadan).
      giris.value = 'safir';
      giris.tetikle('input');
      expect(kontrol.durum().toplam).toBe(1);
      expect(serit.querySelector('details')!.open).toBe(false);

      // Özet + tam rapor ikisinde de geçen sözcük her iki yerde bulunur.
      giris.value = 'zümrüt';
      giris.tetikle('input');
      expect(kontrol.durum().toplam).toBe(2);

      // Yalnız tembel rapor gövdesindeki sözcük de otomatik açılıp bulunmalı.
      giris.value = 'yakut';
      giris.tetikle('input');
      expect(kontrol.durum().toplam).toBe(1);
      expect(serit.querySelector('details')!.open).toBe(true);

      // Kapatınca izler şerit yüzeyinden de temizlenmeli ve otomatik açılan rapor kapanmalı.
      kontrol.kapat();
      expect(serit.querySelectorAll('mark.sohbet-ara-iz').length).toBe(0);
      expect(serit.querySelector('details')!.open).toBe(false);
    } finally {
      if (eskiDoc) Object.defineProperty(globalThis, 'document', eskiDoc);
      else Reflect.deleteProperty(globalThis, 'document');
    }

    const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
    expect(app).toContain("serit: $('sohbet-serit')");
  });

  it('10) Sohbet başlığında dokunmatik cihazlar için erişilebilir Sohbette ara düğmesi vardır ve aramayı açar', () => {
    const { belge, panel, cubuk, kaydir, icerik, gunluk } = sohbetOrtami({ acik: true });
    const tetik = new SahteEl('button');
    tetik.id = 'sohbet-ara-ac';
    const kontrol = sohbetAraKur({
      panel,
      kaydir,
      icerik,
      gunluk,
      cubuk,
      tetik,
      acikMi: () => !panel.hidden,
      belge,
    });
    temizlikler.push(() => kontrol.yik());

    expect(kontrol.acikMi()).toBe(false);
    tetik.tetikle('click');
    expect(kontrol.acikMi()).toBe(true);
    expect(cubuk.hidden).toBe(false);

    const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
    const ustBas = html.indexOf('id="sohbet-ust"');
    const ustSon = html.indexOf('id="sohbet-ara-cubuk"', ustBas);
    const ustBlok = html.slice(ustBas, ustSon);
    expect(ustBlok).toContain('id="sohbet-ara-ac"');
    expect(ustBlok).toContain('aria-label="Sohbette ara"');

    const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
    expect(app).toContain("tetik: $('sohbet-ara-ac')");
  });
});
