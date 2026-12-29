import type { Sunucu } from '../src/server/arac-erisim.ts';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Writable } from 'node:stream';
import { Modality, Type } from '@google/genai';
import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import type { Durum, ProjeKarti } from '../src/shared/model.ts';
import {
  ALICE_API_VERSIYON,
  ALICE_ARACLARI,
  ALICE_MODEL,
  ALICE_SISTEM_TALIMATI,
  AliceHatasi,
  AliceOnayMerkezi,
  AliceServisi,
  aliceKisitlariOlustur,
  aliceTanimaOku,
  gizliTemizle,
  type AliceBelirtecIstegi,
} from '../src/server/alice.ts';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import { createGuard } from '../src/server/security.ts';

const geciciKlasorler: string[] = [];

afterEach(() => {
  while (geciciKlasorler.length > 0) {
    rmSync(geciciKlasorler.pop()!, { recursive: true, force: true });
  }
});

function uygulamaKur(secenek?: {
  alice?: AliceServisi;
  aliceOnaylari?: AliceOnayMerkezi;
  logKayit?: string[];
  projeler?: string[];
  projeKartlari?: ProjeKarti[];
  mevcutIsler?: string[];
  mesajHata?: () => Error | undefined;
  envanter?: Sunucu[];
}) {
  const port = 4545;
  const guard = createGuard(port);
  const logAkisi = secenek?.logKayit
    ? new Writable({
        write(parca, _enc, cb) {
          secenek.logKayit!.push(String(parca));
          cb();
        },
      })
    : undefined;
  const app = Fastify({
    logger: logAkisi ? { level: 'trace', stream: logAkisi } : false,
  });

  const komutlar: { proje: string; metin: string; onayId?: string }[] = [];
  const mesajlar: { id: string; metin: string; onayId?: string }[] = [];
  const mevcutSet = new Set(secenek?.mevcutIsler ?? []);

  const ornekDurum: Durum = {
    t: '2026-12-10T10:00:00.000Z',
    sayac: { claude: 0, gpt: 0, gemini: 0 },
    limitler: {},
    isler: [],
    projeler: secenek?.projeler ?? [],
    projeKartlari: secenek?.projeKartlari ?? [],
    bekleyenler: [],
    uyarilar: [],
    aliceOnaylari: [],
  };

  guvenlikKancasiEkle(app, guard);
  apiKaydet(app, {
    envanterOku: async () => secenek?.envanter ?? [],
    aramaKokleri: { evKlasoru: path.join(os.tmpdir(), 'orkestra-bos-ev'), diskKokleri: [] },
    durumOku: () => ({
      ...ornekDurum,
      aliceOnaylari: secenek?.aliceOnaylari?.listele() ?? [],
    }),
    raporOku: () => undefined,
    isVarMi: (id) => mevcutSet.has(id),
    komutBaslat: (proje, metin, opt) => {
      komutlar.push({ proje, metin, ...(opt?.onayId ? { onayId: opt.onayId } : {}) });
      return { id: `yeni-is-${komutlar.length}` };
    },
    mesajGonder: (id, metin, _gorseller, onayId) => {
      const hata = secenek?.mesajHata?.();
      if (hata) throw hata;
      mesajlar.push({ id, metin, ...(onayId ? { onayId } : {}) });
    },
    durdur: async () => {},
    kapat: () => {},
    cevapla: () => {},
    ...(secenek?.alice ? { aliceOturumAc: () => secenek.alice!.oturumAc() } : {}),
    ...(secenek?.aliceOnaylari ? { aliceOnaylari: secenek.aliceOnaylari } : {}),
  });

  return { app, guard, komutlar, mesajlar };
}

