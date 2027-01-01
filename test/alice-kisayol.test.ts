import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AliceOnayMerkezi, AliceServisi, type AliceBelirtecIstegi } from '../src/server/alice.ts';
// @ts-expect-error public/alice.js tarayıcı JS modülüdür.
import { araciAc, kisayolCalistirUygula } from '../public/alice.js';
import { AliceGunlukHatasi, HafizaDeposu, HatirlatmaDeposu, rehberdenNumara } from '../src/server/alice-gunluk.ts';
import { KisayolDeposu, kisayolEslestir, kisayolNormallestir } from '../src/server/alice-kisayol.ts';
import { apiKaydet, guvenlikKancasiEkle, type ApiBagimlilik } from '../src/server/api.ts';
import type { Sunucu } from '../src/server/arac-erisim.ts';
import { BilgisayarKatalogServisi } from '../src/server/bilgisayar-katalog.ts';
import { KIMLIK_ANAHTAR_DOSYA_ADI, KimlikDeposu, yerelKimlikAnahtariHazirla, yerelKimlikAnahtariOku } from '../src/server/kimlik.ts';
import { gizliDosyaMi } from '../src/server/klasor.ts';
import { claudeOrtami, cleanEnv, seritOrtami } from '../src/server/runner/env.ts';
import { createGuard } from '../src/server/security.ts';
import { YerelKomutlar } from '../src/server/yerel-komut.ts';
import { geciciKlasor } from './gecici-klasor.ts';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const gecici = () => geciciKlasor('alice-kisayol-');

describe('otomatik yerel şifreleme anahtarı ve "bunu unutma" (HafizaDeposu)', () => {
  it('ALICE_KIMLIK_ANAHTARI olmadan komut çalıştırmadan anahtar oluşturur, notu şifreli saklar ve yeniden açılışta okur', () => {
    vi.stubEnv('ALICE_KIMLIK_ANAHTARI', '');
    const klasor = gecici();
    const dosya = path.join(klasor, 'alice-hafiza.json');
    const anahtarDosya = path.join(klasor, KIMLIK_ANAHTAR_DOSYA_ADI);

    const depo1 = new HafizaDeposu(dosya);
    const kayit = depo1.ekle('Cuma öğleden sonra toplantı alma.');
    expect(kayit.not).toBe('Cuma öğleden sonra toplantı alma.');

    // Dosya şifreli tutulur; düz metin görünmez.
    const ham = readFileSync(dosya, 'utf8');
    expect(ham).not.toContain('toplantı');
    expect(Object.keys(JSON.parse(ham)).sort()).toEqual(['etiket', 'iv', 'veri']);

    // Anahtar dosyası oluştu; process.env'e veya alt süreç ortamına düşmedi; gizliDosyaMi engeller.
    const anahtarHam = readFileSync(anahtarDosya, 'utf8').trim();
    expect(anahtarHam).toMatch(/^[0-9a-f]{64}$/);
    expect(process.env.ALICE_KIMLIK_ANAHTARI).toBe('');
    for (const env of [cleanEnv(), claudeOrtami(), seritOrtami('GPT'), seritOrtami('Gemini')]) {
      expect(Object.values(env)).not.toContain(anahtarHam);
    }
    expect(gizliDosyaMi(anahtarDosya)).toBe(true);
    expect(gizliDosyaMi(dosya)).toBe(true);
    if (process.platform !== 'win32') expect(statSync(anahtarDosya).mode & 0o777).toBe(0o600);

    // Yeniden açılışta aynı notlar okunur ve anahtar değişmez.
    const depo2 = new HafizaDeposu(dosya);
    expect(depo2.listele().map((n) => n.not)).toEqual(['Cuma öğleden sonra toplantı alma.']);
    expect(readFileSync(anahtarDosya, 'utf8').trim()).toBe(anahtarHam);
  });

  it('var olan ALICE_KIMLIK_ANAHTARI varsa onu kullanır ve yerel anahtar dosyası üretmez', () => {
    const envAnahtar = 'ab'.repeat(32);
    vi.stubEnv('ALICE_KIMLIK_ANAHTARI', envAnahtar);
    const klasor = gecici();
    const dosya = path.join(klasor, 'alice-hafiza.json');
    const anahtarDosya = path.join(klasor, KIMLIK_ANAHTAR_DOSYA_ADI);

    const depo = new HafizaDeposu(dosya);
    depo.ekle('Kahveyi sade içer.');
    expect(yerelKimlikAnahtariOku(anahtarDosya)?.toString('hex')).toBe(envAnahtar);
    expect(() => readFileSync(anahtarDosya, 'utf8')).toThrow();
  });

  it('var olan şifreli dosya anahtarsız ya da yanlış anahtarla asla ezilmez ve yeni anahtar üretilmez', () => {
    const eskiAnahtar = '11'.repeat(32);
    vi.stubEnv('ALICE_KIMLIK_ANAHTARI', eskiAnahtar);
    const klasor = gecici();
    const dosya = path.join(klasor, 'alice-hafiza.json');
    const anahtarDosya = path.join(klasor, KIMLIK_ANAHTAR_DOSYA_ADI);

    const ilk = new HafizaDeposu(dosya);
    ilk.ekle('Eski değerli not.');
    const sifreliOnce = readFileSync(dosya, 'utf8');

    // Ortam anahtarı gitti, yerel anahtar dosyası yok: eski şifreli dosya korunur.
    vi.stubEnv('ALICE_KIMLIK_ANAHTARI', '');
    const yeni = new HafizaDeposu(dosya);
    expect(() => yeni.listele()).toThrow(AliceGunlukHatasi);
    expect(() => yeni.ekle('Üstüne yazma denemesi.')).toThrow(/okunamadı/i);
    expect(readFileSync(dosya, 'utf8')).toBe(sifreliOnce);
    expect(() => readFileSync(anahtarDosya, 'utf8')).toThrow();
    expect(yeni.metin()).toContain('okunamıyor');
  });

  it('bozuk var olan anahtar dosyasını asla ezmez', () => {
    vi.stubEnv('ALICE_KIMLIK_ANAHTARI', '');
    const klasor = gecici();
    const anahtarDosya = path.join(klasor, KIMLIK_ANAHTAR_DOSYA_ADI);
    writeFileSync(anahtarDosya, 'bozuk-anahtar-icerigi\n', 'utf8');

    expect(() => yerelKimlikAnahtariHazirla(anahtarDosya)).toThrow();
    expect(readFileSync(anahtarDosya, 'utf8')).toBe('bozuk-anahtar-icerigi\n');
  });

  it('eski düz JSON hafızayı komut gerekmeden otomatik anahtarla şifreliye çevirir', () => {
    vi.stubEnv('ALICE_KIMLIK_ANAHTARI', '');
    const klasor = gecici();
    const dosya = path.join(klasor, 'alice-hafiza.json');
    writeFileSync(dosya, JSON.stringify([{ id: 'e1', not: 'Eski düz not', tarih: '2026-12-01' }]), 'utf8');

    const depo = new HafizaDeposu(dosya);
    expect(depo.sifreliyeCevir()).toBe(true);
    expect(readFileSync(dosya, 'utf8')).not.toContain('Eski düz not');
    expect(depo.listele()).toEqual([{ id: 'e1', not: 'Eski düz not', tarih: '2026-12-01' }]);
  });
});

