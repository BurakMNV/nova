import { afterEach, describe, expect, it, vi } from 'vitest';

class Oge {
  children: Oge[] = [];
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  nitelik: Record<string, string> = {};
  dinleyen: Record<string, Array<(o: unknown) => void>> = {};
  textContent = ''; className = ''; hidden = false; disabled = false; value = '';
  constructor(public etiket: string) {}
  append(...c: unknown[]) { for (const x of c) if (x instanceof Oge) this.children.push(x); else this.textContent += String(x); }
  replaceChildren(...c: unknown[]) { this.children = []; this.append(...c); }
  before() {} after() {} remove() {} focus() {} showModal() {}
  setAttribute(ad: string, d: string) { this.nitelik[ad] = String(d); }
  getAttribute(ad: string) { return this.nitelik[ad] ?? null; }
  addEventListener(ad: string, fn: (o: unknown) => void) { (this.dinleyen[ad] ??= []).push(fn); }
  olay(ad: string) { for (const fn of this.dinleyen[ad] ?? []) fn({ preventDefault() {}, target: this }); }
  close() { this.olay('close'); }
  querySelector(): undefined { return undefined; }
  hepsi(): Oge[] { return [this, ...this.children.flatMap((c) => c.hepsi())]; }
}

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

/** Paneli yeni açılmış gibi yükler; tarayıcı deposu açılışlar arasında aynı kalır. */
async function ac(depo: Map<string, string>) {
  vi.resetModules();
  const govde = new Oge('body');
  vi.stubGlobal('navigator', { language: 'tr' });
  vi.stubGlobal('location', { search: '' });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => depo.get(k) ?? null, setItem: (k: string, v: unknown) => depo.set(k, String(v)), removeItem: (k: string) => depo.delete(k),
  });
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 200 }));
  vi.stubGlobal('document', {
    readyState: 'complete', body: govde, documentElement: new Oge('html'), createElement: (e: string) => new Oge(e),
    querySelector: () => null, getElementById: () => null, addEventListener() {},
  });
  // @ts-expect-error Browser JavaScript module.
  await import('../public/kurulum.js');
  await new Promise((r) => setTimeout(r, 20));
  const pencere = govde.children.filter((c) => c.nitelik.id === 'kurulum').at(-1);
  const dugme = (yazi: string) => pencere!.hepsi().find((o) => o.etiket === 'button' && (o.textContent === yazi || o.nitelik['aria-label'] === yazi))!;
  return {
    acik: Boolean(pencere),
    bas: (yazi: string) => dugme(yazi).olay('click'),
    kapat: () => pencere!.close(),
    adim: () => pencere!.hepsi().filter((o) => o.nitelik.role === 'tab').findIndex((o) => o.nitelik['aria-selected'] === 'true'),
  };
}

describe('Kurulum yarıda bırakılınca', () => {
  it('yeniden açılışta kaldığı adımdan sürer; yalnız Bitti tamamlar', async () => {
    const depo = new Map<string, string>();
    const ilk = await ac(depo);
    expect(ilk.adim()).toBe(0);
    ilk.bas('İleri');
    expect(ilk.adim()).toBe(1);
    ilk.kapat();

    const ikinci = await ac(depo);
    expect(ikinci.acik).toBe(true);
    expect(ikinci.adim()).toBe(1);
    ikinci.bas('İleri');
    ikinci.bas('Bitti');

    expect((await ac(depo)).acik).toBe(false);
  });

  it('bozuk kayıt ilk adımdan açar', async () => {
    expect((await ac(new Map([['kurulum-adim', 'x']]))).adim()).toBe(0);
    expect((await ac(new Map([['kurulum-adim', '9']]))).adim()).toBe(2);
  });
});
