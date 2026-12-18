import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Etkinlik } from '../src/shared/model.ts';
import {
  etkinliktenPlanOku,
  etkinliktenSonYanitOku,
  planBilgisiOlustur,
  planBolumleriCikar,
  planBolumuOku,
  planOzetiHesapla,
  tamMetin,
  tekSatir,
} from '../src/server/kaynaklar/etkinlik.ts';

describe('tamMetin', () => {
  it('uzun cevabı kesmez, satır sonlarını korur', () => {
    const cevap = 'Birinci paragraf.\n\n- madde bir\n- madde iki\n\n' + 'x'.repeat(900);
    const sonuc = tamMetin(cevap);
    expect(sonuc).toContain('\n- madde bir\n- madde iki');
    expect(sonuc.length).toBe(cevap.length);
  });
  it('fazla boş satırı ikiye indirir ve kenar boşluğunu atar', () => {
    expect(tamMetin('  a\r\n\r\n\r\n\r\nb  ')).toBe('a\n\nb');
  });
  it('aşırı uzun metni sınırda keser ve not düşer', () => {
    const sonuc = tamMetin('y'.repeat(30), 10);
    expect(sonuc.startsWith('y'.repeat(10))).toBe(true);
    expect(sonuc).toContain('kesildi');
  });
  it('tekSatir araç ipuçları için tek satır kalır', () => {
    expect(tekSatir('a\nb', 300)).toBe('a b');
  });
});

describe('etkinlikEkle', () => {
  it('başkan cevabını kesmeden saklar, araç satırını tek satıra indirir', async () => {
    const { etkinlikEkle } = await import('../src/server/kaynaklar/etkinlik.ts');
    const liste: { t: string; tur: string; metin: string }[] = [];
    const cevap = '1. **Adım** açıklama\n2. İkinci adım\n' + 'z'.repeat(700);
    etkinlikEkle(liste as never, { t: 't', tur: 'metin', metin: cevap } as never);
    etkinlikEkle(liste as never, { t: 't', tur: 'arac', metin: 'Read: \n' + 'q'.repeat(400) } as never);
    expect(liste[0]?.metin).toBe(cevap);
    expect(liste[1]?.metin.length).toBe(300);
    expect(liste[1]?.metin).not.toContain('\n');
  });
});

