import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import { createGuard } from '../src/server/security.ts';
import { aliceKisitlariOlustur, bulutMetniMaskele, hassasTemizle } from '../src/server/alice.ts';
// @ts-expect-error ses modülü tarayıcı JS modülüdür (tsconfig allowJs kapalı).
import { bulutMetniMaskele as istemciBulutMaskele, gizliDesenleriTemizle, hassasVeriTemizle, hassasVeriyiDerinTemizle } from '../public/alice.js';

describe('hassas veri temizliği', () => {
  it('kart numarasını Luhn ile tanır, sıradan sayılara dokunmaz', () => {
    expect(hassasVeriTemizle('Kartım 4111 1111 1111 1111, cvv 123')).toBe('Kartım [KART], cvv [GİZLİ]');
    expect(hassasVeriTemizle('kart 5500-0000-0000-0004')).toBe('kart [KART]');
    expect(hassasVeriTemizle('sipariş no 1234567890123')).toBe('sipariş no 1234567890123');
    expect(hassasVeriTemizle('tel 0532 123 45 67, saat 14:30, yıl 2026')).toBe('tel 0532 123 45 67, saat 14:30, yıl 2026');
  });

  it('tek kullanımlık kodları siler', () => {
    expect(hassasVeriTemizle('Doğrulama kodunuz: 482913')).toBe('Doğrulama kodunuz: [KOD]');
    expect(hassasVeriTemizle('482913 is your verification code')).toBe('[KOD] is your verification code');
    expect(hassasVeriTemizle('OTP 1234')).toBe('OTP [KOD]');
    expect(hassasVeriTemizle('Toplantı 3 numaralı salonda')).toBe('Toplantı 3 numaralı salonda');
  });

  it('şifre, anahtar ve belirteçleri siler, düz cümleye dokunmaz', () => {
    expect(hassasVeriTemizle('şifrem Kedi2024!')).toBe('şifrem [GİZLİ]');
    expect(hassasVeriTemizle('şifre: abc123')).toBe('şifre: [GİZLİ]');
    expect(hassasVeriTemizle('şifre sıfırlama sayfası')).toBe('şifre sıfırlama sayfası');
    expect(hassasVeriTemizle('Authorization: Bearer abcdefghijklmnop.qrs')).toBe('Authorization: Bearer [GİZLİ]');
    expect(hassasVeriTemizle('anahtar sk-\x61nt-api03-abcdefghijklmnopqrstuvwxyz')).toBe('anahtar [GİZLİ]');
    expect(hassasVeriTemizle('gh\x70_abcdefghijklmnopqrstuvwxyz0123 ve AKIAABCDEFGHIJKLMNOP')).toBe('[GİZLİ] ve [GİZLİ]');
    expect(hassasVeriTemizle('jwt eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.SflKxwRJSMeKKF2QT4fw')).toBe('jwt [GİZLİ]');
    expect(hassasVeriTemizle('-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----')).toBe('[GİZLİ ANAHTAR]');
    expect(hassasVeriTemizle('Kerem kerem@ornek.com adresine yaz')).toBe('Kerem kerem@ornek.com adresine yaz');
  });

  it('araç sonucunu derinlemesine temizler, gizliDesenleri de kartı kapsar', () => {
    expect(hassasVeriyiDerinTemizle({ icerik: 'giriş kodu: 123456', liste: ['4111111111111111', 3], bos: null }))
      .toEqual({ icerik: 'giriş kodu: [KOD]', liste: ['[KART]', 3], bos: null });
    expect(gizliDesenleriTemizle('kart 4111111111111111')).toBe('kart [KART]');
    expect(hassasTemizle('şifre=gizli1')).toBe('şifre=[GİZLİ]');
  });

  it('Nova\'ten ajana giden talimattan hassas bilgiyi siler, panel talimatına dokunmaz', async () => {
    const app = Fastify();
    const guard = createGuard(4546);
    const headers = { host: '127.0.0.1:4546', origin: 'http://127.0.0.1:4546', 'x-orkestra-token': guard.token };
    guvenlikKancasiEkle(app, guard);
    const mesajlar: string[] = [];
    apiKaydet(app, {
      envanterOku: async () => [],
      // Durum okunamazsa Nova mesajı kartla onaya gider; bu test doğrudan iletimi ölçer.
      durumOku: () => ({ isler: [{ id: 'is1', mod: 'plan' }] }) as unknown as ReturnType<Parameters<typeof apiKaydet>[1]['durumOku']>,
      raporOku: () => undefined,
      isVarMi: () => true,
      komutBaslat: () => ({ id: 'x' }),
      mesajGonder: (_id: string, metin: string) => { mesajlar.push(metin); },
      durdur: async () => {},
      kapat: () => {},
      cevapla: () => {},
    });
    try {
      await app.inject({ method: 'POST', url: '/api/is/is1/mesaj', headers, payload: { metin: 'Kart 4111 1111 1111 1111 ile öde', kaynak: 'alice' } });
      await app.inject({ method: 'POST', url: '/api/is/is1/mesaj', headers, payload: { metin: 'Kart 4111 1111 1111 1111 ile öde' } });
      expect(mesajlar).toEqual(['Kart [KART] ile öde', 'Kart 4111 1111 1111 1111 ile öde']);
    } finally {
      await app.close();
    }
  });

  it('bulut çağrısından önce (istemci ve sunucu) şifre, OTP, 16 haneli kart ve IBAN bilgisini **** ile maskeler', () => {
    const ornek = [
      'şifrem Gizli2026!',
      'password=MySecret99',
      'OTP 482913',
      'Doğrulama kodunuz: 739104',
      'kart 4111 1111 1111 1111',
      'yedek 1234-5678-9012-3456',
      'IBAN TR33 0006 1005 1978 6457 8413 26',
    ].join(' | ');
    for (const temiz of [istemciBulutMaskele(ornek) as string, bulutMetniMaskele(ornek)]) {
      expect(temiz).toContain('şifrem ****');
      expect(temiz).toContain('password=****');
      expect(temiz).toContain('OTP ****');
      expect(temiz).toContain('Doğrulama kodunuz: ****');
      expect(temiz).toContain('kart ****');
      expect(temiz).toContain('yedek ****');
      expect(temiz).toContain('IBAN ****');
      expect(temiz).not.toContain('Gizli2026!');
      expect(temiz).not.toContain('MySecret99');
      expect(temiz).not.toContain('482913');
      expect(temiz).not.toContain('739104');
      expect(temiz).not.toContain('4111');
      expect(temiz).not.toContain('1234-5678');
      expect(temiz).not.toContain('TR33');
    }
    expect(hassasVeriTemizle('Hesap TR33 0006 1005 1978 6457 8413 26')).toBe('Hesap ****');
    // Sunucuda Gemini oturum belirteci oluşturulurken de tanıma notlarındaki hassas veriler **** olur.
    const { config } = aliceKisitlariOlustur({ tanimaNotlari: ornek });
    const sistemMetni = JSON.stringify(config.liveConnectConstraints?.config?.systemInstruction);
    expect(sistemMetni).toContain('şifrem ****');
    expect(sistemMetni).toContain('OTP ****');
    expect(sistemMetni).toContain('IBAN ****');
    expect(sistemMetni).not.toContain('Gizli2026!');
    expect(sistemMetni).not.toContain('TR33');
    expect(sistemMetni).not.toContain('1234-5678');
  });
});
