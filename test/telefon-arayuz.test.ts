import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { telefonHtml, telefonJs } from '../src/server/telefon-pilot-ui.ts';

const kok = path.resolve(import.meta.dirname, '..');
const sozlukKaynak = readFileSync(path.join(kok, 'public/dil-en.js'), 'utf8');
const dilKaynak = readFileSync(path.join(kok, 'public/dil.js'), 'utf8');
const kurulumKaynak = readFileSync(path.join(kok, 'public/kurulum.js'), 'utf8');

class SahteDugum {
  tagName: string;
  id = '';
  className = '';
  hidden = false;
  disabled = false;
  required = false;
  checked = false;
  open = false;
  tabIndex = -1;
  type = '';
  name = '';
  value = '';
  placeholder = '';
  rows = 0;
  scrollHeight = 100;
  clientHeight = 100;
  scrollTop = 0;
  dataset: Record<string, string> = {};
  attrs: Record<string, string> = {};
  children: SahteDugum[] = [];
  parent: SahteDugum | null = null;
  listeners: Record<string, Array<(e: unknown) => unknown>> = {};
  _text = '';
  _kaydirKontrol?: () => void;
  _parca?: unknown;
  classList = {
    set: new Set<string>(),
    toggle: (ad: string, acik?: boolean) => {
      if (acik === undefined) {
        if (this.classList.set.has(ad)) this.classList.set.delete(ad);
        else this.classList.set.add(ad);
      } else if (acik) this.classList.set.add(ad);
      else this.classList.set.delete(ad);
    },
  };

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }

  get textContent(): string {
    if (this.children.length) return this.children.map((c) => c.textContent).join('');
    return this._text;
  }
  set textContent(v: string) {
    this.children = [];
    this._text = String(v ?? '');
  }

  get isConnected(): boolean {
    let n: SahteDugum | null = this;
    while (n.parent) n = n.parent;
    return n.tagName === 'BODY';
  }
  closest(secici: string): SahteDugum | null {
    if (secici !== '[hidden]') return null;
    let n: SahteDugum | null = this;
    while (n) {
      if (n.hidden || 'hidden' in n.attrs) return n;
      n = n.parent;
    }
    return null;
  }

  setAttribute(k: string, v: string) {
    this.attrs[k] = String(v);
    if (k === 'id') this.id = String(v);
    if (k === 'hidden') this.hidden = true;
  }
  getAttribute(k: string) {
    return this.attrs[k] ?? null;
  }
  removeAttribute(k: string) {
    delete this.attrs[k];
    if (k === 'open') this.open = false;
    if (k === 'hidden') this.hidden = false;
  }
  append(...nodes: Array<SahteDugum | string>) {
    for (const n of nodes) {
      if (typeof n === 'string') {
        this._text += n;
        continue;
      }
      if (!n) continue;
      if (n.parent) n.remove();
      n.parent = this;
      this.children.push(n);
    }
  }
  insertBefore(node: SahteDugum, ref: SahteDugum | null) {
    if (node.parent) node.remove();
    node.parent = this;
    const idx = ref ? this.children.indexOf(ref) : -1;
    if (idx >= 0) this.children.splice(idx, 0, node);
    else this.children.push(node);
  }
  replaceChildren(...nodes: SahteDugum[]) {
    for (const c of this.children) c.parent = null;
    this.children = [];
    this._text = '';
    this.append(...nodes);
  }
  remove() {
    if (!this.parent) return;
    const i = this.parent.children.indexOf(this);
    if (i >= 0) this.parent.children.splice(i, 1);
    this.parent = null;
  }
  addEventListener(tur: string, fn: (e: unknown) => unknown) {
    (this.listeners[tur] ||= []).push(fn);
  }
  dispatch(tur: string, extra: Record<string, unknown> = {}) {
    const olay = { preventDefault() {}, ...extra };
    for (const fn of this.listeners[tur] || []) fn(olay);
  }
  click() {
    if (this.disabled) return;
    this.dispatch('click');
  }
  focus() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
  querySelectorAll(secici: string): SahteDugum[] {
    const out: SahteDugum[] = [];
    const gez = (d: SahteDugum) => {
      for (const c of d.children) {
        if (secici === 'button' && c.tagName === 'BUTTON') out.push(c);
        else if (secici === 'pre' && c.tagName === 'PRE') out.push(c);
        else if (secici === 'input' && c.tagName === 'INPUT') out.push(c);
        else if (secici === 'form' && c.tagName === 'FORM') out.push(c);
        else if (secici === 'li' && c.tagName === 'LI') out.push(c);
        else if (secici === 'span' && c.tagName === 'SPAN') out.push(c);
        else if (secici.startsWith('.') && c.className.split(/\s+/).includes(secici.slice(1))) out.push(c);
        else if (secici === 'input[name="mod"]:checked' && c.tagName === 'INPUT' && c.name === 'mod' && c.checked) out.push(c);
        gez(c);
      }
    };
    gez(this);
    return out;
  }
  querySelector(secici: string): SahteDugum | null {
    return this.querySelectorAll(secici)[0] || null;
  }
}

