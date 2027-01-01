import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { guvenlikKancasiEkle } from '../src/server/api.ts';
import { createGuard } from '../src/server/security.ts';
import type { Durum } from '../src/shared/model.ts';
import { Merkez, merkezApi, rapor, sonrakiCalisma, yerelParcalar } from '../src/server/merkez.ts';

const gun = 86400000;
const saatMs = 3600000;
const acik = new Set<Merkez>();

function kur(secenek: { db?: string; saatDilimi?: string } = {}) {
  const d: Durum = {
    t: new Date(0).toISOString(),
    sayac: { claude: 0, gpt: 0, gemini: 0 },
    limitler: {},
    isler: [],
    projeler: ['D:/projeler/web'],
    projeKartlari: [],
    bekleyenler: [],
    uyarilar: [],
    aliceOnaylari: [],
  };
  const izin = vi.fn((p: string): string | undefined => (p === 'web' || p === 'D:/projeler/web' ? p : undefined));
  let sayac = 0;
  const baslat = vi.fn(() => `oturum-${++sayac}`);
  const m = new Merkez(secenek.db ?? ':memory:', { durum: () => d, izin, baslat }, false, secenek.saatDilimi);
  acik.add(m);
  return { m, d, izin, baslat, oku: () => m.uygula({ eylem: 'oku' }) };
}

afterEach(() => {
  for (const m of acik) m.kapat();
  acik.clear();
});