describe('sözlü kısayol eşleştirme (Türkçe STT dayanıklılığı ve yanlış tetik koruması)', () => {
  const ornekler = [
    { id: 'k1', soz: 'Hadi yapalım bir şu işi', tur: 'muzik' as const, is: 'Tarkan Kuzu Kuzu', sorgu: 'Tarkan Kuzu Kuzu', kalici: true, olusturma: '2026-12-31T10:00:00.000Z' },
    { id: 'k2', soz: 'çalışma modu', tur: 'bilgisayar' as const, is: 'sesi 30 yap', kalici: true, olusturma: '2026-12-31T10:00:00.000Z' },
    { id: 'k3', soz: 'müzik zamanı', tur: 'muzik' as const, is: 'Sezen Aksu', sorgu: 'Sezen Aksu', kalici: true, olusturma: '2026-12-31T10:00:00.000Z' },
    { id: 'k4', soz: 'sabah rutini', tur: 'komut' as const, is: 'günlük özet çıkar', kalici: true, olusturma: '2026-12-31T10:00:00.000Z' },
  ];

  it('küçük yazım, noktalama, ek, ünsüz yumuşaması ve uyandırma öneki farklarında kısayolu yakalar', () => {
    expect(kisayolNormallestir('Hadi, YAPALIM bir şu işiii!')).toBe('hadi yapalim bir su isi');
    for (const soz of [
      'hadi yapalim bir su isi',
      'Hadi, yapalım bir şu işi!',
      'Hadi yapalım bir şu iş',
      'hadi yapalım bi şu işi',
      'Haydi yapalım bir şu işi',
      'Hadi yapalım şu işi',
      'Hey Nova, Hadi yapalım bir şu işi',
      'Nova Hadi yapalım bir şu işi...',
    ]) {
      expect(kisayolEslestir(soz, ornekler)?.kisayol.id, soz).toBe('k1');
    }

    for (const soz of ['çalışma modunu', 'çalışma moduna', 'çalışma mod', 'calismamodu', 'Çalışma modu!']) {
      expect(kisayolEslestir(soz, ornekler)?.kisayol.id, soz).toBe('k2');
    }
    expect(kisayolEslestir('müziği zamanı', ornekler)?.kisayol.id).toBe('k3');
    expect(kisayolEslestir('sabah rutinim', ornekler)?.kisayol.id).toBe('k4');
  });

  it('içinde benzer söz geçen sıradan cümlelerde ve yönetim/olumsuz sözlerde asla tetiklenmez', () => {
    for (const soz of [
      'Dün arkadaşla Hadi yapalım bir şu işi diye konuştuk ama vazgeçtik',
      'Hadi yapalım bir şu işi demiştim geçen gün, sence iyi mi?',
      'Hadi yarın yapalım şu işi bugün yorgunum',
      'Hadi gidelim bir şu işi',
      'Şu işi yapalım',
      'Hadi yapalım bir şu işi kısayolunu sil',
      'Hadi yapalım bir şu işi dersem başka şarkı aç',
      'Hadi yapalım bir şu işi yapma',
      'Hadi yapalım bir şu işi iptal',
      'Çalışma modu hakkında ne düşünüyorsun?',
      'Çalışma modu nedir',
      'Akşam modu',
      'Bugün müzik zamanı değildi hiç',
      'Sabah rutini çok güzel bir alışkanlık',
    ]) {
      expect(kisayolEslestir(soz, ornekler), soz).toBeUndefined();
    }
  });
});