describe('planOzetiHesapla, planBolumleriCikar ve planBolumuOku', () => {
  it('SHA-256 hex ilk 12 hanesini hesaplar ve #/## başlıklarından bölüm çıkarır (kod bloğunu atlar)', () => {
    const metin = [
      '# Genel Hedef',
      'Kısa giriş.',
      '```bash',
      '# Bu bir bash yorumudur',
      'echo ok',
      '```',
      '## Veritabanı Şeması',
      'Tablolar eklenir.',
      '### Alt ayrıntı',
      'Alt başlık ayrı bölüm sayılmaz.',
      '## Testler',
      'Vitest çalışır.',
    ].join('\n');

    const beklenenOzet = createHash('sha256').update(metin, 'utf8').digest('hex').slice(0, 12);
    expect(planOzetiHesapla(metin)).toBe(beklenenOzet);

    const bilgi = planBilgisiOlustur(metin, 'bekliyor');
    expect(bilgi.ozet).toBe(beklenenOzet);
    expect(bilgi.bolumler).toEqual([
      { no: 1, baslik: 'Genel Hedef' },
      { no: 2, baslik: 'Veritabanı Şeması' },
      { no: 3, baslik: 'Testler' },
    ]);

    expect(planBolumuOku(metin)).toEqual({ baslik: 'Plan', metin });
    expect(planBolumuOku(metin, '2')).toEqual({
      baslik: 'Veritabanı Şeması',
      metin: '## Veritabanı Şeması\nTablolar eklenir.\n### Alt ayrıntı\nAlt başlık ayrı bölüm sayılmaz.',
    });
    expect(planBolumuOku(metin, 'veritabani')).toEqual({
      baslik: 'Veritabanı Şeması',
      metin: '## Veritabanı Şeması\nTablolar eklenir.\n### Alt ayrıntı\nAlt başlık ayrı bölüm sayılmaz.',
    });
    expect(planBolumuOku(metin, '99')).toBeUndefined();
    expect(planBolumuOku(metin, 'olmayan')).toBeUndefined();
  });

  it('başlık yoksa 1./2) numaralı satırları kullanır, düz metinde boş dizi döner', () => {
    const numarali = [
      'Giriş cümlesi',
      '1. Sunucu modelini güncelle',
      '   Ayrıntı satırı',
      '2) API uçlarını ekle',
      '   Testleri yaz',
    ].join('\n');
    expect(planBolumleriCikar(numarali)).toEqual([
      { no: 1, baslik: 'Sunucu modelini güncelle' },
      { no: 2, baslik: 'API uçlarını ekle' },
    ]);
    expect(planBolumuOku(numarali, '2')?.metin).toBe('2) API uçlarını ekle\n   Testleri yaz');

    const duz = 'Sadece düz bir paragraf.\nİkinci satırda da başlık ya da numara yok.';
    expect(planBolumleriCikar(duz)).toEqual([]);
    expect(planBolumuOku(duz)).toEqual({ baslik: 'Plan', metin: duz });
    expect(planBolumuOku(duz, '1')).toBeUndefined();
  });

  it('etkinliktenPlanOku bekleyen planı önce seçer, yoksa son planı döner; etkinliktenSonYanitOku son metni bulur', () => {
    const etkinlik: Etkinlik[] = [
      { id: 'm-1', t: '2026-12-10T10:00:00.000Z', tur: 'metin', metin: 'İlk cevap' },
      {
        id: 'p-1',
        t: '2026-12-10T10:01:00.000Z',
        tur: 'plan',
        metin: 'Eski plan',
        plan: planBilgisiOlustur('# Eski\nA', 'onaylandi'),
      },
      {
        id: 'p-2',
        t: '2026-12-10T10:02:00.000Z',
        tur: 'plan',
        metin: 'Bekleyen plan',
        plan: planBilgisiOlustur('# Bekleyen\nB', 'bekliyor'),
      },
      { id: 'm-2', t: '2026-12-10T10:03:00.000Z', tur: 'metin', metin: 'Son tamamlanmış cevap' },
      { id: 's-1', t: '2026-12-10T10:03:01.000Z', tur: 'sonuc', metin: 'tur bitti, 3 sn' },
    ];

    expect(etkinliktenPlanOku(etkinlik, '1')).toEqual({ baslik: 'Bekleyen', metin: '# Bekleyen\nB' });
    expect(etkinliktenPlanOku(etkinlik, '1', 'p-1')).toEqual({ baslik: 'Eski', metin: '# Eski\nA' });
    expect(etkinliktenPlanOku(etkinlik, '1', 'p-yok')).toBeUndefined();
    expect(etkinliktenSonYanitOku(etkinlik)).toEqual({ metin: 'Son tamamlanmış cevap', olayId: 'm-2' });
  });

  it('#10 etkinliktenSonYanitOku son sonuc olayından sonraki devam eden tur metnini döndürmez', () => {
    const etkinlik: Etkinlik[] = [
      { id: 'op-1', t: '2026-12-10T10:00:00.000Z', tur: 'operator', metin: 'İlk istek' },
      { id: 'm-1', t: '2026-12-10T10:01:00.000Z', tur: 'metin', metin: 'Tamamlanan ilk yanıt' },
      { id: 's-1', t: '2026-12-10T10:01:01.000Z', tur: 'sonuc', metin: 'tur bitti, 2 sn' },
      { id: 'op-2', t: '2026-12-10T10:02:00.000Z', tur: 'operator', metin: 'İkinci istek' },
      { id: 'm-2', t: '2026-12-10T10:02:05.000Z', tur: 'metin', metin: 'Dosyalara bakıyorum...' },
    ];
    expect(etkinliktenSonYanitOku(etkinlik)).toEqual({ metin: 'Tamamlanan ilk yanıt', olayId: 'm-1' });
  });

  it('#12 uzun planlarda ozet, bolumler ve planBolumuOku kesilmemiş tam metinden hesaplanır', () => {
    const ortakGovde = '# Giriş\n' + 'A'.repeat(20_500);
    const planA = `${ortakGovde}\n## Son Adım\nA varyantı içeriği`;
    const planB = `${ortakGovde}\n## Son Adım\nB varyantı içeriği`;

    const bilgiA = planBilgisiOlustur(planA, 'bekliyor');
    const bilgiB = planBilgisiOlustur(planB, 'bekliyor');

    expect(bilgiA.metin).toContain('kesildi');
    expect(bilgiA.tamMetin).toBe(planA);
    expect(bilgiA.ozet).toBe(planOzetiHesapla(planA));
    expect(bilgiB.ozet).toBe(planOzetiHesapla(planB));
    expect(bilgiA.ozet).not.toBe(bilgiB.ozet);
    expect(bilgiA.bolumler).toEqual([
      { no: 1, baslik: 'Giriş' },
      { no: 2, baslik: 'Son Adım' },
    ]);

    const etkinlik: Etkinlik[] = [
      { id: 'p-uzun', t: '2026-12-10T10:00:00.000Z', tur: 'plan', metin: 'Giriş', plan: bilgiA },
    ];
    expect(etkinliktenPlanOku(etkinlik, '2')).toEqual({
      baslik: 'Son Adım',
      metin: '## Son Adım\nA varyantı içeriği',
    });
    expect(etkinliktenPlanOku(etkinlik)?.metin).toBe(planA);
  });

  it('#13 ayrıştırıcı ~~~ ve uzunluk-eşleşmeli çitleri, 4 boşluk/tab girintili kodu atlar ve ATX kapanış # kuralını uygular', () => {
    const metin = [
      '# C#',
      'Kısa açıklama.',
      '~~~bash',
      '# Tilde çitindeki yorum',
      '```',
      '# Hâlâ tilde çitindeyiz',
      '~~~',
      '````markdown',
      '```',
      '# 4 backtick içindeki 3 backtick çiti kapatmaz',
      '````',
      '    # Dört boşlukla girintili kod yorumu',
      '\t# Tab ile girintili kod yorumu',
      '## F# ve .NET ##',
      'Bölüm 2 gövdesi.',
      '# Sadece ###',
      '## Kapanışsız C# ##   ',
      'Son gövde.',
    ].join('\n');

    expect(planBolumleriCikar(metin)).toEqual([
      { no: 1, baslik: 'C#' },
      { no: 2, baslik: 'F# ve .NET' },
      { no: 3, baslik: 'Sadece' },
      { no: 4, baslik: 'Kapanışsız C#' },
    ]);
  });
});
