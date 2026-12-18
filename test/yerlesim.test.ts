import { describe, expect, it } from 'vitest';
// @ts-expect-error public/yerlesim.js tarayıcı ES modülüdür.
import { miknatisla, yerHesapla, yerOku } from '../public/yerlesim.js';

describe('Panel yerleşimi', () => {
  it('konumu ekran oranı olarak tutar, ekran küçülse de paneli içeride bırakır', () => {
    expect(yerHesapla(1600, 900, 400, 600)).toEqual({ x: 8, y: 8, dx: 1184, dy: 284 });
    // Panel ekrandan genişse kaydırma alanı sıfırdır, panel taşmaz.
    expect(yerHesapla(390, 800, 414, 700)).toEqual({ x: 0, y: 8, dx: 0, dy: 84 });
    expect(yerOku({ x: 1.7, y: -2 })).toEqual({ x: 1, y: 0 });
    expect(yerOku({ x: 'a', y: 0 })).toBeNull();
    expect(yerOku(null)).toBeNull();
  });

  it('bırakırken kenara ve ortaya yakınsa oraya oturur, uzaksa olduğu yerde kalır', () => {
    expect(miknatisla(0.01, 1000)).toBe(0);
    expect(miknatisla(0.515, 1000)).toBe(0.5);
    expect(miknatisla(0.985, 1000)).toBe(1);
    expect(miknatisla(0.3, 1000)).toBe(0.3);
    expect(miknatisla(0.3, 0)).toBe(0.3);
  });
});