describe('tekrarlayan görevler', () => {
  it('her gün, hafta içi ve seçilen günlerde doğru sonraki zamanı hesaplar ve çalıştırır', () => {
    const tz = 'UTC';
    const { m, baslat, oku } = kur({ saatDilimi: tz });
    // 2026-03-06 Cuma 08:00 UTC
    const cuma08 = Date.UTC(2026, 2, 6, 8, 0, 0);
    const cuma09 = Date.UTC(2026, 2, 6, 9, 0, 0);
    const cmt09 = Date.UTC(2026, 2, 7, 9, 0, 0);
    const pzt09 = Date.UTC(2026, 2, 9, 9, 0, 0);
    const car1030 = Date.UTC(2026, 2, 11, 10, 30, 0);

    m.uygula({ eylem: 'incele', tekrar: 'hergun', saat: '09:00', proje: 'web', talimat: 'Günlük kontrol', onay: true }, cuma08);
    m.uygula({ eylem: 'incele', tekrar: 'haftaici', saat: '09:00', proje: 'web', talimat: 'Hafta içi kontrol', onay: true }, cuma08);
    m.uygula({ eylem: 'incele', tekrar: 'gunler', saat: '10:30', gunler: [1, 3], proje: 'web', talimat: 'Pzt-Çar kontrol', onay: true }, cuma08);

    let planlar = oku().planlar;
    expect(planlar.find((p) => p.tekrar === 'hergun')?.zaman).toBe(cuma09);
    expect(planlar.find((p) => p.tekrar === 'haftaici')?.zaman).toBe(cuma09);
    // Cuma 08:00'dan sonra ilk Pzt(1) veya Çar(3) -> 9 Mart Pzt 10:30
    expect(planlar.find((p) => p.tekrar === 'gunler')?.zaman).toBe(Date.UTC(2026, 2, 9, 10, 30, 0));

    // Cuma 09:00 -> hergun ve haftaici çalışır
    m.kontrol(cuma09);
    expect(baslat).toHaveBeenCalledTimes(2);
    planlar = oku().planlar;
    expect(planlar.find((p) => p.tekrar === 'hergun')?.zaman).toBe(cmt09);
    expect(planlar.find((p) => p.tekrar === 'haftaici')?.zaman).toBe(pzt09);

    // Cumartesi 09:00 -> yalnız hergun çalışır, haftaici çalışmaz
    m.kontrol(cmt09);
    expect(baslat).toHaveBeenCalledTimes(3);

    // Pazartesi 10:30 -> Pzt-Çar çalışır ve sonraki Çarşamba 10:30 olur
    m.kontrol(Date.UTC(2026, 2, 9, 10, 30, 0));
    planlar = oku().planlar;
    expect(planlar.find((p) => p.tekrar === 'gunler')?.zaman).toBe(car1030);
  });

  it('geçersiz gün seçimi, mükerrer plan ve plan modu dışı alanları reddeder', () => {
    const { m } = kur({ saatDilimi: 'UTC' });
    const an = Date.UTC(2026, 2, 6, 8, 0, 0);
    expect(() => m.uygula({ eylem: 'incele', tekrar: 'gunler', saat: '09:00', gunler: [], proje: 'web', talimat: 'Eksik gün', onay: true }, an)).toThrow();
    expect(() => m.uygula({ eylem: 'incele', tekrar: 'hergun', saat: '09:00', proje: 'web', talimat: 'Onaysız', onay: false }, an)).toThrow();
    expect(() => m.uygula({ eylem: 'incele', tekrar: 'hergun', saat: '09:00', proje: 'web', talimat: 'Yetki denemesi', onay: true, mod: 'bypassPermissions' }, an)).toThrow();

    m.uygula({ eylem: 'incele', tekrar: 'gunler', saat: '09:00', gunler: [3, 1], proje: 'web', talimat: 'Aynı iş', onay: true }, an);
    expect(() => m.uygula({ eylem: 'incele', tekrar: 'gunler', saat: '09:00', gunler: [1, 3], proje: 'web', talimat: 'Aynı iş', onay: true }, an)).toThrow(/zaten/);
  });

  it('eski sqlite şemasını veri kaybetmeden taşır ve yeniden açılışta tekrarları korur', () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'merkez-mig-'));
    try {
      const f = path.join(tmp, 'merkez.sqlite');
      const an = Date.UTC(2026, 2, 10, 8, 0, 0);
      const tekZaman = an + 1800000;
      const gunlukZaman = Date.UTC(2026, 2, 10, 9, 0, 0);

      // Eski 5 sütunlu şemayı birebir oluştur
      const eski = new DatabaseSync(f);
      eski.exec(
        'CREATE TABLE plan(id TEXT PRIMARY KEY,proje TEXT,talimat TEXT,zaman INTEGER,gunluk INTEGER);' +
        'CREATE TABLE kayit(id TEXT PRIMARY KEY,zaman INTEGER,metin TEXT,isId TEXT,tur TEXT);' +
        'CREATE TABLE gorulen(id TEXT PRIMARY KEY,durum TEXT,t INTEGER)',
      );
      eski.prepare('INSERT INTO plan VALUES(?,?,?,?,?)').run('00000000-0000-4000-8000-000000000001', '', '', gunlukZaman, 1);
      eski.prepare('INSERT INTO plan VALUES(?,?,?,?,?)').run('00000000-0000-4000-8000-000000000002', 'web', 'Eski tek inceleme', tekZaman, 0);
      eski.prepare('INSERT INTO kayit VALUES(?,?,?,?,?)').run('00000000-0000-4000-8000-000000000099', an - 60000, 'Eski kayıt', null, 'Anlık özet');
      eski.close();

      const ilk = kur({ db: f, saatDilimi: 'UTC' });
      const durum1 = ilk.oku();
      expect(durum1.planlar).toHaveLength(2);
      expect(durum1.kayitlar).toHaveLength(1);
      expect(durum1.kayitlar[0]?.metin).toBe('Eski kayıt');
      const eskiGunluk = durum1.planlar.find((p) => p.gunluk === 1);
      expect(eskiGunluk?.tekrar).toBe('hergun');
      expect(eskiGunluk?.saat).toBe('09:00');
      const eskiTek = durum1.planlar.find((p) => !p.gunluk);
      expect(eskiTek?.tekrar).toBe('tek');
      expect(eskiTek?.talimat).toBe('Eski tek inceleme');

      // Yeni tekrarlayan plan ekle, eski tek seferlik çalışsın, sonra kapatıp yeniden aç
      ilk.m.uygula({ eylem: 'incele', tekrar: 'haftaici', saat: '14:15', proje: 'web', talimat: 'Hafta içi kalıcı', onay: true }, an);
      ilk.m.kontrol(tekZaman + 1000);
      expect(ilk.baslat).toHaveBeenCalledTimes(1);
      ilk.m.kapat();
      acik.delete(ilk.m);

      const ikinci = kur({ db: f, saatDilimi: 'UTC' });
      const durum2 = ikinci.oku();
      const kalici = durum2.planlar.find((p) => p.tekrar === 'haftaici');
      expect(kalici?.saat).toBe('14:15');
      expect(kalici?.talimat).toBe('Hafta içi kalıcı');
      expect(durum2.planlar.some((p) => p.gunluk === 1)).toBe(true);
      expect(durum2.kayitlar.some((k) => k.metin === 'Eski kayıt')).toBe(true);
      ikinci.m.kapat();
      acik.delete(ikinci.m);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('bilgisayar kapalıyken kaçan görevi açılışta en çok bir kez telafi eder, 12 saatten eskiyse atlayıp günlüğe yazar', () => {
    const { m, baslat, oku } = kur({ saatDilimi: 'UTC' });
    // Pazartesi 08:00 UTC -> her gün 09:00
    const pzt08 = Date.UTC(2026, 2, 9, 8, 0, 0);
    m.uygula({ eylem: 'incele', tekrar: 'hergun', saat: '09:00', proje: 'web', talimat: 'Sabah taraması', onay: true }, pzt08);

    // 3 gün kapalı kaldı, Perşembe 11:00'de açıldı (Perşembe 09:00'dan 2 saat sonra <= 12 sa)
    const per11 = Date.UTC(2026, 2, 12, 11, 0, 0);
    m.kontrol(per11);
    m.kontrol(per11 + 15000);
    expect(baslat).toHaveBeenCalledTimes(1);
    expect(oku().planlar[0]?.zaman).toBe(Date.UTC(2026, 2, 13, 9, 0, 0));

    // Cuma 09:00 kaçırıldı ve Cuma 22:00'de (13 saat sonra > 12 sa) açıldı -> atlanır ve günlüğe yazılır
    const cum22 = Date.UTC(2026, 2, 13, 22, 0, 0);
    m.kontrol(cum22);
    expect(baslat).toHaveBeenCalledTimes(1);
    const sonDurum = oku();
    expect(sonDurum.planlar[0]?.zaman).toBe(Date.UTC(2026, 2, 14, 9, 0, 0));
    expect(sonDurum.planlar[0]?.sonSonuc).toBe('12 saatten fazla gecikti, atlandı');
    expect(sonDurum.kayitlar[0]?.tur).toBe('Atlandı');
    expect(sonDurum.kayitlar[0]?.metin).toContain('12 saatten fazla gecikti, atlandı');
  });

  it('önceki çalışma hâlâ sürüyorsa yenisini başlatmaz ve "Önceki hâlâ sürüyor" yazar', () => {
    const { m, d, baslat, oku } = kur({ saatDilimi: 'UTC' });
    const gun1_08 = Date.UTC(2026, 2, 9, 8, 0, 0);
    const gun1_09 = Date.UTC(2026, 2, 9, 9, 0, 0);
    const gun2_09 = Date.UTC(2026, 2, 10, 9, 0, 0);
    const gun3_09 = Date.UTC(2026, 2, 11, 9, 0, 0);

    m.uygula({ eylem: 'incele', tekrar: 'hergun', saat: '09:00', proje: 'web', talimat: 'Derin inceleme', onay: true }, gun1_08);
    m.kontrol(gun1_09);
    expect(baslat).toHaveBeenCalledTimes(1);
    expect(oku().planlar[0]?.sonIsId).toBe('oturum-1');

    // İlk oturum hâlâ çalışıyor
    d.isler = [{
      id: 'oturum-1',
      ajan: 'claude',
      tur: 'baskan',
      model: 'claude',
      rol: 'inceleme',
      gorev: 'Derin inceleme',
      proje: 'web',
      durum: 'calisiyor',
      basladi: new Date(gun1_09).toISOString(),
    }];

    m.kontrol(gun2_09);
    expect(baslat).toHaveBeenCalledTimes(1);
    expect(oku().planlar[0]?.sonSonuc).toBe('Önceki hâlâ sürüyor');
    expect(oku().planlar[0]?.zaman).toBe(gun3_09);
    expect(oku().kayitlar[0]?.tur).toBe('Önceki hâlâ sürüyor');

    // Önceki oturum bitince sıradaki günde yenisi başlar
    d.isler[0]!.durum = 'tamam';
    d.isler[0]!.bitti = new Date(gun2_09 + 60000).toISOString();
    m.kontrol(gun3_09);
    expect(baslat).toHaveBeenCalledTimes(2);
    expect(oku().planlar[0]?.sonIsId).toBe('oturum-2');
    expect(oku().planlar[0]?.sonSonuc).toBe('İnceleme başlatıldı');
  });

  it('duraklatma, devam ettirme ve silme akışını korur; duraklatılıyken çalışmaz', async () => {
    const { m, baslat, oku } = kur({ saatDilimi: 'UTC' });
    const gun1_08 = Date.UTC(2026, 2, 9, 8, 0, 0);
    const gun1_09 = Date.UTC(2026, 2, 9, 9, 0, 0);
    const gun2_11 = Date.UTC(2026, 2, 10, 11, 0, 0);

    m.uygula({ eylem: 'incele', tekrar: 'hergun', saat: '09:00', proje: 'web', talimat: 'Duraklat testi', onay: true }, gun1_08);
    const id = oku().planlar[0]!.id;

    m.uygula({ eylem: 'duraklat', id, duraklat: true }, gun1_08 + 1000);
    expect(oku().planlar[0]?.duraklat).toBe(true);

    // Saati geçmesine rağmen çalışmaz ve atlandı kaydı açmaz
    m.kontrol(gun1_09 + 60000);
    m.kontrol(gun2_11);
    expect(baslat).not.toHaveBeenCalled();
    expect(oku().kayitlar).toHaveLength(0);

    // 2. gün 11:00'de devam ettirilince sonraki çalışma 3. gün 09:00 olur (anında telafi patlaması yapmaz)
    m.uygula({ eylem: 'duraklat', id, duraklat: false }, gun2_11);
    expect(oku().planlar[0]?.duraklat).toBe(false);
    expect(oku().planlar[0]?.zaman).toBe(Date.UTC(2026, 2, 11, 9, 0, 0));
    m.kontrol(gun2_11 + 1000);
    expect(baslat).not.toHaveBeenCalled();

    // Silme
    m.uygula({ eylem: 'iptal', id }, gun2_11 + 2000);
    expect(oku().planlar).toHaveLength(0);

    // API üzerinden geçersiz gün seçimi 400 döner
    const app = Fastify();
    const guard = createGuard(4545);
    guvenlikKancasiEkle(app, guard);
    merkezApi(app, m);
    const yanit = await app.inject({
      method: 'POST',
      url: '/api/merkez',
      headers: { host: '127.0.0.1:4545', 'x-orkestra-token': guard.token },
      payload: { eylem: 'incele', tekrar: 'gunler', saat: '09:00', proje: 'web', talimat: 'API test', onay: true },
    });
    expect(yanit.statusCode).toBe(400);
    expect(yanit.json().hata).toBe('Gün seçimi gerekli.');
    await app.close();
  });
});

