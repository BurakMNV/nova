import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const oku = (ad: string) => readFileSync(new URL('../public/' + ad, import.meta.url), 'utf8');

describe('hafıza merkezi paneli', () => {
  it('İşler panelinden açılır, notlar, hatırlatmalar ve kasa araması tek pencerede', () => {
    const html = oku('index.html');
    expect(html).toContain('<button id="hafiza-ac" type="button" aria-haspopup="dialog">');
    for (const id of ['hafiza-notlar', 'hafiza-hatirlatmalar', 'hafiza-olaylar', 'hafiza-ara-sonuc']) expect(html).toContain(`id="${id}"`);
    expect(oku('app.js')).toContain('hafizaKur({istek, demo})');
  });
  it('silme iki adımlı ve yalnız token taşıyan POST ile', () => {
    const js = oku('hafiza.js');
    expect(js).toContain("btn.textContent = 'Eminim, sil'");
    expect(js).toContain("istek('/api/alice/hafiza', { islem: 'listele' })");
    expect(js).not.toMatch(/innerHTML/);
  });
});
