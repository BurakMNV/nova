import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { izinliKokleriCoz } from '../src/server/klasor.ts';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AliceOnayMerkezi } from '../src/server/alice.ts';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import { DurumMerkezi } from '../src/server/durum.ts';
import { createGuard } from '../src/server/security.ts';

const host = '127.0.0.1:4545';

describe('Nova klasör API’si', () => {
  let kok: string;
  let surucuKoku: string;
  let app: ReturnType<typeof Fastify>;
  let headers: Record<string, string>;
  const komutBaslat = vi.fn(() => ({ id: 'yeni-is' }));
  const projeEklendi = vi.fn();

  beforeEach(() => {
    kok = mkdtempSync(path.join(process.cwd(), 'test-klasor-'));
    surucuKoku = path.parse(kok).root;
    app = Fastify();
    const guard = createGuard(4545);
    headers = { host, 'x-orkestra-token': guard.token };
    guvenlikKancasiEkle(app, guard);
    komutBaslat.mockClear();
    projeEklendi.mockClear();
    const durum = new DurumMerkezi({
      config: { bitenSaat: 6, projeKokleri: [] },
      baskanlar: () => [], baskanCanliMi: () => false, defterIsleri: () => [], oturumIsleri: () => [],
      limitler: () => ({}), plan: () => undefined,
    });
    apiKaydet(app, {
      envanterOku: async () => [],
      allowedRoots: [kok],
      aramaKokleri: { evKlasoru: kok, diskKokleri: [kok] },
      durumOku: () => durum.anlik(), komutBaslat,
      projeEklendi: (yol) => { projeEklendi(yol); durum.projeEkle(yol); },
      aliceOnaylari: new AliceOnayMerkezi(() => {}),
      raporOku: () => undefined, isVarMi: () => false, mesajGonder: () => {}, cevapla: () => {},
      durdur: async () => {}, kapat: () => {},
    });
  });

  afterEach(async () => {
    await app.close();
    rmSync(kok, { recursive: true, force: true });
  });

  function listele(yol: string, ara?: string, yetkili = true) {
    const sorgu = new URLSearchParams({ yol, ...(ara ? { ara } : {}) });
    return app.inject({ method: 'GET', url: '/api/klasor?' + sorgu, headers: yetkili ? headers : { host } });
  }

  it('panelin ara filtresi Türkçe harf ve ayraç farkıyla proje adını bulur', async () => {
    mkdirSync(path.join(kok, 'isletme-listesi'));
    mkdirSync(path.join(kok, 'diger'));
    const yanit = await listele(kok, 'İşletme Listesi');
    expect(yanit.json().ogeler).toEqual([expect.objectContaining({ ad: 'isletme-listesi', tur: 'klasor' })]);
  });

  it('izinli ve normalize edilen yolda alt klasörleri oluşturup projeyi kaydeder ve işi başlatır', async () => {
    const proje = path.join(kok, 'Üretim', 'Yeni video');
    const yanit = await app.inject({ method: 'POST', url: '/api/komut', headers, payload: {
      proje: path.join(kok, 'önceki', '..', 'Üretim', 'Yeni video'), metin: 'Videoyu hazırla', klasorOlustur: true, yeniIs: true,
    } });
    expect(yanit.statusCode).toBe(200);
    expect(existsSync(proje)).toBe(true);
    expect(projeEklendi).toHaveBeenCalledExactlyOnceWith(proje);
    expect(komutBaslat).toHaveBeenCalledExactlyOnceWith(proje, 'Videoyu hazırla', { yeniIs: true });
    const durum = await app.inject({ method: 'GET', url: '/api/durum', headers });
    expect(durum.json().projeKartlari).toContainEqual(expect.objectContaining({ ad: 'Yeni video', yol: proje }));
  });

  it.each(
    process.platform === 'win32'
      ? ['C:\\Windows\\x', 'C:\\a\\..\\..\\Windows', 'C:\\Program Files\\x']
      : ['/etc/passwd', '/var/tmp/../../etc', '/usr/bin'],
  )('izinsiz yolu reddeder (%s)', async (proje) => {
    const yanit = await app.inject({ method: 'POST', url: '/api/komut', headers, payload: {
      proje, metin: 'test', klasorOlustur: true,
    } });
    expect(yanit.statusCode).toBe(400);
    expect(yanit.json()).toEqual({ hata: 'klasor-izinsiz', izinli: izinliKokleriCoz([kok]) });
    expect((await listele(proje)).statusCode).toBe(400);
    expect(komutBaslat).not.toHaveBeenCalled();
  });

  it('izinli kökte metin dosya okumaya izin verir, gizli dosyayı ve kök üstü yolu reddeder', async () => {
    const olustur = await app.inject({ method: 'POST', url: '/api/komut', headers, payload: {
      proje: surucuKoku, metin: 'test', klasorOlustur: true,
    } });
    expect(olustur.statusCode).toBe(400);
    expect((await listele(kok)).statusCode).toBe(200);

    const notDosya = path.join(kok, 'not.txt');
    writeFileSync(notDosya, 'satir1\nsatir2\nkey=sk-\x73ecretToken1234567890\n', 'utf8');
    const dosyaYanit = await app.inject({
      method: 'GET',
      url: '/api/dosya?' + new URLSearchParams({ yol: notDosya }),
      headers,
    });
    expect(dosyaYanit.statusCode).toBe(200);
    expect(dosyaYanit.json().icerik).toContain('satir1');
    expect(dosyaYanit.json().icerik).not.toContain('sk-\x73ecretToken1234567890');

    const gizliDosya = path.join(kok, '.env');
    writeFileSync(gizliDosya, 'SECRET=123', 'utf8');
    const gizliYanit = await app.inject({
      method: 'GET',
      url: '/api/dosya?' + new URLSearchParams({ yol: gizliDosya }),
      headers,
    });
    expect(gizliYanit.statusCode).toBe(403);
  });

  it('onay kartı kabul edilince klasörü oluşturur ve aynı proje yoluyla işi başlatır', async () => {
    const proje = path.join(kok, 'Onaylı video');
    const istek = await app.inject({ method: 'POST', url: '/api/alice/onay-iste', headers,
      payload: { islem: 'Yerel inceleme', ozet: 'Video incelemesi', talimat: 'Videoyu incele', proje, klasorOlustur: true },
    });
    expect(istek.statusCode).toBe(200);
    expect(existsSync(proje)).toBe(false);
    const { onayId } = istek.json();
    const karar = await app.inject({ method: 'POST', url: '/api/alice/onay', headers,
      payload: { onayId, karar: 'evet', kaynak: 'kart' },
    });
    expect(karar.json()).toEqual({ ok: true, isId: 'yeni-is' });
    expect(existsSync(proje)).toBe(true);
    expect(projeEklendi).toHaveBeenCalledExactlyOnceWith(proje);
    expect(komutBaslat).toHaveBeenCalledExactlyOnceWith(proje, 'Videoyu incele', { onayId, yeniIs: true });
  });

  it('token ister ve bulunamayan yol için en yakın var olan üstü verir', async () => {
    expect((await listele(kok, undefined, false)).statusCode).toBe(403);
    const yanit = await listele(path.join(kok, 'olmayan', 'alt'));
    expect(yanit.statusCode).toBe(404);
    expect(yanit.json()).toMatchObject({ hata: expect.stringContaining('Baktığım yerler'), ust: kok });
  });

  it('yeniden eskiye 200 öğe ve Türkçe-duyarsız aramada 30 eşleşme verir', async () => {
    for (let i = 0; i < 205; i++) {
      const ad = i < 31 ? `ÇEKİM-${i}.mp4` : `Başka-${i}.mp4`;
      const dosya = path.join(kok, ad);
      writeFileSync(dosya, 'video');
      const an = new Date(Date.UTC(2026, 0, 1, 0, i));
      utimesSync(dosya, an, an);
    }
    for (const ad of ['.git', 'node_modules']) {
      mkdirSync(path.join(kok, ad));
      writeFileSync(path.join(kok, ad, 'icerik'), 'içerik');
    }
    const tumu = await listele(kok);
    expect(tumu.statusCode).toBe(200);
    const { yol, ogeler } = tumu.json();
    expect(yol).toBe(kok);
    expect(ogeler).toHaveLength(200);
    expect(ogeler).toContainEqual({ ad: 'Başka-204.mp4', tur: 'dosya', boyut: 5, degisti: '2026-01-01T03:24:00.000Z' });
    expect(ogeler.map(({ degisti }: { degisti: string }) => degisti)).toEqual(ogeler.map(({ degisti }: { degisti: string }) => degisti).sort().reverse());
    for (const ad of ['.git', 'node_modules']) {
      expect(ogeler).toContainEqual(expect.objectContaining({ ad, tur: 'klasor' }));
      expect((await listele(path.join(kok, ad))).json().ogeler).toEqual([]);
    }
    const eslesmeler = (await listele(kok, 'cekim')).json().ogeler;
    expect(eslesmeler).toHaveLength(30);
    expect(eslesmeler[0].ad).toBe('ÇEKİM-30.mp4');
    expect(eslesmeler.at(-1).ad).toBe('ÇEKİM-1.mp4');
  });
});