describe('saat dilimi ve yaz saati geçişi', () => {
  it('ileri ve geri yaz saati geçişinde aynı yerel saatte kalır (23 ve 25 saatlik gün)', () => {
    const tz = 'America/New_York';
    // 2026-03-08 02:00 -> 03:00 (ileri yaz saati: EST UTC-5 -> EDT UTC-4)
    const cumartesi08 = Date.UTC(2026, 2, 7, 13, 0, 0); // 08:00 EST
    const cumartesi09 = Date.UTC(2026, 2, 7, 14, 0, 0); // 09:00 EST
    const pazar09 = Date.UTC(2026, 2, 8, 13, 0, 0);     // 09:00 EDT (23 saat sonra!)

    const { m, baslat, oku } = kur({ saatDilimi: tz });
    m.uygula({ eylem: 'incele', tekrar: 'hergun', saat: '09:00', proje: 'web', talimat: 'DST testi', onay: true }, cumartesi08);
    expect(oku().planlar[0]?.zaman).toBe(cumartesi09);

    m.kontrol(cumartesi09);
    expect(baslat).toHaveBeenCalledTimes(1);
    const ileriSonraki = oku().planlar[0]!.zaman;
    expect(ileriSonraki).toBe(pazar09);
    expect(ileriSonraki - cumartesi09).toBe(23 * saatMs);
    const ileriParca = yerelParcalar(ileriSonraki, tz);
    expect([ileriParca.saat, ileriParca.dakika]).toEqual([9, 0]);

    // 2026-11-01 02:00 -> 01:00 (geri yaz saati: EDT UTC-4 -> EST UTC-5)
    const ekim31_09 = Date.UTC(2026, 9, 31, 13, 0, 0); // 09:00 EDT
    const kasim1_09 = Date.UTC(2026, 10, 1, 14, 0, 0); // 09:00 EST (25 saat sonra!)
    const geriSonraki = sonrakiCalisma(ekim31_09, 'hergun', '09:00', [], 0, 0, tz);
    expect(geriSonraki).toBe(kasim1_09);
    expect(geriSonraki - ekim31_09).toBe(25 * saatMs);
    const geriParca = yerelParcalar(geriSonraki, tz);
    expect([geriParca.saat, geriParca.dakika]).toEqual([9, 0]);
  });

  it('merkez dialogunda ve merkez.js içinde sabit İstanbul metni veya +03:00 yok', () => {
    const kok = path.resolve(import.meta.dirname, '..');
    const html = readFileSync(path.join(kok, 'public/index.html'), 'utf8');
    const dialog = html.match(/<dialog id="merkez"[\s\S]*?<\/dialog>/)?.[0] ?? '';
    const js = readFileSync(path.join(kok, 'public/merkez.js'), 'utf8');
    expect(dialog).not.toMatch(/İstanbul|Istanbul/i);
    expect(js).not.toMatch(/İstanbul|Istanbul|\+03:00|10800000/i);
  });
});

