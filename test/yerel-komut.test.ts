import { writeFileSync } from 'node:fs';
import { geciciKlasor } from './gecici-klasor.ts';
import path from 'node:path';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import { BilgisayarUi } from '../src/server/bilgisayar-ui.ts';
import { KimlikDeposu } from '../src/server/kimlik.ts';
import { HafizaDeposu, HatirlatmaDeposu } from '../src/server/alice-gunluk.ts';
import { createGuard } from '../src/server/security.ts';
import { YerelKomutlar, type KomutCalistir } from '../src/server/yerel-komut.ts';
// @ts-expect-error public/yerel-komut.js tarayıcı ES modülüdür.
import { uyandirmaSonrasi, yerelKomutCoz } from '../public/yerel-komut.js';

const gecici = () => geciciKlasor('yerel-');

function sahte() {
  const cagrilar: Array<{ dosya: string; argumanlar: readonly string[] }> = [];
  const calistir: KomutCalistir = async (dosya, argumanlar) => { cagrilar.push({ dosya, argumanlar }); };
  return { cagrilar, calistir };
}

describe('yerel komut ayrıştırıcı', () => {
  it('kısa sözleri tanır', () => {
    expect(yerelKomutCoz('saat kaç')).toEqual({ tur: 'saat' });
    expect(yerelKomutCoz('Sesi kıs')).toEqual({ tur: 'ses', yon: 'asagi', adim: 5 });
    expect(yerelKomutCoz('sesi aç')).toMatchObject({ tur: 'ses', yon: 'yukari' });
    expect(yerelKomutCoz('sessize al')).toEqual({ tur: 'sessiz' });
    expect(yerelKomutCoz('müziği durdur')).toEqual({ tur: 'medya', eylem: 'duraklat' });
    expect(yerelKomutCoz('sonraki şarkı')).toEqual({ tur: 'medya', eylem: 'sonraki' });
    expect(yerelKomutCoz('parlaklığı yüzde 40 yap')).toEqual({ tur: 'parlaklik', deger: 40 });
    expect(yerelKomutCoz('bilgisayarı kilitle')).toEqual({ tur: 'kilit' });
    expect(yerelKomutCoz("Spotify'ı aç")).toEqual({ tur: 'uygulama', ad: 'spotify' });
    expect(yerelKomutCoz("Chrome'da açık olan diziyi durdurmuştum, başlatsana onu")).toEqual({ tur: 'medya', eylem: 'oynat', uygulama: 'chrome' });
    expect(yerelKomutCoz("Chrome'da açık dili durdursam")).toEqual({ tur: 'medya', eylem: 'duraklat', uygulama: 'chrome' });
    expect(yerelKomutCoz("Chrome'u öne getir")).toEqual({ tur: 'pencere', eylem: 'odakla', hedef: 'chrome' });
    expect(yerelKomutCoz('masaüstünü göster')).toEqual({ tur: 'pencere', eylem: 'masaustu' });
  });

  it('temel İngilizce sözleri tanır, bilmediğini modele bırakır', () => {
    expect(yerelKomutCoz('What time is it?')).toEqual({ tur: 'saat' });
    expect(yerelKomutCoz("What's the time")).toEqual({ tur: 'saat' });
    expect(yerelKomutCoz('Turn the volume down')).toEqual({ tur: 'ses', yon: 'asagi', adim: 5 });
    expect(yerelKomutCoz('set volume to 40%')).toEqual({ tur: 'ses', seviye: 40 });
    expect(yerelKomutCoz('pause the music')).toEqual({ tur: 'medya', eylem: 'oynat' });
    expect(yerelKomutCoz('lock my computer')).toEqual({ tur: 'kilit' });
    expect(yerelKomutCoz('Open Notepad please')).toEqual({ tur: 'uygulama', ad: 'notepad' });
    expect(yerelKomutCoz('open the quarterly report and mail it')).toBeUndefined();
    expect(yerelKomutCoz('play a song about winter')).toBeUndefined();
  });

  it('mutlak ses ve parlaklık düzeylerini tüm Türkçe kalıplarla çözer', () => {
    expect(yerelKomutCoz('sesi 30 yap')).toEqual({ tur: 'ses', seviye: 30 });
    expect(yerelKomutCoz('sesi yüzde 30 yap')).toEqual({ tur: 'ses', seviye: 30 });
    expect(yerelKomutCoz('ses 30')).toEqual({ tur: 'ses', seviye: 30 });
    expect(yerelKomutCoz("sesi %30'a getir")).toEqual({ tur: 'ses', seviye: 30 });
    expect(yerelKomutCoz('sesi yarıya indir')).toEqual({ tur: 'ses', seviye: 50 });
    expect(yerelKomutCoz('sesi yarıya getir')).toEqual({ tur: 'ses', seviye: 50 });
    expect(yerelKomutCoz('sesi sonuna kadar aç')).toEqual({ tur: 'ses', seviye: 100 });
    expect(yerelKomutCoz('sesi 0 yap')).toEqual({ tur: 'ses', seviye: 0 });
    expect(yerelKomutCoz('sesi biraz aç')).toEqual({ tur: 'ses', yon: 'yukari', adim: 5 });
    expect(yerelKomutCoz('sesi biraz kıs')).toEqual({ tur: 'ses', yon: 'asagi', adim: 5 });
    expect(yerelKomutCoz('parlaklığı 70 yap')).toEqual({ tur: 'parlaklik', deger: 70 });
    expect(yerelKomutCoz('parlaklık 70')).toEqual({ tur: 'parlaklik', deger: 70 });
    expect(yerelKomutCoz("parlaklığı %70'e getir")).toEqual({ tur: 'parlaklik', deger: 70 });
    expect(yerelKomutCoz('parlaklığı yarıya indir')).toEqual({ tur: 'parlaklik', deger: 50 });
    expect(yerelKomutCoz('parlaklığı sonuna kadar aç')).toEqual({ tur: 'parlaklik', deger: 100 });
  });

  it('uzun ya da birden çok iş içeren cümleyi Nova\'e bırakır', () => {
    expect(yerelKomutCoz('kapıyı aç')).toBeUndefined();
    expect(yerelKomutCoz('sesi kıs ve Kerem\'e mail gönder')).toBeUndefined();
    expect(yerelKomutCoz('ekibe rapor hazırlat')).toBeUndefined();
    expect(yerelKomutCoz('başlat')).toBeUndefined();
  });

  it('uyandırma sözünün arkasını ayırır', () => {
    expect(uyandirmaSonrasi('Hey Nova sesi kıs')).toBe('sesi kis');
    expect(uyandirmaSonrasi('hey nova')).toBe('');
    expect(uyandirmaSonrasi('merhaba')).toBeUndefined();
  });
});

