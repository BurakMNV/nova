import { describe, expect, it } from 'vitest';
import type { Is, BekleyenKarar } from '../src/shared/model.ts';
import { Gecisler } from '../src/server/gecis.ts';
import { DurumMerkezi } from '../src/server/durum.ts';
// @ts-expect-error Panelin yalın JS modülü için bildirim dosyası yok.
import { araliklar, grupla } from '../public/sema.js';

const an = Date.parse('2026-12-29T10:00:00Z');
const dk = 60_000;
const is: Is = {
  id: 'a', ajan: 'gpt', rol: 'kod', model: '', gorev: 'Test', proje: '', tur: 'baskan',
  durum: 'calisiyor', basladi: new Date(an - 40 * dk).toISOString(),
};
const soru: BekleyenKarar = {
  id: 'soru', isId: 'a', tur: 'soru', ajan: 'gpt', baslik: 'Seçim', ozet: '', proje: '', ilkT: is.basladi,
};

describe('çalışma şeridi', () => {
  it('harici kararı yalnız kayıtlı oturumuna bağlar ve beklediği süreyi gösterir', () => {
    const oturum: Is = { ...is, id: 'oturum:masa', sessionId: 'masa', tur: 'oturum', durum: 'bosta' };
    const harici: BekleyenKarar = { ...soru, tur: 'harici', id: 'harici:masa:arac', isId: '' };
    const baska = { ...harici, id: 'harici:baska:arac' };
    const merkez = new DurumMerkezi({
      config: { projeKokleri: [], bitenSaat: 48 },
      baskanlar: () => [], baskanCanliMi: () => false, oturumIsleri: () => [oturum],
      defterIsleri: () => [], plan: () => undefined, limitler: () => ({}),
      hariciBekleyenler: t => t < an + dk ? [harici, baska] : [],
    });
    const ilk = merkez.anlik(an);
    const agac = grupla(ilk.isler, ilk.bekleyenler, new Map());
    expect(agac.gruplar[0].kararlar).toEqual([{ ...harici, isId: oturum.id }]);
    expect(agac.diger).toEqual([baska]);
    expect(harici.isId).toBe('');
    const son = merkez.anlik(an + dk);
    expect(araliklar(son.isler[0], an + dk * 2)).toEqual([{ bas: an, son: an + dk, kod: 2 }]);
    merkez.kapat();
  });

  it('işin başlangıcından önceki geçişi çalışma olarak çizmez', () => {
    const basladi = new Date(an).toISOString();
    expect(araliklar({ basladi, gecisler: [[an - dk, 1]] }, an + dk))
      .toEqual([{ bas: an, son: an + dk, kod: 1 }]);
  });

  it('ilk gözlemden öncesini, boşta geçen süreyi ve teslimden sonrasını doldurmaz', () => {
    const g = new Gecisler();
    const ilk = g.izle([is], [], an)[0]!;
    expect(araliklar(ilk, an)).toEqual([]);
    expect(g.izle([is], [], an + 1000)).toEqual([ilk]);
    const bos: Is = { ...is, durum: 'bekliyor' };
    g.izle([bos], [], an + dk);
    g.izle([bos], [soru], an + 2 * dk);
    g.izle([is], [], an + 3 * dk);
    const son: Is = { ...is, durum: 'tamam', bitti: new Date(an + 4 * dk).toISOString() };
    const teslim = g.izle([son], [], an + 5 * dk)[0]!;
    expect(araliklar(teslim, an + 5 * dk)).toEqual([
      { bas: an, son: an + dk, kod: 1 },
      { bas: an + 2 * dk, son: an + 3 * dk, kod: 2 },
      { bas: an + 3 * dk, son: an + 4 * dk, kod: 1 },
    ]);
    expect(ilk.gecisler).toEqual([[an, 1]]);
    expect(is.gecisler).toBeUndefined();
    expect(g.izle([son], [], an + 20 * dk)[0]?.gecisler).toBeUndefined();
  });

  it('15 dakikayı keser, bir saatten eski zaman taşımaz, değişim sayısı sınırlıdır', () => {
    const g = new Gecisler();
    g.izle([is], [], an);
    const t = an + 70 * dk;
    const uzun = g.izle([is], [], t)[0]!;
    expect(uzun.gecisler?.[0]?.[0]).toBeGreaterThanOrEqual(t - 60 * dk);
    expect(araliklar(uzun, t)).toEqual([{ bas: t - 15 * dk, son: t, kod: 1 }]);
    for (let i = 1; i < 130; i++) g.izle([is], i % 2 ? [soru] : [], t + i * 1000);
    const iz = g.izle([is], [], t + 130_000)[0]!.gecisler!;
    expect(iz).toHaveLength(48);
    expect(iz.at(-1)).toEqual([t + 130_000, 1]);
    expect(JSON.stringify(iz).length).toBeLessThan(1000);
  });

  it('kayıp veya kimliği tekrar kullanılmış işi önceki şeritle birleştirmez', () => {
    const g = new Gecisler();
    g.izle([is], [], an);
    g.izle([], [], an + dk);
    expect(g.izle([is], [], an + 2 * dk)[0]?.gecisler).toEqual([[an + 2 * dk, 1]]);
    const yeni = { ...is, basladi: new Date(an + 3 * dk).toISOString() };
    expect(g.izle([yeni], [], an + 3 * dk)[0]?.gecisler).toEqual([[an + 3 * dk, 1]]);
  });

  it('abone yokken bildirimlerden izler, yeni aboneye son geçişleri verir', async () => {
    const serit: Is = { ...is, tur: 'serit' };
    const merkez = new DurumMerkezi({
      config: { projeKokleri: [], bitenSaat: 48 },
      baskanlar: () => [], baskanCanliMi: () => false, oturumIsleri: () => [],
      defterIsleri: () => [serit], plan: () => undefined, limitler: () => ({}),
    });
    merkez.bildir();
    await Promise.resolve();
    serit.durum = 'bekliyor';
    let kodlar;
    merkez.aboneOl((mesaj) => {
      if (mesaj.tip === 'durum') kodlar = mesaj.durum.isler[0]?.gecisler?.map(([, kod]) => kod);
    });
    expect(kodlar).toEqual([1, 2]);
    merkez.kapat();
  });
});