describe('sabah brifingi', () => {
  it('boş veride tek cümle döner ve model çağırmaz', () => {
    const { m, baslat, oku } = kur({ saatDilimi: 'UTC' });
    const an = Date.UTC(2026, 2, 10, 8, 0, 0);
    m.uygula({ eylem: 'gunluk', saat: '09:00' }, an);
    m.kontrol(Date.UTC(2026, 2, 10, 9, 0, 0));
    expect(baslat).not.toHaveBeenCalled();
    const kayit = oku().kayitlar[0];
    expect(kayit?.tur).toBe('Sabah brifingi');
    expect(kayit?.metin).toBe('Bugün için bekleyen karar, son 24 saatte biten iş veya zamanlanmış görev yok.');
    expect(oku().planlar[0]?.sonSonuc).toBe('Sabah brifingi hazırlandı');
  });

  it('bekleyen kararları, son 24 saatteki biten/sorunlu işleri (en çok 5) ve bugünün görevlerini yerel veriden üretir', () => {
    const tz = 'UTC';
    const an = Date.UTC(2026, 2, 10, 9, 0, 0);
    const { d, m, baslat, oku } = kur({ saatDilimi: tz });

    // 6 biten (son 24 saat) + 1 eski biten (30 saat önce, girmemeli) + 6 sorunlu
    for (let i = 1; i <= 6; i++) {
      d.isler.push({
        id: `t${i}`, ajan: 'claude', tur: 'baskan', model: 'c', rol: 'kod',
        gorev: `Teslim işi ${i}`, proje: 'D:/projeler/web', durum: 'tamam',
        basladi: new Date(an - 3 * saatMs).toISOString(),
        bitti: new Date(an - i * 60000).toISOString(),
      });
      d.isler.push({
        id: `h${i}`, ajan: 'gpt', tur: 'serit', model: 'g', rol: 'kod',
        gorev: `Sorunlu iş ${i}`, proje: 'D:/projeler/web', durum: i % 2 === 0 ? 'hata' : 'yarida',
        basladi: new Date(an - 4 * saatMs).toISOString(),
        bitti: new Date(an - i * 60000).toISOString(),
      });
      d.bekleyenler.push({
        id: `k${i}`, isId: `bek-${i}`, tur: 'plan', baslik: `Karar işi ${i}`,
        proje: 'D:/projeler/web', ajan: 'claude', ilkT: new Date(an - 1000).toISOString(), ozet: '',
      });
    }
    d.isler.push({
      id: 'eski', ajan: 'claude', tur: 'baskan', model: 'c', rol: 'kod',
      gorev: 'Dünden önceki iş', proje: 'D:/projeler/web', durum: 'tamam',
      basladi: new Date(an - 31 * saatMs).toISOString(),
      bitti: new Date(an - 30 * saatMs).toISOString(),
    });

    // Bugün çalışacak 1 aktif, 1 duraklatılmış ve 1 yarın çalışacak görev
    m.uygula({ eylem: 'incele', tekrar: 'tek', zaman: Date.UTC(2026, 2, 10, 14, 30, 0), proje: 'D:/projeler/web', talimat: 'API denetimi', onay: true }, an);
    m.uygula({ eylem: 'incele', tekrar: 'tek', zaman: Date.UTC(2026, 2, 10, 16, 0, 0), proje: 'D:/projeler/web', talimat: 'Duraklatılan iş', onay: true }, an);
    const durakId = oku().planlar.find((p) => p.talimat === 'Duraklatılan iş')!.id;
    m.uygula({ eylem: 'duraklat', id: durakId, duraklat: true }, an);
    m.uygula({ eylem: 'incele', tekrar: 'tek', zaman: Date.UTC(2026, 2, 11, 10, 0, 0), proje: 'D:/projeler/web', talimat: 'Yarınki iş', onay: true }, an);

    const metin = rapor(d, an, oku().planlar, tz);
    expect(baslat).not.toHaveBeenCalled();
    expect(metin).toContain('Bekleyen kararlar (6): Karar işi 1, Karar işi 2, Karar işi 3, Karar işi 4, Karar işi 5 (+1)');
    expect(metin).not.toContain('Karar işi 6');
    expect(metin).toContain('Son 24 saatte bitenler (6): Teslim işi 1, Teslim işi 2, Teslim işi 3, Teslim işi 4, Teslim işi 5 (+1)');
    expect(metin).not.toContain('Teslim işi 6');
    expect(metin).not.toContain('Dünden önceki iş');
    expect(metin).toContain('Son 24 saatte sorunlu (6): Sorunlu iş 1, Sorunlu iş 2, Sorunlu iş 3, Sorunlu iş 4, Sorunlu iş 5 (+1)');
    expect(metin).not.toContain('Sorunlu iş 6');
    expect(metin).toContain('Bugün zamanlanmış (1): 14:30 web — API denetimi');
    expect(metin).not.toContain('Duraklatılan iş');
    expect(metin).not.toContain('Yarınki iş');
  });

  it('merkez.js ozet() son brifing metnini sesli asistan için döndürür', async () => {
    const ogeler = new Map<string, Record<string, unknown>>();
    const sahteEl = (id: string) => {
      const el: Record<string, unknown> = {
        id,
        open: false,
        hidden: false,
        textContent: '',
        value: 'tek',
        elements: {
          tekrar: { value: 'tek', onchange: null },
          tarih: { value: '', disabled: false, required: true },
          saat: { value: '09:00', disabled: true, required: false },
          talimat: { value: '' },
          onay: { checked: false },
        },
        querySelector: () => ({ disabled: false }),
        querySelectorAll: () => [],
        replaceChildren: () => {},
        add: () => {},
        showModal: () => { el.open = true; },
        close: () => { el.open = false; },
      };
      ogeler.set(id, el);
      return el;
    };
    for (const id of ['merkez', 'plan-form', 'merkez-mesaj', 'merkez-ac', 'merkez-kapat', 'simdi-ozet', 'gunluk-form', 'merkez-proje', 'merkez-mod', 'merkez-plan', 'merkez-akis', 'plan-tarih-alan', 'plan-saat-alan', 'plan-gunler']) {
      sahteEl(id);
    }
    const kuresel = globalThis as unknown as Record<string, unknown>;
    const oncekiDoc = kuresel.document;
    vi.useFakeTimers();
    try {
      kuresel.document = {
        hidden: true,
        getElementById: (id: string) => ogeler.get(id) ?? null,
        addEventListener: () => {},
      };
      const modYol: string = '../public/merkez.js';
      const { merkezKur } = (await import(modYol)) as {
        merkezKur: (ayar: Record<string, unknown>) => {
          ozet: () => {
            sonBrifing: { zaman: string; metin: string } | null;
            planlar: Array<{ tekrar: string }>;
          } | null;
        };
      };
      const durum: Durum = {
        t: new Date(0).toISOString(),
        sayac: { claude: 0, gpt: 0, gemini: 0 },
        limitler: {},
        isler: [],
        projeler: ['D:/projeler/web'],
        projeKartlari: [],
        bekleyenler: [{ id: 'k1', isId: 'i1', tur: 'plan', baslik: 'Menü planı', proje: 'D:/projeler/web', ajan: 'claude', ilkT: new Date(0).toISOString(), ozet: '' }],
        uyarilar: [],
        aliceOnaylari: [],
      };
      const panel = merkezKur({
        istek: async () => ({
          surekli: true,
          planlar: [{ id: 'p1', proje: '', talimat: '', zaman: Date.UTC(2026, 2, 11, 9, 0), gunluk: 1, tekrar: 'hergun', saat: '09:00', gunler: [], duraklat: false, sonIsId: null, sonZaman: null, sonSonuc: '' }],
          kayitlar: [
            { id: 'r2', zaman: Date.UTC(2026, 2, 10, 10, 0), tur: 'Teslim', metin: 'Tamamlandı', isId: 'i1' },
            { id: 'r1', zaman: Date.UTC(2026, 2, 10, 9, 0), tur: 'Sabah brifingi', metin: 'Bekleyen kararlar (1): Menü planı', isId: null },
          ],
        }),
        demo: false,
        projeYolu: () => 'D:/projeler/web',
        durumAl: () => durum,
        sec: () => {},
      });
      await Promise.resolve();
      await Promise.resolve();
      const ozet = panel.ozet();
      expect(ozet?.sonBrifing?.metin).toBe('Bekleyen kararlar (1): Menü planı');
      expect(ozet?.planlar[0]?.tekrar).toBe('hergun');
    } finally {
      vi.useRealTimers();
      kuresel.document = oncekiDoc;
    }
  });
});

