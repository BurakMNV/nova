import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const kok = path.resolve(import.meta.dirname, '..');
const indexHtml = readFileSync(path.join(kok, 'public', 'index.html'), 'utf8');
const appJs = readFileSync(path.join(kok, 'public', 'app.js'), 'utf8');
const kobaltSahneJs = readFileSync(path.join(kok, 'public', 'kobalt-sahne.js'), 'utf8');
const gunesJs = readFileSync(path.join(kok, 'public', 'gunes.js'), 'utf8');
const kobaltCss = readFileSync(path.join(kok, 'public', 'kobalt.css'), 'utf8');
const inciCss = readFileSync(path.join(kok, 'public', 'inci.css'), 'utf8');

class SahteEleman {
  tagName: string;
  id = '';
  className = '';
  title = '';
  value = '';
  hidden = false;
  tabIndex = 0;
  textContent = '';
  open = false;
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  classes = new Set<string>();
  children: SahteEleman[] = [];
  parent: SahteEleman | null = null;
  scrollTop = 0;
  classList = {
    add: (ad: string) => this.classes.add(ad),
    remove: (ad: string) => this.classes.delete(ad),
    contains: (ad: string) => this.classes.has(ad),
  };
  constructor(tagName = 'div') {
    this.tagName = tagName.toUpperCase();
  }
  get parentElement() { return this.parent; }
  get childElementCount() { return this.children.length; }
  get firstElementChild(): SahteEleman | null { return this.children[0] ?? null; }
  append(...ogeler: SahteEleman[]) {
    for (const o of ogeler) {
      if (o.tagName === 'FRAGMENT') {
        this.append(...o.children);
      } else {
        o.parent = this;
        this.children.push(o);
      }
    }
  }
  replaceChildren(...ogeler: SahteEleman[]) {
    this.children = [];
    this.append(...ogeler);
  }
  setAttribute(ad: string, deger: string) { this.attrs.set(ad, deger); }
  getAttribute(ad: string) { return this.attrs.get(ad) ?? null; }
  removeAttribute(ad: string) { this.attrs.delete(ad); }
  scrollIntoView() {}
  querySelector(secici: string): SahteEleman | null {
    return this.querySelectorAll(secici)[0] ?? null;
  }
  querySelectorAll(secici: string): SahteEleman[] {
    const sonuc: SahteEleman[] = [];
    const tara = (el: SahteEleman) => {
      for (const c of el.children) {
        const esles =
          (secici === '[role="option"]' && c.getAttribute('role') === 'option') ||
          (secici === 'details' && c.tagName === 'DETAILS');
        if (esles) sonuc.push(c);
        tara(c);
      }
    };
    tara(this);
    return sonuc;
  }
  closest(secici: string): SahteEleman | null {
    let cur: SahteEleman | null = this;
    while (cur) {
      if (secici === '.proje-bolum' && cur.className.split(' ').includes('proje-bolum')) return cur;
      if (secici === 'details:not([open])' && cur.tagName === 'DETAILS' && !cur.open) return cur;
      cur = cur.parent;
    }
    return null;
  }
}