describe('YerelKomutlar', () => {
  it('Windows\'ta sabit argümanlarla çalışır', async () => {
    const { cagrilar, calistir } = sahte();
    const yerel = new YerelKomutlar({ platform: 'win32', calistir });
    await yerel.yap({ tur: 'ses', yon: 'asagi', adim: 99 });
    expect(cagrilar[0]?.dosya).toBe('powershell.exe');
    expect(cagrilar[0]?.argumanlar.at(-1)).toContain('1..25');
    expect(cagrilar[0]?.argumanlar.at(-1)).toContain('[char]174');
    await yerel.yap({ tur: 'kilit' });
    expect(cagrilar[1]).toEqual({ dosya: 'rundll32.exe', argumanlar: ['user32.dll,LockWorkStation'] });
    await yerel.yap({ tur: 'medya', eylem: 'sonraki' });
    expect(cagrilar[2]?.argumanlar.at(-1)).toContain('keybd_event(176');
    await yerel.yap({ tur: 'pencere', eylem: 'odakla', hedef: 'chrome' });
    expect(cagrilar[3]?.argumanlar.at(-1)).toContain("Get-Process -Name 'chrome'");
  });

  it('uygulama listesini dosyadan genişletir, tehlikeli hedefi almaz', async () => {
    const dosya = path.join(gecici(), 'uyg.json');
    writeFileSync(dosya, JSON.stringify({ figma: 'C:\\Uygulamalar\\Figma.exe', kotu: 'calc.exe; del C:\\' }));
    const { cagrilar, calistir } = sahte();
    const yerel = new YerelKomutlar({ platform: 'win32', calistir, uygulamaDosyasi: dosya });
    expect(yerel.uygulamalar().figma).toBe('C:\\Uygulamalar\\Figma.exe');
    expect(yerel.uygulamalar().kotu).toBeUndefined();
    expect(yerel.coz('figma aç')).toEqual({ tur: 'uygulama', ad: 'figma' });
    await yerel.yap({ tur: 'uygulama', ad: 'figma' });
    expect(cagrilar[0]?.argumanlar.at(-1)).toBe("Start-Process -FilePath 'C:\\Uygulamalar\\Figma.exe'");
  });

  it('Windows dışında saat dışındaki komutları reddeder', async () => {
    const { cagrilar, calistir } = sahte();
    const yerel = new YerelKomutlar({ platform: 'linux', calistir, simdi: () => new Date(2026, 11, 14, 16, 5) });
    expect((await yerel.yap({ tur: 'saat' })).mesaj).toContain('16:05');
    await expect(yerel.yap({ tur: 'sessiz' })).rejects.toMatchObject({ durumKodu: 501 });
    expect(cagrilar).toEqual([]);
  });
});

