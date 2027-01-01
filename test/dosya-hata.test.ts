import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { dosyaYoluCoz, dosyaOku, klasorYoluCoz, klasorListele } = vi.hoisted(() => ({
  dosyaYoluCoz: vi.fn(),
  dosyaOku: vi.fn(),
  klasorYoluCoz: vi.fn(),
  klasorListele: vi.fn(),
}));

vi.mock('../src/server/klasor.ts', async () => {
  const asil = await vi.importActual<typeof import('../src/server/klasor.ts')>('../src/server/klasor.ts');
  return {
    ...asil,
    aliceDosyaYoluCoz: dosyaYoluCoz,
    aliceDosyaOku: dosyaOku,
    aliceKlasorYoluCoz: klasorYoluCoz,
    aliceKlasorListele: klasorListele,
  };
});

import { apiKaydet, guvenlikKancasiEkle, type ApiBagimlilik } from '../src/server/api.ts';
import { createGuard } from '../src/server/security.ts';

function uygulamaKur(bag: Partial<ApiBagimlilik> = {}) {
  const app = Fastify();
  const guard = createGuard(4545);
  const headers = { host: '127.0.0.1:4545', origin: 'http://127.0.0.1:4545', 'x-orkestra-token': guard.token };
  guvenlikKancasiEkle(app, guard);
  apiKaydet(app, {
    durumOku: () => { throw new Error('durum yok'); },
    envanterOku: async () => [],
    raporOku: () => undefined,
    isVarMi: () => false,
    komutBaslat: () => ({ id: 't' }),
    mesajGonder: () => {},
    durdur: async () => {},
    kapat: () => {},
    cevapla: () => {},
    ...bag,
  });
  return { app, headers };
}

function fsHatasi(code: string, syscall: string | undefined, yol: string) {
  return Object.assign(
    new Error(`${code}: dosya hatası, ${syscall ?? 'fs'} '${yol}'`),
    { code, ...(syscall !== undefined ? { syscall } : {}), path: yol },
  );
}

describe('G10 · dosya sistemi hatasında tam yerel yol yanıta sızmaz', () => {
  afterEach(() => {
    dosyaYoluCoz.mockReset();
    dosyaOku.mockReset();
    klasorYoluCoz.mockReset();
    klasorListele.mockReset();
  });

  it('/api/dosya ve /api/klasor erişim hatasında yerel yolu gizler, kısa açıklama döner', async () => {
    const gizliYol = 'D:\\ozel-kullanici\\belgeler\\rapor.txt';
    dosyaYoluCoz.mockReturnValue({ yol: gizliYol, var: true, gercekYol: gizliYol, dosya: true });
    dosyaOku.mockRejectedValue(fsHatasi('EACCES', 'open', gizliYol));
    klasorYoluCoz.mockReturnValue({ yol: 'D:\\ozel-kullanici\\belgeler', ust: 'D:\\ozel-kullanici', var: true, gercekYol: 'D:\\ozel-kullanici\\belgeler' });
    klasorListele.mockRejectedValue(fsHatasi('EBUSY', 'scandir', 'D:\\ozel-kullanici\\belgeler'));

    const { app, headers } = uygulamaKur();
    try {
      const dosya = await app.inject({
        method: 'GET',
        url: '/api/dosya?' + new URLSearchParams({ yol: gizliYol }),
        headers,
      });
      expect(dosya.statusCode).toBe(400);
      expect(dosya.json()).toEqual({ hata: 'Dosyaya erişim izni yok.' });
      expect(dosya.body).not.toContain('ozel-kullanici');

      const klasor = await app.inject({
        method: 'GET',
        url: '/api/klasor?' + new URLSearchParams({ yol: 'D:\\ozel-kullanici\\belgeler' }),
        headers,
      });
      expect(klasor.statusCode).toBe(400);
      expect(klasor.json()).toEqual({ hata: 'Dosya başka bir programda açık.' });
      expect(klasor.body).not.toContain('ozel-kullanici');
    } finally {
      await app.close();
    }
  });

  it('syscall olmayan path’li fs hatasında ve /api/alice/ek disk hatasında yerel yol sızmaz', async () => {
    const gizliYol = 'C:\\Users\\gizli-ad\\AppData\\Nova\\Ekler\\sunum.md';
    dosyaYoluCoz.mockReturnValue({ yol: gizliYol, var: true, gercekYol: gizliYol, dosya: true });
    dosyaOku.mockRejectedValue(fsHatasi('EPERM', undefined, gizliYol));

    const ekler = {
      dosyaEkle: vi.fn(async () => { throw fsHatasi('ENOSPC', 'write', gizliYol); }),
      baglantiEkle: vi.fn(async () => { throw fsHatasi('EACCES', 'open', gizliYol); }),
    };
    const { app, headers } = uygulamaKur({
      aliceGunluk: {
        hava: async () => ({ sehir: '', sicaklik: 0, durum: '', kaynak: 'open-meteo.com' as const }),
        hatirlatmalar: {} as never,
        hafiza: {} as never,
        rehberNumara: () => undefined,
        ekler: ekler as never,
      },
    });
    try {
      const dosya = await app.inject({
        method: 'GET',
        url: '/api/dosya?' + new URLSearchParams({ yol: gizliYol }),
        headers,
      });
      expect(dosya.statusCode).toBe(400);
      expect(dosya.json()).toEqual({ hata: 'Dosyaya erişim izni yok.' });
      expect(dosya.body).not.toContain('gizli-ad');

      const ek = await app.inject({
        method: 'POST',
        url: '/api/alice/ek?ad=sunum.md&tip=text%2Fmarkdown',
        headers: { ...headers, 'content-type': 'application/x-alice-ek' },
        payload: 'icerik',
      });
      expect(ek.statusCode).toBe(500);
      expect(ek.json()).toEqual({ hata: 'Diskte yer kalmadı.' });
      expect(ek.body).not.toContain('gizli-ad');

      const baglanti = await app.inject({
        method: 'POST',
        url: '/api/alice/ek/baglanti',
        headers,
        payload: { url: 'https://ornek.com' },
      });
      expect(baglanti.statusCode).toBe(500);
      expect(baglanti.json()).toEqual({ hata: 'Dosyaya erişim izni yok.' });
      expect(baglanti.body).not.toContain('gizli-ad');
    } finally {
      await app.close();
    }
  });
});