describe('KisayolDeposu (kalıcı, geçici, tekrar öğretme, silme, hassas veri)', () => {
  it('kalıcı kısayolu şifreli saklar ve yeniden açılışta korur; geçiciyi yalnız bellekte tutup sürede bitirir', () => {
    vi.stubEnv('ALICE_KIMLIK_ANAHTARI', '');
    let an = Date.parse('2026-12-31T10:00:00.000Z');
    const klasor = gecici();
    const dosya = path.join(klasor, 'alice-kisayollar.json');

    const depo1 = new KisayolDeposu(dosya, () => new Date(an));
    const kalici = depo1.ekle({
      soz: 'Hadi yapalım bir şu işi',
      tur: 'muzik',
      is: 'Tarkan Kuzu Kuzu aç',
      sorgu: 'Tarkan Kuzu Kuzu',
      kalici: true,
    });
    expect(kalici.guncellendi).toBe(false);
    expect(kalici.kisayol.kalici).toBe(true);
    expect(kalici.sureBilgisi).toContain('Kalıcı');

    const geciciSonuc = depo1.ekle({
      soz: 'mola zamanı',
      tur: 'bilgisayar',
      is: 'sesi kıs',
      kalici: false,
      sureDk: 30,
    });
    expect(geciciSonuc.kisayol.kalici).toBe(false);
    expect(geciciSonuc.kisayol.bitis).toBe('2026-12-31T10:30:00.000Z');
    expect(geciciSonuc.sureBilgisi).toMatch(/30 dk|kapanınca/i);

    // Diskte yalnız kalıcı var ve şifreli; geçici diske yazılmaz.
    const ham = readFileSync(dosya, 'utf8');
    expect(ham).not.toContain('Tarkan');
    expect(ham).not.toContain('mola');
    expect(Object.keys(JSON.parse(ham)).sort()).toEqual(['etiket', 'iv', 'veri']);
    expect(depo1.listele()).toHaveLength(2);

    // 31 dk sonra geçici kendiliğinden biter; kalıcı durur.
    an += 31 * 60_000;
    expect(depo1.listele().map((k) => k.soz)).toEqual(['Hadi yapalım bir şu işi']);

    // Uygulama yeniden açılınca kalıcı durur, geçici yoktur.
    const depo2 = new KisayolDeposu(dosya, () => new Date(an));
    expect(depo2.listele().map((k) => k.soz)).toEqual(['Hadi yapalım bir şu işi']);
  });

  it('aynı söz için geçici kısayol kalıcıyı silmez, süresince öne geçer; kalıcı güncelleme kalıcıyı yeniler', () => {
    vi.stubEnv('ALICE_KIMLIK_ANAHTARI', '');
    const depo = new KisayolDeposu(path.join(gecici(), 'alice-kisayollar.json'));
    const ilk = depo.ekle({ soz: 'Hadi yapalım bir şu işi', tur: 'muzik', is: 'Tarkan Kuzu Kuzu', sorgu: 'Tarkan Kuzu Kuzu', kalici: true });
    const geciciSonuc = depo.ekle({ soz: 'hadi yapalim bir su isi!', tur: 'muzik', is: 'Duman Senden Daha Güzel', sorgu: 'Duman Senden Daha Güzel', kalici: false });
    expect(geciciSonuc.guncellendi).toBe(true);
    expect(geciciSonuc.onceki?.is).toBe('Tarkan Kuzu Kuzu');
    expect(geciciSonuc.onceki?.kalici).toBe(true);
    expect(depo.listele()).toHaveLength(2);
    expect(depo.eslestir('Hadi yapalım bir şu işi')?.kisayol.is).toBe('Duman Senden Daha Güzel');
    expect(depo.eslestir('Hadi yapalım bir şu işi')?.kisayol.kalici).toBe(false);

    // Sözle silince önce geçici silinir, kalıcı korunur; ikinci silmede kalıcı da silinir.
    expect(depo.sil(geciciSonuc.kisayol.soz)?.kalici).toBe(false);
    expect(depo.listele()).toHaveLength(1);
    expect(depo.eslestir('Hadi yapalım bir şu işi')?.kisayol.is).toBe('Tarkan Kuzu Kuzu');
    expect(depo.sil(ilk.kisayol.id)?.kalici).toBe(true);
    expect(depo.listele()).toEqual([]);
  });

  it('şifre, kod, kart, IBAN, anahtar ve yasaklı kontrol sözlerini reddeder', () => {
    vi.stubEnv('ALICE_KIMLIK_ANAHTARI', '');
    const depo = new KisayolDeposu(path.join(gecici(), 'alice-kisayollar.json'));
    expect(() => depo.ekle({ soz: 'banka şifrem 1234', tur: 'komut', is: 'durumu oku' })).toThrow(/Hassas/i);
    expect(() => depo.ekle({ soz: 'ödeme modu', tur: 'komut', is: 'kart 4111 1111 1111 1111 ile öde' })).toThrow(/Hassas/i);
    expect(() => depo.ekle({ soz: 'hesap gönder', tur: 'whatsapp', is: 'IBAN yolla', mesaj: 'TR33 0006 1005 1978 6457 8413 26' })).toThrow(/Hassas/i);
    expect(() => depo.ekle({ soz: 'kod paylaş', tur: 'komut', is: 'doğrulama kodu 482913 gönder' })).toThrow(/Hassas/i);
    expect(() => depo.ekle({ soz: 'dur', tur: 'muzik', is: 'Tarkan', sorgu: 'Tarkan' })).toThrow();
    expect(() => depo.ekle({ soz: 'Hey Nova', tur: 'muzik', is: 'Tarkan', sorgu: 'Tarkan' })).toThrow();
    expect(depo.listele()).toEqual([]);
  });
});

