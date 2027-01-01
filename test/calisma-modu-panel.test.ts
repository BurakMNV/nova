import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const oku = (ad: string) => readFileSync(new URL('../public/' + ad, import.meta.url), 'utf8');
const html = oku('index.html');
const app = oku('app.js');

describe('panelde çalışma modu', () => {
  it('dört mod ve ek ücretli API anahtarı ayarlarda', () => {
    for (const deger of ['otomatik', 'ekonomik', 'kalite', 'manuel']) expect(html).toContain(`<option value="${deger}">`);
    expect(html).toContain('id="ucretli-api" type="button" role="switch" aria-checked="false"');
    expect(html).toContain('id="havuz-ozet"');
  });
  it('mod sunucuya yazılır, eski "Elle seç" Manuel olarak taşınır, Manuel dışında Nova önerir', () => {
    expect(app).toContain("istek('/api/baskan', degisiklik)");
    expect(app).toContain("if (oku('dagit') === 'elle') return baskanAyariGonder({ mod: 'manuel' })");
    expect(app).toContain("(calismaModu || dagit.value) !== 'manuel' && yonlendirme");
  });
  it('kaydedilemezse yeniden deneme döngüsüne girmez', () => {
    const blok = app.slice(app.indexOf('async function baskanAyariGonder'), app.indexOf('async function baskanAyariOku'));
    expect(blok).not.toContain('baskanAyariOku(');
  });
});