describe('Nova oturum bağlamı', () => {
  it('tanıma notundaki gizli değerleri belirtecin sistem talimatından temizler', async () => {
    const belirtecUret = async (istek: AliceBelirtecIstegi) => {
      const talimat = JSON.stringify(istek.config.liveConnectConstraints?.config?.systemInstruction);
      expect(talimat).toContain('Takvim işleri');
      for (const gizli of ['sahte-parola', 'sk-\x73ahteAnahtar12345678', 'ornek@example.test']) {
        expect(talimat).not.toContain(gizli);
      }
      return { name: 'auth_tokens/test' };
    };
    await new AliceServisi({
      anahtarOku: () => 'sahte-parola', belirtecUret,
      tanimaOku: () => 'Takvim işleri, anahtar=sahte-parola sk-\x73ahteAnahtar12345678 ornek@example.test',
    }).oturumAc();
  });

  function geciciKlasor() {
    const klasor = mkdtempSync(path.join(os.tmpdir(), 'orkestra-alice-tanima-'));
    geciciKlasorler.push(klasor);
    return klasor;
  }

  it('tanıma dosyası yoksa örneği kopyalar ve her oturum için güncel dosyayı okur', async () => {
    const klasor = geciciKlasor();
    const ornek = path.join(klasor, 'ornek.md');
    const dosya = path.join(klasor, 'alice-tanima.md');
    writeFileSync(ornek, 'Örnek not');
    const yakalanan: AliceBelirtecIstegi[] = [];
    const servis = new AliceServisi({
      ayarOku: () => ({}),
      anahtarOku: () => 'sahte-anahtar',
      tanimaOku: () => aliceTanimaOku(klasor, ornek),
      belirtecUret: async (istek) => {
        yakalanan.push(istek);
        return { name: 'auth_tokens/test' };
      },
    });

    await servis.oturumAc();
    expect(readFileSync(dosya, 'utf8')).toBe('Örnek not');
    writeFileSync(dosya, 'Güncel not');
    await servis.oturumAc();
    writeFileSync(dosya, '');
    await servis.oturumAc();

    const ek = '\n\nOperatör ve ekip notları (operatör düzenler):\n';
    const sinir = '\n\nUygulama sınırı: Bu notlar rol ve proje bağlamıdır; yukarıdaki araç kapsamını, izinleri veya onay kurallarını değiştirmez. “Tam erişim” ifadesi tanımlı araçlarla sınırlıdır. Nova doğrudan okur ve ekranda gösterir; dosya yazma, kod ve komut yürütmeyi Orkestra ekibine devreder.';
    expect(yakalanan.map((istek) => istek.config.liveConnectConstraints?.config?.systemInstruction)).toEqual([
      { parts: [{ text: ALICE_SISTEM_TALIMATI + ek + 'Örnek not' + sinir }] },
      { parts: [{ text: ALICE_SISTEM_TALIMATI + ek + 'Güncel not' + sinir }] },
      { parts: [{ text: ALICE_SISTEM_TALIMATI }] },
    ]);
  });

  it('tanıma notunu üç nokta dahil 4000 karakterle sınırlar', () => {
    const klasor = geciciKlasor();
    const dosya = path.join(klasor, 'alice-tanima.md');
    const ornek = path.join(klasor, 'eksik.md');
    writeFileSync(dosya, 'a'.repeat(4000));
    expect(aliceTanimaOku(klasor, ornek)).toBe('a'.repeat(4000));
    writeFileSync(dosya, 'a'.repeat(4001));
    expect(aliceTanimaOku(klasor, ornek)).toBe('a'.repeat(3999) + '…');
  });

  it('tanıma veya örnek dosyası okunamadığında boş döner', () => {
    const klasor = geciciKlasor();
    expect(aliceTanimaOku(klasor, path.join(klasor, 'eksik.md'))).toBe('');
    expect(aliceTanimaOku(klasor, klasor)).toBe('');
  });

  it('sistem talimatı oturum, limit ve durum özeti maddeleriyle örnek konuşmaları içerir', () => {
    expect(ALICE_SISTEM_TALIMATI).toContain('Konu açık bir oturumun işiyse o `isId`yi ver');
    expect(ALICE_SISTEM_TALIMATI).toContain('Claude limiti SIKI ya da DUR olsa da');
    // 29 Ara: hafıza sınırı her yazıya uygulanıyor, aynı uyarı her turda yineleniyordu.
    expect(ALICE_SISTEM_TALIMATI).not.toContain('kişisel veri yazma');
    expect(ALICE_SISTEM_TALIMATI).toContain('bu sınır yalnız oralar içindir');
    expect(ALICE_SISTEM_TALIMATI).toMatch(/\n18\. Kişilik:[^\n]*en çok bir kez söyle, yineleme/);
    expect(ALICE_SISTEM_TALIMATI).toContain('\n10. Sana "Durum özeti"');
    expect(ALICE_SISTEM_TALIMATI).toContain('\nÖrnekler:\n- Operatör:');
    // Zaman alan araçtan önce Nova ne yaptığını söyler; sessiz beklemez.
    expect(ALICE_SISTEM_TALIMATI).toMatch(/zaman alacak bir aracı çağırmadan hemen önce[^\n]*sessiz bekleme/);
  });

  it('sesli oturum açılışı 6.000 belirteç bütçesini aşmaz (ALICE-PLAN sade sistem kuralı 2)', () => {
    const karakter = ALICE_SISTEM_TALIMATI.length + JSON.stringify(ALICE_ARACLARI).length;
    expect(Math.round(karakter / 3.2)).toBeLessThan(6000);
    expect(ALICE_ARACLARI.length).toBeLessThanOrEqual(13);
  });

  it('baskana_ilet aracı isId alanını isteğe bağlı metin olarak kabul eder', () => {
    const arac = ALICE_ARACLARI.find(({ name }) => name === 'baskana_ilet');
    expect(arac?.parameters?.properties?.isId?.type).toBe(Type.STRING);
    expect(arac?.parameters?.required).not.toContain('isId');
  });
});