describe('iş ağacı', () => {
  it('boş ve tek işte yapay düğüm üretmez', () => {
    expect(grupla([], [], new Map()).gruplar).toEqual([]);
    expect(grupla([is], [], new Map()).gruplar).toEqual([{ is, alt: [], kararlar: [] }]);
  });

  it('12 işte kararın grubunu üste alır, veri sırası ters dönse de kalanları oynatmaz', () => {
    const siralar = new Map();
    const isler = Array.from({ length: 11 }, (_, i) => ({ ...is, id: String(i) }));
    const alt = { ...is, tur: 'serit', ana: '8', anaKaynak: 'tahmin' };
    const tum = [...isler, alt];
    grupla(tum, [], siralar);
    const { gruplar } = grupla(tum.reverse(), [soru], siralar);
    expect(gruplar.map((g: { is: Is }) => g.is.id)).toEqual(['8', '0', '1', '2', '3', '4', '5', '6', '7', '9', '10']);
    expect(gruplar[0].alt).toEqual([alt]);
    expect(gruplar[0].kararlar).toEqual([soru]);
  });

  it('kaynağı ya da ebeveyni olmayan işleri ayrı tutar, karar kaybolmaz', () => {
    const kayip = { ...is, id: 'b', tur: 'serit', ana: 'yok', anaKaynak: 'kayit' };
    const belirsiz = { ...kayip, id: 'c', ana: 'a', anaKaynak: undefined };
    const karar = { ...soru, isId: 'b' };
    const veri = grupla([is, belirsiz, kayip], [karar], new Map());
    expect(veri.gruplar[0].alt).toEqual([]);
    expect(veri.bagimsiz).toEqual([kayip, belirsiz]);
    expect(veri.diger).toEqual([karar]);
  });
});