describe('/api/alice/kisayol — yetki ve onay güvenliği (kısayol yetki kazandırmaz)', () => {
  function kur(secenek?: {
    mod?: 'yerel' | 'is';
    envanter?: Sunucu[];
    spotifyCalistir?: (istek: { uri: string; sorgu: string; kelimeler: string[]; tiklaZorla?: boolean }) => Promise<{ ok: boolean; aramaAcildi?: boolean; yontem?: string; kod?: string; hata?: string }>;
    medyaOturumOku?: () => { oturumlar: Array<{ kimlik: string; durum: string; siteler: string[]; parca?: string }>; acik: Array<{ ad: string; yasSn: number }> };
    kisayolSimdi?: () => number;
  }) {
    vi.stubEnv('ALICE_KIMLIK_ANAHTARI', '');
    const klasor = gecici();
    const proje = path.join(klasor, 'Proje');
    mkdirSync(proje, { recursive: true });
    writeFileSync(path.join(klasor, 'rehber.json'), JSON.stringify({ Kerem: '905550000000' }));

    const kimlik = new KimlikDeposu(path.join(klasor, 'op.json'), Date.now, secenek?.mod ?? 'yerel');
    if (secenek?.mod === 'is') {
      kimlik.operatorEkle('Alex', 'sahip');
      kimlik.kodBelirle('Alex', '4821');
    }
    const onayMerkezi = new AliceOnayMerkezi(() => {});
    const komutlar: Array<{ proje: string; metin: string; mod?: string }> = [];
    const psCalistir = vi.fn(async (girdi: Record<string, unknown>) => {
      if (girdi.eylem === 'medya' && girdi.islem === 'listele') {
        const d = secenek?.medyaOturumOku?.() ?? { oturumlar: [], acik: [] };
        return { ok: true, ...d };
      }
      return { ok: true, mesaj: 'Tamam.' };
    });
    const spotifyCalistir = vi.fn(secenek?.spotifyCalistir ?? (async () => ({ ok: false, kod: 'spotify_yok', hata: 'Spotify kurulu değil.' })));
    const katalog = new BilgisayarKatalogServisi({ platform: 'win32', psCalistir, spotifyCalistir });

    const app = Fastify();
    const guard = createGuard(4545);
    const headers = { host: '127.0.0.1:4545', origin: 'http://127.0.0.1:4545', 'x-orkestra-token': guard.token };
    guvenlikKancasiEkle(app, guard);
    apiKaydet(app, {
      envanterOku: async () => secenek?.envanter ?? [],
      ...(secenek?.kisayolSimdi ? { kisayolSimdi: secenek.kisayolSimdi } : {}),
      durumOku: () => ({
        t: '2026-12-31T10:00:00.000Z',
        sayac: { claude: 0, gpt: 0, gemini: 0 },
        limitler: {},
        isler: [],
        projeler: [proje],
        projeKartlari: [{ ad: 'Proje', yol: proje, grup: 'kendi' }],
        bekleyenler: [],
        uyarilar: [],
        aliceOnaylari: onayMerkezi.listele(),
      }),
      raporOku: () => undefined,
      isVarMi: () => false,
      komutBaslat: (p, metin, opt) => {
        komutlar.push({ proje: p, metin, ...(opt?.mod ? { mod: opt.mod } : {}) });
        return { id: `is-${komutlar.length}` };
      },
      mesajGonder: () => {},
      durdur: async () => {},
      kapat: () => {},
      cevapla: () => {},
      aliceOnaylari: onayMerkezi,
      aliceGunluk: {
        hava: async (sehir) => ({ sehir, sicaklik: 15, durum: 'açık', kaynak: 'open-meteo.com' as const }),
        hatirlatmalar: new HatirlatmaDeposu(path.join(klasor, 'h.json')),
        hafiza: new HafizaDeposu(path.join(klasor, 'alice-hafiza.json')),
        kisayollar: new KisayolDeposu(path.join(klasor, 'alice-kisayollar.json')),
        rehberNumara: (ad) => rehberdenNumara(path.join(klasor, 'rehber.json'), ad),
        kimlik,
        yerel: new YerelKomutlar({ platform: 'win32', calistir: async () => {} }),
        bilgisayarKatalog: katalog,
      },
    });
    const gonder = (payload: object, url = '/api/alice/kisayol') => app.inject({ method: 'POST', url, headers, payload });
    return { app, headers, proje, onayMerkezi, komutlar, psCalistir, spotifyCalistir, kimlik, gonder };
  }

  it('tokensiz isteği 403 reddeder; müzik kısayolu ve doğrudan şarkı isteği tek yoldan çalıp GSMTC ile doğrular', async () => {
    let calanParca = '';
    const { app, headers, gonder, komutlar, spotifyCalistir } = kur({
      spotifyCalistir: async (istek) => {
        if (istek.sorgu === 'Tarkan Kuzu Kuzu') calanParca = 'Tarkan - Kuzu Kuzu';
        if (istek.sorgu === 'Sezen Aksu Gülümse') calanParca = 'Sezen Aksu - Gülümse';
        return { ok: true, aramaAcildi: true, yontem: 'invoke' };
      },
      medyaOturumOku: () => ({
        oturumlar: calanParca ? [{ kimlik: 'Spotify.exe', durum: 'Playing', siteler: [], parca: calanParca }] : [],
        acik: [{ ad: 'spotify', yasSn: 5 }],
      }),
    });
    try {
      expect((await app.inject({ method: 'POST', url: '/api/alice/kisayol', headers: { host: headers.host }, payload: { islem: 'listele' } })).statusCode).toBe(403);

      // 1) Kısayol yolu: söz → Spotify'da açıp çaldırır → GSMTC doğrular → kart açmadan çalıyor der
      const ekleMuzik = await gonder({ islem: 'ekle', soz: 'Hadi yapalım bir şu işi', tur: 'muzik', is: 'Tarkan Kuzu Kuzu', sorgu: 'Tarkan Kuzu Kuzu' });
      expect(ekleMuzik.statusCode).toBe(200);
      const calistirMuzik = await gonder({ islem: 'calistir', soz: 'Hadi yapalim, bir şu iş!' });
      expect(calistirMuzik.statusCode).toBe(200);
      expect(calistirMuzik.json()).toMatchObject({
        ok: true,
        eslesti: true,
        caliyor: true,
        dogrulandi: true,
        parca: 'Tarkan - Kuzu Kuzu',
        mesaj: 'Spotify çalıyor: Tarkan - Kuzu Kuzu.',
      });
      expect(calistirMuzik.json().kart).toBeUndefined();

      // 2) Doğrudan şarkı isteği (kısayolsuz): aynı bilgisayar/medya/oynat+sorgu yolundan geçer
      const dogrudan = await gonder({ eylem: 'medya', islem: 'oynat', sorgu: 'Sezen Aksu Gülümse' }, '/api/alice/bilgisayar');
      expect(dogrudan.statusCode).toBe(200);
      expect(dogrudan.json()).toMatchObject({
        ok: true,
        caliyor: true,
        dogrulandi: true,
        parca: 'Sezen Aksu - Gülümse',
      });
      expect(spotifyCalistir).toHaveBeenCalledTimes(2);

      // 3) WhatsApp kısayolu hâlâ yalnız tıklanabilir kart üretir, otomatik göndermez
      const ekleWa = await gonder({ islem: 'ekle', soz: 'eve geçiyorum de', tur: 'whatsapp', is: "Kerem'e mesaj hazırla", kisi: 'Kerem', mesaj: 'Eve geçiyorum' });
      expect(ekleWa.statusCode).toBe(200);
      const calistirWa = await gonder({ islem: 'calistir', soz: 'eve geciyorum de' });
      expect(calistirWa.statusCode).toBe(200);
      expect(calistirWa.json()).toMatchObject({
        ok: true,
        eslesti: true,
        kart: { tur: 'whatsapp', adres: 'https://wa.me/905550000000?text=Eve+ge%C3%A7iyorum' },
      });
      expect(komutlar).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it('müzik kısayolu doğrulayamazsa "çalıyor" demez, sebebi söyler ve yedek Spotify kartı döner', async () => {
    const { app, gonder } = kur({
      spotifyCalistir: async () => ({ ok: false, kod: 'dugme_bulunamadi', aramaAcildi: true, hata: 'Spotify aramasını açtım ama çal düğmesini bulamadım.' }),
      medyaOturumOku: () => ({ oturumlar: [], acik: [{ ad: 'spotify', yasSn: 2 }] }),
    });
    try {
      await gonder({ islem: 'ekle', soz: 'Hadi yapalım bir şu işi', tur: 'muzik', is: 'Tarkan Kuzu Kuzu', sorgu: 'Tarkan Kuzu Kuzu' });
      const res = await gonder({ islem: 'calistir', soz: 'Hadi yapalım bir şu işi' });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        ok: false,
        eslesti: true,
        caliyor: false,
        dogrulandi: false,
        kart: { tur: 'muzik', adres: 'https://open.spotify.com/search/Tarkan%20Kuzu%20Kuzu' },
      });
      expect(res.json().mesaj).toContain('çal düğmesini bulamadım');
    } finally {
      await app.close();
    }
  });

  it('canlı oturumda aynı kısayol yankı/tekrar ile iki kez gelirse iş iki kez başlamaz; süre dolunca yeniden çalışır', async () => {
    let saat = 100_000;
    const { app, proje, gonder, komutlar } = kur({ kisayolSimdi: () => saat });
    try {
      await gonder({ islem: 'ekle', soz: 'özet çıkar', tur: 'komut', is: 'proje durumunu özetle', proje });
      await gonder({ islem: 'ekle', soz: 'durum bak', tur: 'komut', is: 'son durumu kontrol et', proje });

      const ilk = await gonder({ islem: 'calistir', soz: 'özet çıkar' });
      expect(ilk.statusCode).toBe(200);
      expect(komutlar).toHaveLength(1);

      // 2 saniye sonra yankı/tekrar: ikinci iş başlamaz!
      saat += 2_000;
      const tekrar = await gonder({ islem: 'calistir', soz: 'özet çıkar!' });
      expect(tekrar.statusCode).toBe(200);
      expect(tekrar.json()).toMatchObject({ ok: true, eslesti: true, tekrar: true });
      expect(komutlar).toHaveLength(1);

      // Farklı kısayol hemen çalışır.
      const baska = await gonder({ islem: 'calistir', soz: 'durum bak' });
      expect(baska.statusCode).toBe(200);
      expect(komutlar).toHaveLength(2);

      // 8 saniye geçince aynı kısayol tekrar çalışabilir.
      saat += 8_500;
      const sonra = await gonder({ islem: 'calistir', soz: 'özet çıkar' });
      expect(sonra.statusCode).toBe(200);
      expect(komutlar).toHaveLength(3);
    } finally {
      await app.close();
    }
  });

  it('aynı kısayol hâlâ sürerken eşzamanlı ikinci kez gelirse ikinci iş başlamaz', async () => {
    let serbestBirak!: () => void;
    let cagri = 0;
    const { app, gonder } = kur({
      spotifyCalistir: async () => {
        cagri++;
        await new Promise<void>((coz) => { serbestBirak = coz; });
        return { ok: true, aramaAcildi: true, yontem: 'invoke' };
      },
      medyaOturumOku: () => ({
        oturumlar: cagri > 0 ? [{ kimlik: 'Spotify.exe', durum: 'Playing', siteler: [], parca: 'Tarkan - Kuzu Kuzu' }] : [],
        acik: [{ ad: 'spotify', yasSn: 5 }],
      }),
    });
    try {
      await gonder({ islem: 'ekle', soz: 'Hadi yapalım bir şu işi', tur: 'muzik', is: 'Tarkan Kuzu Kuzu', sorgu: 'Tarkan Kuzu Kuzu' });
      const ilkSoz = gonder({ islem: 'calistir', soz: 'Hadi yapalım bir şu işi' });
      // İlk çağrı spotifyCalistir içinde beklerken eşzamanlı ikinci istek gelir.
      await new Promise((coz) => setTimeout(coz, 20));
      const ikinci = await gonder({ islem: 'calistir', soz: 'Hadi yapalım bir şu işi' });
      expect(ikinci.statusCode).toBe(200);
      expect(ikinci.json()).toMatchObject({ ok: true, eslesti: true, tekrar: true });
      serbestBirak();
      const ilk = await ilkSoz;
      expect(ilk.statusCode).toBe(200);
      expect(ilk.json()).toMatchObject({ ok: true, caliyor: true, dogrulandi: true });
      expect(cagri).toBe(1);
    } finally {
      await app.close();
    }
  });

  it('silme, yayınlama, para/reklam ve dışarı gönderme kısayolları onaysız çalışmaz (202 kart / 409)', async () => {
    const { app, proje, gonder, komutlar, onayMerkezi } = kur({
      envanter: [{ ajan: 'codex', kapsam: 'genel', ad: 'meta', host: 'mcp.facebook.com' }],
    });
    try {
      const riskliler = [
        { soz: 'temizle gitsin', is: 'projedeki eski dosyaları sil' },
        { soz: 'canlıya bas', is: 'siteyi yayına al' },
        { soz: 'reklamı patlat', is: 'Instagram reklam kampanyasını başlat, günlük 500 TL bütçe harca' },
        { soz: 'raporu yolla', is: 'müşteriye raporu dışarı gönder' },
      ];
      for (const r of riskliler) {
        expect((await gonder({ islem: 'ekle', soz: r.soz, tur: 'komut', is: r.is, proje })).statusCode).toBe(200);
        const calis = await gonder({ islem: 'calistir', soz: r.soz });
        expect(calis.statusCode, r.soz).toBe(202);
        expect(calis.json().onayId, r.soz).toBeTruthy();
      }
      // Hiçbir riskli iş onaysız başlamadı.
      expect(komutlar).toEqual([]);
      expect(onayMerkezi.listele()).toHaveLength(4);

      // Reklam (para) kartı da gerçek karttır: onaydan önce başlamaz, onaylanınca kartta görünen iş bir kez başlar.
      const metaKart = onayMerkezi.listele().find((o) => o.talimat.includes('Instagram'))!;
      expect(metaKart.elle).toBeUndefined();
      const metaOnay = await gonder({ onayId: metaKart.onayId, karar: 'evet', kaynak: 'kart' }, '/api/alice/onay');
      expect(metaOnay.statusCode).toBe(200);
      expect(komutlar).toHaveLength(1);

      // Normal kritik kart (silme) karttan onaylanınca başlar.
      const silKart = onayMerkezi.listele().find((o) => o.talimat.includes('sil'))!;
      const silOnay = await gonder({ onayId: silKart.onayId, karar: 'evet', kaynak: 'kart' }, '/api/alice/onay');
      expect(silOnay.statusCode).toBe(200);
      expect(komutlar).toHaveLength(2);
    } finally {
      await app.close();
    }
  });

  it('bilgisayar güç ve terminal kısayolları onaysız çalışmaz, gömülü onay:true yoksayılır', async () => {
    const { app, gonder, psCalistir } = kur();
    try {
      await gonder({
        islem: 'ekle',
        soz: 'makineyi kapat',
        tur: 'bilgisayar',
        is: 'bilgisayarı kapat',
        bilgisayarIstek: { eylem: 'guc', islem: 'kapat', onay: true, kaynak: 'kart' },
      });
      const sonuc = await gonder({ islem: 'calistir', soz: 'makineyi kapat' });
      expect(sonuc.statusCode).toBe(200);
      expect(sonuc.json()).toMatchObject({ eslesti: true, onayGerekli: true });
      expect(sonuc.json().onayId).toBeTruthy();
      expect(psCalistir).not.toHaveBeenCalled();

      await gonder({
        islem: 'ekle',
        soz: 'kabuk aç',
        tur: 'bilgisayar',
        is: 'terminal aç',
        bilgisayarIstek: { eylem: 'uygulama_ac', ad: 'terminal' },
      });
      const term = await gonder({ islem: 'calistir', soz: 'kabuk aç' });
      expect(term.json()).toMatchObject({ eslesti: true, onayGerekli: true });
      expect(psCalistir).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it('iş asistanı modunda PIN doğrulaması olmadan kısayol (komut ve müzik) iş başlatamaz, 403 eslesti:true döner ve PIN sonrası hemen çalışır', async () => {
    const { app, proje, gonder, komutlar, kimlik, spotifyCalistir } = kur({ mod: 'is' });
    try {
      await gonder({ islem: 'ekle', soz: 'özet çıkar', tur: 'komut', is: 'proje durumunu özetle', proje });
      await gonder({ islem: 'ekle', soz: 'şarkıyı patlat', tur: 'muzik', is: 'Tarkan Kuzu Kuzu', sorgu: 'Tarkan Kuzu Kuzu' });

      const pinOnce = await gonder({ islem: 'calistir', soz: 'özet çıkar' });
      expect(pinOnce.statusCode).toBe(403);
      expect(pinOnce.json().eslesti).toBe(true);
      expect(pinOnce.json().hata).toContain('kimlik_dogrula');
      expect(komutlar).toEqual([]);

      const pinMuzik = await gonder({ islem: 'calistir', soz: 'şarkıyı patlat' });
      expect(pinMuzik.statusCode).toBe(403);
      expect(pinMuzik.json().eslesti).toBe(true);
      expect(spotifyCalistir).not.toHaveBeenCalled();

      // PIN doğrulanınca başarısız 403 tekrar penceresini kilitlememiş olmalı: hemen çalışır.
      kimlik.kodDogrula('Alex', '4821');
      const pinSonra = await gonder({ islem: 'calistir', soz: 'özet çıkar' });
      expect(pinSonra.statusCode).toBe(200);
      expect(komutlar).toHaveLength(1);
    } finally {
      await app.close();
    }
  });

  it('hafıza listelemesi notlar ve kısayolları birlikte döner; kaydedemezse ok:true dönmez', async () => {
    const { app, gonder } = kur();
    try {
      const notEkle = await gonder({ islem: 'ekle', not: 'Sabahları filtre kahve içer' }, '/api/alice/hafiza');
      expect(notEkle.statusCode).toBe(200);
      expect(notEkle.json().ok).toBe(true);

      const hassas = await gonder({ islem: 'ekle', soz: 'şifre işi', tur: 'komut', is: 'şifrem Gizli123' });
      expect(hassas.statusCode).toBe(400);
      expect(hassas.json().ok).toBeUndefined();
      expect(hassas.json().hata).toBeTruthy();

      await gonder({ islem: 'ekle', soz: 'Hadi yapalım bir şu işi', tur: 'muzik', is: 'Tarkan', sorgu: 'Tarkan' });
      const liste = await gonder({ islem: 'listele' }, '/api/alice/hafiza');
      expect(liste.json().notlar).toHaveLength(1);
      expect(liste.json().kisayollar).toHaveLength(1);
    } finally {
      await app.close();
    }
  });
});

describe('araç yönlendirmesi, sistem istemi ve Hafıza merkezi arayüzü', () => {
  it('hafiza aracı kısayol eylemlerini doğru işleyicilere açar ve sistem istemine kısayollar girer', async () => {
    expect(araciAc('hafiza', { eylem: 'kisayol_ekle', soz: 'test söz', is: 'sesi kıs' })).toEqual({
      ad: 'kisayol_ekle',
      args: { soz: 'test söz', is: 'sesi kıs' },
    });
    expect(araciAc('hafiza', { eylem: 'kisayol_oku' })).toEqual({ ad: 'kisayol_oku', args: {} });
    expect(araciAc('hafiza', { eylem: 'kisayol_sil', soz: 'test söz' })).toEqual({ ad: 'kisayol_sil', args: { soz: 'test söz' } });
    expect(araciAc('hafiza', { eylem: 'kisayol_calistir', soz: 'test söz' })).toEqual({ ad: 'kisayol_calistir', args: { soz: 'test söz' } });

    vi.stubEnv('ALICE_KIMLIK_ANAHTARI', '');
    const depo = new KisayolDeposu(path.join(gecici(), 'alice-kisayollar.json'));
    depo.ekle({ soz: 'Hadi yapalım bir şu işi', tur: 'muzik', is: 'Tarkan Kuzu Kuzu', sorgu: 'Tarkan Kuzu Kuzu' });

    const yakalanan: AliceBelirtecIstegi[] = [];
    await new AliceServisi({
      anahtarOku: () => 'sahte-anahtar-123',
      tanimaOku: () => '',
      ekNotlarOku: () => depo.metin(),
      belirtecUret: async (istek) => {
        yakalanan.push(istek);
        return { name: 'auth_tokens/test' };
      },
    }).oturumAc();
    const talimat = JSON.stringify(yakalanan[0]?.config.liveConnectConstraints?.config?.systemInstruction);
    expect(talimat).toContain('Hadi yapalım bir şu işi');
    expect(talimat).toContain('Tarkan Kuzu Kuzu');
    expect(talimat).not.toContain('sahte-anahtar-123');
  });

  it('Hafıza merkezi kısayolları mevcut liste ve iki adımlı silme ile gösterir', () => {
    const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
    const js = readFileSync(new URL('../public/hafiza.js', import.meta.url), 'utf8');
    expect(html).toContain('id="hafiza-kisayollar"');
    expect(js).toContain("istek('/api/alice/kisayol', { islem: 'sil', id: k.id })");
    expect(js).not.toMatch(/innerHTML/);
  });

  it('public/alice.js kisayolCalistirUygula hataları yutmaz: eşleşmişse sebebi söyler ve ikinci yola düşürmez', async () => {
    const hatalar: string[] = [];
    const islenenler: unknown[] = [];

    // 1) Eşleşme yok -> false (normal sohbet/uyandırma yoluna düşebilir)
    expect(await kisayolCalistirUygula({
      soz: 'sıradan cümle',
      istek: async () => ({ eslesti: false }),
      isle: (s: unknown) => islenenler.push(s),
      hataBildir: (m: string) => hatalar.push(m),
    })).toBe(false);
    expect(hatalar).toEqual([]);

    // 2) Kısayollar kapalı (501) -> false
    expect(await kisayolCalistirUygula({
      soz: 'herhangi söz',
      istek: async () => { throw Object.assign(new Error('kapalı'), { status: 501 }); },
      isle: (s: unknown) => islenenler.push(s),
      hataBildir: (m: string) => hatalar.push(m),
    })).toBe(false);
    expect(hatalar).toEqual([]);

    // 3) Kod izni hatası (403, eslesti: true) -> true döner (ikinci yola düşmez) ve sebebi söyler
    expect(await kisayolCalistirUygula({
      soz: 'özet çıkar',
      istek: async () => { throw Object.assign(new Error('Kod çalıştırmak için yetkili kişi önce kimlik_dogrula ile kodunu girmeli.'), { status: 403, eslesti: true }); },
      isle: (s: unknown) => islenenler.push(s),
      hataBildir: (m: string) => hatalar.push(m),
    })).toBe(true);
    expect(hatalar.at(-1)).toContain('kimlik_dogrula');

    // 4) İş başlamış olabilecekken gelen ağ/sunucu hatası -> true döner (çift iş başlamaz) ve sebebi söyler
    expect(await kisayolCalistirUygula({
      soz: 'Hadi yapalım bir şu işi',
      istek: async () => { throw new TypeError('Bağlantı kesildi'); },
      isle: (s: unknown) => islenenler.push(s),
      hataBildir: (m: string) => hatalar.push(m),
    })).toBe(true);
    expect(hatalar.at(-1)).toContain('Bağlantı kesildi');

    // 5) Başarılı eşleşme -> isle çağrılır, true döner
    expect(await kisayolCalistirUygula({
      soz: 'Hadi yapalım bir şu işi',
      istek: async () => ({ ok: true, eslesti: true, mesaj: 'Spotify çalıyor: Tarkan - Kuzu Kuzu.' }),
      isle: (s: unknown) => islenenler.push(s),
      hataBildir: (m: string) => hatalar.push(m),
    })).toBe(true);
    expect(islenenler).toHaveLength(1);
  });
});