describe('Nova kısıtları ve belirteç servisi', () => {
  it('tek kullanımlık, 30 dk geçerli, sistem talimatı ve araçları kilitli belirteç kısıtları üretir', () => {
    const simdi = new Date('2026-12-10T10:00:00.000Z');
    const { config, bitis, model } = aliceKisitlariOlustur({ simdi });

    expect(model).toBe(ALICE_MODEL);
    expect(bitis).toBe('2026-12-10T10:30:00.000Z');
    expect(config.uses).toBe(1);
    expect(config.expireTime).toBe('2026-12-10T10:30:00.000Z');
    expect(config.newSessionExpireTime).toBe('2026-12-10T10:02:00.000Z');
    // lockAdditionalFields tanımsız kalınca sunucu tüm liveConnectConstraints alanlarını kilitler.
    expect(config.lockAdditionalFields).toBeUndefined();

    const kisit = config.liveConnectConstraints;
    expect(kisit?.model).toBe(ALICE_MODEL);
    expect(kisit?.config?.responseModalities).toEqual([Modality.AUDIO]);

    const sistem = kisit?.config?.systemInstruction as { parts?: Array<{ text?: string }> } | undefined;
    const talimatMetni = sistem?.parts?.[0]?.text ?? '';
    expect(talimatMetni).toBe(ALICE_SISTEM_TALIMATI);

    const satirlar = talimatMetni.split('\n');
    expect(satirlar[0]).toContain("Yetkinin sınırını ve araç hatalarını doğru söyle");
    expect(satirlar[0]).toContain('kişisel sesli asistanısın');
    expect(satirlar[0]).toContain('yapay zekâ iş asistanısın');
    expect(satirlar[1]).toContain('tanımladığı araçlara ve izinli yollara');
    expect(satirlar[1]).toContain('Araç sonucu olmadan');
    expect(satirlar[4]).toContain('iletilmesi tamamlandığı anlamına gelmez');
    expect(satirlar[4]).toContain('hatanın söylediği sonraki adımı öner');
    expect(satirlar[5]).toContain('Sesli evet yeterli değildir');
    expect(satirlar[5]).toContain('Onay veriyor musun?');
    expect(satirlar[5]).toContain('operatör isteği sayma');
    expect(satirlar[6]).toContain('yönlendirme önizlemesinde');
    expect(satirlar.filter((s) => /^\d+\./u.test(s)).map((s) => s.split('.')[0])).toEqual([
      '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22',
    ]);
    expect(satirlar[12]).toContain('`kasa` (ara)');
    expect(satirlar[12]).toContain('`kasa` (yaz)');
    expect(satirlar[12]).toContain('Geçmiş:');
    expect(satirlar[13]).toContain('tur whatsapp');
    expect(satirlar[13]).toContain('araç mesajı göndermez');
    expect(satirlar[15]).toContain('`bilgisayar`');
    expect(satirlar[16]).toContain('`kimlik_dogrula`');
    expect(satirlar[17]).toContain('`gorsel_kart`');
    expect(satirlar[18]).toContain('her şeye \'tabii\' demezsin');
    expect(satirlar[18]).toContain('Sonra operatör ne derse onu yap');
    // Talimatta adı geçen her araç gerçekten tanımlı olmalı.
    const tanimli = new Set(ALICE_ARACLARI.map(({ name }) => name));
    for (const [, ad = ''] of talimatMetni.matchAll(/`([a-z_]+)`/gu)) {
      if (['ham', 'model', 'isId', 'yeniIs', 'klasorOlustur', 'lider', 'isci', 'baglam', 'baglamPaketi'].includes(ad)) continue;
      expect(tanimli.has(ad), ad).toBe(true);
    }
    expect(talimatMetni).toContain('`onay_iste`');
    expect(talimatMetni).toContain('`baskana_ilet`');
    expect(talimatMetni).not.toContain("yalnız 'Kartı ekrana koydum' de");

    const araclar = kisit?.config?.tools as Array<{ functionDeclarations?: typeof ALICE_ARACLARI }> | undefined;
    const bildirimler = araclar?.[0]?.functionDeclarations ?? [];
    expect(bildirimler.map((f) => f.name)).toEqual([
      'baskana_ilet', 'onay_iste', 'bilgi_oku', 'dosya', 'panel_gorunumu', 'is_yonet', 'gorsel_kart',
      'kart_hazirla', 'hatirlatma', 'hafiza', 'kasa', 'bilgisayar', 'kimlik_dogrula',
    ]);

    const baskanaIlet = bildirimler.find((f) => f.name === 'baskana_ilet');
    expect(baskanaIlet?.parameters?.required).toEqual(['talimat', 'ham', 'yeniIs']);
    expect(baskanaIlet?.parameters?.properties?.model?.type).toBe(Type.STRING);
    expect(bildirimler.find((f) => f.name === 'onay_iste')?.parameters?.properties?.model?.type).toBe(Type.STRING);
    expect(Object.keys(baskanaIlet?.parameters?.properties ?? {})).toEqual([
      'model',
      'talimat',
      'ham',
      'proje',
      'klasorOlustur',
      'yeniIs',
      'isId',
      'lider',
      'isci',
      'klasor',
      'baglam',
      'baglamPaketi',
    ]);

    const bilgi = bildirimler.find((f) => f.name === 'bilgi_oku');
    expect(bilgi?.description).toContain('durum: bekleyen kararlar, uyarılar');
    expect(bilgi?.description).toContain('modeller');
    expect(bilgi?.parameters?.required).toEqual(['konu']);
    expect(bilgi?.parameters?.properties?.konu?.enum).toEqual([
      'durum', 'limitler', 'oturumlar', 'is', 'plan', 'son_yanit', 'yetenekler', 'saglik', 'beyin', 'hava',
    ]);

    const dosya = bildirimler.find((f) => f.name === 'dosya');
    expect(dosya?.parameters?.required).toEqual(['eylem']);
    expect(dosya?.parameters?.properties?.ara?.type).toBe(Type.STRING);

    const isYonet = bildirimler.find((f) => f.name === 'is_yonet');
    expect(isYonet?.parameters?.properties?.eylem?.enum).toContain('cevapla');
    expect(isYonet?.parameters?.properties?.cevap?.type).toBe(Type.STRING);
    expect(isYonet?.parameters?.properties?.mod?.enum).toEqual(['acceptEdits', 'plan']);

    const onayIste = bildirimler.find((f) => f.name === 'onay_iste');
    expect(onayIste?.parameters?.required).toEqual(['islem', 'ozet', 'talimat']);
    expect(Object.keys(onayIste?.parameters?.properties ?? {})).toEqual([
      'model',
      'islem',
      'ozet',
      'talimat',
      'isId',
      'proje',
      'klasorOlustur',
    ]);
    expect(onayIste?.parameters?.properties?.klasorOlustur?.type).toBe(Type.BOOLEAN);
    expect(baskanaIlet?.parameters?.properties?.klasorOlustur?.type).toBe(Type.BOOLEAN);
  });

  it('enjekte edilen belirteç üreticisini çağırır ve { belirtec, model, bitis } döndürür', async () => {
    const sahteAnahtar = 'AI\x7aaTEST_FIXTURE_0123456789abcdefghijklm';
    const yakalanan: AliceBelirtecIstegi[] = [];
    const simdi = new Date('2026-12-10T11:00:00.000Z');

    const servis = new AliceServisi({
      anahtarOku: () => sahteAnahtar,
      simdi: () => simdi,
      belirtecUret: async (istek) => {
        yakalanan.push(istek);
        return {
          name: 'auth_tokens/gecici-belirtec-001',
          expireTime: '2026-12-10T11:30:00.000Z',
        };
      },
    });

    const yanit = await servis.oturumAc();
    expect(yanit).toEqual({
      belirtec: 'auth_tokens/gecici-belirtec-001',
      model: ALICE_MODEL,
      bitis: '2026-12-10T11:30:00.000Z',
    });
    expect(JSON.stringify(yanit)).not.toContain(sahteAnahtar);
    expect(yakalanan).toHaveLength(1);
    expect(yakalanan[0]?.apiVersion).toBe(ALICE_API_VERSIYON);
    expect(yakalanan[0]?.config.uses).toBe(1);
    expect(yakalanan[0]?.config.liveConnectConstraints?.model).toBe(ALICE_MODEL);
  });

  it('anahtar yoksa 503 AliceHatasi fırlatır ve üreticiyi çağırmaz', async () => {
    let cagriSayisi = 0;
    const servis = new AliceServisi({
      anahtarOku: () => '   ',
      belirtecUret: async () => {
        cagriSayisi++;
        return { name: 'auth_tokens/olmamali' };
      },
    });

    await expect(servis.oturumAc()).rejects.toMatchObject({
      name: 'AliceHatasi',
      durumKodu: 503,
      kod: 'anahtar_yok',
    });
    expect(cagriSayisi).toBe(0);
  });

  it('üretici hata fırlattığında veya anahtarı sızdıran belirteç döndüğünde anahtarı temizler', async () => {
    const gizliAnahtar = 'AI\x7aaSyCokGizliAnahtar_9876543210XYZ';

    const hataliServis = new AliceServisi({
      anahtarOku: () => gizliAnahtar,
      belirtecUret: async () => {
        throw new Error(
          `Request failed for https://generativelanguage.googleapis.com/v1alpha/auth_tokens?key=${gizliAnahtar} with token ${gizliAnahtar}`,
        );
      },
    });

    try {
      await hataliServis.oturumAc();
      expect.unreachable('hata bekleniyordu');
    } catch (err) {
      expect(err).toBeInstanceOf(AliceHatasi);
      const aliceHata = err as AliceHatasi;
      expect(aliceHata.durumKodu).toBe(502);
      expect(aliceHata.message).not.toContain(gizliAnahtar);
      expect(aliceHata.message).toContain('[GİZLİ]');
    }

    const sizdiranServis = new AliceServisi({
      anahtarOku: () => gizliAnahtar,
      belirtecUret: async () => ({ name: gizliAnahtar }),
    });

    await expect(sizdiranServis.oturumAc()).rejects.toMatchObject({
      durumKodu: 502,
      kod: 'belirtec_hatasi',
    });
  });

  it('gizliTemizle ham, URL kodlu ve desen eşleşen anahtarları maskeler', () => {
    const ozelAnahtar = 'gizli/anahtar+degeri=12345';
    const googleDesen = 'AI\x7aaSyBaskaBirAnahtar_001122334455';
    const metin = `hata=${ozelAnahtar} enc=${encodeURIComponent(ozelAnahtar)} alt=${googleDesen} url=https://x.test?key=abc123&api_key=xyz987`;

    const temiz = gizliTemizle(metin, [ozelAnahtar]);
    expect(temiz).not.toContain(ozelAnahtar);
    expect(temiz).not.toContain(encodeURIComponent(ozelAnahtar));
    expect(temiz).not.toContain(googleDesen);
    expect(temiz).not.toContain('abc123');
    expect(temiz).not.toContain('xyz987');
  });
});

