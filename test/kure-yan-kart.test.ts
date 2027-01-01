import { describe, expect, it, vi } from 'vitest';

class SahteOge {
  id = '';
  className = '';
  hidden = false;
  disabled = false;
  textContent = '';
  title = '';
  dataset: Record<string, string> = {};
  style = {
    left: '',
    degerler: {} as Record<string, string>,
    setProperty(k: string, v: string) { this.degerler[k] = v; },
  };
  nitelikler = new Map<string, string>();
  onclick: (() => void) | null = null;
  oncontextmenu: ((e: unknown) => void) | null = null;
  onpointerdown: ((e: unknown) => void) | null = null;
  onpointercancel: (() => void) | null = null;
  width = 84;
  height = 84;
  toggleAttribute(ad: string, acik?: boolean) {
    if (acik) this.nitelikler.set(ad, '');
    else this.nitelikler.delete(ad);
    return Boolean(acik);
  }
  hasAttribute(ad: string) { return this.nitelikler.has(ad); }
  getContext() {
    return { clearRect() {}, save() {}, beginPath() {}, arc() {}, closePath() {}, clip() {}, drawImage() {}, restore() {} };
  }
  hasPointerCapture() { return false; }
  releasePointerCapture() {}
  setPointerCapture() {}
  closest(secici: string) {
    if (secici.includes('.ekran-karti') && this.className.includes('ekran-karti') && !this.hidden) return this;
    return null;
  }
}

describe('public/kure.js yan yazi ve onay kartlari', () => {
  it('kisa konusma yazisi tiklamayi gecirir; ozel ve sunucu onay kartlari buyuk pencereyi acmadan karar alir', async () => {
    vi.resetModules();
    vi.useFakeTimers();

    const ogeler = new Map<string, SahteOge>();
    for (const id of ['kure', 'ses', 'yuz', 'rozet', 'ac', 'gizle', 'soz', 'soz-kim', 'soz-metin', 'onay-karti', 'onay-baslik', 'onay-ozet', 'onay-evet', 'onay-hayir']) {
      const o = new SahteOge();
      o.id = id;
      if (id === 'soz' || id === 'onay-karti' || id === 'rozet' || id === 'kure') o.hidden = true;
      if (id === 'onay-karti') o.className = 'ekran-karti onay-karti';
      ogeler.set(id, o);
    }

    const body = new SahteOge();
    const gonderilen: Array<[string, unknown]> = [];
    let cizDinleyici: ((veri: Record<string, unknown>) => void) | undefined;
    let imlecKontrol: ((x: number, y: number) => boolean) | undefined;
    let hitTarget: SahteOge | null = null;

    const fetchMock = vi.fn(async (yol: string, init?: { method?: string; body?: string }) => {
      if (yol === '/api/durum') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            aliceOnaylari: [{ onayId: 'onay-42', durum: 'bekliyor', ozet: 'Depoyu derle', hedef: { proje: 'D:\\proje\\demo' } }],
            bekleyenler: [],
          }),
        };
      }
      if (yol === '/api/alice/onay') {
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });

    vi.stubGlobal('document', {
      body,
      querySelector: (secici: string) => {
        if (secici === 'meta[name="orkestra-token"]') return { content: 'gizli-token' };
        const m = secici.match(/^#(.+)$/);
        return m?.[1] ? ogeler.get(m[1]) ?? null : null;
      },
      getElementById: (id: string) => ogeler.get(id) ?? null,
      elementFromPoint: () => hitTarget,
    });
    vi.stubGlobal('window', Object.assign(new EventTarget(), {
      devicePixelRatio: 1,
      kure: {
        gonder: (ad: string, veri?: unknown) => gonderilen.push([ad, veri]),
        imlec: (fn: (x: number, y: number) => boolean) => { imlecKontrol = fn; },
        ustundeDinle: () => {},
        dinle: (fn: (veri: Record<string, unknown>) => void) => { cizDinleyici = fn; },
        sesDinle: () => {},
      },
    }));
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) { queueMicrotask(() => this.onerror?.()); }
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('location', { pathname: '/kure' });

    try {
      // @ts-expect-error Tarayıcı modülü.
      await import('../public/kure.js');
      await Promise.resolve();
      await Promise.resolve();
      expect(cizDinleyici).toBeTypeOf('function');

      // 1. Kisa konusma yazisi gorunur, tıklamayi gecirir
      cizDinleyici!({ sol: 340, kart: false, durum: 'konusuyor', yazi: { kim: 'Nova', metin: 'Hava güneşli.' } });
      expect(ogeler.get('soz')!.hidden).toBe(false);
      expect(ogeler.get('soz-kim')!.textContent).toBe('Nova');
      expect(ogeler.get('soz-metin')!.textContent).toBe('Hava güneşli.');
      expect(body.dataset.yan).toBe('sol');
      hitTarget = ogeler.get('soz')!;
      expect(imlecKontrol!(20, 74)).toBe(false);

      // 2. Ozel onay karti acilinca yazi gizlenir, kart tiklanabilir olur ve onay IPC gonderir
      cizDinleyici!({
        sol: 0,
        kart: false,
        durum: 'onay',
        ozelKart: { id: 'k-1', baslik: 'Bilgisayarı uyut?', ozet: 'Onay gerekli', onayMetni: 'Uyut', redMetni: 'Vazgeç', baglanti: false },
      });
      expect(ogeler.get('soz')!.hidden).toBe(true);
      expect(ogeler.get('onay-karti')!.hidden).toBe(false);
      expect(ogeler.get('onay-baslik')!.textContent).toBe('Bilgisayarı uyut?');
      expect(body.dataset.yan).toBe('sag');
      hitTarget = ogeler.get('onay-karti')!;
      expect(imlecKontrol!(200, 74)).toBe(true);
      ogeler.get('onay-evet')!.onclick?.();
      expect(gonderilen.at(-1)).toEqual(['kart-onay', 'k-1']);

      // 3. Sunucu onay karti (/api/durum -> POST /api/alice/onay)
      cizDinleyici!({ sol: 0, kart: false, durum: 'onay' });
      await vi.advanceTimersByTimeAsync(10);
      expect(ogeler.get('onay-karti')!.hidden).toBe(false);
      expect(ogeler.get('onay-baslik')!.textContent).toBe('Depoyu derle');
      expect(ogeler.get('onay-ozet')!.textContent).toBe('Proje: demo');
      expect(gonderilen).toContainEqual(['onay-var', undefined]);

      ogeler.get('onay-evet')!.onclick?.();
      await vi.advanceTimersByTimeAsync(10);
      const onayCagri = fetchMock.mock.calls.find(([yol]) => yol === '/api/alice/onay');
      expect(onayCagri).toBeTruthy();
      expect(JSON.parse(onayCagri![1]!.body!)).toEqual({ onayId: 'onay-42', karar: 'evet', kaynak: 'kart' });
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});