function ortamKur(opts: {
  hash?: string;
  ua?: string;
  token?: string;
  bekleyen?: Record<string, unknown>;
  preYukseklik?: { scrollHeight: number; clientHeight: number };
  fetchFn: (yol: string, init?: RequestInit) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;
}) {
  const byId = new Map<string, SahteDugum>();
  const kokDugum = new SahteDugum('body');
  const idList: Array<[string, string]> = [
    ['kabuk', 'div'], ['durum-satir', 'p'], ['tekrar-cubuk', 'div'],
    ['tekrar-dene', 'button'], ['tekrar-vazgec', 'button'],
    ['ekran-esle', 'section'], ['esle-form', 'form'], ['cihaz-ad', 'input'],
    ['kod-alan', 'div'], ['esle-kod', 'input'], ['kod-qr-not', 'p'], ['esle-gonder', 'button'],
    ['ekran-isler', 'section'], ['pc-ad', 'h1'], ['baglanti-durum', 'span'],
    ['yeni-is-ac', 'button'], ['is-listesi', 'ul'], ['is-bos', 'p'],
    ['ekran-is', 'section'], ['is-geri', 'button'], ['is-baslik', 'h2'],
    ['is-proje', 'span'], ['is-ajan', 'span'], ['is-durum', 'span'], ['is-durdur', 'button'],
    ['is-govde', 'div'], ['is-akis', 'div'], ['akis-bos', 'p'], ['is-kartlar', 'div'],
    ['is-alt', 'div'], ['mesaj-engel', 'p'], ['mesaj-form', 'form'],
    ['mesaj-girdi', 'textarea'], ['mesaj-gonder', 'button'],
    ['ekran-yeni', 'section'], ['yeni-geri', 'button'], ['yeni-form', 'form'],
    ['yeni-proje', 'select'], ['proje-yok', 'p'], ['yeni-metin', 'textarea'], ['yeni-gonder', 'button'],
    ['pin-pencere', 'dialog'], ['pin-form', 'form'], ['pin-girdi', 'input'],
    ['pin-hata', 'p'], ['pin-vazgec', 'button'], ['pin-onay', 'button'],
  ];
  for (const [id, tag] of idList) {
    const d = new SahteDugum(tag);
    d.id = id;
    byId.set(id, d);
    kokDugum.append(d);
  }
  byId.get('is-govde')!.append(byId.get('is-akis')!, byId.get('akis-bos')!, byId.get('is-kartlar')!);
  byId.get('ekran-is')!.append(byId.get('is-govde')!);
  const modPlan = new SahteDugum('input');
  modPlan.name = 'mod';
  modPlan.value = 'plan';
  modPlan.checked = true;
  byId.get('yeni-form')!.append(modPlan);

  const depo = new Map<string, string>();
  if (opts.token) depo.set('nova-telefon-token-v1', opts.token);
  if (opts.bekleyen) depo.set('nova-telefon-bekleyen-v1', JSON.stringify(opts.bekleyen));
  const depoYazilanlar: Array<{ k: string; v: string }> = [];
  const replaceCalls: string[] = [];
  const locationObj = { hash: opts.hash || '', pathname: '/', search: '' };
  let uuidSayac = 0;

  const docListeners: Record<string, Array<() => void>> = {};
  const winListeners: Record<string, Array<() => void>> = {};

  const documentObj = {
    hidden: false,
    getElementById: (id: string) => byId.get(id) || null,
    createElement: (tag: string) => {
      const n = new SahteDugum(tag);
      if (tag.toLowerCase() === 'pre' && opts.preYukseklik) {
        n.scrollHeight = opts.preYukseklik.scrollHeight;
        n.clientHeight = opts.preYukseklik.clientHeight;
      }
      return n;
    },
    querySelectorAll: (s: string) => kokDugum.querySelectorAll(s),
    addEventListener: (t: string, fn: () => void) => { (docListeners[t] ||= []).push(fn); },
  };

  const ctx: Record<string, unknown> = {
    document: documentObj,
    location: locationObj,
    navigator: { userAgent: opts.ua || 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', maxTouchPoints: 5 },
    history: {
      replaceState: (_s: unknown, _t: string, url: string) => {
        replaceCalls.push(url);
        locationObj.hash = '';
      },
    },
    localStorage: {
      getItem: (k: string) => depo.get(k) ?? null,
      setItem: (k: string, v: string) => {
        depo.set(k, String(v));
        depoYazilanlar.push({ k, v: String(v) });
      },
      removeItem: (k: string) => { depo.delete(k); },
    },
    crypto: {
      randomUUID: () => `00000000-0000-4000-8000-${String(++uuidSayac).padStart(12, '0')}`,
    },
    fetch: opts.fetchFn,
    setInterval: () => 1,
    clearInterval: () => {},
    requestAnimationFrame: (fn: () => void) => fn(),
    Intl,
    Date,
    Error,
    Map,
    Set,
    Array,
    Object,
    JSON,
    Number,
    String,
    Boolean,
    RegExp,
    encodeURIComponent,
    addEventListener: (t: string, fn: () => void) => { (winListeners[t] ||= []).push(fn); },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(telefonJs, ctx);

  return {
    byId,
    depo,
    depoYazilanlar,
    replaceCalls,
    locationObj,
    windowTetikle: (tur: string) => {
      for (const fn of winListeners[tur] || []) fn();
    },
    docTetikle: (tur: string) => {
      for (const fn of docListeners[tur] || []) fn();
    },
  };
}

const bekle = () => new Promise((r) => setTimeout(r, 15));

describe('telefon arayüzü güvenlik ve yapı', () => {
  it('CSP uyumlu: satır içi script, dış kaynak, innerHTML yok ve script sırası doğru', () => {
    const scripts = [...telefonHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    expect(scripts.length).toBe(3);
    expect(scripts.map((m) => (m[1] ?? '').trim())).toEqual([
      'src="/dil-en.js" defer',
      'src="/dil.js" defer',
      'src="/telefon.js" defer',
    ]);
    for (const m of scripts) expect((m[2] ?? '').trim()).toBe('');

    expect(telefonHtml).not.toMatch(/\son[a-z]+\s*=/i);
    expect(telefonHtml).not.toMatch(/https?:\/\/|url\(\s*['"]?https?:/i);
    expect(telefonJs).not.toMatch(/https?:\/\//i);
    expect(telefonHtml + telefonJs).not.toMatch(/\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/);

    const ariaLiveMatches = telefonHtml.match(/aria-live=/g) || [];
    expect(ariaLiveMatches.length).toBe(1);
    expect(telefonJs).not.toContain('aria-live');
  });

  it('telefonJs sözdizimi geçerli', () => {
    expect(() => new vm.Script(telefonJs)).not.toThrow();
  });
});

describe('telefon arayüzü davranışları (vm)', () => {
  it('hash içindeki 24 hex kodu alır ve hemen history.replaceState ile adresten siler', async () => {
    const giden: Array<{ yol: string; body: unknown }> = [];
    const { byId, replaceCalls, locationObj } = ortamKur({
      hash: '#k=0123456789abcdef01234567',
      fetchFn: async (yol, init) => {
        const body = init?.body ? JSON.parse(String(init.body)) : undefined;
        giden.push({ yol, body });
        if (yol === '/esle') return { ok: true, status: 200, json: async () => ({ token: 'tok-1', pc: 'Ev-PC', ad: 'iPhone' }) };
        return { ok: true, status: 200, json: async () => ({ pc: 'Ev-PC', cihaz: { ad: 'iPhone' }, projeler: [], isler: [] }) };
      },
    });

    expect(replaceCalls).toEqual(['/']);
    expect(locationObj.hash).toBe('');
    expect(byId.get('kod-alan')!.hidden).toBe(true);
    expect(byId.get('kod-qr-not')!.hidden).toBe(false);
    expect(byId.get('cihaz-ad')!.value).toBe('iPhone');

    byId.get('esle-form')!.dispatch('submit');
    await bekle();
    expect(giden[0]).toEqual({
      yol: '/esle',
      body: { kod: '0123456789abcdef01234567', ad: 'iPhone' },
    });
  });

  it('görünmez ve yön değiştiren karakterleri ⟦U+XXXX⟧ biçiminde gösterir, satır sonu ve sekmeyi korur', async () => {
    const tehlikeli = 'echo\t1\n\u202Eevil\u200B\u0000\u001B\u000D\u007F\u009F\u2066\uFEFF';
    const { byId } = ortamKur({
      token: 'tok-1',
      fetchFn: async (yol) => {
        if (yol === '/durum') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              pc: 'PC',
              cihaz: { ad: 'iPhone' },
              projeler: [],
              isler: [{
                id: 'is-1',
                baslik: 'Deneme',
                proje: 'nova',
                ajan: 'claude',
                durum: 'running',
                mod: 'plan',
                guncellendi: Date.now(),
                bekleyen: [{ tur: 'izin', id: 'onay-1', arac: 'Bash', tam: tehlikeli }],
              }],
            }),
          };
        }
        return { ok: true, status: 200, json: async () => ({ olaylar: [] }) };
      },
    });

    await bekle();
    const satirBtn = byId.get('is-listesi')!.children[0]!.children[0]!;
    satirBtn.click();
    await bekle();

    const pre = byId.get('is-kartlar')!.querySelector('pre')!;
    expect(pre.textContent).toBe(
      'echo\t1\n⟦U+202E⟧evil⟦U+200B⟧⟦U+0000⟧⟦U+001B⟧⟦U+000D⟧⟦U+007F⟧⟦U+009F⟧⟦U+2066⟧⟦U+FEFF⟧',
    );
  });

  it('PIN hiçbir zaman localStorage’a yazılmaz; ağ hatasında aynı id ile yeniden dener ve PIN’i tekrar sorar', async () => {
    const islemIstekleri: Array<Record<string, unknown>> = [];
    let deneme = 0;

    const { byId, depo, depoYazilanlar } = ortamKur({
      token: 'tok-1',
      fetchFn: async (yol, init) => {
        if (yol === '/durum') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              pc: 'PC',
              cihaz: { ad: 'iPhone' },
              projeler: [{ id: 'p1', ad: 'Nova' }],
              isler: [],
            }),
          };
        }
        if (yol === '/islem') {
          const body = JSON.parse(String(init?.body || '{}'));
          islemIstekleri.push(body);
          deneme++;
          if (deneme === 1) throw new Error('Network failure');
          return { ok: true, status: 200, json: async () => ({ durum: 'tamam', is: { id: 'yeni-1' } }) };
        }
        return { ok: true, status: 200, json: async () => ({ olaylar: [] }) };
      },
    });

    await bekle();
    byId.get('yeni-is-ac')!.click();
    byId.get('yeni-proje')!.value = 'p1';
    byId.get('yeni-metin')!.value = 'Testi çalıştır';
    byId.get('yeni-form')!.dispatch('submit');

    expect(byId.get('pin-pencere')!.open).toBe(true);
    byId.get('pin-girdi')!.value = '123456';
    byId.get('pin-form')!.dispatch('submit');
    expect(byId.get('pin-girdi')!.value).toBe('');
    await bekle();

    // İlk deneme ağ hatasıyla düştü
    expect(islemIstekleri.length).toBe(1);
    expect(islemIstekleri[0]!.pin).toBe('123456');
    expect(byId.get('durum-satir')!.textContent).toBe('Bağlantı koptu. İstek PC’ye ulaşmış olabilir.');
    expect(byId.get('tekrar-cubuk')!.hidden).toBe(false);

    // PIN hiçbir zaman localStorage'a yazılmadı
    for (const kayit of depoYazilanlar) {
      expect(kayit.v).not.toContain('123456');
      expect(kayit.v).not.toContain('"pin"');
    }
    const bekleyenHam = depo.get('nova-telefon-bekleyen-v1')!;
    expect(JSON.parse(bekleyenHam).id).toBe(islemIstekleri[0]!.id);

    // Aynı isteği yeniden dene → PIN tekrar sorulur ve AYNI id gönderilir
    byId.get('tekrar-dene')!.click();
    expect(byId.get('pin-pencere')!.open).toBe(true);
    byId.get('pin-girdi')!.value = '123456';
    byId.get('pin-form')!.dispatch('submit');
    await bekle();

    expect(islemIstekleri.length).toBe(2);
    expect(islemIstekleri[1]!.id).toBe(islemIstekleri[0]!.id);
    expect(islemIstekleri[1]!.pin).toBe('123456');
    expect(depo.has('nova-telefon-bekleyen-v1')).toBe(false);
    for (const kayit of depoYazilanlar) {
      expect(kayit.v).not.toContain('123456');
    }
  });

  it('G7 · bir işe yazılan taslak başka işe geçmez, dönünce yerinde durur', async () => {
    const giden: Array<Record<string, unknown>> = [];
    const { byId } = ortamKur({
      token: 'tok-1',
      fetchFn: async (yol, init) => {
        if (yol === '/islem') giden.push(JSON.parse(String(init?.body)));
        return { ok: true, status: 200, json: async () => yol === '/durum' ? {
          pc: 'PC', cihaz: { ad: 'iPhone' }, projeler: [],
          isler: ['a', 'b'].map((id) => ({ id, baslik: 'İş ' + id, proje: 'P', ajan: 'claude', durum: 'idle', mod: 'plan', guncellendi: '', bekleyen: [] })),
        } : yol === '/islem' ? { durum: 'tamam' } : { olaylar: [] } };
      },
    });
    await bekle();
    const isAc = async (sira: number) => { byId.get('is-listesi')!.children[sira]!.children[0]!.click(); await bekle(); };
    const girdi = byId.get('mesaj-girdi')!;
    await isAc(0);
    girdi.value = 'A için yazdım';
    byId.get('is-geri')!.click();
    await isAc(1);
    expect(girdi.value).toBe('');
    byId.get('mesaj-form')!.dispatch('submit');
    expect(giden).toHaveLength(0);
    byId.get('is-geri')!.click();
    await isAc(0);
    expect(girdi.value).toBe('A için yazdım');
    byId.get('mesaj-form')!.dispatch('submit');
    await bekle();
    expect(giden[0]).toMatchObject({ is: 'a', metin: 'A için yazdım' });
    expect(girdi.value).toBe('');
  });

  it('G8 · yeniden dene, başka sekmenin değil bu sekmenin isteğini gönderir', async () => {
    const giden: Array<Record<string, unknown>> = [];
    const { byId, depo } = ortamKur({
      token: 'tok-1',
      fetchFn: async (yol, init) => {
        if (yol === '/islem') {
          giden.push(JSON.parse(String(init?.body)));
          if (giden.length === 1) throw new Error('koptu');
        }
        return { ok: true, status: 200, json: async () => yol === '/durum' ? {
          pc: 'PC', cihaz: { ad: 'iPhone' }, projeler: [],
          isler: [{ id: 'a', baslik: 'A', proje: 'P', ajan: 'claude', durum: 'idle', mod: 'plan', guncellendi: '', bekleyen: [] }],
        } : yol === '/islem' ? { durum: 'tamam' } : { olaylar: [] } };
      },
    });
    await bekle();
    byId.get('is-listesi')!.children[0]!.children[0]!.click();
    await bekle();
    byId.get('mesaj-girdi')!.value = 'Birinci sekme';
    byId.get('mesaj-form')!.dispatch('submit');
    await bekle();
    const baska = JSON.stringify({ id: 'baska', govde: { islem: 'mesaj', is: 'b', metin: 'İkinci sekme' }, denendi: true });
    depo.set('orkestra-telefon-bekleyen-v1', baska);
    byId.get('tekrar-dene')!.click();
    await bekle();
    expect(giden[1]).toMatchObject({ id: giden[0]!.id, metin: 'Birinci sekme' });
    // Birinci sekme başarıyla bitince başka sekmenin bekleyen isteği bu sekmede yeniden dene çubuğunu açmamalı.
    expect(byId.get('tekrar-cubuk')!.hidden).toBe(true);
    expect(depo.get('orkestra-telefon-bekleyen-v1')).toBe(baska);
  });

  it('G8 · başka sekmenin koptuğu istek bu sekmenin yoklamasında ya da yenilemeden sonra görünmez', async () => {
    const giden: Array<Record<string, unknown>> = [];
    const durumYanit = {
      pc: 'PC', cihaz: { ad: 'iPhone' }, projeler: [],
      isler: [{ id: 'a', baslik: 'A', proje: 'P', ajan: 'claude', durum: 'idle', mod: 'plan', guncellendi: '', bekleyen: [] }],
    };
    const fetchFn = async (yol: string, init?: RequestInit) => {
      if (yol === '/islem') giden.push(JSON.parse(String(init?.body)));
      return { ok: true, status: 200, json: async () => (yol === '/durum' ? durumYanit : yol === '/islem' ? { durum: 'tamam' } : { olaylar: [] }) };
    };

    // 1. Hiç hata almamış sekme başka sekmenin depoya yazdığı isteği kendi yoklamasında devralmaz.
    const temiz = ortamKur({ token: 'tok-1', fetchFn });
    await bekle();
    const baska = JSON.stringify({ id: 'baska-id', govde: { islem: 'mesaj', is: 'b', metin: 'Öbür sekme' }, denendi: true });
    temiz.depo.set('orkestra-telefon-bekleyen-v1', baska);
    temiz.docTetikle('visibilitychange');
    await bekle();
    expect(temiz.byId.get('tekrar-cubuk')!.hidden).toBe(true);

    // 2. Yenilemeyle depodan yüklenen sekme, başka sekme depoyu ezse bile ilk yüklediği isteği gönderir.
    const yenilenmis = ortamKur({
      token: 'tok-1',
      bekleyen: { id: 'ilk-id', govde: { islem: 'mesaj', is: 'a', metin: 'Benim isteğim' }, denendi: true },
      fetchFn,
    });
    await bekle();
    yenilenmis.depo.set('orkestra-telefon-bekleyen-v1', baska);
    yenilenmis.byId.get('tekrar-dene')!.click();
    await bekle();
    expect(giden).toHaveLength(1);
    expect(giden[0]).toMatchObject({ id: 'ilk-id', is: 'a', metin: 'Benim isteğim' });
    expect(yenilenmis.byId.get('tekrar-cubuk')!.hidden).toBe(true);
    expect(yenilenmis.depo.get('orkestra-telefon-bekleyen-v1')).toBe(baska);
  });

  it('G3 · telefon plan kartında onayla birlikte yazılan not ajana koşul olarak gönderilir', async () => {
    const giden: Array<Record<string, unknown>> = [];
    const { byId } = ortamKur({
      token: 'tok-1',
      fetchFn: async (yol, init) => {
        if (yol === '/islem') giden.push(JSON.parse(String(init?.body)));
        return {
          ok: true,
          status: 200,
          json: async () => yol === '/durum' ? {
            pc: 'PC', cihaz: { ad: 'iPhone' }, projeler: [],
            isler: [{
              id: 'is-p', baslik: 'Plan işi', proje: 'P', ajan: 'claude', durum: 'running', mod: 'plan', guncellendi: '',
              bekleyen: [{ tur: 'plan', id: 'p1', tam: '# Plan\nAdım 1' }],
            }],
          } : yol === '/islem' ? { durum: 'tamam' } : { olaylar: [] },
        };
      },
    });
    await bekle();
    byId.get('is-listesi')!.children[0]!.children[0]!.click();
    await bekle();
    const kart = byId.get('is-kartlar')!.children[0]!;
    const notGirdi = kart.querySelector('.alan')!.children.find((c) => c.tagName === 'TEXTAREA')!;
    notGirdi.value = '  Yalnız testleri değiştir  ';
    const onayBtn = kart.querySelectorAll('button').find((b) => b.textContent === 'Onayla')!;
    onayBtn.click();
    expect(byId.get('pin-pencere')!.open).toBe(true);
    byId.get('pin-girdi')!.value = '123456';
    byId.get('pin-form')!.dispatch('submit');
    await bekle();
    expect(giden[0]).toMatchObject({ islem: 'plan', is: 'is-p', onay: 'p1', karar: 'onay', not: 'Yalnız testleri değiştir' });
  });

  it('pcden izin kartında yalnızca Reddet vardır; 409 cevaplandi kartı kaldırır', async () => {
    const { byId } = ortamKur({
      token: 'tok-1',
      fetchFn: async (yol) => {
        if (yol === '/durum') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              pc: 'PC',
              cihaz: { ad: 'iPhone' },
              projeler: [],
              isler: [{
                id: 'is-2',
                baslik: 'Uzun komut',
                proje: 'nova',
                ajan: 'claude',
                durum: 'running',
                mod: 'plan',
                guncellendi: Date.now(),
                bekleyen: [{ tur: 'izin', id: 'onay-uzun', arac: 'Bash', tam: 'x'.repeat(200), pcden: true }],
              }],
            }),
          };
        }
        if (yol === '/islem') {
          return { ok: false, status: 409, json: async () => ({ hata: 'Cevaplandı', kod: 'cevaplandi' }) };
        }
        return { ok: true, status: 200, json: async () => ({ olaylar: [] }) };
      },
    });

    await bekle();
    byId.get('is-listesi')!.children[0]!.children[0]!.click();
    await bekle();

    const dugmeler = byId.get('is-kartlar')!.querySelectorAll('button');
    expect(dugmeler.map((b) => b.textContent)).toEqual(['Reddet']);
    expect(byId.get('is-kartlar')!.textContent).toContain('Bu komut telefonda tam gösterilemeyecek kadar uzun; PC’den onayla.');

    dugmeler[0]!.click();
    await bekle();
    expect(byId.get('durum-satir')!.textContent).toBe('Bu onay başka bir yerden cevaplandı.');
  });

  it('komut kutusu taşarsa sona kaydırılmadan İzin ver açılmaz; soru cevabı , ile birleşir; 409 belirsiz ve 401 doğru işlenir', async () => {
    const gidenler: Array<Record<string, unknown>> = [];
    let islemYanit: { ok: boolean; status: number; body: Record<string, unknown> } = {
      ok: true, status: 200, body: { durum: 'tamam', is: { id: 'is-3' } },
    };

    const { byId, depo } = ortamKur({
      token: 'tok-1',
      preYukseklik: { scrollHeight: 500, clientHeight: 100 },
      fetchFn: async (yol, init) => {
        if (yol === '/durum') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              pc: 'PC',
              cihaz: { ad: 'iPhone' },
              projeler: [],
              isler: [{
                id: 'is-3',
                baslik: 'Çoklu kart',
                proje: 'nova',
                ajan: 'claude',
                durum: 'running',
                mod: 'plan',
                guncellendi: Date.now(),
                bekleyen: [
                  { tur: 'izin', id: 'izin-1', arac: 'Bash', tam: 'uzun\nkomut' },
                  {
                    tur: 'soru',
                    id: 'soru-1',
                    sorular: [{
                      question: 'Hangi adımlar?',
                      header: 'Seçim',
                      multiSelect: true,
                      options: [{ label: 'Test', description: 'Birim testleri' }, { label: 'Derle', description: '' }],
                    }],
                  },
                ],
              }],
            }),
          };
        }
        if (yol === '/islem') {
          gidenler.push(JSON.parse(String(init?.body || '{}')));
          return { ok: islemYanit.ok, status: islemYanit.status, json: async () => islemYanit.body };
        }
        return { ok: true, status: 200, json: async () => ({ olaylar: [] }) };
      },
    });

    await bekle();
    byId.get('is-listesi')!.children[0]!.children[0]!.click();
    await bekle();

    // Komut kutusu taştığı için sona kaydırılmadan İzin ver kapalıdır
    const izinKart = byId.get('is-kartlar')!.children[0]!;
    const pre = izinKart.querySelector('pre')!;
    const izinBtn = izinKart.querySelectorAll('button').find((b) => b.textContent === 'İzin ver')!;
    expect(izinBtn.disabled).toBe(true);
    pre.scrollTop = 200;
    pre.dispatch('scroll');
    expect(izinBtn.disabled).toBe(true);
    pre.scrollTop = 400;
    pre.dispatch('scroll');
    expect(izinBtn.disabled).toBe(false);

    // Soru kartı: çoklu seçim + serbest yanıt ", " ile birleşir
    const soruKart = byId.get('is-kartlar')!.children[1]!;
    const girdiler = soruKart.querySelectorAll('input');
    girdiler[0]!.checked = true;
    girdiler[0]!.dispatch('change');
    girdiler[1]!.checked = true;
    girdiler[1]!.dispatch('change');
    girdiler[2]!.value = 'Kontrol';
    girdiler[2]!.dispatch('input');
    soruKart.querySelector('form')!.dispatch('submit');
    await bekle();

    expect(gidenler[0]).toMatchObject({
      islem: 'soru',
      is: 'is-3',
      onay: 'soru-1',
      cevaplar: { 'Hangi adımlar?': 'Test, Derle, Kontrol' },
    });

    // 409 belirsiz
    islemYanit = { ok: false, status: 409, body: { hata: 'Belirsiz', kod: 'belirsiz' } };
    byId.get('is-durdur')!.click();
    await bekle();
    expect(byId.get('durum-satir')!.textContent).toBe('Önceki denemenin sonucu belli değil; PC’den kontrol et.');

    // 401 eşleme -> token silinir, eşleştirme ekranına dönülür
    islemYanit = { ok: false, status: 401, body: { hata: 'Yetkisiz', kod: 'esleme' } };
    byId.get('is-durdur')!.click();
    await bekle();
    expect(depo.has('nova-telefon-token-v1')).toBe(false);
    expect(byId.get('ekran-esle')!.hidden).toBe(false);
    expect(pre.textContent).toBe('uzun\nkomut');
  });

  it('genişletilmiş görünmez, biçim, varyasyon ve astral karakterleri ⟦U+…⟧ biçiminde gösterir', async () => {
    const ornek = [
      'a\tb\nc\rd',
      '\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5',
      '\u180B\u180E\u2028\u2029\u202E\u2060\u206F',
      '\u3164\uFE00\uFE0F\uFFA0',
      '\u{E0000}\u{E0001}\u{E0FFF}',
    ].join('');

    const { byId } = ortamKur({
      token: 'tok-1',
      fetchFn: async (yol) => {
        if (yol === '/durum') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              pc: 'PC',
              cihaz: { ad: 'iPhone' },
              projeler: [],
              isler: [{
                id: 'is-gorunmez',
                baslik: 'Görünmez',
                proje: 'nova',
                ajan: 'claude',
                durum: 'running',
                mod: 'plan',
                guncellendi: Date.now(),
                bekleyen: [{ tur: 'izin', id: 'onay-g', arac: 'Bash', tam: ornek }],
              }],
            }),
          };
        }
        return { ok: true, status: 200, json: async () => ({ olaylar: [] }) };
      },
    });

    await bekle();
    byId.get('is-listesi')!.children[0]!.children[0]!.click();
    await bekle();

    const pre = byId.get('is-kartlar')!.querySelector('pre')!;
    expect(pre.textContent).toBe(
      'a\tb\nc⟦U+000D⟧d'
      + '⟦U+00AD⟧⟦U+034F⟧⟦U+061C⟧⟦U+115F⟧⟦U+1160⟧⟦U+17B4⟧⟦U+17B5⟧'
      + '⟦U+180B⟧⟦U+180E⟧⟦U+2028⟧⟦U+2029⟧⟦U+202E⟧⟦U+2060⟧⟦U+206F⟧'
      + '⟦U+3164⟧⟦U+FE00⟧⟦U+FE0F⟧⟦U+FFA0⟧'
      + '⟦U+E0000⟧⟦U+E0001⟧⟦U+E0FFF⟧',
    );
  });

  it('izin kartı gizli ekrandayken ya da DOM dışındayken onay açılmaz; görünür olunca ölçüm çalışır', async () => {
    const { byId, windowTetikle } = ortamKur({
      token: 'tok-1',
      preYukseklik: { scrollHeight: 500, clientHeight: 100 },
      fetchFn: async (yol) => {
        if (yol === '/durum') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              pc: 'PC',
              cihaz: { ad: 'iPhone' },
              projeler: [],
              isler: [{
                id: 'is-gizli',
                baslik: 'Gizli ölçüm',
                proje: 'nova',
                ajan: 'claude',
                durum: 'running',
                mod: 'plan',
                guncellendi: Date.now(),
                bekleyen: [{ tur: 'izin', id: 'izin-g', arac: 'Bash', tam: 'uzun\nkomut' }],
              }],
            }),
          };
        }
        return { ok: true, status: 200, json: async () => ({ olaylar: [] }) };
      },
    });

    await bekle();
    byId.get('is-listesi')!.children[0]!.children[0]!.click();
    await bekle();

    const izinKart = byId.get('is-kartlar')!.children[0]!;
    const pre = izinKart.querySelector('pre')!;
    const izinBtn = izinKart.querySelectorAll('button').find((b) => b.textContent === 'İzin ver')!;
    expect(izinBtn.disabled).toBe(true);

    // Ekran gizlenince tarayıcı ölçüleri 0 verir; kontrolEt onay düğmesini açmamalı
    byId.get('is-geri')!.click();
    expect(byId.get('ekran-is')!.hidden).toBe(true);
    pre.scrollHeight = 0;
    pre.clientHeight = 0;
    windowTetikle('resize');
    izinKart._kaydirKontrol?.();
    expect(izinBtn.disabled).toBe(true);
    expect(izinBtn.dataset.kilit).toBe('kaydir');

    // Kart DOM dışındayken ölçüm yapılmaz
    izinKart.remove();
    byId.get('ekran-is')!.hidden = false;
    pre.scrollHeight = 80;
    pre.clientHeight = 100;
    izinKart._kaydirKontrol?.();
    expect(izinBtn.disabled).toBe(true);

    // Kart tekrar görünür ekrana dönünce ölçüm çalışır ve sığan komut açılır
    byId.get('is-kartlar')!.append(izinKart);
    byId.get('ekran-is')!.hidden = true;
    izinKart._kaydirKontrol?.();
    expect(izinBtn.disabled).toBe(true);

    byId.get('ekran-is')!.hidden = false;
    windowTetikle('resize');
    expect(izinBtn.disabled).toBe(false);
    expect(izinBtn.dataset.kilit).toBeUndefined();
  });

  it('islemGonder kodlu 5xx hatasında bekleyen kaydı siler ve yeniden dene çubuğunu açmaz; kodsuz 5xx bağlantı kopması sayılır', async () => {
    let yanit: { ok: boolean; status: number; body: Record<string, unknown> } = {
      ok: false,
      status: 500,
      body: { hata: 'İşlem tamamlanamadı.', kod: 'hata' },
    };

    const { byId, depo } = ortamKur({
      token: 'tok-1',
      fetchFn: async (yol) => {
        if (yol === '/durum') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              pc: 'PC',
              cihaz: { ad: 'iPhone' },
              projeler: [{ id: 'p1', ad: 'Nova' }],
              isler: [],
            }),
          };
        }
        if (yol === '/islem') {
          return { ok: yanit.ok, status: yanit.status, json: async () => yanit.body };
        }
        return { ok: true, status: 200, json: async () => ({ olaylar: [] }) };
      },
    });

    await bekle();
    byId.get('yeni-is-ac')!.click();
    byId.get('yeni-proje')!.value = 'p1';
    byId.get('yeni-metin')!.value = 'Kodlu 500 denemesi';
    byId.get('yeni-form')!.dispatch('submit');
    byId.get('pin-girdi')!.value = '123456';
    byId.get('pin-form')!.dispatch('submit');
    await bekle();

    expect(depo.has('nova-telefon-bekleyen-v1')).toBe(false);
    expect(byId.get('pin-pencere')!.open).toBe(false);
    expect(byId.get('durum-satir')!.textContent).toBe('İşlem tamamlanamadı.');
    expect(byId.get('tekrar-cubuk')!.hidden).toBe(true);
    expect(byId.get('baglanti-durum')!.dataset.durum).toBe('bagli');

    // Kod olmayan 502 bağlantı kopması gibi davranır
    yanit = { ok: false, status: 502, body: {} };
    byId.get('yeni-metin')!.value = 'Kodsuz 502 denemesi';
    byId.get('yeni-form')!.dispatch('submit');
    byId.get('pin-girdi')!.value = '123456';
    byId.get('pin-form')!.dispatch('submit');
    await bekle();

    expect(depo.has('nova-telefon-bekleyen-v1')).toBe(true);
    expect(byId.get('durum-satir')!.textContent).toBe('Bağlantı koptu. İstek PC’ye ulaşmış olabilir.');
    expect(byId.get('tekrar-cubuk')!.hidden).toBe(false);
    expect(byId.get('baglanti-durum')!.dataset.durum).toBe('kopuk');
  });
});