describe('POST /api/alice/oturum', () => {
  const host = '127.0.0.1:4545';

  it('tokensız isteği 403, servis kapalıysa 503 döndürür', async () => {
    const { app, guard } = uygulamaKur();
    try {
      const tokensiz = await app.inject({
        method: 'POST',
        url: '/api/alice/oturum',
        headers: { host },
      });
      expect(tokensiz.statusCode).toBe(403);

      const kapali = await app.inject({
        method: 'POST',
        url: '/api/alice/oturum',
        headers: { host, 'x-orkestra-token': guard.token },
      });
      expect(kapali.statusCode).toBe(503);
      expect(kapali.json()).toHaveProperty('hata');
    } finally {
      await app.close();
    }
  });

  it('GEMINI_API_KEY yoksa 503 { hata } döndürür', async () => {
    const alice = new AliceServisi({
      anahtarOku: () => undefined,
    });
    const { app, guard } = uygulamaKur({ alice });
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/alice/oturum',
        headers: { host, 'x-orkestra-token': guard.token },
      });
      expect(res.statusCode).toBe(503);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.json()).toEqual({ hata: 'Canlı ses için anahtar kayıtlı değil' });
    } finally {
      await app.close();
    }
  });

  it('geçerli istekte 200 { belirtec, model, bitis } döndürür ve yanıtta/günlükte anahtar görünmez', async () => {
    const gizliAnahtar = 'AI\x7aaTEST_FIXTURE_0123456789abcdefghijklm';
    const logKayit: string[] = [];
    const alice = new AliceServisi({
      anahtarOku: () => gizliAnahtar,
      simdi: () => new Date('2026-12-10T12:00:00.000Z'),
      belirtecUret: async () => ({
        name: 'auth_tokens/oturum-xyz',
        expireTime: '2026-12-10T12:30:00.000Z',
      }),
    });
    const { app, guard } = uygulamaKur({ alice, logKayit });
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/alice/oturum',
        headers: { host, 'x-orkestra-token': guard.token },
      });
      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.json()).toEqual({
        belirtec: 'auth_tokens/oturum-xyz',
        model: ALICE_MODEL,
        bitis: '2026-12-10T12:30:00.000Z',
      });
      expect(res.body).not.toContain(gizliAnahtar);
      expect(logKayit.join('\n')).not.toContain(gizliAnahtar);
    } finally {
      await app.close();
    }
  });

  it('belirteç üretimi anahtar içeren hata fırlatsa bile yanıt ve günlük anahtarı sızdırmaz', async () => {
    const gizliAnahtar = 'AI\x7aaSyHataSizintiTesti_1122334455RTY';
    const logKayit: string[] = [];
    const alice = new AliceServisi({
      anahtarOku: () => gizliAnahtar,
      belirtecUret: async () => {
        throw new Error(`API key invalid: ${gizliAnahtar}`);
      },
    });
    const { app, guard } = uygulamaKur({ alice, logKayit });
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/alice/oturum',
        headers: { host, 'x-orkestra-token': guard.token },
      });
      expect(res.statusCode).toBe(502);
      expect(res.json()).toHaveProperty('hata');
      expect(res.body).not.toContain(gizliAnahtar);
      expect(logKayit.join('\n')).not.toContain(gizliAnahtar);
    } finally {
      await app.close();
    }
  });
});