function projeSeciciOrtamiKur(kayitliProje: string | null = null) {
  const depo = new Map<string, string>();
  if (kayitliProje !== null) depo.set('orkestra-proje', kayitliProje);
  const elemanlar = new Map<string, SahteEleman>();
  const $ = (id: string) => {
    let el = elemanlar.get(id);
    if (!el) {
      el = new SahteEleman();
      el.id = id;
      elemanlar.set(id, el);
    }
    return el;
  };
  const proje = $('proje');
  const projePaneli = $('proje-panel');
  projePaneli.hidden = true;
  const projeListeKutusu = $('proje-liste');
  const projeAraKap = new SahteEleman('div');
  const projeAra = $('proje-ara');
  projeAraKap.append(projeAra);

  const projeDegisti = vi.fn();
  const parcalar = [
    appJs.slice(appJs.indexOf('const TUM_BILGISAYAR'), appJs.indexOf('let projeGruplari')),
    appJs.slice(appJs.indexOf('function oku(anahtar)'), appJs.indexOf('function kayitliAciklar(')),
    appJs.slice(appJs.indexOf('function dugum('), appJs.indexOf('function hataGoster(')),
    appJs.slice(appJs.indexOf('function klasor('), appJs.indexOf('function modelKatalogKaydi(')),
    appJs.slice(appJs.indexOf('function projeYolu('), appJs.indexOf('async function istek(')),
  ].join('\n');

  const baglam = {
    $,
    proje,
    projePaneli,
    projeListeKutusu,
    projeAra,
    projeGruplari: [{ id: 'diger', ad: 'Tüm projeler' }],
    seciliProje: '',
    projeSecenekleri: new Map<string, string>(),
    projeEtiketleri: new Map<string, string>(),
    projeListesi: [] as string[],
    projeKartlari: [] as Array<{ yol: string; ad: string; grup: string; sonT?: string }>,
    projeAramasi: '',
    etkinProjeSatiri: undefined as SahteEleman | undefined,
    localStorage: {
      getItem: (k: string) => depo.get(k) ?? null,
      setItem: (k: string, v: string) => { depo.set(k, String(v)); },
    },
    document: {
      createElement: (tag: string) => new SahteEleman(tag),
      createDocumentFragment: () => new SahteEleman('fragment'),
    },
    orkestraAktifPanoGuncelle: () => {},
    projeDegisti,
  };

  const api = runInNewContext(
    parcalar +
      "\nseciliProje = oku('proje') || ''; projeEtiketYaz(seciliProje); projeYoluGoster();" +
      '\n({ projeSec, projeYolu, projePaneliniAc, projePaneliniYaz, projeleriGuncelle, projeSatirlari, projeEtiketi, ara: (q) => { projeAramasi = q; projePaneliniYaz(); } })',
    baglam,
  );
  return { api, $, depo, projeDegisti };
}

describe('1. Örnek düğmeleri tamamen kaldırıldı', () => {
  it('app.js ve kobalt.css içinde nova-ornek-cipler ve örnek düğme metinleri kalmaz', () => {
    expect(appJs).not.toContain('nova-ornek-cipler');
    expect(appJs).not.toContain('nova-ornek-cip');
    expect(appJs).not.toContain('Kodu incele');
    expect(appJs).not.toContain('Hata bul');
    expect(kobaltCss).not.toContain('nova-ornek-cipler');
    expect(kobaltCss).not.toContain('nova-ornek-cip');
  });
});

