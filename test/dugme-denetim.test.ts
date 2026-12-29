import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const oku = (ad: string) => readFileSync(new URL(`../public/${ad}`, import.meta.url), 'utf8');

describe('Pencereler dışarı tıklayınca güvenli biçimde kapanır', () => {
  it('paneldeki sabit pencerelere yerel pencere kapatma davranışı uygulanır', () => {
    const kaynak = oku('gunes.js');
    const dialog = { setAttribute: vi.fn() };
    const document = { querySelectorAll: vi.fn(() => [dialog]) };
    const satir = kaynak.split(/\r?\n/u).find((satir) => satir.includes("setAttribute('closedby'"));
    if (satir) runInNewContext(satir, { document });
    expect(document.querySelectorAll).toHaveBeenCalledWith('dialog:not(#sol-ayrinti)');
    expect(dialog.setAttribute).toHaveBeenCalledWith('closedby', 'any');
  });

  it.each([
    ['kurulum.js', 'kurulum'], ['kurulum.js', 'asistan-ayar'], ['kurulum.js', 'telefon-ayar'], ['skydive-ayar.js', 'skydive-ayar'],
  ])('%s içindeki %s penceresi açılırken kapatma davranışını belirtir', (dosya, id) => {
    const pencereler = oku(dosya).match(new RegExp(`el\\('dialog', \\{ id: '${id}'[^}]*\\}`, 'gu')) ?? [];
    expect(pencereler.length).toBeGreaterThan(0);
    for (const pencere of pencereler) expect(pencere).toContain("closedby: 'any'");
  });
});

it.each(['inci.css', 'kobalt.css'])('%s bütün kartlar gizliyken geri getirme düğmesini kapatmaz', (dosya) => {
  const gizlemeKurallari = [...oku(dosya).matchAll(/[^{}\r\n]*#balonlar:not\(:has\([^{}]*\{\s*display:\s*none\b/gu)];
  expect(gizlemeKurallari.length).toBeGreaterThan(0);
  for (const [kural] of gizlemeKurallari) expect(kural).toContain('[data-gizli]:not([hidden])');
});
