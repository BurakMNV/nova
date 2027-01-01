import { describe, expect, it } from 'vitest';
import type { Etkinlik } from '../src/shared/model.ts';
import { devirHazirla, devirNotu } from '../src/server/runner/devir.ts';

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
  it('taşmada kuyruğa giren son düzeltmeyi ve önceki düzeltmeyi bütçenin başında korur', () => {
    const ilk = o('operator', 'Asıl görev ' + 'a'.repeat(4000));
    const duzeltme = o('operator', 'Logoyu değiştirmeyin.');
    const bekleyen = o('operator', 'Renkleri de koruyun.');
    const plan = o('plan', 'Plan', { plan: { durum: 'onaylandi', metin: 'p'.repeat(3000), bolumler: [], ozet: 'x' } });
    const yapilanlar = o('todo', 'Yapılanlar', { todo: Array.from({ length: 16 }, (_, i) => ({ metin: `Test ${i} ` + 'x'.repeat(220), durum: 'bitti' })) });
    const cevap = o('metin', 'Başkanın cevabı ' + 'z'.repeat(3900));
    const { not, bolumler } = devirHazirla([ilk, plan, yapilanlar, duzeltme, cevap], duzeltme.metin, [bekleyen]);
    expect(not.length).toBeLessThanOrEqual(3500);
    expect(not).toMatch(/^Son düzeltmeler:\n- Renkleri de koruyun\.\n- Logoyu değiştirmeyin\./);
    expect(bolumler).toContainEqual({ ad: 'Son düzeltmeler', durum: 'aktarildi', kaynaklar: [bekleyen.id, duzeltme.id], aktarilan: 2, toplam: 2 });
    expect(bolumler.find(({ ad }) => ad === 'Plan')).toMatchObject({ durum: 'kisaltildi', kaynaklar: [plan.id] });
    expect(bolumler.find(({ ad }) => ad === 'Başkanın son sözü')).toMatchObject({ durum: 'yok', aktarilan: 0, toplam: 1 });
  });
  it('toplam bütçe dolmasa da adet sınırını kısaltma olarak kaydeder', () => {
    const todo = o('todo', 'Yapılanlar', { todo: Array.from({ length: 13 }, (_, i) => ({ metin: `Test ${i}`, durum: 'bitti' })) });
    const { not, bolumler } = devirHazirla([todo], '');
    expect(not).not.toContain('Test 12');
    expect(bolumler).toEqual([{ ad: 'Yapılanlar', durum: 'kisaltildi', kaynaklar: [todo.id], aktarilan: 12, toplam: 13 }]);
  });
});