describe('tekrarlı görev ardışık hata kurtarma', () => {
  it('art arda 3 kez hata veren tekrarlı görevi kendini duraklatır, nedenini tek cümleyle yazar ve yeniden açılınca sıfırlar', () => {
    const { m, d, baslat, oku } = kur({ saatDilimi: 'UTC' });
    const g1 = Date.UTC(2026, 2, 9, 9, 0, 0);
    const g2 = Date.UTC(2026, 2, 10, 9, 0, 0);
    const g3 = Date.UTC(2026, 2, 11, 9, 0, 0);
    const g4 = Date.UTC(2026, 2, 12, 9, 0, 0);
    const g5 = Date.UTC(2026, 2, 13, 9, 0, 0);

    m.uygula({ eylem: 'incele', tekrar: 'hergun', saat: '09:00', proje: 'web', talimat: 'Gece denetimi', onay: true }, g1 - saatMs);
    const id = oku().planlar[0]!.id;

    // 1. çalışma -> hata
    m.kontrol(g1);
    d.isler = [{
      id: 'oturum-1', ajan: 'claude', tur: 'baskan', model: 'claude', rol: 'inceleme',
      gorev: 'Gece denetimi', proje: 'web', durum: 'hata', hata: 'Derleme kırıldı',
      basladi: new Date(g1).toISOString(), bitti: new Date(g1 + 60000).toISOString(),
    }];
    m.kontrol(g1 + 120000);
    // Aynı hatalı iş tekrar tekrar sayılmaz
    m.kontrol(g1 + 180000);
    expect(oku().planlar[0]).toMatchObject({ ardisikHata: 1, duraklat: false, duraklatNeden: '' });

    // 2. çalışma -> hata
    m.kontrol(g2);
    d.isler.push({
      id: 'oturum-2', ajan: 'claude', tur: 'baskan', model: 'claude', rol: 'inceleme',
      gorev: 'Gece denetimi', proje: 'web', durum: 'hata', hata: 'Test başarısız',
      basladi: new Date(g2).toISOString(), bitti: new Date(g2 + 60000).toISOString(),
    });
    m.kontrol(g2 + 120000);
    expect(oku().planlar[0]).toMatchObject({ ardisikHata: 2, duraklat: false, duraklatNeden: '' });

    // 3. çalışma -> hata => otomatik duraklatılır
    m.kontrol(g3);
    d.isler.push({
      id: 'oturum-3', ajan: 'claude', tur: 'baskan', model: 'claude', rol: 'inceleme',
      gorev: 'Gece denetimi', proje: 'web', durum: 'hata', hata: 'Ağ zaman aşımı',
      basladi: new Date(g3).toISOString(), bitti: new Date(g3 + 60000).toISOString(),
    });
    m.kontrol(g3 + 120000);
    const durak = oku().planlar[0]!;
    expect(durak.duraklat).toBe(true);
    expect(durak.ardisikHata).toBe(3);
    expect(durak.duraklatNeden).toMatch(/^Art arda 3 kez hata verdiği için duraklatıldı.*Ağ zaman aşımı\.$/);
    expect(oku().kayitlar[0]?.tur).toBe('Otomatik duraklatıldı');

    // 4. gün çalışmaz
    m.kontrol(g4);
    expect(baslat).toHaveBeenCalledTimes(3);

    // Yeniden açılınca sayaç ve neden sıfırlanır, sıradaki günde yeniden çalışır
    m.uygula({ eylem: 'duraklat', id, duraklat: false }, g4 + 60000);
    expect(oku().planlar[0]).toMatchObject({ duraklat: false, ardisikHata: 0, duraklatNeden: '' });
    m.kontrol(g5);
    expect(baslat).toHaveBeenCalledTimes(4);
  });

  it('limit/kota dolması hata sayılmaz ve görevi duraklatmaz', () => {
    const { m, d, baslat, oku } = kur({ saatDilimi: 'UTC' });
    const g1 = Date.UTC(2026, 2, 9, 9, 0, 0);
    const g2 = Date.UTC(2026, 2, 10, 9, 0, 0);
    const g3 = Date.UTC(2026, 2, 11, 9, 0, 0);
    const g4 = Date.UTC(2026, 2, 12, 9, 0, 0);

    m.uygula({ eylem: 'incele', tekrar: 'hergun', saat: '09:00', proje: 'web', talimat: 'Kota testi', onay: true }, g1 - saatMs);

    // 2 gerçek hata
    m.kontrol(g1);
    d.isler = [{
      id: 'oturum-1', ajan: 'claude', tur: 'baskan', model: 'claude', rol: 'inceleme',
      gorev: 'Kota testi', proje: 'web', durum: 'hata', hata: 'Gerçek hata 1',
      basladi: new Date(g1).toISOString(), bitti: new Date(g1 + 60000).toISOString(),
    }];
    m.kontrol(g1 + 120000);

    m.kontrol(g2);
    d.isler.push({
      id: 'oturum-2', ajan: 'claude', tur: 'baskan', model: 'claude', rol: 'inceleme',
      gorev: 'Kota testi', proje: 'web', durum: 'hata', hata: 'Gerçek hata 2',
      basladi: new Date(g2).toISOString(), bitti: new Date(g2 + 60000).toISOString(),
    });
    m.kontrol(g2 + 120000);
    expect(oku().planlar[0]?.ardisikHata).toBe(2);

    // 3. çalışma çıkış 9 (kota doldu) -> hata sayılmaz, duraklatılmaz!
    m.kontrol(g3);
    d.isler.push({
      id: 'oturum-3', ajan: 'gpt', tur: 'serit', model: 'gpt', rol: 'inceleme',
      gorev: 'Kota testi', proje: 'web', durum: 'hata', cikis: 9,
      basladi: new Date(g3).toISOString(), bitti: new Date(g3 + 60000).toISOString(),
    });
    m.kontrol(g3 + 120000);
    expect(oku().planlar[0]).toMatchObject({ ardisikHata: 2, duraklat: false });

    // 4. çalışmada baslat() 429/limit hatası fırlatırsa yine hata sayılmaz, duraklatılmaz!
    baslat.mockImplementationOnce(() => {
      throw Object.assign(new Error('Kota doldu (429)'), { status: 429 });
    });
    m.kontrol(g4);
    expect(oku().planlar[0]).toMatchObject({ ardisikHata: 2, duraklat: false });
    expect(oku().kayitlar[0]?.tur).toBe('Limit dolu');
  });

  it('2 hata ardından 1 başarı sayacı sıfırlar ve sonraki hata duraklatmaz', () => {
    const { m, d, oku } = kur({ saatDilimi: 'UTC' });
    const g1 = Date.UTC(2026, 2, 9, 9, 0, 0);
    const g2 = Date.UTC(2026, 2, 10, 9, 0, 0);
    const g3 = Date.UTC(2026, 2, 11, 9, 0, 0);
    const g4 = Date.UTC(2026, 2, 12, 9, 0, 0);

    m.uygula({ eylem: 'incele', tekrar: 'hergun', saat: '09:00', proje: 'web', talimat: 'Sıfırlama testi', onay: true }, g1 - saatMs);

    // 1. ve 2. hata
    m.kontrol(g1);
    d.isler = [{
      id: 'oturum-1', ajan: 'claude', tur: 'baskan', model: 'claude', rol: 'inceleme',
      gorev: 'Sıfırlama testi', proje: 'web', durum: 'hata', hata: 'Hata 1',
      basladi: new Date(g1).toISOString(), bitti: new Date(g1 + 60000).toISOString(),
    }];
    m.kontrol(g1 + 120000);

    m.kontrol(g2);
    d.isler.push({
      id: 'oturum-2', ajan: 'claude', tur: 'baskan', model: 'claude', rol: 'inceleme',
      gorev: 'Sıfırlama testi', proje: 'web', durum: 'hata', hata: 'Hata 2',
      basladi: new Date(g2).toISOString(), bitti: new Date(g2 + 60000).toISOString(),
    });
    m.kontrol(g2 + 120000);
    expect(oku().planlar[0]?.ardisikHata).toBe(2);

    // 3. çalışma başarılı -> sayaç sıfırlanır
    m.kontrol(g3);
    d.isler.push({
      id: 'oturum-3', ajan: 'claude', tur: 'baskan', model: 'claude', rol: 'inceleme',
      gorev: 'Sıfırlama testi', proje: 'web', durum: 'tamam',
      basladi: new Date(g3).toISOString(), bitti: new Date(g3 + 60000).toISOString(),
    });
    m.kontrol(g3 + 120000);
    expect(oku().planlar[0]).toMatchObject({ ardisikHata: 0, duraklat: false });

    // 4. çalışma hata -> ardisikHata 1 olur, duraklatılmaz
    m.kontrol(g4);
    d.isler.push({
      id: 'oturum-4', ajan: 'claude', tur: 'baskan', model: 'claude', rol: 'inceleme',
      gorev: 'Sıfırlama testi', proje: 'web', durum: 'hata', hata: 'Yeni hata',
      basladi: new Date(g4).toISOString(), bitti: new Date(g4 + 60000).toISOString(),
    });
    m.kontrol(g4 + 120000);
    expect(oku().planlar[0]).toMatchObject({ ardisikHata: 1, duraklat: false, duraklatNeden: '' });
  });

  it('değişmeyen başarılı bekliyor turu tekrar SQLite yazımı yapmaz', () => {
    const { m, d } = kur({ saatDilimi: 'UTC' });
    const g1 = Date.UTC(2026, 2, 9, 9, 0, 0);
    m.uygula({ eylem: 'incele', tekrar: 'hergun', saat: '09:00', proje: 'web', talimat: 'Bekleyen tur', onay: true }, g1 - saatMs);
    m.kontrol(g1);
    d.isler = [{
      id: 'oturum-1', ajan: 'claude', tur: 'baskan', model: 'claude', rol: 'inceleme',
      gorev: 'Bekleyen tur', proje: 'web', durum: 'bekliyor', basladi: new Date(g1).toISOString(),
    }];
    m.kontrol(g1 + 15_000);
    const db = (m as unknown as { db: DatabaseSync }).db;
    const degisiklik = () => db.prepare('SELECT total_changes() AS toplam').get()?.toplam;
    const onceki = degisiklik();

    m.kontrol(g1 + 30_000);

    expect(degisiklik()).toBe(onceki);
  });

  it('bekliyor turundan sonra aynı oturumun hatasını bir kez sayar', () => {
    const { m, d, oku } = kur({ saatDilimi: 'UTC' });
    const g1 = Date.UTC(2026, 2, 9, 9, 0, 0);
    m.uygula({ eylem: 'incele', tekrar: 'hergun', saat: '09:00', proje: 'web', talimat: 'Bekleyen tur', onay: true }, g1 - saatMs);
    m.kontrol(g1);
    const is: Durum['isler'][number] = {
      id: 'oturum-1', ajan: 'claude', tur: 'baskan', model: 'claude', rol: 'inceleme',
      gorev: 'Bekleyen tur', proje: 'web', durum: 'bekliyor', basladi: new Date(g1).toISOString(),
    };
    d.isler = [is];
    m.kontrol(g1 + 15_000);
    expect(oku().planlar[0]).toMatchObject({ sonSonuc: 'Tur sona erdi', ardisikHata: 0 });

    d.isler = [{ ...is, durum: 'hata', hata: 'Oturum hatası' }];
    m.kontrol(g1 + 30_000);
    m.kontrol(g1 + 45_000);
    expect(oku().planlar[0]).toMatchObject({ sonSonuc: 'Hata', ardisikHata: 1 });
  });

  it('11) Önceki bekliyor durumundaki başarılı tur sonraki başlatma hatalarının sayacını silmez', () => {
    const { m, d, baslat, oku } = kur({ saatDilimi: 'UTC' });
    const g1 = Date.UTC(2026, 2, 9, 9, 0, 0);
    const g2 = Date.UTC(2026, 2, 10, 9, 0, 0);
    const g3 = Date.UTC(2026, 2, 11, 9, 0, 0);
    const g4 = Date.UTC(2026, 2, 12, 9, 0, 0);

    m.uygula({ eylem: 'incele', tekrar: 'hergun', saat: '09:00', proje: 'web', talimat: 'Bekliyor tur testi', onay: true }, g1 - saatMs);

    // İlk tur başarılı olup bekliyor durumunda kalsın.
    m.kontrol(g1);
    d.isler = [{
      id: 'oturum-1', ajan: 'claude', tur: 'baskan', model: 'claude', rol: 'inceleme',
      gorev: 'Bekliyor tur testi', proje: 'web', durum: 'bekliyor',
      basladi: new Date(g1).toISOString(),
    }];
    m.kontrol(g1 + 15000);
    expect(oku().planlar[0]).toMatchObject({ ardisikHata: 0, duraklat: false });

    // Sonraki üç başlatma hata versin, arada 15 sn'lik kontroller çalışsın.
    baslat.mockImplementationOnce(() => { throw new Error('Başlatma hatası 1'); });
    m.kontrol(g2);
    m.kontrol(g2 + 15000);
    expect(oku().planlar[0]?.ardisikHata).toBe(1);

    baslat.mockImplementationOnce(() => { throw new Error('Başlatma hatası 2'); });
    m.kontrol(g3);
    m.kontrol(g3 + 15000);
    expect(oku().planlar[0]?.ardisikHata).toBe(2);

    baslat.mockImplementationOnce(() => { throw new Error('Başlatma hatası 3'); });
    m.kontrol(g4);
    m.kontrol(g4 + 15000);
    expect(oku().planlar[0]).toMatchObject({ ardisikHata: 3, duraklat: true });
    expect(oku().planlar[0]?.duraklatNeden).toBeTruthy();
  });
});
