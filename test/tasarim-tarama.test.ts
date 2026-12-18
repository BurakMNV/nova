import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Başsız tarayıcı + Impeccable taramasında (15 Aralık, sesli asistan dosyası §33) bulunan sorunların geri gelmemesi için.
const css = readFileSync(new URL('../public/inci.css', import.meta.url), 'utf8');

describe('Impeccable taraması', () => {
  it('zıplayan/esneyen geçiş eğrisi yok (cubic-bezier y değerleri 0..1 arasında)', () => {
    for (const m of css.matchAll(/cubic-bezier\(([^)]+)\)/g)) {
      const [, y1, , y2] = (m[1] ?? '').split(',').map(Number);
      expect(y1, m[0]).toBeLessThanOrEqual(1);
      expect(y2, m[0]).toBeLessThanOrEqual(1);
    }
  });
  it('gönder düğmesinde yoğun parlama ve sürekli nabız yok', () => {
    expect(css).not.toMatch(/gonder-parla/);
    expect(css).not.toMatch(/#komut-gonder\{box-shadow:0 0 /);
  });
  it('yörünge kartı kapalıyken DOM\'da görünmez metin olarak durmaz', () => {
    expect(css).toMatch(/\.inci \.profil \.profil-kart\{display:none;/);
    expect(css).toMatch(/\.inci \.profil\[aria-expanded=true\] \.profil-kart\{display:grid\}/);
    expect(css).toMatch(/@starting-style\{\.inci \.profil\[aria-expanded=true\] \.profil-kart/);
  });
  it('atlama bağlantıları odakta yerleşimi kaydırmaz', () => {
    expect(css).toMatch(/\.inci \.atla-baglanti\{\s*top:0;left:-9999px/);
  });
});
