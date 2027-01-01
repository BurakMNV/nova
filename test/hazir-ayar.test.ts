import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import type { Durum, ModelKatalogu } from '../src/shared/model.ts';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import { createGuard } from '../src/server/security.ts';
import { BaglamPaketleri } from '../src/server/ekip.ts';
import { KaynakKutuphane } from '../src/server/kaynak-kutuphane.ts';
import { HazirAyarDeposu, istenHazirAyarTaslagi } from '../src/server/hazir-ayar.ts';

const silinecek: string[] = [];
const gecici = (onek: string) => {
  const k = mkdtempSync(path.join(os.tmpdir(), onek));
  silinecek.push(k);
  return k;
};

afterEach(() => {
  for (const k of silinecek.splice(0)) rmSync(k, { recursive: true, force: true });
});

function kur(secenek: {
  dataDir: string;
  kokler: string[];
  modeller?: ModelKatalogu;
  limitler?: Durum['limitler'];
}) {
  const app = Fastify();
  const guard = createGuard(4647);
  const headers = { host: '127.0.0.1:4647', origin: 'http://127.0.0.1:4647', 'x-orkestra-token': guard.token };
  guvenlikKancasiEkle(app, guard);

  const kutuphane = new KaynakKutuphane(path.join(secenek.dataDir, 'kaynaklar.json'), {
    izinliKoklerOku: () => secenek.kokler,
  });
  const hazirAyarlar = new HazirAyarDeposu(path.join(secenek.dataDir, 'hazir-ayarlar.json'));
  const paketler = new BaglamPaketleri(path.join(secenek.dataDir, 'baglam-paketleri.json'));

  const varsayilanModeller: ModelKatalogu = secenek.modeller ?? {
    varsayilan: 'claude-sonnet-4-6',
    guncellendi: new Date().toISOString(),
    gruplar: [
      { ajan: 'claude', ad: 'Claude', varsayilan: 'claude-sonnet-4-6', modeller: [{ id: 'claude-sonnet-4-6', ad: 'Sonnet 4.6' }] },
      { ajan: 'gpt', ad: 'GPT', varsayilan: 'gpt-6.2-sol', modeller: [{ id: 'gpt-6.2-sol', ad: 'Sol 6.2' }] },
      { ajan: 'gemini', ad: 'Gemini', varsayilan: 'gemini-4-neon-high', modeller: [{ id: 'gemini-4-neon-high', ad: 'Gemini High' }] },
    ],
  };

  apiKaydet(app, {
    durumOku: () => ({ isler: [], projeler: secenek.kokler, limitler: secenek.limitler ?? {} }) as unknown as Durum,
    projeKokleri: secenek.kokler,
    modellerOku: async () => varsayilanModeller,
    raporOku: () => undefined,
    isVarMi: () => false,
    komutBaslat: () => ({ id: 'x' }),
    mesajGonder: () => {},
    durdur: async () => {},
    kapat: () => {},
    cevapla: () => {},
    kaynakKutuphane: kutuphane,
    hazirAyarlar,
    baglamPaketleriOku: () => paketler.oku(),
  });
  return { app, headers, kutuphane, hazirAyarlar, paketler };
}