describe('/api/alice/yerel', () => {
  function kur(kodlu: boolean) {
    const klasor = gecici();
    const kimlik = new KimlikDeposu(path.join(klasor, 'op.json'));
    if (kodlu) {
      kimlik.operatorEkle('Alex', 'sahip');
      kimlik.kodBelirle('Alex', '4821');
    }
    const { cagrilar, calistir } = sahte();
    const katalog = vi.fn(async (_istek: Record<string, unknown>) => ({ ok: true, mesaj: 'Tamam.' }));
    const app = Fastify();
    const guard = createGuard(4547);
    const headers = { host: '127.0.0.1:4547', origin: 'http://127.0.0.1:4547', 'x-orkestra-token': guard.token };
    guvenlikKancasiEkle(app, guard);
    apiKaydet(app, {
      durumOku: () => { throw new Error('yok'); },
      raporOku: () => undefined,
      isVarMi: () => false,
      komutBaslat: () => ({ id: 'x' }),
      mesajGonder: () => {},
      durdur: async () => {},
      kapat: () => {},
      cevapla: () => {},
      aliceGunluk: {
        hava: async (sehir) => ({ sehir, sicaklik: 1, durum: 'açık', kaynak: 'open-meteo.com' as const }),
        hatirlatmalar: new HatirlatmaDeposu(path.join(klasor, 'h.json')),
        hafiza: new HafizaDeposu(path.join(klasor, 'm.json'), undefined, () => Buffer.alloc(32, 1)),
        rehberNumara: () => undefined,
        kimlik,
        yerel: new YerelKomutlar({ platform: 'win32', calistir }),
        // Sahte katalog: test gerçek bilgisayarın sesini değiştirmesin.
        bilgisayarKatalog: { calistir: katalog } as never,
        bilgisayarUi: new BilgisayarUi({
          platform: 'win32',
          calistir: async (istek) => {
            if (istek.eylem === 'ses') return { ok: true, seviye: istek.seviye ?? 50, sessiz: false };
            return { ok: true };
          },
        }),
      },
    });
    const gonder = (payload: object) => app.inject({ method: 'POST', url: '/api/alice/yerel', headers, payload });
    return { app, gonder, cagrilar, kimlik, katalog };
  }

  it('yerel olmayan sözü modele bırakır, sesi hemen kısar ve mutlak ses düzeyini uygular', async () => {
    const { app, gonder, cagrilar } = kur(false);
    try {
      expect((await gonder({ metin: 'Kerem\'e rapor gönder' })).json()).toEqual({ yerel: false });
      const yanit = (await gonder({ metin: 'sesi kıs' })).json();
      expect(yanit).toMatchObject({ yerel: true, ok: true, mesaj: 'Sesi kıstım.' });
      expect(cagrilar).toHaveLength(1);
      const mutlak = (await gonder({ metin: 'sesi 30 yap' })).json();
      expect(mutlak).toMatchObject({ yerel: true, ok: true, komut: 'Ses %30', seviye: 30 });
    } finally {
      await app.close();
    }
  });

  it('"sesi aç" tuşa değil, sessizden de çıkaran kesin ses ayarına gider', async () => {
    const { app, gonder, cagrilar, katalog } = kur(false);
    try {
      expect((await gonder({ metin: 'sesi aç' })).json()).toMatchObject({ yerel: true, ok: true });
      expect(katalog).toHaveBeenCalledWith({ eylem: 'ses', yon: 'yukari', adim: 10 });
      expect(cagrilar).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it('kilit onaysız ve kod izni olmadan çalışır', async () => {
    const { app, gonder, cagrilar } = kur(true);
    try {
      const yanit = await gonder({ metin: 'bilgisayarı kilitle' });
      expect(yanit.statusCode).toBe(200);
      expect(yanit.json()).toMatchObject({ yerel: true, ok: true });
      expect(cagrilar).toEqual([{ dosya: 'rundll32.exe', argumanlar: ['user32.dll,LockWorkStation'] }]);
    } finally {
      await app.close();
    }
  });

  it('kodlu operatör varken uygulama açmak kod yetkisi ister', async () => {
    const { app, gonder, cagrilar, kimlik } = kur(true);
    try {
      expect((await gonder({ metin: 'hesap makinesi aç' })).statusCode).toBe(403);
      expect(cagrilar).toHaveLength(0);
      expect((await gonder({ metin: 'sesi aç' })).statusCode).toBe(200);
      kimlik.kodDogrula('Alex', '4821');
      expect((await gonder({ metin: 'hesap makinesi aç' })).json()).toMatchObject({ ok: true });
    } finally {
      await app.close();
    }
  });
});