describe('2. Yazarken ve odaklanırken Nova büyümez, kaymaz, parlamaz', () => {
  it('komut-metin input olayı WebGL ink artışını, .writing sınıfını ve kutu/gönder animasyonlarını tetiklemez', () => {
    expect(kobaltSahneJs).not.toMatch(/getElementById\(['"]komut-metin['"]\)/);
    expect(gunesJs).not.toContain("classList.add('writing')");
    expect(gunesJs).not.toContain("const field=$('komut-metin')");
    expect(gunesJs).not.toMatch(/komut-gonder['"]\)\.animate/);
  });

  it('CSS focus-within ve .writing kuralları kutuyu kaydırmaz veya parlatmaz; küre paneli kutu yüksekliğinden bağımsızdır', () => {
    expect(inciCss).not.toContain('#komut:focus-within');
    expect(inciCss).not.toContain('#komut.writing');
    expect(inciCss).not.toContain('@keyframes ink');
    expect(kobaltCss).not.toContain('#komut.writing');
    expect(kobaltCss).not.toContain('#komut:focus-within::before');
    expect(kobaltCss).not.toContain('#komut:focus-within::after');
    expect(inciCss).toMatch(/\.inci \.uygulama #cekirdek-panel\{position:absolute;[^}]*cqh/);
  });

  it('konuşma, dinleme, çalışma ve teslim hareketleri korunur', () => {
    expect(kobaltSahneJs).toContain("window.addEventListener('orkestra:nabiz'");
    expect(kobaltSahneJs).toContain("window.addEventListener('orkestra:teslim'");
    expect(kobaltCss).toContain('#cekirdek[data-ses=dinliyor] #alice-konus::after');
    expect(kobaltCss).toContain('#cekirdek[data-ses=konusuyor] #alice-konus::after');
    expect(gunesJs).toContain('launchSendBeam()');
  });
});

describe('3. Klasör seçmeden (Tüm bilgisayar) çalışma', () => {
  it('index.html varsayılan etiket olarak Tüm bilgisayar ve açıklayıcı title taşır', () => {
    expect(indexHtml).toContain('<span id="proje-etiket" class="proje-etiket kes">Tüm bilgisayar</span>');
    expect(indexHtml).toContain('title="Klasör seçmen gerekmez. İstersen buradan bir proje seç."');
    expect(indexHtml).not.toContain('>Proje seç</span>');
  });

  it('app.js Önce bir proje seç engelini kaldırmıştır ve boş proje ile /api/komut gönderir', () => {
    expect(appJs).not.toContain("hataGoster(komutHata,'Önce bir proje seç.')");
    expect(appJs).toContain("return await istek('/api/komut', { proje: yol || ''");
  });

  it('proje seçici en üstte Tüm bilgisayar gösterir, projeden geri döner ve yenilemede seçimi hatırlar', () => {
    const ilk = projeSeciciOrtamiKur(null);
    expect(ilk.$('proje-etiket').textContent).toBe('Tüm bilgisayar');
    expect(ilk.$('proje').title).toBe('Klasör seçmen gerekmez. İstersen buradan bir proje seç.');
    expect(ilk.$('proje').dataset.bos).toBe('true');

    ilk.api.projeleriGuncelle({
      projeKartlari: [
        { yol: 'C:\\Projeler\\ornek', ad: 'Ornek', grup: 'diger' },
        { yol: 'C:\\Projeler\\kafe', ad: 'Kafe', grup: 'diger' },
      ],
    });
    ilk.api.projePaneliniAc();
    const satirlar = ilk.api.projeSatirlari();
    expect(satirlar[0].id).toBe('proje-secenek-tum');
    expect(satirlar[0].dataset.yol).toBe('');
    expect(satirlar[0].getAttribute('aria-selected')).toBe('true');
    expect(satirlar[0].children[0].children[0].textContent).toBe('Tüm bilgisayar');

    // Proje seç -> ardından Tüm bilgisayar'a geri dön
    ilk.api.projeSec('C:\\Projeler\\ornek');
    expect(ilk.api.projeYolu()).toBe('C:\\Projeler\\ornek');
    expect(ilk.$('proje-etiket').textContent).toBe('Ornek');
    expect(ilk.depo.get('orkestra-proje')).toBe('C:\\Projeler\\ornek');

    ilk.api.projeSec('');
    expect(ilk.api.projeYolu()).toBe('');
    expect(ilk.$('proje-etiket').textContent).toBe('Tüm bilgisayar');
    expect(ilk.$('proje').title).toBe('Klasör seçmen gerekmez. İstersen buradan bir proje seç.');
    expect(ilk.$('proje').dataset.bos).toBe('true');
    expect(ilk.depo.get('orkestra-proje')).toBe('');

    // Yenileme simülasyonu: boş seçim hatırlanır
    const yenilenen = projeSeciciOrtamiKur(ilk.depo.get('orkestra-proje') ?? null);
    expect(yenilenen.api.projeYolu()).toBe('');
    expect(yenilenen.$('proje-etiket').textContent).toBe('Tüm bilgisayar');

    // Projeli yenileme simülasyonu: proje hatırlanır
    const projeli = projeSeciciOrtamiKur('C:\\Projeler\\kafe');
    expect(projeli.api.projeYolu()).toBe('C:\\Projeler\\kafe');
    expect(projeli.$('proje-etiket').textContent).toBe('kafe');
  });
});
