import { describe, expect, it } from 'vitest';
import type { Etkinlik } from '../src/shared/model.ts';
import { devirNotu } from '../src/server/runner/devir.ts';

let n = 0;
const o = (tur: Etkinlik['tur'], metin: string, ek: Partial<Etkinlik> = {}): Etkinlik => ({ id: String(++n), t: '2026-12-16T10:00:00Z', tur, metin, ...ek });

describe('başkan devir notu', () => {
  it('görev, onaylı plan, yapılan/kalan, değişen dosya, son hata ve son sözü taşır', () => {
    const akis: Etkinlik[] = [
      o('operator', 'Sipariş sayfasına filtre ekle ve test yaz'),
      o('metin', 'Planı çıkarıyorum', { plan: { metin: '1. Filtre bileşeni\n2. API\n3. Test', durum: 'onaylandi', ozet: 'x', bolumler: [] } }),
      o('arac', 'Edit', { arac: { ad: 'Edit', ozet: 'src/siparis/Filtre.tsx', durum: 'tamam' } }),
      o('arac', 'Write', { arac: { ad: 'Write', ozet: 'src/siparis/api.ts', durum: 'tamam' } }),
      o('arac', 'Edit', { arac: { ad: 'Edit', ozet: 'src/siparis/Filtre.tsx', durum: 'tamam' } }),
      o('arac', 'Read', { arac: { ad: 'Read', ozet: 'README.md', durum: 'tamam' } }),
      o('arac', 'Edit', { arac: { ad: 'Edit', ozet: 'src/bozuk.ts', durum: 'hata' } }),
      o('metin', 'todo', { todo: [{ metin: 'Filtre bileşeni', durum: 'bitti' }, { metin: 'API', durum: 'suruyor' }, { metin: 'Test', durum: 'bekliyor' }] }),
      o('operator', 'devam et'),
      o('hata', 'vitest: 2 test kırık'),
      o('metin', 'API ucunu yazdım, testler kırık; düzeltiyorum.'),
    ];
    const not = devirNotu(akis, 'devam et');
    expect(not).toContain('Asıl görev: Sipariş sayfasına filtre ekle');
    expect(not).toContain('onayladığı plan: 1. Filtre bileşeni');
    expect(not).toMatch(/Yapılanlar:\n- Filtre bileşeni/);
    expect(not).toMatch(/Kalanlar:\n- \(yarıda\) API\n- Test/);
    expect(not).toMatch(/Değişen dosyalar[^\n]*\n- src\/siparis\/Filtre\.tsx\n- src\/siparis\/api\.ts$/m);
    expect(not).not.toContain('README.md');
    expect(not).not.toContain('bozuk.ts');
    expect(not).toContain('Son hata: vitest: 2 test kırık');
    expect(not).toContain('Başkanın son sözü: API ucunu yazdım');
  });
  it('tek mesajlık işte görevi tekrar yazmaz; boş akışta not yok', () => {
    expect(devirNotu([o('operator', 'Logo yap')], 'Logo yap')).toBe('');
    expect(devirNotu([], '')).toBe('');
  });
  it('eski turun hatası yeni devre taşınmaz ve not sınırlı kalır', () => {
    const akis = [o('operator', 'a'), o('hata', 'eski hata'), o('operator', 'b'), o('metin', 'x'.repeat(10000))];
    const not = devirNotu(akis, 'b');
    expect(not).not.toContain('eski hata');
    expect(not.length).toBeLessThanOrEqual(3500);
  });
});
