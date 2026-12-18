import { describe, expect, it } from 'vitest';
// @ts-expect-error Tarayıcı modülü (allowJs kapalı).
import { ACMA_RAMP_MS, KESME_ESIK_MS, KISIK_KAZANC, KISMA_ESIK_MS, KISMA_RAMP_MS, ON_TAMPON_MS, SESSIZLIK_TOLERANS_MS, YANKI_CARPANI, sozKesmeBaslangic, sozKesmeDurumu } from '../public/soz-kesme.js';

interface KareGirdi {
  veri?: string;
  rms?: number;
  calanRms?: number;
  gurultu?: number;
  sureMs?: number;
  metin?: string;
}

function diziyiKos(kareler: KareGirdi[]) {
  let durum = sozKesmeBaslangic();
  const eylemler: string[] = [];
  const gonderilen: unknown[] = [];
  for (const kare of kareler) {
    const sonuc = sozKesmeDurumu(durum, kare);
    durum = sonuc.durum;
    eylemler.push(sonuc.eylem);
    gonderilen.push(...sonuc.gonderilecek);
  }
  return { durum, eylemler, gonderilen };
}

describe('public/soz-kesme.js — saf söz kesme ve duraksama makinesi', () => {
  it('sabit eşikler hedef davranış sözleşmesine uygundur', () => {
    expect(ON_TAMPON_MS).toBe(500);
    expect(KISMA_ESIK_MS).toBe(120);
    expect(KESME_ESIK_MS).toBe(600);
    expect(SESSIZLIK_TOLERANS_MS).toBe(400);
    expect(YANKI_CARPANI).toBe(0.35);
    expect(KISIK_KAZANC).toBe(0.25);
    expect(KISMA_RAMP_MS).toBe(80);
    expect(ACMA_RAMP_MS).toBe(150);
  });

  it('öksürük 150 ms → önce kıs, sessizlik sonrası geri aç; kesme olmaz', () => {
    const kareler: KareGirdi[] = [
      // 160 ms (8×20 ms) öksürük
      ...Array.from({ length: 8 }, (_, i) => ({ veri: `oksuruk-${i}`, rms: 0.08 })),
      // 400 ms (20×20 ms) sessizlik
      ...Array.from({ length: 20 }, (_, i) => ({ veri: `sessiz-${i}`, rms: 0.002 })),
    ];
    const { eylemler, durum } = diziyiKos(kareler);
    expect(eylemler).toContain('kis');
    expect(eylemler).toContain('ac');
    expect(eylemler).not.toContain('kes');
    expect(eylemler.indexOf('kis')).toBe(5); // 6. kare = 120 ms
    expect(eylemler.indexOf('ac')).toBe(27); // 8 + 20 - 1 = 400 ms sessizlik sonrası
    expect(durum.faz).toBe('bekle');
  });

  it('"hı" 250 ms → kıs, sonra geri aç; kesme olmaz', () => {
    const kareler: KareGirdi[] = [
      // 260 ms (13×20 ms) kısa "hı"
      ...Array.from({ length: 13 }, (_, i) => ({ veri: `hi-${i}`, rms: 0.07 })),
      // 400 ms (20×20 ms) sessizlik
      ...Array.from({ length: 20 }, (_, i) => ({ veri: `bos-${i}`, rms: 0.001 })),
    ];
    const { eylemler, durum } = diziyiKos(kareler);
    expect(eylemler).toContain('kis');
    expect(eylemler).toContain('ac');
    expect(eylemler).not.toContain('kes');
    expect(durum.faz).toBe('bekle');
  });

  it('700 ms konuşma (aralarında 200 ms hece boşluğu) → keser ve ön tampon dahil tüm kareler sırayla gönderilir', () => {
    const onTampon = Array.from({ length: 5 }, (_, i) => ({ veri: `on-${i}`, rms: 0.003 })); // 100 ms ön tampon
    const ilkBolum = Array.from({ length: 13 }, (_, i) => ({ veri: `k1-${i}`, rms: 0.09 })); // 260 ms konuşma
    const araBosluk = Array.from({ length: 10 }, (_, i) => ({ veri: `ara-${i}`, rms: 0.002 })); // 200 ms hece boşluğu
    const ikinciBolum = Array.from({ length: 12 }, (_, i) => ({ veri: `k2-${i}`, rms: 0.09 })); // 240 ms konuşma (toplam 700 ms)
    const tumKareler = [...onTampon, ...ilkBolum, ...araBosluk, ...ikinciBolum];

    const { eylemler, gonderilen, durum } = diziyiKos(tumKareler);
    expect(eylemler).toContain('kis');
    expect(eylemler).toContain('kes');
    expect(eylemler).not.toContain('ac');
    expect(durum.faz).toBe('kesildi');
    // Ön tampon (5 kare) + 260 ms konuşma + 200 ms boşluk + 240 ms konuşma = hiçbir kare düşmeden sırayla gitti.
    expect(gonderilen).toEqual(tumKareler.map((k) => k.veri));
  });

  it('ön tampon en çok 500 ms (25 kare) tutar, taşanı eskiden atar', () => {
    const uzunSessizlik = Array.from({ length: 30 }, (_, i) => ({ veri: `s-${i}`, rms: 0.001 }));
    const baslangic = Array.from({ length: 6 }, (_, i) => ({ veri: `k-${i}`, rms: 0.08 }));
    const { eylemler, gonderilen } = diziyiKos([...uzunSessizlik, ...baslangic]);
    expect(eylemler.at(-1)).toBe('kis');
    // 500 ms / 20 ms = 25 kare (son 19 sessizlik + 6 konuşma karesi)
    expect(gonderilen).toHaveLength(25);
    expect(gonderilen[0]).toBe('s-11');
    expect(gonderilen.at(-1)).toBe('k-5');
  });

  it('"bi dk" metni → anında keser ve ön tamponu iletir', () => {
    let durum = sozKesmeBaslangic();
    durum = sozKesmeDurumu(durum, { veri: 'on-0', rms: 0.002 }).durum;
    const sonuc = sozKesmeDurumu(durum, { veri: 'son', rms: 0.01, metin: 'bi dk' });
    expect(sonuc.eylem).toBe('kes');
    expect(sonuc.durum.faz).toBe('kesildi');
    expect(sonuc.gonderilecek).toEqual(['on-0', 'son']);
  });

  it('Nova’nın kendi yankısı (çalan rms 0.2, mikrofon 0.05) → hiçbir şey yapmaz', () => {
    const kareler = Array.from({ length: 40 }, (_, i) => ({
      veri: `yanki-${i}`,
      rms: 0.05,
      calanRms: 0.2, // 0.2 * 0.35 = 0.07 > 0.05
    }));
    const { eylemler, gonderilen, durum } = diziyiKos(kareler);
    expect(eylemler.every((e) => e === 'bekle')).toBe(true);
    expect(gonderilen).toEqual([]);
    expect(durum.faz).toBe('bekle');
  });

  it('kesme sonrası ilk kare beklemeden hemen gönderilir', () => {
    const kesSonuc = sozKesmeDurumu(sozKesmeBaslangic(), { veri: 'tetik', rms: 0.01, metin: 'dur' });
    expect(kesSonuc.eylem).toBe('kes');
    const sonraki = sozKesmeDurumu(kesSonuc.durum, { veri: 'ilk-kare', rms: 0.005 });
    expect(sonraki.eylem).toBe('gonder');
    expect(sonraki.gonderilecek).toEqual(['ilk-kare']);
  });
});