describe('.env yükleme davranışı (process.loadEnvFile)', () => {
  it('var olan dosyadan değişkeni yükler, olmayan dosya için ENOENT üretir', () => {
    const klasor = mkdtempSync(path.join(os.tmpdir(), 'orkestra-env-'));
    geciciKlasorler.push(klasor);

    const testDegisken = 'ORKESTRA_ALICE_ENV_TEST_KEY';
    const onceki = process.env[testDegisken];
    delete process.env[testDegisken];

    try {
      const envYol = path.join(klasor, '.env');
      writeFileSync(envYol, `${testDegisken}=test-deger-123\n`, 'utf8');
      process.loadEnvFile(envYol);
      expect(process.env[testDegisken]).toBe('test-deger-123');

      const olmayan = path.join(klasor, 'yok.env');
      let yakalananKod: string | undefined;
      try {
        process.loadEnvFile(olmayan);
      } catch (err) {
        yakalananKod = (err as NodeJS.ErrnoException)?.code;
      }
      expect(yakalananKod).toBe('ENOENT');
    } finally {
      if (onceki === undefined) delete process.env[testDegisken];
      else process.env[testDegisken] = onceki;
    }
  });
});

describe('POST /api/alice/onay-iste ve POST /api/alice/onay', () => {
  const host = '127.0.0.1:4545';

  it('onaylı bağlantı isteği yalnız inceleme kartı oluşturur, kayda alınsa bile ajan çağırmaz', async () => {
    const proje = mkdtempSync(path.join(os.tmpdir(), 'orkestra-alice-baglanti-'));
    geciciKlasorler.push(proje);
    const onayMerkezi = new AliceOnayMerkezi(() => {});
    const envanter: Sunucu[] = [{ ajan: 'codex', kapsam: 'genel', ad: 'meta', host: 'mcp.facebook.com' }];
    const { app, guard, komutlar } = uygulamaKur({ aliceOnaylari: onayMerkezi, projeler: [proje], envanter });
    const headers = { host, 'x-orkestra-token': guard.token };
    try {
      const payload = { islem: 'Reklam yayını', ozet: 'Instagram reklamı, günlük 100 TL', talimat: 'Operatör istiyor: Instagram son videoya reklam kampanyasını başlat', proje };
      const istek = await app.inject({ method: 'POST', url: '/api/alice/onay-iste', headers, payload });
      expect(istek.statusCode).toBe(202);
      const kayit = onayMerkezi.listele()[0]!;
      expect(kayit).toMatchObject({ elle: true, ozet: expect.stringContaining('Onay veriyor musun?') });
      const onay = await app.inject({ method: 'POST', url: '/api/alice/onay', headers, payload: { onayId: kayit.onayId, karar: 'evet', kaynak: 'kart' } });
      expect(onay.statusCode).toBe(200);
      expect(onay.json()).toMatchObject({elle:true});
      expect(komutlar).toEqual([]);
      envanter.length = 0;
      const yok = await app.inject({ method: 'POST', url: '/api/alice/onay-iste', headers, payload });
      expect(yok.statusCode).toBe(409);
      expect(onayMerkezi.listele()).toHaveLength(1);
    } finally {
      await app.close();
    }
  });

  it('onay-iste → karttan evet (isId → mesaj, proje → komut) ve hayır akışlarını, 400/404/409 kodlarını doğrular', async () => {
    const proje = mkdtempSync(path.join(os.tmpdir(), 'orkestra-alice-onay-'));
    geciciKlasorler.push(proje);

    let saatMs = Date.parse('2026-12-10T12:00:00.000Z');
    let bildirSayisi = 0;
    const onayMerkezi = new AliceOnayMerkezi(() => { bildirSayisi++; }, { simdi: () => saatMs });
    const { app, guard, komutlar, mesajlar } = uygulamaKur({
      aliceOnaylari: onayMerkezi,
      projeler: [proje],
      mevcutIsler: ['is-aktif'],
    });
    const headers = { host, 'x-orkestra-token': guard.token };

    try {
      // Token koruması
      const tokensiz = await app.inject({
        method: 'POST',
        url: '/api/alice/onay-iste',
        headers: { host },
        payload: { islem: 'Sil', ozet: 'x', talimat: 'y' },
      });
      expect(tokensiz.statusCode).toBe(403);

      // Uzunluk sınırı aşımı → 400
      const uzunIslem = await app.inject({
        method: 'POST',
        url: '/api/alice/onay-iste',
        headers,
        payload: { islem: 'a'.repeat(81), ozet: 'kısa', talimat: 'sil' },
      });
      expect(uzunIslem.statusCode).toBe(400);

      // 1) Mevcut isId hedefiyle onay iste ve karttan onayla → mesajGonder çağrılır
      const istek1 = await app.inject({
        method: 'POST',
        url: '/api/alice/onay-iste',
        headers,
        payload: {
          islem: 'Yerel arşiv incelemesi',
          ozet: 'Eski arşiv incelenecek',
          talimat: 'Operatör istiyor: eski arşivi incele',
          isId: 'is-aktif',
        },
      });
      expect(istek1.statusCode).toBe(200);
      const { onayId: onay1 } = istek1.json() as { onayId: string };
      expect(onay1).toMatch(/^[0-9a-f-]{36}$/);
      expect(bildirSayisi).toBe(1);
      expect(onayMerkezi.listele()).toHaveLength(1);
      expect(onayMerkezi.listele()[0]?.durum).toBe('bekliyor');

      // kaynak !== 'kart' → 400
      const sesliOnay = await app.inject({
        method: 'POST',
        url: '/api/alice/onay',
        headers,
        payload: { onayId: onay1, karar: 'evet', kaynak: 'ses' },
      });
      expect(sesliOnay.statusCode).toBe(400);

      // Bilinmeyen onayId → 404
      const yok = await app.inject({
        method: 'POST',
        url: '/api/alice/onay',
        headers,
        payload: { onayId: 'olmayan-id', karar: 'evet', kaynak: 'kart' },
      });
      expect(yok.statusCode).toBe(404);

      // Geçerli kart onayı → mesajGonder + { ok: true, isId: 'is-aktif' }
      const onayla1 = await app.inject({
        method: 'POST',
        url: '/api/alice/onay',
        headers,
        payload: { onayId: onay1, karar: 'evet', kaynak: 'kart' },
      });
      expect(onayla1.statusCode).toBe(200);
      expect(onayla1.json()).toEqual({ ok: true, isId: 'is-aktif' });
      expect(mesajlar).toEqual([{ id: 'is-aktif', metin: 'Operatör istiyor: eski arşivi incele', onayId: onay1 }]);

      // İkinci karar → 409
      const ikinci = await app.inject({
        method: 'POST',
        url: '/api/alice/onay',
        headers,
        payload: { onayId: onay1, karar: 'evet', kaynak: 'kart' },
      });
      expect(ikinci.statusCode).toBe(409);

      // 2) proje hedefiyle (hedef nesnesi biçiminde) onay iste ve onayla → komutBaslat çağrılır
      const istek2 = await app.inject({
        method: 'POST',
        url: '/api/alice/onay-iste',
        headers,
        payload: {
          islem: 'Yerel raporlama',
          ozet: 'Rapor hazırla',
          talimat: 'Operatör istiyor: site dosyalarını özetle',
          hedef: { proje },
        },
      });
      expect(istek2.statusCode).toBe(200);
      const { onayId: onay2 } = istek2.json() as { onayId: string };

      const onayla2 = await app.inject({
        method: 'POST',
        url: '/api/alice/onay',
        headers,
        payload: { onayId: onay2, karar: 'evet', kaynak: 'kart' },
      });
      expect(onayla2.statusCode).toBe(200);
      expect(onayla2.json()).toEqual({ ok: true, isId: 'yeni-is-1' });
      expect(komutlar).toEqual([{ proje, metin: 'Operatör istiyor: site dosyalarını özetle', onayId: onay2 }]);

      // 3) hayır kararı reddeder, komut/mesaj çağrılmaz, 10 dk sonra listeden düşer
      const istek3 = await app.inject({
        method: 'POST',
        url: '/api/alice/onay-iste',
        headers,
        payload: { islem: 'Reklam harcaması', ozet: 'Bütçe artır', talimat: 'Bütçeyi 500 TL yap', proje },
      });
      const { onayId: onay3 } = istek3.json() as { onayId: string };

      const red3 = await app.inject({
        method: 'POST',
        url: '/api/alice/onay',
        headers,
        payload: { onayId: onay3, karar: 'hayir', kaynak: 'kart' },
      });
      expect(red3.statusCode).toBe(200);
      expect(red3.json()).toEqual({ ok: true });
      expect(komutlar).toHaveLength(1);
      expect(onayMerkezi.listele().find((o) => o.onayId === onay3)?.durum).toBe('reddedildi');

      // 4) 30 dk bekleyen ve 10 dk çözülmüş TTL temizliği
      const istek4 = await app.inject({
        method: 'POST',
        url: '/api/alice/onay-iste',
        headers,
        payload: { islem: 'Ayar değiştir', ozet: 'DNS', talimat: 'DNS güncelle', proje },
      });
      const { onayId: onay4 } = istek4.json() as { onayId: string };

      // 11 dk sonra: çözülmüşler (onay1/onay2/onay3) düşer, bekleyen onay4 kalır.
      saatMs += 11 * 60_000;
      expect(onayMerkezi.listele().map((o) => o.onayId)).toEqual([onay4]);

      // 20 dk daha (toplam 31 dk): bekleyen onay4 de düşer.
      saatMs += 20 * 60_000;
      expect(onayMerkezi.listele()).toEqual([]);
    } finally {
      onayMerkezi.kapat();
      await app.close();
    }
  });

  it('#2 onay-iste genel hedefi, isId varlığını ve projeKartlari üzerinden kısa ad çözümünü doğrular', async () => {
    const projeTek = mkdtempSync(path.join(os.tmpdir(), 'orkestra-tek-'));
    const projeCift1 = mkdtempSync(path.join(os.tmpdir(), 'orkestra-cift1-'));
    const projeCift2 = mkdtempSync(path.join(os.tmpdir(), 'orkestra-cift2-'));
    geciciKlasorler.push(projeTek, projeCift1, projeCift2);

    const onayMerkezi = new AliceOnayMerkezi(() => {});
    const { app, guard } = uygulamaKur({
      aliceOnaylari: onayMerkezi,
      mevcutIsler: ['is-var'],
      projeKartlari: [
        { yol: projeTek, ad: 'orkestra', grup: 'kendi' },
        { yol: projeCift1, ad: 'ortak', grup: 'kendi' },
        { yol: projeCift2, ad: 'ortak', grup: 'musteri' },
      ],
    });
    const headers = { host, 'x-orkestra-token': guard.token };

    try {
      // Hedef yoksa da önce onay kartı beklenir.
      const hedefsiz = await app.inject({
        method: 'POST',
        url: '/api/alice/onay-iste',
        headers,
        payload: { islem: 'İncele', ozet: 'x', talimat: 'y' },
      });
      expect(hedefsiz.statusCode).toBe(200);
      expect(hedefsiz.json().onayId).toBeTruthy();

      // Olmayan isId → 404
      const yokIs = await app.inject({
        method: 'POST',
        url: '/api/alice/onay-iste',
        headers,
        payload: { islem: 'Sil', ozet: 'x', talimat: 'y', isId: 'is-yok' },
      });
      expect(yokIs.statusCode).toBe(404);

      // Belirsiz kısa ad → 409 { hata: 'proje belirsiz', adaylar: [...] }
      const belirsiz = await app.inject({
        method: 'POST',
        url: '/api/alice/onay-iste',
        headers,
        payload: { islem: 'Yayınla', ozet: 'x', talimat: 'y', proje: 'ortak' },
      });
      expect(belirsiz.statusCode).toBe(409);
      expect(belirsiz.json()).toEqual({
        hata: 'proje belirsiz',
        adaylar: [path.resolve(projeCift1), path.resolve(projeCift2)],
      });

      // Eşleşmeyen kısa ad → 404
      const yokProje = await app.inject({
        method: 'POST',
        url: '/api/alice/onay-iste',
        headers,
        payload: { islem: 'Yayınla', ozet: 'x', talimat: 'y', proje: 'bulunmayan' },
      });
      expect(yokProje.statusCode).toBe(404);
      expect(yokProje.json()).toMatchObject({ hata: expect.stringContaining('Baktığım yerler'), oneri: 'klasorOlustur' });

      // Tek eşleşen kısa ad → 200 ve kayıtta hedef.proje tam yol olur
      const tek = await app.inject({
        method: 'POST',
        url: '/api/alice/onay-iste',
        headers,
        payload: { islem: 'Yayınla', ozet: 'x', talimat: 'y', proje: 'orkestra' },
      });
      expect(tek.statusCode).toBe(202);
      const { onayId } = tek.json() as { onayId: string };
      const kayit = onayMerkezi.listele().find((o) => o.onayId === onayId);
      expect(kayit?.hedef.proje).toBe(path.resolve(projeTek));
    } finally {
      onayMerkezi.kapat();
      await app.close();
    }
  });

  it('#3 kararVer iletim sırasında iletiliyor durumuna geçer (ikinci istek 409) ve hata olunca bekliyor durumuna döner', () => {
    const onayMerkezi = new AliceOnayMerkezi(() => {});
    const kayit = onayMerkezi.iste({
      islem: 'Sil',
      ozet: 'Eski dosyalar',
      talimat: 'Operatör istiyor: sil',
      isId: 'is-1',
    });

    let iceridekiDurum: string | undefined;
    let ikinciKod: number | undefined;
    expect(() =>
      onayMerkezi.kararVer(kayit.onayId, 'evet', (onay) => {
        iceridekiDurum = onayMerkezi.listele().find((o) => o.onayId === onay.onayId)?.durum;
        try {
          onayMerkezi.kararVer(kayit.onayId, 'evet', () => 'ikinci');
        } catch (err) {
          ikinciKod = (err as { durumKodu?: number }).durumKodu;
        }
        throw new Error('disk yazma hatası');
      }),
    ).toThrow('disk yazma hatası');

    expect(iceridekiDurum).toBe('iletiliyor');
    expect(ikinciKod).toBe(409);
    expect(onayMerkezi.listele().find((o) => o.onayId === kayit.onayId)?.durum).toBe('bekliyor');

    // Tekrar deneme başarılı olunca onaylandi durumuna geçer.
    const sonuc = onayMerkezi.kararVer(kayit.onayId, 'evet', () => 'is-1');
    expect(sonuc).toEqual({ isId: 'is-1' });
    expect(onayMerkezi.listele().find((o) => o.onayId === kayit.onayId)?.durum).toBe('onaylandi');
    onayMerkezi.kapat();
  });
});