describe('kurulum telefon günlüğü biçimleme', () => {
  async function kurulumGunlukCalistir(
    dil: 'tr' | 'en',
    gunluk: Array<{ t: string; cihaz: string; islem: string; sonuc: string }>,
  ) {
    const body = new SahteDugum('body');
    const doc = {
      readyState: 'loading',
      body,
      activeElement: null,
      querySelector: () => null,
      getElementById: () => null,
      createElement: (tag: string) => new SahteDugum(tag),
      createElementNS: (_ns: string, tag: string) => new SahteDugum(tag),
      addEventListener: () => {},
    };
    const ctx: Record<string, unknown> = {
      document: doc,
      navigator: { language: dil === 'en' ? 'en-US' : 'tr-TR' },
      location: { search: '' },
      localStorage: { getItem: () => '1', setItem: () => {} },
      novaDil: { kod: dil, yerel: dil === 'en' ? 'en-US' : 'tr-TR' },
      fetch: async () => ({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({
          acik: true,
          calisiyor: true,
          koken: 'https://pc.tailnet.ts.net',
          pinVar: true,
          tailscale: { kurulu: true, adres: 'https://pc.tailnet.ts.net' },
          komut: 'tailscale serve --bg 4755',
          cihazlar: [],
          gunluk,
        }),
      }),
      URLSearchParams,
      Intl,
      Date,
      Set,
      Array,
      Object,
      Error,
      Number,
      String,
      Boolean,
      setInterval: () => 1,
      clearInterval: () => {},
      setTimeout,
      clearTimeout,
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    vm.runInContext(kurulumKaynak.replace(/^export /gm, ''), ctx);
    await (ctx.telefonAyarAc as () => Promise<void>)();
    return body;
  }

  it('ham işlem ve sonuç kodlarını TR/EN okunur metne çevirir, bilinmeyeni korur, data-cevirme ve rozet ? fazlalığı yoktur', async () => {
    expect(kurulumKaynak).not.toContain('kurulum-rozet ?');

    const t0 = '2026-12-25T10:00:00.000Z';
    const ilkParti = [
      { t: t0, cihaz: 'iPhone', islem: 'istek', sonuc: 'tamam' },
      { t: t0, cihaz: 'iPhone', islem: 'esle', sonuc: 'hepsi' },
      { t: t0, cihaz: 'iPhone', islem: 'durum', sonuc: 'red:funnel' },
      { t: t0, cihaz: 'iPhone', islem: 'akis', sonuc: 'red:koken' },
      { t: t0, cihaz: 'iPhone', islem: 'islem', sonuc: 'red:kod-kapali' },
      { t: t0, cihaz: 'iPhone', islem: 'baslat', sonuc: 'red:kod-yanlis' },
      { t: t0, cihaz: 'iPhone', islem: 'mesaj', sonuc: 'red:cihaz-limiti' },
      { t: t0, cihaz: 'iPhone', islem: 'durdur', sonuc: 'red:gecersiz' },
      { t: t0, cihaz: 'iPhone', islem: 'soru', sonuc: 'red:esleme' },
      { t: t0, cihaz: 'iPhone', islem: 'izin', sonuc: 'red:kimlik' },
      { t: t0, cihaz: 'iPhone', islem: 'plan', sonuc: 'red:belirsiz' },
      { t: t0, cihaz: 'iPhone', islem: 'iptal', sonuc: 'red:yok' },
      { t: t0, cihaz: 'iPhone', islem: 'bilinmeyen-islem', sonuc: 'red:bilinmeyen' },
    ];
    const ikinciParti = [
      { t: t0, cihaz: 'iPhone', islem: 'mesaj', sonuc: 'red:tam-yetki' },
      { t: t0, cihaz: 'iPhone', islem: 'baslat', sonuc: 'red:pin-gerekli' },
      { t: t0, cihaz: 'iPhone', islem: 'izin', sonuc: 'red:pin' },
      { t: t0, cihaz: 'iPhone', islem: 'izin', sonuc: 'red:pin-kilit' },
      { t: t0, cihaz: 'iPhone', islem: 'iptal', sonuc: 'iptal:pin-sinir' },
      { t: t0, cihaz: 'iPhone', islem: 'plan', sonuc: 'red:cevaplandi' },
      { t: t0, cihaz: 'iPhone', islem: 'izin', sonuc: 'red:pcden' },
      { t: t0, cihaz: 'iPhone', islem: 'islem', sonuc: 'red:hata' },
    ];

    const body1 = await kurulumGunlukCalistir('tr', ilkParti);
    const satirlar1 = body1.querySelectorAll('.telefon-gunluk-satir');
    expect(satirlar1.map((li) => [li.children[2]!.textContent, li.children[3]!.textContent])).toEqual([
      ['Bağlantı', 'Tamam'],
      ['Eşleştirme', 'Tüm telefonlar'],
      ['Durum okuma', 'Reddedildi: Funnel'],
      ['Akış okuma', 'Reddedildi: yabancı adres'],
      ['İşlem', 'Kodun süresi dolmuş'],
      ['İş başlatma', 'Yanlış kod'],
      ['Mesaj', 'Cihaz sınırı dolu'],
      ['Durdurma', 'Geçersiz istek'],
      ['Soru yanıtı', 'Eşleşmemiş telefon'],
      ['İzin kararı', 'İstek kimliği çakıştı'],
      ['Plan kararı', 'Sonuç belirsiz'],
      ['Erişim iptali', 'Bulunamadı'],
      ['bilinmeyen-islem', 'red:bilinmeyen'],
    ]);
    for (const li of satirlar1) {
      expect(li.children[0]!.getAttribute('data-cevirme')).toBe('');
      expect(li.children[1]!.getAttribute('data-cevirme')).toBe('');
      expect(li.children[2]!.getAttribute('data-cevirme')).toBeNull();
      expect(li.children[3]!.getAttribute('data-cevirme')).toBeNull();
    }

    const body2 = await kurulumGunlukCalistir('tr', ikinciParti);
    const satirlar2 = body2.querySelectorAll('.telefon-gunluk-satir');
    expect(satirlar2.map((li) => li.children[3]!.textContent)).toEqual([
      'Tam yetkili iş kapalı',
      'PIN istendi',
      'Yanlış PIN',
      'PIN kilidi',
      'Çok yanlış PIN, telefon iptal edildi',
      'Başka yerden cevaplandı',
      "PC'den onaylanmalı",
      'Hata',
    ]);

    const bodyEn = await kurulumGunlukCalistir('en', [
      { t: t0, cihaz: 'iPhone', islem: 'istek', sonuc: 'tamam' },
      { t: t0, cihaz: 'iPhone', islem: 'iptal', sonuc: 'iptal:pin-sinir' },
      { t: t0, cihaz: 'iPhone', islem: 'izin', sonuc: 'red:pcden' },
      { t: t0, cihaz: 'iPhone', islem: 'custom-op', sonuc: 'red:custom' },
    ]);
    const satirlarEn = bodyEn.querySelectorAll('.telefon-gunluk-satir');
    expect(satirlarEn.map((li) => [li.children[2]!.textContent, li.children[3]!.textContent])).toEqual([
      ['Connection', 'OK'],
      ['Access revoked', 'Too many wrong PINs, phone revoked'],
      ['Permission decision', 'Must approve on PC'],
      ['custom-op', 'red:custom'],
    ]);
  });

  it('telefon iş listesi ISO guncellendi zamanına göre en yeniden eskiye sıralanır (bulgu 8)', async () => {
    const o = ortamKur({
      token: 'tok',
      fetchFn: async (yol) => {
        if (yol === '/durum') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              pc: 'PC',
              isler: [
                { id: 'eski', baslik: 'Eski iş', proje: 'p', ajan: 'claude', durum: 'idle', guncellendi: '2026-12-29T10:00:00.000Z', bekleyen: [] },
                { id: 'yeni', baslik: 'Yeni iş', proje: 'p', ajan: 'claude', durum: 'idle', guncellendi: '2026-12-30T15:30:00.000Z', bekleyen: [] },
                { id: 'orta', baslik: 'Orta iş', proje: 'p', ajan: 'claude', durum: 'idle', guncellendi: '2026-12-30T09:00:00.000Z', bekleyen: [] },
              ],
            }),
          };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      },
    });
    await new Promise((r) => setTimeout(r, 15));
    const basliklar = o.byId.get('is-listesi')!.querySelectorAll('.is-satir-baslik').map((el) => el.textContent);
    expect(basliklar).toEqual(['Yeni iş', 'Orta iş', 'Eski iş']);
  });
});

