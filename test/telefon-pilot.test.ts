import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PermissionResult, Query } from '@anthropic-ai/claude-agent-sdk';
import { komutYonlendir } from '../src/server/anaAkis.ts';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import { createGuard } from '../src/server/security.ts';
import { JobManager } from '../src/server/runner/jobs.ts';
import {
  kritikIs,
  pinPolitikasiKontrol,
  projeIdHesapla,
  TELEFON_GUNLUK_AZAMI_BAYT,
  TELEFON_TAM_SINIR,
  TelefonGunluk,
  TelefonHata,
  telefonKokeni,
  telefonPilotKur,
  type TelefonBag,
  type TelefonIs,
} from '../src/server/telefon-pilot.ts';
import { qrYolUret, telefonServisiKur } from '../src/server/telefon-pilot-run.ts';

const { sorgu } = vi.hoisted(() => ({ sorgu: vi.fn() }));
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ query: sorgu }));

const origin = 'http://127.0.0.1:4755';
const host = '127.0.0.1:4755';
const GECERLI_PIN = '482915';
const geciciKlasorler: string[] = [];

function geciciKlasor(onek = 'nova-telefon-test-'): string {
  const k = mkdtempSync(path.join(os.tmpdir(), onek));
  geciciKlasorler.push(k);
  return k;
}

afterEach(() => {
  sorgu.mockReset();
  while (geciciKlasorler.length > 0) {
    rmSync(geciciKlasorler.pop()!, { recursive: true, force: true, maxRetries: 10 });
  }
});

const headers = (token?: string, ek: Record<string, string> = {}) => ({
  host,
  origin,
  ...(token ? { authorization: 'Bearer ' + token } : {}),
  ...ek,
});

function sahteBag(ek: Partial<TelefonBag> = {}): TelefonBag {
  const varsayilanIs: TelefonIs = {
    id: 'is-1',
    baslik: 'Ana sayfa düzeni',
    projeAd: 'ornek-proje',
    ajan: 'claude',
    durum: 'idle',
    mod: 'acceptEdits',
    guncellendi: '2026-12-25T10:00:00.000Z',
  };
  return {
    projeler: () => [],
    isler: () => [varsayilanIs],
    bekleyenler: () => [],
    akis: (id) => (id === 'is-1' ? [] : undefined),
    baslat: () => ({ id: 'yeni-is' }),
    mesaj: () => {},
    durdur: () => {},
    soruCevapla: () => {},
    izinCevapla: () => {},
    planCevapla: () => {},
    ...ek,
  };
}

async function esle(r: ReturnType<typeof telefonPilotKur>, ad = 'Test Telefon') {
  const { kod } = r.kodUret();
  const y = await r.app.inject({
    method: 'POST',
    url: '/esle',
    headers: headers(),
    payload: { kod, ad },
  });
  expect(y.statusCode).toBe(200);
  const veri = y.json() as { token: string; pc: string; ad: string };
  expect(veri.token).toMatch(/^[a-f0-9]{64}$/);
  expect(veri.ad).toBe(ad);
  return veri.token;
}

function sahteQueryOlustur() {
  let canUseToolRef:
    | ((
        toolName: string,
        toolInput: Record<string, unknown>,
        ctx: { toolUseID: string; signal: AbortSignal },
      ) => Promise<PermissionResult>)
    | undefined;
  let kapatResolve!: () => void;
  const kapatSoz = new Promise<void>((resolve) => {
    kapatResolve = resolve;
  });

  sorgu.mockImplementation((args: { options?: { canUseTool?: typeof canUseToolRef } }) => {
    canUseToolRef = args.options?.canUseTool;
    const asyncGen = (async function* () {
      await kapatSoz;
    })();
    return Object.assign(asyncGen, {
      close: () => kapatResolve(),
      interrupt: async () => {},
      setModel: async () => {},
      setPermissionMode: async (m: string) => ({ mode: m }),
    }) as unknown as Query;
  });

  return {
    get canUseTool() {
      return canUseToolRef;
    },
    kapat: () => kapatResolve(),
  };
}

