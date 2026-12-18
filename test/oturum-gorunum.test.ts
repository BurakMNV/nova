import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import { komutYonlendir } from '../src/server/anaAkis.ts';
import type { JobManager } from '../src/server/runner/jobs.ts';
import { createGuard } from '../src/server/security.ts';
// @ts-expect-error Saf işlevler tür beyanı olmayan tarayıcı modülünde yaşar.
import { gecen, oturumSayaclari, oturumlarKur } from '../public/oturumlar.js';

class Dugum {
  id = '';
  hidden = false;
  textContent = '';
  children: Dugum[] = [];
  dataset: Record<string, string> = {};
  classList = { toggle: vi.fn() };
  get childElementCount() { return this.children.length; }
  append(...cocuklar: Dugum[]) { this.children.push(...cocuklar); }
  insertBefore(dugum: Dugum) { this.children.unshift(dugum); }
  after() {}
  contains() { return false; }
  setAttribute() {}
  addEventListener() {}
  metinler(): string[] { return [this.textContent, ...this.children.flatMap((cocuk) => cocuk.metinler())]; }
}

describe('Oturum görünümü', () => {
  it('yalnız geçmişten gelen canlı oturumu açık sayar ve kaynak ile modeli satırda gösterir', async () => {
    const liste = new Dugum();
    const sayac = new Dugum();
    vi.stubGlobal('document', { createElement: () => new Dugum(), addEventListener: vi.fn() });
    try {
      const oturumlar = oturumlarKur({
        liste, sayac, bilgi: new Dugum(), sec: vi.fn(), klasor: () => 'Proje', modelAdi: (model: string) => model,
        istek: async () => ({ oturumlar: [{
          sessionId: 'harici', baslik: 'Gerçek istek', kaynak: 'uygulama',
          model: 'claude-sonnet-4-5', durum: 'bosta', son: '2026-12-11T13:00:00.000Z',
        }] }),
      });
      await oturumlar.proje('/proje');
      expect(sayac.textContent).toBe('Açık: 1 · Çalışan: 0');
      expect(liste.metinler()).toEqual(expect.arrayContaining(['Gerçek istek', 'Claude uygulaması', 'claude-sonnet-4-5']));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('/api/komut Nova kaynağını jobs.start çağrısına taşır ve geçersiz kaynağa 400 döner', async () => {
    const app = Fastify();
    const guard = createGuard(4545);
    guvenlikKancasiEkle(app, guard);
    const start = vi.fn<JobManager['start']>();
    start.mockReturnValue({
      id: 'is-1', cwd: process.cwd(), title: 'Oturum testi', createdAt: '2026-12-11T10:00:00Z',
      kaynak: 'alice', state: 'starting', ajan: 'claude', model: 'claude-opus-5-5', mod: 'bypassPermissions', etkinlik: [],
    });
    const jobs = { list: () => [], send: vi.fn<JobManager['send']>(), start };
    apiKaydet(app, {
      durumOku: () => { throw new Error('testte durum okunmaz'); },
      raporOku: () => undefined,
      isVarMi: () => false,
      komutBaslat: (proje, metin, secenek) => komutYonlendir(jobs, proje, metin, secenek ?? {}),
      mesajGonder: () => {},
      durdur: async () => {},
      kapat: () => {},
      cevapla: () => {},
    });
    const istek = {
      method: 'POST' as const, url: '/api/komut',
      headers: { host: '127.0.0.1:4545', origin: 'http://127.0.0.1:4545', 'x-orkestra-token': guard.token },
    };
    const payload = { proje: process.cwd(), metin: 'Oturum testi' };
    try {
      const alice = await app.inject({ ...istek, payload: { ...payload, kaynak: 'alice' } });
      expect(alice.statusCode).toBe(200);
      expect(alice.json()).toEqual({ id: 'is-1' });
      expect(start).toHaveBeenCalledExactlyOnceWith({ cwd: payload.proje, prompt: payload.metin, kaynak: 'alice' });

      const gecersiz = await app.inject({ ...istek, payload: { ...payload, kaynak: 'uygulama' } });
      expect(gecersiz.statusCode).toBe(400);
      expect(start).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
    }
  });

  it.each([[30, 'şimdi'], [300, '5 dk önce'], [5400, '1 sa önce']])('%i saniyeyi %s olarak biçimler', (saniye, beklenen) => {
    const simdi = Date.parse('2026-12-11T10:00:00Z');
    const son = new Date(simdi - saniye * 1000).toISOString();
    expect(gecen(son, simdi)).toBe(beklenen);
  });

  it('açık ve çalışan oturumları karışık durum listesinde sayar', () => {
    const durumlar = ['calisiyor', 'running', 'bosta', 'bekliyor', 'kapali', 'closed', 'hata', 'error', 'tamam'];
    expect(oturumSayaclari(durumlar.map((durum) => ({ durum })))).toEqual({ acik: 4, calisan: 2, kapali: 5 });
    expect(oturumSayaclari([])).toEqual({ acik: 0, calisan: 0, kapali: 0 });
  });
});
