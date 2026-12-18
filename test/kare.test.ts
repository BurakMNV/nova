import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error Tarayıcı modülü.
import { kareButcesi } from '../public/kare.js';

describe('Tuval çizim bütçesi', () => {
  for (const ekran of [59.94, 60, 90, 120, 144, 165, 240]) {
    for (const hedef of [30, 40, 60]) {
      it(ekran + ' Hz ekranda en çok ' + hedef + ' kare/sn', () => {
        const k = kareButcesi();
        let adet = 0;
        for (let i = 0; i < ekran * 10; i++) if (k.hazir(i * 1000 / ekran, hedef)) adet++;
        expect(Math.abs(adet - hedef * 10)).toBeLessThanOrEqual(2);
      });
    }
  }
  it('bekleme dönüşünde çizim yığılmaz ve sesle hız aynı karede yükselir', () => {
    const k = kareButcesi();
    expect(k.hazir(0, 40)).toBe(true);
    expect(k.hazir(10, 40)).toBe(false);
    expect(k.hazir(1000, 40)).toBe(true);
    expect(k.hazir(1000, 40)).toBe(false);
    expect(k.hazir(1001, 60)).toBe(true);
    k.sifirla();
    expect(k.hazir(1002, 60)).toBe(true);
  });
  it('çizim uzaktaysa bekler, yakınsa çağıranın animasyon karesini kullanır', () => {
    vi.useFakeTimers();
    try {
      const butce = kareButcesi();
      const ciz = vi.fn();
      butce.hazir(0, 20);
      expect(butce.sonra(0, ciz)).toBeDefined();
      vi.advanceTimersByTime(49);
      expect(ciz).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(ciz).toHaveBeenCalledOnce();
      expect(butce.sonra(50, ciz)).toBeUndefined();
      expect(ciz).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
