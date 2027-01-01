import { describe, expect, it, vi } from 'vitest';
import { enYeniler, geminiModelleri, ilkYanit } from '../src/server/gemini-model.ts';

const bekle = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Gemini model seçimi', () => {
  it('listedeki en yeniyi seçer; ailesi listede yoksa bilinen adı kullanır', () => {
    expect(enYeniler(['gemini-3.5-flash-lite', 'gemini-3.10-flash-lite', 'gemini-4-flash-lite', 'gemini-4-flash-lite-image', 'gemini-3.8-flash', 'gemini-4-helium', 'gemini-5-helium']))
      .toEqual({ lite: 'gemini-4-flash-lite', helium: 'gemini-5-helium', flash: 'gemini-3.8-flash' });
    expect(enYeniler(['gemini-helium', 'gemini-4-helium'])).toMatchObject({ helium: 'gemini-helium', lite: 'gemini-3.5-flash-lite' });
  });

  it('iki basamaklı alt sürümü daha yeni sayar', () => {
    expect(enYeniler(['gemini-3.8-flash', 'gemini-3.10-flash']).flash).toBe('gemini-3.10-flash');
  });

  it('liste okunamazsa bilinen adlarla sürer, okununca bir kez sorar', async () => {
    const list = vi.fn().mockRejectedValueOnce(new Error('ağ yok')).mockResolvedValue((async function* () {
      yield { name: 'models/gemini-6-flash-lite', supportedActions: ['generateContent'] };
      yield { name: 'models/gemini-9-flash-lite', supportedActions: ['embedContent'] };
    })());
    const ai = { models: { list } } as never;
    expect(await geminiModelleri(ai, 'a', ['lite', 'flash'], 'ozel')).toEqual(['ozel', 'gemini-3.5-flash-lite', 'gemini-3.8-flash']);
    expect((await geminiModelleri(ai, 'a', ['lite']))[0]).toBe('gemini-6-flash-lite');
    expect((await geminiModelleri(ai, 'a', ['lite']))[0]).toBe('gemini-6-flash-lite');
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('seçilen model yedekle aynıysa models/ önekiyle ikinci kez sıraya girmez', async () => {
    const list = vi.fn().mockResolvedValue([
      { name: 'models/gemini-6-flash-lite', supportedActions: ['generateContent'] },
      { name: 'models/gemini-6-flash', supportedActions: ['generateContent'] },
    ]);
    const ai = { models: { list } } as never;
    expect(await geminiModelleri(ai, 'ayni-model', ['lite', 'flash'], 'models/gemini-6-flash-lite'))
      .toEqual(['gemini-6-flash-lite', 'gemini-6-flash']);
  });

  it('listenin sonraki sayfası takılırsa beş saniyede bilinen modellerle devam eder', async () => {
    vi.useFakeTimers();
    try {
      const bekleyenSayfa = vi.fn(() => new Promise<never>(() => {}));
      const list = vi.fn().mockResolvedValue((async function* () {
        yield { name: 'models/gemini-6-flash-lite', supportedActions: ['generateContent'] };
        await bekleyenSayfa();
      })());
      const ai = { models: { list } } as never;
      const sonuc = vi.fn();
      const is = geminiModelleri(ai, 'takilan-liste', ['lite']).then(sonuc);
      await vi.advanceTimersByTimeAsync(4999);
      expect(bekleyenSayfa).toHaveBeenCalledOnce();
      expect(sonuc).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(sonuc).toHaveBeenCalledWith(['gemini-3.5-flash-lite']);
      await is;
    } finally {
      vi.useRealTimers();
    }
  });

  describe('güçlü model beklenirken', () => {
    const sor = (sureler: Record<string, number>) => (m: string, s: AbortSignal) => new Promise<string>((c, r) => {
      const t = setTimeout(() => (sureler[m]! < 0 ? r(new Error('503')) : c(m)), Math.abs(sureler[m]!));
      s.addEventListener('abort', () => { clearTimeout(t); r(s.reason); });
    });
    it('önce gelen zayıf yanıt güçlüyü ezmez', async () => {
      expect(await ilkYanit(['guclu', 'zayif'], 10, sor({ guclu: 60, zayif: 5 }), undefined, 500)).toBe('guclu');
      expect(await ilkYanit(['guclu', 'zayif'], 10, sor({ guclu: 60, zayif: 5 }))).toBe('zayif');
    });
    it('güçlü gecikirse, düşerse ya da süre biterse eldeki yanıt kaybolmaz', async () => {
      expect(await ilkYanit(['guclu', 'zayif'], 5, sor({ guclu: 5000, zayif: 5 }), undefined, 30)).toBe('zayif');
      expect(await ilkYanit(['guclu', 'zayif'], 5, sor({ guclu: -40, zayif: 5 }), undefined, 5000)).toBe('zayif');
      expect(await ilkYanit(['guclu', 'zayif'], 5, sor({ guclu: 5000, zayif: 5 }), AbortSignal.timeout(60), 5000)).toBe('zayif');
    });
    it('operatör durdurursa eldeki yanıt da kullanılmaz', async () => {
      const iptal = new AbortController();
      const is = ilkYanit(['guclu', 'zayif'], 5, sor({ guclu: 5000, zayif: 5 }), iptal.signal, 5000);
      setTimeout(() => iptal.abort(), 40);
      await expect(is).rejects.toMatchObject({ name: 'AbortError' });
    });
  });

  it('kaldırılan ya da yoğun modelden hemen sıradakine geçer', async () => {
    const sorulan: string[] = [];
    const yanit = await ilkYanit(['eski', 'yogun', 'iyi'], 5000, async (m) => { sorulan.push(m); if (m !== 'iyi') throw new Error(m === 'eski' ? '404 not found' : '503'); return m; });
    expect(yanit).toBe('iyi');
    expect(sorulan).toEqual(['eski', 'yogun', 'iyi']);
  });

  it('geciken modeli beklerken sıradakini de dener; ilk yanıt kazanır, öbürü iptal edilir', async () => {
    let iptal = false;
    const yanit = await ilkYanit(['yavas', 'hizli'], 20, (m, s) => m === 'hizli' ? Promise.resolve(m) : new Promise((_c, r) => { s.addEventListener('abort', () => { iptal = true; r(new Error('iptal')); }); }));
    expect(yanit).toBe('hizli');
    expect(iptal).toBe(true);
  });

  it('hepsi düşerse kota hatasını söyler; durdurunca hemen biter ve yeni model sorulmaz', async () => {
    await expect(ilkYanit(['a', 'b', 'c'], 5000, async (m) => { throw new Error(m === 'b' ? '429 RESOURCE_EXHAUSTED' : '503'); })).rejects.toThrow('429');
    const kesici = new AbortController();
    const sor = vi.fn(() => new Promise<string>(() => {}));
    const is = ilkYanit(['a', 'b'], 30, sor, kesici.signal);
    await bekle(5);
    kesici.abort(new Error('durduruldu'));
    await expect(is).rejects.toThrow('durduruldu');
    await bekle(50);
    expect(sor).toHaveBeenCalledTimes(1);
  });

  it('istek başlamadan iptal edilirse modele soru göndermez', async () => {
    const kesici = new AbortController();
    const sor = vi.fn().mockResolvedValue('yanıt');
    const is = ilkYanit(['a', 'b'], 5000, sor, kesici.signal);
    kesici.abort(new Error('durduruldu'));
    await expect(is).rejects.toThrow('durduruldu');
    expect(sor).not.toHaveBeenCalled();
  });

  it('kota için hata metnindeki rastgele sayıyı değil HTTP durumunu kullanır', async () => {
    const gecici = Object.assign(new Error('servis yoğun'), { status: 503 });
    const kaldirilan = Object.assign(new Error('Model uid-4290 bulunamadı.'), { status: 404 });
    const kota = Object.assign(new Error('limit doldu'), { status: 429 });
    const sor = (a: Error, b: Error) => vi.fn().mockRejectedValueOnce(a).mockRejectedValueOnce(b);
    await expect(ilkYanit(['a', 'b'], 5000, sor(gecici, kaldirilan))).rejects.toBe(gecici);
    await expect(ilkYanit(['a', 'b'], 5000, sor(gecici, kota))).rejects.toBe(kota);
    await expect(ilkYanit(['a', 'b'], 5000, sor(kaldirilan, gecici))).rejects.toBe(gecici);
  });

  it('bütün modeller takılırsa dış sinyal olmadan da zaman aşımına uğrar', async () => {
    vi.useFakeTimers();
    try {
      const sor = vi.fn((_m: string, _signal: AbortSignal) => new Promise<never>(() => {}));
      const hata = vi.fn();
      const is = ilkYanit(['a', 'b'], 5000, sor).catch(hata);
      await vi.advanceTimersByTimeAsync(180_000);
      expect(sor).toHaveBeenCalledTimes(2);
      expect(hata).toHaveBeenCalledWith(expect.objectContaining({ name: 'TimeoutError' }));
      expect(sor.mock.calls.every(([, signal]) => signal.aborted)).toBe(true);
      await is;
    } finally {
      vi.useRealTimers();
    }
  });
});
