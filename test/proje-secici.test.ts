import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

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

  it('yeni proje kutusu iç tıklamada açık kalır, dış tıklamada kapanır', () => {
    const projeYeniGoster = vi.fn();
    const dugme = {}, kutu = {}, disari = {};
    const kaynak = app.slice(app.indexOf("document.addEventListener('click', (olay) => {\n  if (!proje.contains"), app.indexOf("komut.addEventListener('submit'"));
    const dinleyiciler: Array<(olay: { target: object }) => void> = [];
    const eleman = (ic?: object) => ({ hidden: false, contains: (hedef: object) => hedef === ic });
    runInNewContext(kaynak, {
      document: { addEventListener: (_ad: string, fn: typeof dinleyiciler[number]) => dinleyiciler.push(fn) },
      proje: eleman(), projePaneli: eleman(), projePaneliniKapat: vi.fn(),
      projeYeni: eleman(dugme), projeYeniForm: eleman(kutu), projeYeniGoster,
    });
    for (const target of [dugme, kutu]) for (const fn of dinleyiciler) fn({ target });
    expect(projeYeniGoster).not.toHaveBeenCalled();
    for (const fn of dinleyiciler) fn({ target: disari });
    expect(projeYeniGoster).toHaveBeenCalledExactlyOnceWith(false);
  });
});
