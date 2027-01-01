import { describe, expect, expectTypeOf, it } from 'vitest';
import { aliceSistemTalimatiOlustur } from '../src/server/alice-talimat.ts';
import { VARSAYILAN_TON } from '../src/server/asistan-ayar.ts';

describe('Nova sesli asistan talimatı', () => {
  const temel = aliceSistemTalimatiOlustur();

  it('mevcut çağrı imzasını ve boş ayarların varsayılanlarını korur', () => {
    expectTypeOf(aliceSistemTalimatiOlustur).toEqualTypeOf<
      typeof import('../src/server/alice.ts').aliceSistemTalimatiOlustur
    >();
    expect(aliceSistemTalimatiOlustur('Nova', { ad: '', kurum: '', ton: '', izinliYollar: '' })).toBe(temel);
    expect(temel).toContain('Nova (kişisel yapay zekâ asistanı)');
    expect(temel).toContain(VARSAYILAN_TON);
    expect(temel).toContain('izinli yollara (yerel sabit diskler)');
  });

  it('kimliği ve kapsamı kişiselleştirir, oturum katmanının ek kurallarını ve sesini metne katmaz', () => {
    const ayar = { ad: 'Ada', kurum: 'Örnek Ajans', ton: 'sakin', izinliYollar: 'C:\\Projeler' };
    const metin = aliceSistemTalimatiOlustur('Nova', ayar);
    expect(metin).toContain('Sen Ada adlı');
    expect(metin).toContain('(Örnek Ajans)');
    expect(metin).toContain('Türkçe, sakin konuş');
    expect(metin).toContain('izinli yollara (C:\\Projeler)');
    expect(metin).not.toMatch(/Nova|kişisel yapay zekâ asistanı|yerel sabit diskler/);
    expect(aliceSistemTalimatiOlustur('Nova', { ...ayar, ses: 'Aoede', ekKurallar: 'Ek talimat' })).toBe(metin);
  });

  it('ses modeline kısa bir metin verir, numaralı liste ve seslendirilebilir çağrı örneği içermez', () => {
    expect(temel.split(/\s+/u).length).toBeLessThanOrEqual(220);
    expect(temel).not.toMatch(/^\s*\d+[.)]|[a-z]+_[a-z]+|bilgisayar\s*\(/mu);
  });

  it('kişisel bağlamı, alternatif denemeyi ve sonuç doğrulamayı korur', () => {
    for (const ifade of ['Hafıza notları', 'Operatör ve ekip notları', 'hafızaya kaydet',
      'başka güvenli bir yol', 'araç yanıtından gördüğün', 'çağrı metnini']) {
      expect(temel).toContain(ifade);
    }
  });

  it('kritik işlemleri ekran onayına bağlar, sırları bu iznin dışında tutar', () => {
    const onay = temel.split('.').find(cumle => cumle.includes('işleme özel ekran onayı'));
    for (const risk of ['Silme', 'ödeme', 'mesaj gönderme', 'yayınlama', 'zorla kapatma']) {
      expect(onay).toContain(risk);
    }
    expect(temel).toContain('Sesli “evet” yetmez');
    expect(temel).toMatch(/Şifre ve gizli bilgileri .*kaydetme.*paylaşma/);
    expect(temel).toMatch(/[İi]ş kaybı riski yoksa.*normal yoldan/);
  });
});
