import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

describe('proje seçici yalnız seçilir', () => {
  it('seçili proje düzenlenebilir bir yazı kutusu değil, düğmedir', () => {
    expect(html).toMatch(/<button id="proje" type="button" role="combobox"[^>]*aria-haspopup="listbox"/);
    expect(html).not.toMatch(/<input id="proje"/);
    expect(html).toMatch(/id="proje-liste"[^>]*role="listbox"/);
  });
  it('arama ayrı kutuda yapılır, düğmedeki harfler adı değiştirmez', () => {
    expect(html).toMatch(/<input id="proje-ara"[^>]*type="search"/);
    expect(app).not.toMatch(/proje\.value\s*=/);
    expect(app).toMatch(/Seçili proje adı silinmez/);
  });
});