describe('Nova telefondan kontrol — güvenlik ve sözleşme', () => {
  it('yalnızca loopback veya portsuz HTTPS .ts.net kökenini kabul eder', () => {
    for (const a of [
      'http://0.0.0.0:4755',
      'http://192.168.1.4:4755',
      'https://example.com',
      'https://.ts.net',
      'https://pc.ornek.ts.net/abc',
      'https://pc.ornek.ts.net:8443',
      'https://pc.ornek.ts.net/',
      'http://pc.ornek.ts.net',
    ]) {
      expect(() => telefonKokeni(a)).toThrow();
    }
    expect(telefonKokeni('https://pc.ornek.ts.net').hostname).toBe('pc.ornek.ts.net');
    expect(telefonKokeni('http://127.0.0.1:4755').host).toBe('127.0.0.1:4755');
  });

  it('yabancı Host/Origin, Funnel başlığı, CSP ve ana panel yollarının 404 oluşunu zorlar', async () => {
    const r = telefonPilotKur({ dosya: ':memory:', koken: origin, cihazAdi: 'Nova PC', bag: sahteBag() });
    try {
      const { kod } = r.kodUret();

      // Güvenlik başlıkları
      const ana = await r.app.inject({ url: '/', headers: { host } });
      expect(ana.statusCode).toBe(200);
      expect(ana.headers['cache-control']).toBe('no-store');
      expect(ana.headers['x-frame-options']).toBe('DENY');
      expect(ana.headers['x-content-type-options']).toBe('nosniff');
      expect(ana.headers['referrer-policy']).toBe('no-referrer');
      expect(String(ana.headers['content-security-policy'])).toContain("default-src 'none'");

      // /telefon.js, /dil.js, /dil-en.js açılır
      for (const yol of ['/telefon.js', '/dil.js', '/dil-en.js']) {
        const y = await r.app.inject({ url: yol, headers: { host } });
        expect(y.statusCode).toBe(200);
        expect(y.headers['cache-control']).toBe('no-store');
      }

      // Yabancı Host / Origin / eksik Origin
      expect((await r.app.inject({ url: '/', headers: { host: 'other.example' } })).statusCode).toBe(421);
      expect(
        (await r.app.inject({ url: '/', headers: { host, origin: 'https://other.example' } })).statusCode,
      ).toBe(403);
      expect(
        (
          await r.app.inject({
            method: 'POST',
            url: '/esle',
            headers: { host, origin: 'https://other.example' },
            payload: { kod, ad: 'Tel' },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (await r.app.inject({ method: 'POST', url: '/esle', headers: { host }, payload: { kod, ad: 'Tel' } }))
          .statusCode,
      ).toBe(403);

      // Tailscale Funnel başlığı her istekte 403
      const funnelGet = await r.app.inject({
        url: '/',
        headers: { host, 'tailscale-funnel-request': '?1' },
      });
      expect(funnelGet.statusCode).toBe(403);
      expect(funnelGet.json().kod).toBe('funnel');

      const funnelPost = await r.app.inject({
        method: 'POST',
        url: '/esle',
        headers: headers(undefined, { 'Tailscale-Funnel-Request': '1' }),
        payload: { kod, ad: 'Tel' },
      });
      expect(funnelPost.statusCode).toBe(403);

      // Ana panel yolları ve eski pilot uçları 404
      for (const yasak of [
        '/api/durum',
        '/api/klasor',
        '/api/kurulum/anahtar',
        '/ws',
        '/s/app.js',
        '/pilot.js',
        '/is',
        '/goruldu',
      ]) {
        const y = await r.app.inject({ url: yasak, headers: { host } });
        expect(y.statusCode, yasak).toBe(404);
        expect(y.headers['cache-control']).toBe('no-store');
      }
    } finally {
      await r.app.close();
    }
  });

  it('kod süresi dolunca, bir kez kullanılınca ve 8 yanlıştan sonra kapanır', async () => {
    let t = 2_000_000_000_000;
    const r = telefonPilotKur({ dosya: ':memory:', koken: origin, cihazAdi: 'PC', bag: sahteBag(), saat: () => t });
    try {
      // Süre dolumu (5 dk)
      const ilk = r.kodUret();
      t += 5 * 60_000 + 1;
      expect(
        (
          await r.app.inject({
            method: 'POST',
            url: '/esle',
            headers: headers(),
            payload: { kod: ilk.kod, ad: 'Tel' },
          })
        ).statusCode,
      ).toBe(429);

      // Tek kullanım
      const ikinci = r.kodUret();
      const basari = await r.app.inject({
        method: 'POST',
        url: '/esle',
        headers: headers(),
        payload: { kod: ikinci.kod, ad: 'Tel 1' },
      });
      expect(basari.statusCode).toBe(200);
      expect(
        (
          await r.app.inject({
            method: 'POST',
            url: '/esle',
            headers: headers(),
            payload: { kod: ikinci.kod, ad: 'Tel 2' },
          })
        ).statusCode,
      ).toBe(429);

      // 8 yanlış deneme kodu kapatır: 9. denemede doğru kod bile 429 döner
      const ucuncu = r.kodUret();
      for (let i = 0; i < 8; i++) {
        const y = await r.app.inject({
          method: 'POST',
          url: '/esle',
          headers: headers(),
          payload: { kod: '0'.repeat(24), ad: 'Deneme' },
        });
        expect(y.statusCode).toBe(403);
      }
      const dokuzuncu = await r.app.inject({
        method: 'POST',
        url: '/esle',
        headers: headers(),
        payload: { kod: ucuncu.kod, ad: 'Deneme' },
      });
      expect(dokuzuncu.statusCode).toBe(429);
    } finally {
      await r.app.close();
    }
  });

  it('G5 · bekleyen kartlarda parola gizlenir, yanıt ajana asıl metinle gider', async () => {
    const sorular = [{ question: 'Parola: Kirmizi42! ile gireyim mi?', options: [{ label: 'Evet, şifre: Kirmizi42!' }, { label: 'Hayır' }] }];
    let giden: unknown;
    const r = telefonPilotKur({ dosya: ':memory:', koken: origin, cihazAdi: 'PC', bag: {
      ...sahteBag(),
      bekleyenler: () => [
        { tur: 'soru', isId: 'is-1', id: 's1', sorular },
        { tur: 'izin', isId: 'is-1', id: 'i1', arac: 'Bash', tam: 'giris --not "parola: Kirmizi42!"' },
        { tur: 'plan', isId: 'is-1', id: 'p1', tam: 'Sunucuya gir. Şifre: Kirmizi42!' },
      ],
      soruCevapla: (_is, _soru, cevaplar) => { giden = cevaplar; },
    } });
    try {
      const token = await esle(r);
      const durum = await r.app.inject({ url: '/durum', headers: headers(token) });
      expect(durum.body).not.toContain('Kirmizi42');
      const kart = durum.json().isler.find((is: { id: string }) => is.id === 'is-1').bekleyen;
      expect(kart).toHaveLength(3);
      const soru = kart[0].sorular[0];
      const yanit = await r.app.inject({
        method: 'POST', url: '/islem', headers: headers(token),
        payload: { id: randomUUID(), islem: 'soru', is: 'is-1', onay: 's1', cevaplar: { [soru.question]: soru.options[0].label } },
      });
      expect(yanit.statusCode).toBe(200);
      expect(giden).toEqual({ [sorular[0]!.question]: sorular[0]!.options[0]!.label });
    } finally {
      await r.app.close();
    }
  });

  it('G5 · süzülmüş seçenek alt dizge çakışmasında ve serbest yanıtta yanlış sırrı basmaz (tek ve çok seçmeli)', async () => {
    const tekSoru = {
      question: 'Hangi yapılandırma?',
      options: [
        { label: 'şifre: Alfa1111!' },
        { label: 'Evet, şifre: Beta2222! kullan' },
      ],
    };
    const cokSoru = {
      question: 'Hangileri uygulansın?',
      multiSelect: true,
      options: [
        { label: 'şifre: Alfa1111!' },
        { label: 'Evet, şifre: Beta2222! kullan' },
      ],
    };
    const gidenler: Array<Record<string, string>> = [];
    const r = telefonPilotKur({ dosya: ':memory:', koken: origin, cihazAdi: 'PC', bag: {
      ...sahteBag(),
      bekleyenler: () => [
        { tur: 'soru', isId: 'is-1', id: 's-tek', sorular: [tekSoru] },
        { tur: 'soru', isId: 'is-1', id: 's-cok', sorular: [cokSoru] },
      ],
      soruCevapla: (_is, _soru, cevaplar) => { gidenler.push(cevaplar); },
    } });
    try {
      const token = await esle(r);
      const durum = await r.app.inject({ url: '/durum', headers: headers(token) });
      expect(durum.body).not.toContain('Alfa1111');
      expect(durum.body).not.toContain('Beta2222');
      const kartlar = durum.json().isler.find((is: { id: string }) => is.id === 'is-1').bekleyen;
      const tekG = kartlar[0].sorular[0];
      const cokG = kartlar[1].sorular[0];

      // 1. Tek seçmeli: ikinci seçenek (ilkinin süzülmüş metnini alt dizge olarak taşır) kendi sırrını almalı.
      expect((await r.app.inject({
        method: 'POST', url: '/islem', headers: headers(token),
        payload: { id: randomUUID(), islem: 'soru', is: 'is-1', onay: 's-tek', cevaplar: { [tekG.question]: tekG.options[1].label } },
      })).statusCode).toBe(200);
      expect(gidenler[0]).toEqual({ [tekSoru.question]: 'Evet, şifre: Beta2222! kullan' });

      // 2. Serbest yanıt süzülmüş seçenek metnini içerse bile gizli değer enjekte edilmemeli.
      expect((await r.app.inject({
        method: 'POST', url: '/islem', headers: headers(token),
        payload: { id: randomUUID(), islem: 'soru', is: 'is-1', onay: 's-tek', cevaplar: { [tekG.question]: `${tekG.options[0].label} istemiyorum` } },
      })).statusCode).toBe(200);
      expect(gidenler[1]).toEqual({ [tekSoru.question]: `${tekG.options[0].label} istemiyorum` });

      // 3. Çok seçmeli: ikinci seçenek + serbest metin birlikte gelince her parça doğru çözülmeli.
      expect((await r.app.inject({
        method: 'POST', url: '/islem', headers: headers(token),
        payload: {
          id: randomUUID(), islem: 'soru', is: 'is-1', onay: 's-cok',
          cevaplar: { [cokG.question]: `${cokG.options[0].label}, ${cokG.options[1].label}, ${cokG.options[0].label} yok` },
        },
      })).statusCode).toBe(200);
      expect(gidenler[2]).toEqual({
        [cokSoru.question]: `şifre: Alfa1111!, Evet, şifre: Beta2222! kullan, ${cokG.options[0].label} yok`,
      });
    } finally {
      await r.app.close();
    }
  });

  it('çoklu cihaz: yalnız birinin iptali tüm uçlarda 401, 30 gün kullanılmayan düşer, 10 cihaz sınırı çalışır', async () => {
    let t = 2_000_000_000_000;
    const r = telefonPilotKur({ dosya: ':memory:', koken: origin, cihazAdi: 'PC', bag: sahteBag(), saat: () => t });
    try {
      const tokenA = await esle(r, 'Telefon A');
      const tokenB = await esle(r, 'Telefon B');
      const cihazlar = r.depo.cihazListele(t);
      const cihazA = cihazlar.find((c) => c.ad === 'Telefon A')!;
      expect(cihazA).toBeDefined();

      // Yalnız A'yı iptal et
      expect(r.cihazIptal(cihazA.id)).toBe(true);
      expect((await r.app.inject({ url: '/durum', headers: headers(tokenA) })).statusCode).toBe(401);
      expect((await r.app.inject({ url: '/is/is-1/akis', headers: headers(tokenA) })).statusCode).toBe(401);
      expect(
        (
          await r.app.inject({
            method: 'POST',
            url: '/islem',
            headers: headers(tokenA),
            payload: { id: randomUUID(), islem: 'durdur', is: 'is-1' },
          })
        ).statusCode,
      ).toBe(401);

      // B çalışmaya devam eder
      const durumB = await r.app.inject({ url: '/durum', headers: headers(tokenB) });
      expect(durumB.statusCode).toBe(200);
      expect(durumB.json().cihaz).toEqual({ ad: 'Telefon B' });

      // 30 gün hareketsizlikte B düşer
      t += 30 * 86_400_000;
      expect((await r.app.inject({ url: '/durum', headers: headers(tokenB) })).statusCode).toBe(401);

      // En çok 10 aktif cihaz
      for (let i = 1; i <= 10; i++) {
        await esle(r, `Cihaz ${i}`);
      }
      const { kod } = r.kodUret();
      const onbirinci = await r.app.inject({
        method: 'POST',
        url: '/esle',
        headers: headers(),
        payload: { kod, ad: 'Cihaz 11' },
      });
      expect(onbirinci.statusCode).toBe(409);
      expect(onbirinci.json().kod).toBe('cihaz-limiti');
    } finally {
      await r.app.close();
    }
  });

  it('PIN politikası, yanlış PIN, kilit, süre dolunca açılma, yeniden başlatmada kilidin sürmesi, paralel tahmin ve 15. yanlıştan sonra iptal', async () => {
    // PIN politikası
    expect(pinPolitikasiKontrol('12345')).toBeDefined();
    expect(pinPolitikasiKontrol('1234567890123')).toBeDefined();
    expect(pinPolitikasiKontrol('12a456')).toBeDefined();
    expect(pinPolitikasiKontrol('111111')).toBeDefined();
    expect(pinPolitikasiKontrol('00000000')).toBeDefined();
    expect(pinPolitikasiKontrol('123456')).toBeDefined();
    expect(pinPolitikasiKontrol('654321')).toBeDefined();
    expect(pinPolitikasiKontrol('789012')).toBeDefined();
    expect(pinPolitikasiKontrol('210987')).toBeDefined();
    expect(pinPolitikasiKontrol(GECERLI_PIN)).toBeUndefined();

    const klasor = geciciKlasor();
    const dosya = path.join(klasor, 'telefon-pilot.sqlite');
    const projeKlasor = path.join(klasor, 'proj');
    mkdirSync(projeKlasor);
    const projeId = projeIdHesapla(projeKlasor);
    let t = 2_000_000_000_000;
    const baslatildi: string[] = [];

    const bag = sahteBag({
      projeler: () => [{ yol: projeKlasor, ad: 'proj' }],
      baslat: ({ id }) => {
        baslatildi.push(id);
        return { id: 'is-yeni' };
      },
    });

    let r = telefonPilotKur({ dosya, koken: origin, cihazAdi: 'PC', bag, saat: () => t });
    try {
      await r.pinAyarla(GECERLI_PIN);
      const token = await esle(r, 'Demo Tel');

      // PIN hiç gelmezse 403 pin-gerekli ve aynı id tüketilmez
      const ortakId = randomUUID();
      const pinsiz = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: ortakId, islem: 'baslat', proje: projeId, metin: 'Merhaba', mod: 'plan' },
      });
      expect(pinsiz.statusCode).toBe(403);
      expect(pinsiz.json().kod).toBe('pin-gerekli');

      // Yanlış PIN de aynı id'yi tüketmez
      const yanlis1 = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: ortakId, islem: 'baslat', proje: projeId, metin: 'Merhaba', mod: 'plan', pin: '999998' },
      });
      expect(yanlis1.statusCode).toBe(403);
      expect(yanlis1.json().kod).toBe('pin');
      expect(yanlis1.json().kalan).toBe(4);

      // Doğru PIN aynı id ile başarıyla çalışır ve sayaç sıfırlanır
      const dogru1 = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: ortakId, islem: 'baslat', proje: projeId, metin: 'Merhaba', mod: 'plan', pin: GECERLI_PIN },
      });
      expect(dogru1.statusCode).toBe(200);
      expect(baslatildi).toEqual([ortakId]);

      // Paralel tahmin: 10 eşzamanlı istek (sonuncusu doğru PIN olsa bile!) en çok 5 deneme yapar, kalanlar 423 kilitlenir
      const paralel = await Promise.all(
        Array.from({ length: 10 }, (_, idx) =>
          r.app.inject({
            method: 'POST',
            url: '/islem',
            headers: headers(token),
            payload: {
              id: randomUUID(),
              islem: 'baslat',
              proje: projeId,
              metin: 'Deneme',
              mod: 'plan',
              pin: idx === 9 ? GECERLI_PIN : '777111',
            },
          }),
        ),
      );
      const kod403 = paralel.filter((p) => p.statusCode === 403);
      const kod423 = paralel.filter((p) => p.statusCode === 423);
      expect(kod403.length).toBe(4);
      expect(kod423.length).toBe(6);
      expect(kod423[0]!.json().kod).toBe('pin-kilit');
      expect(kod423[0]!.json().saniye).toBeGreaterThan(0);

      // Cihaz kilitliyken listelemede kilitli:true görünür ve başka bir cihaz etkilenmez
      const digerToken = await esle(r, 'Diğer Tel');
      const kilitliListe = r.depo.cihazListele(t);
      expect(kilitliListe.find((c) => c.ad === 'Demo Tel')?.kilitli).toBe(true);
      expect(kilitliListe.find((c) => c.ad === 'Diğer Tel')?.kilitli).toBeUndefined();
      const digerBaslat = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(digerToken),
        payload: { id: randomUUID(), islem: 'baslat', proje: projeId, metin: 'Diğer cihaz', mod: 'plan', pin: GECERLI_PIN },
      });
      expect(digerBaslat.statusCode).toBe(200);

      // Veritabanında düz PIN ve ham token asla saklanmaz
      const hamDb = new DatabaseSync(dosya);
      const ayarSatir = JSON.stringify(hamDb.prepare('SELECT * FROM telefon_ayar').all());
      const cihazSatir = JSON.stringify(hamDb.prepare('SELECT * FROM telefon_cihaz').all());
      const istekSatir = JSON.stringify(hamDb.prepare('SELECT * FROM telefon_istek').all());
      hamDb.close();
      expect(ayarSatir).not.toContain(GECERLI_PIN);
      expect(cihazSatir).not.toContain(token);
      expect(cihazSatir).not.toContain(digerToken);
      expect(istekSatir).not.toContain(GECERLI_PIN);

      // Aynı id ile PIN'siz tekrar istek kayıtlı sonucu PIN sormadan döner, tekrar çalıştırmaz
      const tekrarSayiOnce = baslatildi.length;
      const pinsizTekrar = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: ortakId, islem: 'baslat', proje: projeId, metin: 'Merhaba', mod: 'plan' },
      });
      expect(pinsizTekrar.statusCode).toBe(200);
      expect(baslatildi.length).toBe(tekrarSayiOnce);

      // Yeniden başlatınca kilit sürer
      await r.app.close();
      r = telefonPilotKur({ dosya, koken: origin, cihazAdi: 'PC', bag, saat: () => t });
      const yenidenKilitli = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'baslat', proje: projeId, metin: 'Kilitli', mod: 'plan', pin: GECERLI_PIN },
      });
      expect(yenidenKilitli.statusCode).toBe(423);

      // 15 dakika geçince kilit açılır
      t += 15 * 60_000 + 1;

      // 2. tur: 5 yanlış (toplam 10) -> tekrar kilit
      for (let i = 0; i < 5; i++) {
        const y = await r.app.inject({
          method: 'POST',
          url: '/islem',
          headers: headers(token),
          payload: { id: randomUUID(), islem: 'baslat', proje: projeId, metin: 'Yanlış', mod: 'plan', pin: '777112' },
        });
        expect(y.statusCode).toBe(i < 4 ? 403 : 423);
      }

      // 15 dakika geçince tekrar açılır; 3. tur: 5 yanlış (toplam 15) -> cihaz kalıcı iptal!
      t += 15 * 60_000 + 1;
      for (let i = 0; i < 4; i++) {
        const y = await r.app.inject({
          method: 'POST',
          url: '/islem',
          headers: headers(token),
          payload: { id: randomUUID(), islem: 'baslat', proje: projeId, metin: 'Yanlış', mod: 'plan', pin: '777113' },
        });
        expect(y.statusCode).toBe(403);
      }
      const onbesinci = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'baslat', proje: projeId, metin: 'Son', mod: 'plan', pin: '777113' },
      });
      expect(onbesinci.statusCode).toBe(401);
      expect(onbesinci.json().kod).toBe('esleme');

      // Artık /durum bile 401 döner
      expect((await r.app.inject({ url: '/durum', headers: headers(token) })).statusCode).toBe(401);
    } finally {
      await r.app.close();
    }
  });

  it('yasak işlemler, fazladan alanlar, kayıtsız proje, tam yetki mesaj engeli ve ham mesaj metni kurallarını uygular', async () => {
    const klasor = geciciKlasor();
    const projeKlasor = path.join(klasor, 'izinli-proje');
    mkdirSync(projeKlasor);
    const projeId = projeIdHesapla(projeKlasor);

    let modDurumu = 'acceptEdits';
    const gelenMesajlar: string[] = [];
    const isler: TelefonIs[] = [
      {
        id: 'is-claude',
        baslik: 'Claude işi',
        projeAd: 'izinli-proje',
        ajan: 'claude',
        durum: 'idle',
        mod: 'acceptEdits',
        guncellendi: '2026-12-25T10:00:00.000Z',
      },
      {
        id: 'is-bypass',
        baslik: 'Tam yetkili iş',
        projeAd: 'izinli-proje',
        ajan: 'claude',
        durum: 'idle',
        mod: 'bypassPermissions',
        guncellendi: '2026-12-25T10:01:00.000Z',
      },
      {
        id: 'is-gpt',
        baslik: 'GPT işi',
        projeAd: 'izinli-proje',
        ajan: 'gpt',
        durum: 'idle',
        mod: 'acceptEdits',
        guncellendi: '2026-12-25T10:02:00.000Z',
      },
    ];

    const bag = sahteBag({
      projeler: () => [{ yol: projeKlasor, ad: 'izinli-proje' }],
      isler: () => isler.map((i) => (i.id === 'is-claude' ? { ...i, mod: modDurumu } : i)),
      mesaj: ({ metin }) => {
        gelenMesajlar.push(metin);
      },
      akis: () => [
        {
          id: 'e1',
          t: '2026-12-25T10:00:00.000Z',
          tur: 'metin',
          metin: 'Anahtar sk-1234567890abcdef1234567890abcdef burada',
        },
      ],
    });

    const r = telefonPilotKur({ dosya: ':memory:', koken: origin, cihazAdi: 'PC', bag });
    try {
      await r.pinAyarla(GECERLI_PIN);
      const token = await esle(r);

      // /durum: mesajEngeli, pinliMesaj ve yol/gizli alan sızmaması
      const durum = (await r.app.inject({ url: '/durum', headers: headers(token) })).json();
      expect(durum.projeler).toEqual([{ id: projeId, ad: 'izinli-proje' }]);
      expect(JSON.stringify(durum)).not.toContain(projeKlasor);
      const byp = durum.isler.find((i: { id: string }) => i.id === 'is-bypass');
      const gpt = durum.isler.find((i: { id: string }) => i.id === 'is-gpt');
      const cld = durum.isler.find((i: { id: string }) => i.id === 'is-claude');
      expect(byp.mesajEngeli).toBeTruthy();
      expect(gpt.pinliMesaj).toBe(true);
      expect(cld.mesajEngeli).toBeUndefined();
      expect(cld.pinliMesaj).toBeUndefined();

      // Yasak işlemler ve fazladan alanlar -> 400
      for (const payload of [
        { id: randomUUID(), islem: 'benioku', proje: projeId },
        { id: randomUUID(), islem: 'ayar', is: 'is-claude', mod: 'bypassPermissions' },
        { id: randomUUID(), islem: 'kapat', is: 'is-claude' },
        { id: randomUUID(), islem: 'baslat', proje: projeId, metin: 'x', mod: 'bypassPermissions', pin: GECERLI_PIN },
        { id: randomUUID(), islem: 'baslat', proje: projeId, metin: 'x', mod: 'plan', cwd: projeKlasor, pin: GECERLI_PIN },
        { id: randomUUID(), islem: 'baslat', proje: projeId, metin: 'x', mod: 'plan', yol: projeKlasor, pin: GECERLI_PIN },
        { id: randomUUID(), islem: 'baslat', proje: projeId, metin: 'x', mod: 'plan', model: 'gpt', pin: GECERLI_PIN },
        { id: randomUUID(), islem: 'baslat', proje: projeId, metin: 'x', mod: 'plan', gorseller: [], pin: GECERLI_PIN },
        { id: randomUUID(), islem: 'baslat', proje: projeKlasor, metin: 'x', mod: 'plan', pin: GECERLI_PIN },
        { id: randomUUID(), islem: 'mesaj', is: 'is-claude', metin: 'x', model: 'gpt' },
        { id: randomUUID(), islem: 'mesaj', is: 'is-claude', metin: '   ' },
        { id: randomUUID(), islem: 'mesaj', is: 'is-claude', metin: 'a'.repeat(8001) },
        { id: randomUUID(), islem: 'durdur', is: 'is-claude', pin: GECERLI_PIN },
      ]) {
        const y = await r.app.inject({ method: 'POST', url: '/islem', headers: headers(token), payload });
        expect(y.statusCode, JSON.stringify(payload)).toBe(400);
        expect(y.json().kod).toBe('gecersiz');
      }

      // Kayıtsız proje -> 404
      const kayitsiz = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'baslat', proje: 'f'.repeat(24), metin: 'Test', mod: 'plan', pin: GECERLI_PIN },
      });
      expect(kayitsiz.statusCode).toBe(404);
      expect(kayitsiz.json().kod).toBe('yok');

      // bypassPermissions işe mesaj -> 403 tam-yetki
      const tamYetki = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'mesaj', is: 'is-bypass', metin: 'devam et', pin: GECERLI_PIN },
      });
      expect(tamYetki.statusCode).toBe(403);
      expect(tamYetki.json().kod).toBe('tam-yetki');

      // GPT işine PIN'siz mesaj -> 403 pin-gerekli; PIN ile 200
      const gptPinsiz = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'mesaj', is: 'is-gpt', metin: 'durumu kontrol et' },
      });
      expect(gptPinsiz.statusCode).toBe(403);
      expect(gptPinsiz.json().kod).toBe('pin-gerekli');

      const gptPinli = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'mesaj', is: 'is-gpt', metin: 'durumu kontrol et', pin: GECERLI_PIN },
      });
      expect(gptPinli.statusCode).toBe(200);

      // PIN'siz gönderilirken iş GPT'ye geçerse aynı istek PIN ile yeniden gidebilir
      const gecis = { id: randomUUID(), islem: 'mesaj', is: 'is-claude', metin: 'durumu kontrol et' };
      const asilIsler = bag.isler;
      let okuma = 0;
      bag.isler = () => asilIsler().map((is) => (is.id === 'is-claude' && ++okuma > 1 ? { ...is, ajan: 'gpt' as const } : is));
      const gecisPinsiz = await r.app.inject({ method: 'POST', url: '/islem', headers: headers(token), payload: gecis });
      expect(gecisPinsiz.json().kod).toBe('pin-gerekli');
      const gecisPinli = await r.app.inject({ method: 'POST', url: '/islem', headers: headers(token), payload: { ...gecis, pin: GECERLI_PIN } });
      expect(gecisPinli.statusCode).toBe(200);
      bag.isler = asilIsler;

      // Claude'da kritikIs() metni PIN ister
      expect(kritikIs('Veritabanını sil')).toBe(true);
      const kritikPinsiz = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'mesaj', is: 'is-claude', metin: 'Siteyi yayına al' },
      });
      expect(kritikPinsiz.statusCode).toBe(403);
      expect(kritikPinsiz.json().kod).toBe('pin-gerekli');

      // Normal Claude mesajı hassasTemizle ile DEĞİŞTİRİLMEZ (8000 karakter sınırı)
      const ozelMesaj = 'Kod: sk-1234567890abcdef1234567890abcdef ' + 'x'.repeat(7900);
      const normalMesaj = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'mesaj', is: 'is-claude', metin: ozelMesaj },
      });
      expect(normalMesaj.statusCode).toBe(200);
      expect(gelenMesajlar.at(-1)).toBe(ozelMesaj);

      // Mod çalışma anında yeniden okunur: mod değişirse tam-yetki yakalar
      let okumaSayisi = 0;
      const dinamikBag = sahteBag({
        isler: () => [
          {
            ...isler[0]!,
            mod: ++okumaSayisi >= 2 ? 'bypassPermissions' : 'acceptEdits',
          },
        ],
      });
      const rDinamik = telefonPilotKur({ dosya: ':memory:', koken: origin, cihazAdi: 'PC', bag: dinamikBag });
      try {
        await rDinamik.pinAyarla(GECERLI_PIN);
        const tDinamik = await esle(rDinamik);
        const y = await rDinamik.app.inject({
          method: 'POST',
          url: '/islem',
          headers: headers(tDinamik),
          payload: { id: randomUUID(), islem: 'mesaj', is: 'is-claude', metin: 'Siteyi deploy et', pin: GECERLI_PIN },
        });
        expect(y.statusCode).toBe(403);
        expect(y.json().kod).toBe('tam-yetki');
      } finally {
        await rDinamik.app.close();
      }

      // /is/:id/akis hassasTemizle'den geçer ve son 100 olayla sınırlıdır
      const akis = await r.app.inject({ url: '/is/is-claude/akis', headers: headers(token) });
      expect(akis.statusCode).toBe(200);
      expect(akis.json().olaylar[0].metin).not.toContain('sk-1234567890abcdef1234567890abcdef');

      // 32 KB üstü gövde 413 döner
      const buyukGovde = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'mesaj', is: 'is-claude', metin: 'a'.repeat(35_000) },
      });
      expect(buyukGovde.statusCode).toBe(413);
    } finally {
      await r.app.close();
    }
  });

  it('aynı istek sıralı, paralel, yeniden başlatma sonrası ve yarım kalma (belirsiz) durumlarında asla iki kez çalışmaz', async () => {
    const klasor = geciciKlasor();
    const dosya = path.join(klasor, 'telefon-pilot.sqlite');
    let t = 2_000_000_000_000;
    let calismaSayisi = 0;
    let birak!: () => void;

    const bag = sahteBag({
      durdur: async () => {
        calismaSayisi++;
        await new Promise<void>((resolve) => {
          birak = resolve;
        });
      },
    });

    let r = telefonPilotKur({ dosya, koken: origin, cihazAdi: 'PC', bag, saat: () => t });
    try {
      const token = await esle(r);
      const id = randomUUID();
      const gonder = () =>
        r.app.inject({
          method: 'POST',
          url: '/islem',
          headers: headers(token),
          payload: { id, islem: 'durdur', is: 'is-1' },
        });

      // Paralel iki aynı istek
      const ilk = gonder();
      await vi.waitFor(() => expect(calismaSayisi).toBe(1), { interval: 5 });
      const ikinci = gonder();
      birak();
      const [y1, y2] = await Promise.all([ilk, ikinci]);
      expect(y1.statusCode).toBe(200);
      expect(y2.statusCode).toBe(200);
      expect(y1.json()).toEqual({ durum: 'tamam', is: 'is-1' });
      expect(y2.json()).toEqual({ durum: 'tamam', is: 'is-1' });
      expect(calismaSayisi).toBe(1);

      // Sıralı tekrar
      const y3 = await gonder();
      expect(y3.statusCode).toBe(200);
      expect(calismaSayisi).toBe(1);

      // Aynı id, farklı gövde -> 409 kimlik
      const farkli = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id, islem: 'mesaj', is: 'is-1', metin: 'farklı' },
      });
      expect(farkli.statusCode).toBe(409);
      expect(farkli.json().kod).toBe('kimlik');

      // Yeniden başlatma sonrası kayıtlı sonuç döner, tekrar çalışmaz
      await r.app.close();
      r = telefonPilotKur({ dosya, koken: origin, cihazAdi: 'PC', bag, saat: () => t });
      const y4 = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id, islem: 'durdur', is: 'is-1' },
      });
      expect(y4.statusCode).toBe(200);
      expect(calismaSayisi).toBe(1);

      // Süreç yarıda kesildiyse (durum='calisiyor') yeniden başlatınca 409 belirsiz döner ve çalıştırmaz
      const yarimId = randomUUID();
      const cihazId = r.depo.cihazListele(t)[0]!.id;
      const yarimGovde = { id: yarimId, islem: 'durdur' as const, is: 'is-1' };
      // Bir istek başlatıp sonucu yazmadan kapatmayı veritabanında simüle et
      await r.app.close();
      const hamDb = new DatabaseSync(dosya);
      // Eski kayıt temizliği testi için 8 gün öncesine bir kayıt da ekleyelim
      const eskiId = randomUUID();
      hamDb
        .prepare("INSERT INTO telefon_istek (id, cihaz, iz, durum, sonuc, t) VALUES (?, ?, ?, 'bitti', '{}', ?)")
        .run(eskiId, cihazId, 'e'.repeat(64), t - 8 * 86_400_000);
      hamDb.close();

      // Gerçek parmak izi için bir kez calisiyor bırakalım:
      let yarimBirak!: () => void;
      const bagYarim = sahteBag({
        durdur: async () => {
          calismaSayisi++;
          await new Promise<void>((resolve) => {
            yarimBirak = resolve;
          });
        },
      });
      r = telefonPilotKur({ dosya, koken: origin, cihazAdi: 'PC', bag: bagYarim, saat: () => t });
      // 8 günlük kayıt açılışta silindi
      expect(r.depo.istekOku(eskiId)).toBeUndefined();
      // Yarım kalan kaydı oluştur
      const yarimSoz = r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: yarimGovde,
      });
      await vi.waitFor(() => expect(calismaSayisi).toBe(2), { interval: 5 });
      // İkinci bir taze örnek açıp (süreç yeniden başladı varsayımı) aynı dosyada belirsiz gör
      const rYeni = telefonPilotKur({ dosya, koken: origin, cihazAdi: 'PC', bag: bagYarim, saat: () => t });
      try {
        const belirsiz = await rYeni.app.inject({
          method: 'POST',
          url: '/islem',
          headers: headers(token),
          payload: yarimGovde,
        });
        expect(belirsiz.statusCode).toBe(409);
        expect(belirsiz.json().kod).toBe('belirsiz');
        expect(calismaSayisi).toBe(2);
      } finally {
        await rYeni.app.close();
        yarimBirak();
        await yarimSoz;
      }
    } finally {
      await r.app.close();
    }
  });

  it('gerçek JobManager + SDK mock: telefon ve PC aynı onayı yarışarak cevaplar (tam 1 onay, geç kalan 409), 4000+ kr tam metin ve 100.000+ kr pcden', async () => {
    const dataDir = geciciKlasor('nova-tel-jm-');
    const projeKlasor = path.join(dataDir, 'proje');
    mkdirSync(projeKlasor);
    const mock = sahteQueryOlustur();
    const jobs = new JobManager(dataDir, () => {}, () => {});

    const bag: TelefonBag = {
      projeler: () => [{ yol: projeKlasor, ad: 'proje' }],
      isler: () =>
        jobs.list().map((is) => ({
          id: is.id,
          baslik: is.title,
          projeAd: path.basename(is.cwd),
          ajan: is.ajan,
          durum: is.state,
          mod: is.mod,
          guncellendi: is.updatedAt ?? is.createdAt,
        })),
      bekleyenler: (isId) => jobs.telefonBekleyenler(isId),
      akis: (id) => jobs.getAkis(id),
      baslat: ({ id, projeYolu, metin, mod }) =>
        komutYonlendir(jobs, projeYolu, metin, { ajan: 'claude', mod, onayId: 'telefon:' + id, yeniIs: true }),
      mesaj: ({ id, isId, metin }) => jobs.send(isId, metin, undefined, 'telefon:' + id),
      durdur: (id) => jobs.interrupt(id),
      soruCevapla: (isId, soruId, cevaplar) => {
        const is = jobs.get(isId);
        if (!is) throw new TelefonHata(404, 'yok', 'İş bulunamadı.');
        if (is.soru?.id !== soruId) throw new TelefonHata(409, 'cevaplandi', 'Bu soru başka bir yerden zaten cevaplandı.');
        jobs.answer(soruId, cevaplar);
      },
      izinCevapla: (isId, olayId, karar) => jobs.izinKarari(isId, olayId, karar),
      planCevapla: (isId, olayId, onay, not) => jobs.planKarari(isId, onay, not, { olayId }),
    };

    const r = telefonPilotKur({ dosya: ':memory:', koken: origin, cihazAdi: 'PC', bag });
    // PC paneli için gerçek api.ts
    const pcApp = Fastify();
    const guard = createGuard(4547);
    guvenlikKancasiEkle(pcApp, guard);
    apiKaydet(pcApp, {
      durumOku: () => ({
        t: new Date().toISOString(),
        sayac: { claude: 1, gpt: 0, gemini: 0 },
        limitler: {},
        isler: [],
        projeler: [projeKlasor],
        projeKartlari: [{ yol: projeKlasor, ad: 'proje', grup: 'diger' }],
        bekleyenler: [],
        uyarilar: [],
        aliceOnaylari: [],
      }),
      raporOku: () => undefined,
      isVarMi: (id) => Boolean(jobs.get(id)),
      komutBaslat: (p, m, s) => komutYonlendir(jobs, p, m, s ?? {}),
      mesajGonder: (id, m) => jobs.send(id, m),
      durdur: (id) => jobs.interrupt(id),
      kapat: (id) => jobs.close(id),
      cevapla: (id, c) => jobs.answer(id, c),
      planCevapla: (id, o, n, d) => jobs.planKarari(id, o, n, d),
      izinCevapla: (id, oid, k) => jobs.izinKarari(id, oid, k),
    });
    const pcHeaders = {
      host: '127.0.0.1:4547',
      origin: 'http://127.0.0.1:4547',
      'x-orkestra-token': guard.token,
    };

    try {
      await r.pinAyarla(GECERLI_PIN);
      const token = await esle(r);

      // 1. baslat yeniIs:true ile her zaman yeni iş açar, mevcut işe mesaj eklemez
      const baslat1 = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: {
          id: randomUUID(),
          islem: 'baslat',
          proje: projeIdHesapla(projeKlasor),
          metin: 'İlk iş',
          mod: 'acceptEdits',
          pin: GECERLI_PIN,
        },
      });
      expect(baslat1.statusCode).toBe(200);
      const isId = baslat1.json().is as string;
      const canUseTool = mock.canUseTool!;
      expect(canUseTool).toBeDefined();

      // Aynı projede ikinci baslat süren işe mesaj eklemez, yeni Claude işi açar
      const baslat2 = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: {
          id: randomUUID(),
          islem: 'baslat',
          proje: projeIdHesapla(projeKlasor),
          metin: 'İkinci ayrı iş',
          mod: 'plan',
          pin: GECERLI_PIN,
        },
      });
      expect(baslat2.statusCode).toBe(200);
      const isId2 = baslat2.json().is as string;
      expect(isId2).not.toBe(isId);
      expect(jobs.get(isId2)?.ajan).toBe('claude');
      expect(jobs.get(isId2)?.mod).toBe('plan');

      // 2. 4000 karakterden uzun Bash komutu + ekstra alanlar tam görünür, panelin etkinlik sınırı değişmez
      const uzunKomut = 'echo ' + 'kisa '.repeat(900).trim();
      const ac = new AbortController();
      const izinSoz1 = canUseTool(
        'Bash',
        { command: uzunKomut, timeout: 60_000, run_in_background: true, dangerouslyDisableSandbox: true },
        { toolUseID: 'tu-uzun', signal: ac.signal },
      );
      const durum1 = (await r.app.inject({ url: '/durum', headers: headers(token) })).json();
      const is1 = durum1.isler.find((i: { id: string }) => i.id === isId);
      const bekleyenIzin = is1.bekleyen.find((b: { id: string }) => b.id === 'izin:tu-uzun');
      expect(bekleyenIzin.arac).toBe('Bash');
      expect(bekleyenIzin.tam).toContain(uzunKomut);
      expect(bekleyenIzin.tam).toContain('"timeout": 60000');
      expect(bekleyenIzin.tam).toContain('"run_in_background": true');
      expect(bekleyenIzin.tam).toContain('"dangerouslyDisableSandbox": true');
      expect(bekleyenIzin.pcden).toBeUndefined();

      // Paneldeki etkinlik kaydı hâlâ 4000 karakterle sınırlı
      const panelIzinOlay = jobs.getAkis(isId)?.find((e) => e.id === 'izin:tu-uzun');
      expect(panelIzinOlay?.arac?.girdi?.length).toBeLessThanOrEqual(4000);

      // 3. Telefon ve PC aynı izin onayını AYNI ANDA cevaplar: araç tam 1 kez onaylanır, geç kalan 409!
      let onaySayaci = 0;
      const izlenenSoz = izinSoz1.then((res) => {
        onaySayaci++;
        return res;
      });
      // Telefon (async scrypt) ve PC (senkron/HTTP) aynı anda yarışır
      const [telYaris, pcYaris] = await Promise.all([
        r.app.inject({
          method: 'POST',
          url: '/islem',
          headers: headers(token),
          payload: { id: randomUUID(), islem: 'izin', is: isId, onay: 'izin:tu-uzun', karar: 'izin', pin: GECERLI_PIN },
        }),
        pcApp.inject({
          method: 'POST',
          url: `/api/is/${isId}/izin`,
          headers: pcHeaders,
          payload: { olayId: 'izin:tu-uzun', karar: 'izin' },
        }),
      ]);
      const izinSonuc = await izlenenSoz;
      expect(izinSonuc.behavior).toBe('allow');
      expect(onaySayaci).toBe(1);
      // Biri 200, geç kalan reddedilir (telefon geç kaldıysa 409 cevaplandi)
      const durumKodlari = [telYaris.statusCode, pcYaris.statusCode].sort();
      expect(durumKodlari[0]).toBe(200);
      expect(durumKodlari[1]).toBeGreaterThanOrEqual(404);
      if (telYaris.statusCode !== 200) {
        expect(telYaris.statusCode).toBe(409);
        expect(telYaris.json().kod).toBe('cevaplandi');
      }

      // 4. Plan onayında 20.000+ karakterlik plan tamMetin'den kesilmeden gelir; telefon kazanır -> PC 409 alır!
      const uzunPlanMetni = '# Plan\n' + 'adim '.repeat(4200).trim();
      const planSoz = canUseTool('ExitPlanMode', { plan: uzunPlanMetni }, { toolUseID: 'tu-plan', signal: ac.signal });
      const durumPlan = (await r.app.inject({ url: '/durum', headers: headers(token) })).json();
      const planKart = durumPlan.isler
        .find((i: { id: string }) => i.id === isId)
        .bekleyen.find((b: { id: string }) => b.id === 'tu-plan');
      expect(planKart.tam).toBe(uzunPlanMetni);
      expect(planKart.pcden).toBeUndefined();
      const telPlan = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'plan', is: isId, onay: 'tu-plan', karar: 'onay', pin: GECERLI_PIN },
      });
      expect(telPlan.statusCode).toBe(200);
      const pcPlan = await pcApp.inject({
        method: 'POST',
        url: `/api/is/${isId}/plan`,
        headers: pcHeaders,
        payload: { onay: true, olayId: 'tu-plan' },
      });
      expect(pcPlan.statusCode).toBe(409);
      expect((await planSoz).behavior).toBe('allow');

      // 4b. 100.000 karakterden uzun plan: pcden:true, onay 409 pcden, düzelt PIN'siz 200!
      const devPlan = '# Dev Plan\n' + 'adim '.repeat(TELEFON_TAM_SINIR / 5 + 40).trim();
      const devPlanSoz = canUseTool('ExitPlanMode', { plan: devPlan }, { toolUseID: 'tu-dev-plan', signal: ac.signal });
      const durumDevPlan = (await r.app.inject({ url: '/durum', headers: headers(token) })).json();
      const devPlanKart = durumDevPlan.isler
        .find((i: { id: string }) => i.id === isId)
        .bekleyen.find((b: { id: string }) => b.id === 'tu-dev-plan');
      expect(devPlanKart.pcden).toBe(true);
      expect(devPlanKart.tam.length).toBe(TELEFON_TAM_SINIR);
      const devPlanOnay = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'plan', is: isId, onay: 'tu-dev-plan', karar: 'onay', pin: GECERLI_PIN },
      });
      expect(devPlanOnay.statusCode).toBe(409);
      expect(devPlanOnay.json().kod).toBe('pcden');
      const devPlanDuzelt = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'plan', is: isId, onay: 'tu-dev-plan', karar: 'duzelt', not: 'Kısalt' },
      });
      expect(devPlanDuzelt.statusCode).toBe(200);
      expect((await devPlanSoz).behavior).toBe('deny');

      // 5. 100.000 karakterden uzun komut: pcden:true, onay 409 pcden, red PIN'siz 200!
      const devKomut = 'kisa '.repeat(TELEFON_TAM_SINIR / 5 + 100).trim();
      const devSoz = canUseTool('Write', { file_path: 'a.txt', content: devKomut }, { toolUseID: 'tu-dev', signal: ac.signal });
      const durumDev = (await r.app.inject({ url: '/durum', headers: headers(token) })).json();
      const devKart = durumDev.isler
        .find((i: { id: string }) => i.id === isId)
        .bekleyen.find((b: { id: string }) => b.id === 'izin:tu-dev');
      expect(devKart.pcden).toBe(true);
      expect(devKart.tam.length).toBe(TELEFON_TAM_SINIR);

      const devOnay = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'izin', is: isId, onay: 'izin:tu-dev', karar: 'izin', pin: GECERLI_PIN },
      });
      expect(devOnay.statusCode).toBe(409);
      expect(devOnay.json().kod).toBe('pcden');

      const devRed = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'izin', is: isId, onay: 'izin:tu-dev', karar: 'red' },
      });
      expect(devRed.statusCode).toBe(200);
      expect((await devSoz).behavior).toBe('deny');

      // 6. Soru cevabı PIN istemez; başka işin sorusunu cevaplayamaz; ikinci cevap 409 cevaplandi
      const soruSoz = canUseTool(
        'AskUserQuestion',
        { questions: [{ question: 'Renk?', options: [{ label: 'Mavi' }] }] },
        { toolUseID: 'tu-soru', signal: ac.signal },
      );
      const yanlisIsSoru = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'soru', is: isId2, onay: 'tu-soru', cevaplar: { 'Renk?': 'Yeşil' } },
      });
      expect(yanlisIsSoru.statusCode).toBe(409);
      expect(yanlisIsSoru.json().kod).toBe('cevaplandi');

      const ilkCevap = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'soru', is: isId, onay: 'tu-soru', cevaplar: { 'Renk?': 'Mavi' } },
      });
      expect(ilkCevap.statusCode).toBe(200);
      expect((await soruSoz).behavior).toBe('allow');

      const ikinciCevap = await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'soru', is: isId, onay: 'tu-soru', cevaplar: { 'Renk?': 'Kırmızı' } },
      });
      expect(ikinciCevap.statusCode).toBe(409);
      expect(ikinciCevap.json().kod).toBe('cevaplandi');

    } finally {
      mock.kapat();
      await jobs.shutdown();
      await pcApp.close();
      await r.app.close();
    }
  });

  it('günlükte cihaz adı yer alır; PIN, token, kod ve mesaj metni asla yazılmaz; 1 MB sınırında .1 dosyasına döner', async () => {
    const klasor = geciciKlasor();
    const gunlukDosyasi = path.join(klasor, 'telefon-gunluk.jsonl');
    const gizliMesaj = 'GIZLI_MESAJ_ICERIGI_999';
    const r = telefonPilotKur({
      dosya: path.join(klasor, 'telefon-pilot.sqlite'),
      gunlukDosyasi,
      koken: origin,
      cihazAdi: 'PC',
      bag: sahteBag(),
    });
    try {
      await r.pinAyarla(GECERLI_PIN);
      const { kod } = r.kodUret();
      const esleYanit = await r.app.inject({
        method: 'POST',
        url: '/esle',
        headers: headers(),
        payload: { kod, ad: 'Demo iPhone' },
      });
      const token = esleYanit.json().token as string;

      await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'mesaj', is: 'is-1', metin: gizliMesaj },
      });
      await r.app.inject({
        method: 'POST',
        url: '/islem',
        headers: headers(token),
        payload: { id: randomUUID(), islem: 'mesaj', is: 'is-1', metin: 'Siteyi deploy et', pin: '888222' },
      });

      const hamGunluk = readFileSync(gunlukDosyasi, 'utf8');
      expect(hamGunluk).toContain('Demo iPhone');
      expect(hamGunluk).not.toContain(GECERLI_PIN);
      expect(hamGunluk).not.toContain('888222');
      expect(hamGunluk).not.toContain(token);
      expect(hamGunluk).not.toContain(kod);
      expect(hamGunluk).not.toContain(gizliMesaj);

      // 1 MB döndürme testi (küçük eşikle)
      const donmeDosya = path.join(klasor, 'donme.jsonl');
      const g = new TelefonGunluk(donmeDosya, Date.now, 200);
      for (let i = 0; i < 6; i++) {
        g.yaz({ cihaz: 'Tel', cihazId: 'c1', islem: 'mesaj', is: 'is-1', sonuc: 'tamam' });
      }
      expect(existsSync(donmeDosya + '.1')).toBe(true);
      expect(TELEFON_GUNLUK_AZAMI_BAYT).toBe(1024 * 1024);
    } finally {
      await r.app.close();
    }
  });

  it('telefonServisiKur: varsayılan kapalı, ayar/QR/iptal, veri dataDir altında, eski pilot_* tabloları korunur, port doluyken ana süreç ayakta kalır', async () => {
    const dataDir = geciciKlasor('nova-tel-servis-');
    // Eski pilot_* tablosunun silinmediğini doğrula
    const eskiDb = new DatabaseSync(path.join(dataDir, 'telefon-pilot.sqlite'));
    eskiDb.exec("CREATE TABLE pilot_bag(id INTEGER PRIMARY KEY, iz TEXT NOT NULL, bitis INTEGER NOT NULL); INSERT INTO pilot_bag VALUES(1, 'eski', 9999999999999);");
    eskiDb.close();

    // Boşta bir portu kasten meşgul tut
    const mesgulSunucu = net.createServer();
    await new Promise<void>((resolve) => mesgulSunucu.listen(0, '127.0.0.1', () => resolve()));
    const mesgulPort = (mesgulSunucu.address() as net.AddressInfo).port;

    const anaApp = Fastify();
    const guard = createGuard(4548);
    guvenlikKancasiEkle(anaApp, guard);
    const panelHeaders = {
      host: '127.0.0.1:4548',
      origin: 'http://127.0.0.1:4548',
      'x-orkestra-token': guard.token,
    };
    const servis = telefonServisiKur({
      dataDir,
      port: mesgulPort,
      bag: sahteBag(),
      tailscaleAlgila: async () => ({ kurulu: true, adres: 'https://pc-ornek.tailnet.ts.net' }),
    });
    servis.api(anaApp);

    try {
      // Ana panel koruması olmadan erişim 403
      expect((await anaApp.inject({ url: '/api/telefon', headers: { host: '127.0.0.1:4548' } })).statusCode).toBe(403);

      // Varsayılan kapalı
      await servis.baslat();
      const ilkDurum = (await anaApp.inject({ url: '/api/telefon', headers: panelHeaders })).json();
      expect(ilkDurum.acik).toBe(false);
      expect(ilkDurum.calisiyor).toBe(false);
      expect(ilkDurum.pinVar).toBe(false);
      expect(ilkDurum.tailscale).toEqual({ kurulu: true, adres: 'https://pc-ornek.tailnet.ts.net' });
      expect(ilkDurum.komut).toBe(`tailscale serve --bg ${mesgulPort}`);

      // Koken ve PIN olmadan açılamaz
      const acilamadi = await anaApp.inject({
        method: 'POST',
        url: '/api/telefon/ayar',
        headers: panelHeaders,
        payload: { acik: true },
      });
      expect(acilamadi.statusCode).toBe(400);
      expect(acilamadi.json().hata).toBeTruthy();

      // Port doluyken açma: ana süreç DÜŞMEZ, hata GET /api/telefon'da görünür
      const portDolu = await anaApp.inject({
        method: 'POST',
        url: '/api/telefon/ayar',
        headers: panelHeaders,
        payload: { acik: true, koken: 'https://pc-ornek.tailnet.ts.net', pin: GECERLI_PIN },
      });
      expect(portDolu.statusCode).toBe(200);
      expect(portDolu.json().acik).toBe(true);
      expect(portDolu.json().calisiyor).toBe(false);
      expect(portDolu.json().hata).toContain(String(mesgulPort));

      // Portu serbest bırak ve tekrar başlat -> artık çalışır, kod ve QR üretilir
      await new Promise<void>((resolve) => mesgulSunucu.close(() => resolve()));
      await servis.baslat();
      const calisan = (await anaApp.inject({ url: '/api/telefon', headers: panelHeaders })).json();
      expect(calisan.calisiyor).toBe(true);
      expect(calisan.hata).toBeUndefined();
      expect(calisan.pinVar).toBe(true);

      const kodYanit = await anaApp.inject({ method: 'POST', url: '/api/telefon/kod', headers: panelHeaders });
      expect(kodYanit.statusCode).toBe(200);
      const kodVeri = kodYanit.json() as { url: string; qr: { boyut: number; yol: string }; bitis: number };
      expect(kodVeri.url).toMatch(/^https:\/\/pc-ornek\.tailnet\.ts\.net\/#k=[a-f0-9]{24}$/);
      expect(kodVeri.qr.boyut).toBeGreaterThan(29);
      expect(kodVeri.qr.yol).toMatch(/^M\d+,\d+h\d+v1h-\d+z/);
      expect(qrYolUret('https://pc-ornek.tailnet.ts.net/#k=0123456789abcdef01234567').boyut).toBeGreaterThan(29);

      // hepsi:true iptali bekleyen kodu da kapatır ve GET gövdesini döner
      const iptalYanit = await anaApp.inject({
        method: 'POST',
        url: '/api/telefon/iptal',
        headers: panelHeaders,
        payload: { hepsi: true },
      });
      expect(iptalYanit.statusCode).toBe(200);
      expect(iptalYanit.json().cihazlar).toEqual([]);
      expect(iptalYanit.json().gunluk[0].islem).toBe('iptal');

      // G2 · PIN özeti hazırlanırken başka sekme erişimi kapatır.
      const pinKaydi = anaApp.inject({
        method: 'POST', url: '/api/telefon/ayar', headers: panelHeaders, payload: { pin: '829541' },
      }).then(yanit => yanit);
      await new Promise<void>(resolve => setImmediate(resolve));
      // Kapatma sunucuyu durdurur
      const kapali = await anaApp.inject({
        method: 'POST',
        url: '/api/telefon/ayar',
        headers: panelHeaders,
        payload: { acik: false },
      });
      expect(kapali.statusCode).toBe(200);
      expect(kapali.json().acik).toBe(false);
      expect(kapali.json().calisiyor).toBe(false);
      expect((await pinKaydi).statusCode).toBe(200);
      expect((await anaApp.inject({ url: '/api/telefon', headers: panelHeaders })).json())
        .toMatchObject({ acik: false, calisiyor: false, pinVar: true });

      // Tüm veri dataDir altında
      expect(existsSync(path.join(dataDir, 'telefon-pilot.sqlite'))).toBe(true);
      expect(existsSync(path.join(dataDir, 'telefon-gunluk.jsonl'))).toBe(true);
    } finally {
      if (mesgulSunucu.listening) {
        await new Promise<void>((resolve) => mesgulSunucu.close(() => resolve()));
      }
      await servis.kapat();
      await anaApp.close();
    }

    // Eski pilot_bag tablosu silinmedi, aynen duruyor
    const kontrolDb = new DatabaseSync(path.join(dataDir, 'telefon-pilot.sqlite'));
    const eskiKayit = kontrolDb.prepare('SELECT iz FROM pilot_bag WHERE id = 1').get() as { iz: string } | undefined;
    kontrolDb.close();
    expect(eskiKayit?.iz).toBe('eski');
  });
});