describe('telefon sayfası çeviri tamlığı', () => {
  it('telefonHtml ve telefonJs içindeki bütün Türkçe metinler dil-en.js ile çevrilir', () => {
    const sayfa: Record<string, unknown> = {
      navigator: { language: 'en-US' },
      localStorage: { getItem: () => 'en', setItem: () => {} },
      location: { reload: () => {} },
      Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 },
      MutationObserver: class { observe() {} },
      document: { documentElement: {}, addEventListener: () => {} },
      alert: () => {}, confirm: () => {}, prompt: () => {},
    };
    sayfa.window = sayfa;
    vm.createContext(sayfa);
    vm.runInContext(sozlukKaynak, sayfa);
    vm.runInContext(dilKaynak, sayfa);
    const { novaDil } = sayfa as { novaDil: { cevir: (s: string, n?: boolean) => string } };

    const yoksay = new Set([
      'Nova', 'PC', 'PIN', 'Claude', 'GPT', 'Gemini', 'iPhone', 'iPad', 'tr-TR',
      'Bearer', 'Content-Type', 'GET', 'POST',
    ]);
    const metinler = new Set<string>();

    // HTML metin düğümleri ve çevrilebilir nitelikler
    const govde = telefonHtml.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '');
    for (const m of govde.matchAll(/>([^<>]+)</g)) {
      const s = (m[1] ?? '').replace(/\s+/g, ' ').trim();
      if (s && /\p{L}/u.test(s) && !yoksay.has(s)) metinler.add(s);
    }
    for (const m of govde.matchAll(/\b(?:placeholder|aria-label|title)="([^"]+)"/g)) {
      const s = (m[1] ?? '').replace(/\s+/g, ' ').trim();
      if (s && /\p{L}/u.test(s) && !yoksay.has(s)) metinler.add(s);
    }

    // telefonJs içindeki Türkçe metin sabitleri
    const kaynak = ts.createSourceFile('telefon.js', telefonJs, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    const turkceMetin = (s: string) => (/[çğıöşüÇĞİÖŞÜ]/.test(s)
      || /^[A-ZÇĞİÖŞÜ←][a-zçğıöşüA-ZÇĞİÖŞÜ0-9.,:;!?…()’'\-\s–]+$/.test(s));
    (function gez(d: ts.Node) {
      if (ts.isStringLiteral(d) || ts.isNoSubstitutionTemplateLiteral(d)) {
        const s = d.text.replace(/\s+/g, ' ').trim();
        const isPropKey = ts.isPropertyAssignment(d.parent) && d.parent.name === d;
        if (
          !isPropKey && s.length >= 2 && /\p{L}/u.test(s) && turkceMetin(s)
          && !yoksay.has(s) && !s.startsWith('⟦')
          && !/^(?:Yanlış PIN\. | deneme kaldı\.|Çok fazla yanlış deneme\. | sn sonra tekrar dene\.| onay bekliyor)$/.test(d.text)
        ) {
          metinler.add(s);
        }
      }
      ts.forEachChild(d, gez);
    })(kaynak);

    // Birleşik/kalıplı dinamik metinler
    metinler.add('Yanlış PIN. 2 deneme kaldı.');
    metinler.add('Çok fazla yanlış deneme. 30 sn sonra tekrar dene.');
    metinler.add('2 onay bekliyor');

    const cevrilmeyen: string[] = [];
    for (const tr of metinler) {
      if (novaDil.cevir(tr) === tr) cevrilmeyen.push(tr);
    }
    expect(cevrilmeyen).toEqual([]);
  });

  it('telefon-pilot.ts, telefon-pilot-run.ts ve index.ts TelefonHata metinleri dil-en.js sözlüğünde bulunur', () => {
    const sayfa: Record<string, unknown> = {
      navigator: { language: 'en-US' },
      localStorage: { getItem: () => 'en', setItem: () => {} },
      location: { reload: () => {} },
      Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 },
      MutationObserver: class { observe() {} },
      document: { documentElement: {}, addEventListener: () => {} },
      alert: () => {}, confirm: () => {}, prompt: () => {},
    };
    sayfa.window = sayfa;
    vm.createContext(sayfa);
    vm.runInContext(sozlukKaynak, sayfa);
    vm.runInContext(dilKaynak, sayfa);
    const { novaDil, NOVA_EN } = sayfa as {
      novaDil: { cevir: (s: string) => string };
      NOVA_EN: Record<string, string>;
    };

    const sablonDesen = (dugum: ts.Node): string | null => {
      if (ts.isStringLiteral(dugum) || ts.isNoSubstitutionTemplateLiteral(dugum)) return dugum.text;
      if (ts.isTemplateExpression(dugum)) {
        let out = dugum.head.text;
        dugum.templateSpans.forEach((sp, i) => {
          out += `{${i}}${sp.literal.text}`;
        });
        return out;
      }
      return null;
    };

    const topla = (goreliYol: string, yalnizTelefonHata: boolean): Set<string> => {
      const tam = path.join(kok, goreliYol);
      const sf = ts.createSourceFile(goreliYol, readFileSync(tam, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
      const bulunan = new Set<string>();
      const ekle = (n: ts.Node | undefined) => {
        if (!n) return;
        const s = sablonDesen(n);
        if (s) { bulunan.add(s); return; }
        if (ts.isConditionalExpression(n)) { ekle(n.whenTrue); ekle(n.whenFalse); }
      };
      const gez = (n: ts.Node) => {
        if (ts.isNewExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'TelefonHata') {
          ekle(n.arguments?.[2]);
        }
        if (!yalnizTelefonHata) {
          if (ts.isPropertyAssignment(n) && ts.isIdentifier(n.name) && (n.name.text === 'hata' || n.name.text === 'mesajEngeli')) {
            ekle(n.initializer);
          }
          if (ts.isThrowStatement(n) && ts.isNewExpression(n.expression) && ts.isIdentifier(n.expression.expression) && n.expression.expression.text === 'Error') {
            ekle(n.expression.arguments?.[0]);
          }
          if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(n.left) && n.left.text === 'sonHata') {
            ekle(n.right);
          }
          if (ts.isFunctionDeclaration(n) && n.name && (n.name.text === 'pinPolitikasiKontrol' || n.name.text === 'dinlemeHatasiAcikla')) {
            const icGez = (x: ts.Node) => {
              if (ts.isReturnStatement(x) && x.expression) {
                if (ts.isBinaryExpression(x.expression) && x.expression.operatorToken.kind === ts.SyntaxKind.BarBarToken) {
                  ekle(x.expression.left);
                  ekle(x.expression.right);
                } else {
                  ekle(x.expression);
                }
              }
              ts.forEachChild(x, icGez);
            };
            icGez(n);
          }
        }
        ts.forEachChild(n, gez);
      };
      gez(sf);
      return bulunan;
    };

    const metinler = new Set<string>([
      ...topla('src/server/telefon-pilot.ts', false),
      ...topla('src/server/telefon-pilot-run.ts', false),
      ...topla('src/server/index.ts', true),
    ]);
    expect(metinler.size).toBeGreaterThanOrEqual(40);

    const eksikAnahtar: string[] = [];
    const cevrilmeyen: string[] = [];
    for (const tr of metinler) {
      if (!(tr in NOVA_EN)) {
        eksikAnahtar.push(tr);
        continue;
      }
      const ornek = tr.replace(/\{(\d+)\}/g, (_, i) => `475${i}`);
      if (novaDil.cevir(ornek) === ornek) cevrilmeyen.push(tr);
    }
    expect(eksikAnahtar).toEqual([]);
    expect(cevrilmeyen).toEqual([]);
  });
});