describe('HazirAyarDeposu: 5 örnek, CRUD, geri al, önizleme, güvenlik ve revizyon', () => {
  it('Bölüm 5.9: eski ayarın eksik alanlarını tamamlar ve bozuk kaydı listelemez', async () => {
    const dataDir = gecici('hazir-eski-');
    const { app, headers } = kur({ dataDir, kokler: [] });
    const guncellendi = '2026-12-29T12:00:00.000Z';
    writeFileSync(path.join(dataDir, 'hazir-ayarlar.json'), JSON.stringify({
      surum: 1, revizyon: 2, guncellendi,
      kayitlar: [{ id: 'eski', ad: 'Eski ayar' }, { id: 'bozuk', ad: 'Bozuk ayar', kaynakIds: 'dizi değil' }],
    }));
    try {
      const onizleme = await app.inject({ method: 'POST', url: '/api/hazir-ayarlar/eski/onizle', headers, payload: {} });
      expect(onizleme.statusCode).toBe(200);
      expect(onizleme.json()).toMatchObject({ kaynaklar: [], paketler: [], proje: { durum: 'sor' } });
      const liste = await app.inject({ method: 'GET', url: '/api/hazir-ayarlar', headers });
      expect(liste.json()).toMatchObject({ revizyon: 2, ayarlar: [
        { id: 'eski', model: 'en-uygun', efor: '', calismaModu: 'otomatik', yonerge: '', kaynakIds: [], paketAdlari: [],
          olusturuldu: guncellendi, guncellendi },
      ] });
    } finally {
      await app.close();
    }
  });

  it('Bölüm 5.9: listelenmeyen bozuk kayıt sonraki yazmada dosyadan silinmez', async () => {
    const dosya = path.join(gecici('hazir-bozuk-'), 'hazir-ayarlar.json');
    const bozuk = { id: 'bozuk', ad: 'Bozuk ayar', kaynakIds: 'dizi değil' };
    writeFileSync(dosya, JSON.stringify({ surum: 1, revizyon: 0, guncellendi: '2026-12-29T12:00:00.000Z', kayitlar: [bozuk] }));
    const depo = new HazirAyarDeposu(dosya, { baslangicOrnekleri: false });
    await depo.ekle({ ad: 'Yeni' });
    await depo.ekle({ ad: 'Daha yeni' });
    const ham = JSON.parse(readFileSync(dosya, 'utf8'));
    expect(ham.kayitlar.map((k: { ad: string }) => k.ad)).toEqual(['Daha yeni', 'Yeni']);
    expect(ham.okunamayan).toEqual([bozuk]);
  });

  it('Bölüm 5.12: geri alınan uzun adın son biçimini de çakışmaya karşı denetler', async () => {
    const dir = gecici('hazir-geri-al-');
    const depo = new HazirAyarDeposu(path.join(dir, 'hazir-ayarlar.json'), { baslangicOrnekleri: false });
    const ad = 'A'.repeat(80);
    const ek = ' (geri alındı)';
    const ilk = await depo.ekle({ ad });
    const silinen = await depo.sil(ilk.ayar.id);
    await depo.ekle({ ad });
    await depo.ekle({ ad: ad.slice(0, 80 - ek.length) + ek });

    const geri = await depo.geriAl(silinen.geriAlId);
    expect(geri.ayar.ad).toHaveLength(80);
    expect(geri.ayar.ad).toMatch(/ \(geri alındı 2\)$/);
    const liste = await depo.listele();
    expect(new Set(liste.ayarlar.map((ayar) => ayar.ad)).size).toBe(3);
  });

  it('bulgu 20(a): cogalt 80 karakterlik adda çift ad üretmez, eke yer açar', async () => {
    const dir = gecici('hazir-cogalt-');
    const depo = new HazirAyarDeposu(path.join(dir, 'hazir-ayarlar.json'), { baslangicOrnekleri: false });
    const ad = 'B'.repeat(80);
    const ilk = await depo.ekle({ ad });
    const kopya1 = await depo.cogalt(ilk.ayar.id);
    const kopya2 = await depo.cogalt(ilk.ayar.id);
    expect(kopya1.ayar.ad.length).toBeLessThanOrEqual(80);
    expect(kopya2.ayar.ad.length).toBeLessThanOrEqual(80);
    expect(kopya1.ayar.ad).toMatch(/ \(kopya\)$/);
    expect(kopya2.ayar.ad).toMatch(/ \(kopya 2\)$/);
    const liste = await depo.listele();
    expect(new Set(liste.ayarlar.map((ayar) => ayar.ad)).size).toBe(3);
  });

  it('bağlı proje silinse de yerindeki dosya bağlama eklenebilir', async () => {
    const kok = gecici('hazir-yerinde-');
    const proje = path.join(kok, 'proje');
    const yol = path.join(kok, 'ornek.txt');
    mkdirSync(proje);
    writeFileSync(yol, 'ornek');
    const { app, headers, kutuphane, hazirAyarlar } = kur({ dataDir: path.join(kok, 'data'), kokler: [kok] });
    try {
      const { kaynak } = await kutuphane.ekle({ yol, proje });
      const { ayar } = await hazirAyarlar.ekle({ ad: 'Dosya', kaynakIds: [kaynak.id] });
      rmSync(proje, { recursive: true, maxRetries: 5 });
      expect(await kutuphane.getir(kaynak.id)).toMatchObject({
        durum: 'guncel', durumMetni: 'Dosya yerinde, bağlı proje klasörü yok',
      });
      const yanit = await app.inject({ method: 'POST', url: `/api/hazir-ayarlar/${ayar.id}/onizle`, headers, payload: {} });
      expect(yanit.json().hazirBaglamYollari).toEqual([yol]);
      unlinkSync(yol);
      expect(await kutuphane.getir(kaynak.id)).toMatchObject({ durum: 'yok', durumMetni: 'Dosya yerinde yok' });
    } finally {
      await app.close();
    }
  });

  it('Bölüm 5.13: projesi silinen bağlantı kütüphane ve hazır ayarda eksik görünür', async () => {
    const kok = gecici('hazir-kayip-proje-');
    const proje = path.join(kok, 'proje');
    mkdirSync(proje);
    const { app, headers, kutuphane, hazirAyarlar } = kur({ dataDir: path.join(kok, 'data'), kokler: [kok] });
    try {
      const { kaynak } = await kutuphane.ekle({ yol: 'https://example.com/baglanti', proje });
      const { ayar } = await hazirAyarlar.ekle({ ad: 'Bağlı ayar', projeSecimi: 'sabit', proje, kaynakIds: [kaynak.id] });
      expect(kaynak.durum).toBe('baglanti');
      rmSync(proje, { recursive: true });
      const yanit = await app.inject({ method: 'POST', url: `/api/hazir-ayarlar/${ayar.id}/onizle`, headers, payload: {} });
      expect(yanit.statusCode).toBe(200);
      expect(yanit.json()).toMatchObject({ proje: { durum: 'yok' },
        kaynaklar: [{ id: kaynak.id, durum: 'yok', mesaj: expect.stringMatching(/proje klasörü/i) }], hazirBaglamYollari: [] });
      expect(await kutuphane.getir(kaynak.id)).toMatchObject({ durum: 'yok', durumMetni: expect.stringMatching(/proje klasörü/i) });
    } finally {
      await app.close();
    }
  });

  it('başlangıçta 5 örnek oluşur, belirli şirkete zorlamaz ve silinip geri alınabilir', async () => {
    const kok = gecici('hazir-ornek-');
    const data = path.join(kok, 'data');
    const proje = path.join(kok, 'proje');
    mkdirSync(proje);
    const { app, headers } = kur({ dataDir: data, kokler: [proje] });

    try {
      const noToken = { host: '127.0.0.1:4647', origin: 'http://127.0.0.1:4647' };
      expect((await app.inject({ method: 'GET', url: '/api/hazir-ayarlar', headers: noToken })).statusCode).toBe(403);

      const ilk = await app.inject({ method: 'GET', url: '/api/hazir-ayarlar', headers });
      expect(ilk.statusCode).toBe(200);
      const { ayarlar, revizyon } = ilk.json();
      expect(ayarlar.map((a: { ad: string }) => a.ad)).toEqual([
        'Site incelemesi',
        'Hata avı',
        'Araştırma ve özet',
        'Metin düzeltme',
        'Test turu',
      ]);
      for (const a of ayarlar) expect(a.model).toBe('en-uygun');

      // Düzenle
      const hedef = ayarlar[0];
      const duz = await app.inject({
        method: 'PUT',
        url: `/api/hazir-ayarlar/${hedef.id}`,
        headers,
        payload: { yonerge: 'Güncel inceleme yönergesi', beklenenRevizyon: revizyon },
      });
      expect(duz.statusCode).toBe(200);
      expect(duz.json().ayar.yonerge).toBe('Güncel inceleme yönergesi');

      // Çoğalt
      const cog = await app.inject({
        method: 'POST',
        url: `/api/hazir-ayarlar/${hedef.id}/cogalt`,
        headers,
        payload: {},
      });
      expect(cog.statusCode).toBe(201);
      expect(cog.json().ayar.ad).toBe('Site incelemesi (kopya)');

      // Sil + Geri al
      const sil = await app.inject({ method: 'DELETE', url: `/api/hazir-ayarlar/${hedef.id}`, headers });
      expect(sil.statusCode).toBe(200);
      const geriAlId = sil.json().geriAlId;
      expect(geriAlId).toBeTruthy();

      const sonra = await app.inject({ method: 'GET', url: '/api/hazir-ayarlar', headers });
      expect(sonra.json().ayarlar.some((a: { id: string }) => a.id === hedef.id)).toBe(false);

      const geri = await app.inject({ method: 'POST', url: '/api/hazir-ayarlar/geri-al', headers, payload: { geriAlId } });
      expect(geri.statusCode).toBe(200);
      expect(geri.json().ayar.id).toBe(hedef.id);
    } finally {
      await app.close();
    }
  });

  it('biten işten çıkarılan taslak konuşma, izin ve onayları taşımaz; API de fazladan alanı reddeder', async () => {
    const taslak = istenHazirAyarTaslagi(
      {
        gorev: 'Menü sayfasını yenile\nİkinci satır',
        model: 'claude-sonnet-4-6',
        efor: 'high',
        mod: 'bypassPermissions',
        proje: 'C:\\Projeler\\demo-menu',
      },
      'ekonomik',
    );
    expect(taslak.ad).toBe('Menü sayfasını yenile');
    expect(taslak.model).toBe('claude-sonnet-4-6');
    expect(taslak.efor).toBe('high');
    expect(taslak.izinModu).toBe('plan'); // bypassPermissions asla taşınmaz!
    expect('etkinlik' in taslak).toBe(false);
    expect('onaylar' in taslak).toBe(false);

    const kok = gecici('hazir-strict-');
    const data = path.join(kok, 'data');
    const proje = path.join(kok, 'proje');
    mkdirSync(proje);
    const { app, headers } = kur({ dataDir: data, kokler: [proje] });
    try {
      const kotuIzin = await app.inject({
        method: 'POST',
        url: '/api/hazir-ayarlar',
        headers,
        payload: { ad: 'Tehlikeli', izinModu: 'bypassPermissions' },
      });
      expect(kotuIzin.statusCode).toBe(400);

      const konusmali = await app.inject({
        method: 'POST',
        url: '/api/hazir-ayarlar',
        headers,
        payload: { ad: 'Konusmali', etkinlik: [{ metin: 'eski' }] },
      });
      expect(konusmali.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it('önizleme: model yok, limiti dolu + yenilenme saati, kayıp kaynak ve eksik paketi bildirir', async () => {
    const kok = gecici('hazir-oniz-');
    const data = path.join(kok, 'data');
    const proje = path.join(kok, 'proje');
    mkdirSync(proje);
    const dosya = path.join(proje, 'logo.png');
    writeFileSync(dosya, Buffer.from([137, 80, 78, 71]));
    const yenilenmeIso = new Date(Date.now() + 45 * 60_000).toISOString();

    const { app, headers, kutuphane, paketler } = kur({
      dataDir: data,
      kokler: [proje],
      limitler: {
        gemini: {
          mod: 'DUR',
          bes: { kullanilan: 100, sifir: yenilenmeIso },
          hafta: { kullanilan: 40, sifir: new Date(Date.now() + 86400_000).toISOString() },
          okundu: new Date().toISOString(),
        },
      },
    });

    try {
      const eklenenKaynak = await kutuphane.ekle({ yol: dosya, proje });
      await paketler.kaydet('pak1', [dosya]);

      // 1) Limit dolu model + kayıp dosya
      const ha1 = await app.inject({
        method: 'POST',
        url: '/api/hazir-ayarlar',
        headers,
        payload: {
          ad: 'Gemini kontrolü',
          model: 'gemini-4-neon-high',
          kaynakIds: [eklenenKaynak.kaynak.id, 'silinmis-kaynak-id'],
          paketAdlari: ['pak1', 'olmayan-paket'],
          projeSecimi: 'sabit',
          proje,
        },
      });
      expect(ha1.statusCode).toBe(201);
      // Dosyayı diskten sil -> kayıp kaynak + eksik paket
      unlinkSync(dosya);

      const oniz1 = await app.inject({
        method: 'POST',
        url: `/api/hazir-ayarlar/${ha1.json().ayar.id}/onizle`,
        headers,
        payload: {},
      });
      expect(oniz1.statusCode).toBe(200);
      const v1 = oniz1.json();
      expect(v1.model.durum).toBe('limit-dolu');
      expect(v1.model.yenilenme).toBe(yenilenmeIso);
      expect(v1.model.mesaj).toMatch(/limiti dolu/i);
      expect(v1.kaynaklar.find((k: { id: string }) => k.id === eklenenKaynak.kaynak.id).durum).toBe('yok');
      expect(v1.kaynaklar.find((k: { id: string }) => k.id === 'silinmis-kaynak-id').durum).toBe('kayip');
      expect(v1.paketler.find((p: { ad: string }) => p.ad === 'pak1').durum).toBe('eksik');
      expect(v1.paketler.find((p: { ad: string }) => p.ad === 'pak1').girdiler).toEqual([]);
      expect(v1.paketler.find((p: { ad: string }) => p.ad === 'olmayan-paket').durum).toBe('yok');
      expect(v1.uyarilar.length).toBeGreaterThanOrEqual(4);

      // 2) Bugün katalogda olmayan model
      const ha2 = await app.inject({
        method: 'POST',
        url: '/api/hazir-ayarlar',
        headers,
        payload: { ad: 'Eski model düzeni', model: 'eski-kalkmis-model-1' },
      });
      const oniz2 = await app.inject({
        method: 'POST',
        url: `/api/hazir-ayarlar/${ha2.json().ayar.id}/onizle`,
        headers,
        payload: {},
      });
      expect(oniz2.json().model.durum).toBe('yok');
      expect(oniz2.json().model.mesaj).toMatch(/yok/i);
    } finally {
      await app.close();
    }
  });

  it('çift kayıt, revizyon çakışması ve bozuk JSON yedeğe alma çalışır', async () => {
    const kok = gecici('hazir-rev-');
    const data = path.join(kok, 'data');
    const proje = path.join(kok, 'proje');
    mkdirSync(proje);
    const { app, headers } = kur({ dataDir: data, kokler: [proje] });

    try {
      const ilk = await app.inject({ method: 'GET', url: '/api/hazir-ayarlar', headers });
      const rev0 = ilk.json().revizyon;

      // İki sekme aynı anda aynı adla kaydeder
      const [r1, r2] = await Promise.all([
        app.inject({ method: 'POST', url: '/api/hazir-ayarlar', headers, payload: { ad: 'Özel düzen', beklenenRevizyon: rev0 } }),
        app.inject({ method: 'POST', url: '/api/hazir-ayarlar', headers, payload: { ad: 'Özel düzen', beklenenRevizyon: rev0 } }),
      ]);
      expect([r1.statusCode, r2.statusCode].sort()).toEqual([201, 409]);

      // Eski revizyonla farklı ad ekleme de 409 revizyon-cakismasi
      const eski = await app.inject({ method: 'POST', url: '/api/hazir-ayarlar', headers, payload: { ad: 'Başka düzen', beklenenRevizyon: rev0 } });
      expect(eski.statusCode).toBe(409);
      expect(eski.json().kod).toBe('revizyon-cakismasi');

      // Güncel revizyonla aynı ad (büyük/küçük harf farklı) -> 409 cift-kayit
      const rev1 = (await app.inject({ method: 'GET', url: '/api/hazir-ayarlar', headers })).json().revizyon;
      const cift = await app.inject({ method: 'POST', url: '/api/hazir-ayarlar', headers, payload: { ad: 'özel düzen', beklenenRevizyon: rev1 } });
      expect(cift.statusCode).toBe(409);
      expect(cift.json().kod).toBe('cift-kayit');

      // Bozuk JSON -> yedeğe alıp boş başlar
      writeFileSync(path.join(data, 'hazir-ayarlar.json'), '<<<BOZUK>>>', 'utf8');
      const kurtar = await app.inject({ method: 'GET', url: '/api/hazir-ayarlar', headers });
      expect(kurtar.statusCode).toBe(200);
      expect(kurtar.json()).toMatchObject({ surum: 1, revizyon: 0, ayarlar: [], kurtarildi: true });
      const yedekler = readdirSync(data).filter((ad) => ad.startsWith('hazir-ayarlar.json.bozuk-') && ad.endsWith('.bak'));
      expect(yedekler).toHaveLength(1);
    } finally {
      await app.close();
    }
  });

  it('demoEylem hem kaynaklar/hazir-ayarlar hem tuketim uçlarını korur; UI kullanıcı metnini innerHTML ile basmaz ve Ctrl+K kaynakları kayıtlıdır', async () => {
    // @ts-expect-error Tarayıcı ES modülü (tsconfig allowJs kapalı).
    const { ornekDurum, demoEylem } = await import('../public/demo.js');
    const durum = ornekDurum({ isEforlari: false });
    const cb = () => {};

    const tuketim = demoEylem(durum, cb, '/api/tuketim?aralik=7', undefined, 'GET') as { saglayicilar?: unknown };
    expect(tuketim.saglayicilar).toBeTruthy();

    const kaynaklar = demoEylem(durum, cb, '/api/kaynaklar', undefined, 'GET') as { kaynaklar: Array<{ id: string }> };
    expect(kaynaklar.kaynaklar.length).toBeGreaterThanOrEqual(5);

    const ayarlar = demoEylem(durum, cb, '/api/hazir-ayarlar', undefined, 'GET') as { ayarlar: Array<{ id: string; ad: string }> };
    expect(ayarlar.ayarlar).toHaveLength(5);

    const onizleme = demoEylem(durum, cb, `/api/hazir-ayarlar/${ayarlar.ayarlar[2]!.id}/onizle`, {}, 'POST') as { uyarilar: string[] };
    expect(onizleme.uyarilar.length).toBeGreaterThan(0);

    const kaynakJs = readFileSync(path.resolve('public/kaynaklar.js'), 'utf8');
    const hazirJs = readFileSync(path.resolve('public/hazir-ayar.js'), 'utf8');
    const appJs = readFileSync(path.resolve('public/app.js'), 'utf8');
    expect(kaynakJs).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/);
    expect(hazirJs).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/);
    expect(appJs).toContain("aramaKaynagiEkle('Kaynaklar'");
    expect(appJs).toContain("aramaKaynagiEkle('Hazır ayarlar'");
  });
});
