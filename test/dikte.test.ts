import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import type { Durum } from '../src/shared/model.ts';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import { DikteServisi, yetimWavTemizle } from '../src/server/dikte.ts';
import { createGuard } from '../src/server/security.ts';

const SAHTE_ISCI_KODU = `
const readline = require('node:readline');

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (satir) => {
  const temiz = satir.trim();
  if (!temiz) return;
  const req = JSON.parse(temiz);
  if ('yol' in req) throw new Error('işçiye dosya yolu gönderildi');
  const icerik = Buffer.from(req.sesB64, 'base64').toString('utf8');
  if (icerik === 'PATLA') {
    process.exit(1);
  }
  if (icerik === 'HATA') {
    process.stdout.write(JSON.stringify({ id: req.id, hata: 'sahte çeviri hatası' }) + '\\n');
    return;
  }
  if (icerik === 'BEKLE') {
    // Takılan işçi: hiç yanıt vermez, servis onu kapatmalı.
    return;
  }
  setTimeout(() => {
    process.stdout.write(
      JSON.stringify({ id: req.id, metin: icerik + (req.komut ? ':' + req.komut : ''), sure: 0.12 }) + '\\n',
    );
  }, 25);
});
`;

const geciciKlasorler: string[] = [];
const acikServisler: DikteServisi[] = [];

function geciciKlasorAc(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'orkestra-dikte-'));
  geciciKlasorler.push(dir);
  return dir;
}

function sahteServisKur(
  dataDir: string,
  ek?: { zamanAsimiMs?: number; bostaKapatMs?: number },
): DikteServisi {
  const servis = new DikteServisi({
    dataDir,
    komut: process.execPath,
    argumanlar: ['-e', SAHTE_ISCI_KODU],
    zamanAsimiMs: ek?.zamanAsimiMs ?? 5_000,
    bostaKapatMs: ek?.bostaKapatMs ?? 60_000,
    log: () => {},
  });
  acikServisler.push(servis);
  return servis;
}

function geciciDosyaSayisi(dataDir: string): number {
  const dikteDir = path.join(dataDir, 'dikte');
  if (!existsSync(dikteDir)) return 0;
  return readdirSync(dikteDir).length;
}

afterEach(async () => {
  while (acikServisler.length > 0) {
    await acikServisler.pop()!.kapat();
  }
  while (geciciKlasorler.length > 0) {
    rmSync(geciciKlasorler.pop()!, { recursive: true, force: true });
  }
});

describe('DikteServisi', () => {
  it('işçiyi tembel başlatır, istekleri kuyrukta id ile eşleştirir ve diske ses yazmaz', async () => {
    const dataDir = geciciKlasorAc();
    const servis = sahteServisKur(dataDir);

    expect(servis.isciCalisiyorMu()).toBe(false);

    const bekleyenler = [
      servis.cevir(Buffer.from('birinci-ses', 'utf8'), 'audio/webm;codecs=opus'),
      servis.cevir(Buffer.from('ikinci-ses', 'utf8'), 'audio/ogg; codecs=opus'),
      servis.cevir(Buffer.from('üçüncü-ses', 'utf8'), 'audio/wav'),
    ];
    const beklerkenDosyalar = geciciDosyaSayisi(dataDir);
    const [s1, s2, s3] = await Promise.all(bekleyenler);
    expect(beklerkenDosyalar).toBe(0);

    expect(servis.isciCalisiyorMu()).toBe(true);
    expect(s1).toEqual({ metin: 'birinci-ses', sure: 0.12 });
    expect(s2).toEqual({ metin: 'ikinci-ses', sure: 0.12 });
    expect(s3).toEqual({ metin: 'üçüncü-ses', sure: 0.12 });
    expect(geciciDosyaSayisi(dataDir)).toBe(0);
  });

  it('işçi ölürse aktif ve kuyruktaki bekleyenlere hata döner, sonraki istekte yeniden başlar', async () => {
    const dataDir = geciciKlasorAc();
    const servis = sahteServisKur(dataDir);

    const p1 = servis.cevir(Buffer.from('PATLA', 'utf8'), 'audio/webm');
    const p2 = servis.cevir(Buffer.from('kuyrukta', 'utf8'), 'audio/ogg');

    await expect(p1).rejects.toThrow(/kapandı/i);
    await expect(p2).rejects.toThrow(/kapandı/i);
    expect(servis.isciCalisiyorMu()).toBe(false);
    expect(geciciDosyaSayisi(dataDir)).toBe(0);

    const sonraki = await servis.cevir(Buffer.from('yeniden', 'utf8'), 'audio/wav');
    expect(sonraki).toEqual({ metin: 'yeniden', sure: 0.12 });
    expect(servis.isciCalisiyorMu()).toBe(true);
    expect(geciciDosyaSayisi(dataDir)).toBe(0);
  });

  it('zaman aşımında hata döner, takılan işçiyi kapatır ve sonraki istekte çalışmaya devam eder', async () => {
    const dataDir = geciciKlasorAc();
    // BEKLE hiç yanıt vermez; süre, yükte ikinci istekte yeni Node sürecinin açılmasına yetecek kadar geniş.
    const servis = sahteServisKur(dataDir, { zamanAsimiMs: 1_500 });

    await expect(servis.cevir(Buffer.from('BEKLE', 'utf8'), 'audio/webm')).rejects.toThrow(
      'dikte zaman aşımına uğradı',
    );
    expect(geciciDosyaSayisi(dataDir)).toBe(0);

    const devam = await servis.cevir(Buffer.from('tamam', 'utf8'), 'audio/ogg');
    expect(devam).toEqual({ metin: 'tamam', sure: 0.12 });
  });

  it('boşta kalınca işçiyi kapatır ve yeni istekte tekrar başlatır', async () => {
    const dataDir = geciciKlasorAc();
    const servis = sahteServisKur(dataDir, { bostaKapatMs: 100 });

    const ilk = await servis.cevir(Buffer.from('merhaba', 'utf8'), 'audio/webm');
    expect(ilk.metin).toBe('merhaba');
    expect(servis.isciCalisiyorMu()).toBe(true);

    await new Promise((r) => setTimeout(r, 220));
    expect(servis.isciCalisiyorMu()).toBe(false);

    const ikinci = await servis.cevir(Buffer.from('tekrar', 'utf8'), 'audio/wav');
    expect(ikinci.metin).toBe('tekrar');
    expect(servis.isciCalisiyorMu()).toBe(true);
  });

  it('açılışta ve kapanışta yalnız 10 dk\'dan eski data/dikte/<uuid>.wav yetimlerini temizler', async () => {
    const dataDir = geciciKlasorAc();
    const dikteDir = path.join(dataDir, 'dikte');
    mkdirSync(dikteDir, { recursive: true });
    const eskiUuid = 'fb0b8df4-fa82-4d58-9aaf-9d83caab180f.wav';
    const yeniUuid = '11111111-2222-4333-8444-555555555555.wav';
    const kapanisUuid = '22222222-3333-4444-8555-666666666666.wav';
    const baskaAd = 'kayit.wav';
    const baskaUzanti = '33333333-4444-5555-6666-777777777777.webm';
    const eskiZaman = new Date(Date.now() - 15 * 60_000);
    for (const ad of [eskiUuid, yeniUuid, baskaAd, baskaUzanti]) {
      writeFileSync(path.join(dikteDir, ad), 'RIFF....');
    }
    utimesSync(path.join(dikteDir, eskiUuid), eskiZaman, eskiZaman);
    utimesSync(path.join(dikteDir, baskaAd), eskiZaman, eskiZaman);
    utimesSync(path.join(dikteDir, baskaUzanti), eskiZaman, eskiZaman);

    const servis = sahteServisKur(dataDir);
    expect(readdirSync(dikteDir).sort()).toEqual([baskaUzanti, baskaAd, yeniUuid].sort());

    writeFileSync(path.join(dikteDir, kapanisUuid), 'RIFF....');
    utimesSync(path.join(dikteDir, kapanisUuid), eskiZaman, eskiZaman);
    await servis.kapat();
    expect(readdirSync(dikteDir).sort()).toEqual([baskaUzanti, baskaAd, yeniUuid].sort());
    expect(yetimWavTemizle(path.join(dataDir, 'olmayan'))).toBe(0);
  });

  it('yetim temizliği dikte klasörünün junction hedefindeki WAV dosyasına dokunmaz', () => {
    const dataDir = geciciKlasorAc();
    const hedef = geciciKlasorAc();
    const dikteDir = path.join(dataDir, 'dikte');
    symlinkSync(hedef, dikteDir, 'junction');
    const wav = path.join(hedef, 'fb0b8df4-fa82-4d58-9aaf-9d83caab180f.wav');
    writeFileSync(wav, 'RIFF....');
    const eski = new Date(Date.now() - 15 * 60_000);
    utimesSync(wav, eski, eski);

    expect(yetimWavTemizle(dikteDir)).toBe(0);
    expect(existsSync(wav)).toBe(true);
  });
});

describe('POST /api/dikte', () => {
  const host = '127.0.0.1:4545';

  function uygulamaKur(dikteEt: DikteServisi['cevir']) {
    const guard = createGuard(4545);
    const app = Fastify({ logger: false });
    const ornekDurum: Durum = {
      t: '2026-12-09T19:00:00.000Z',
      sayac: { claude: 0, gpt: 0, gemini: 0 },
      limitler: {},
      isler: [],
      projeler: [],
      projeKartlari: [],
      bekleyenler: [],
      uyarilar: [],
      aliceOnaylari: [],
    };
    guvenlikKancasiEkle(app, guard);
    apiKaydet(app, {
      envanterOku: async () => [],
      durumOku: () => ornekDurum,
      raporOku: () => undefined,
      isVarMi: () => false,
      komutBaslat: () => ({ id: 'x' }),
      mesajGonder: () => {},
      durdur: async () => {},
      kapat: () => {},
      cevapla: () => {},
      dikteEt,
    });
    return { app, guard };
  }

  it('boş gövdeyi 400, tokensız isteği 403 döndürür', async () => {
    const { app, guard } = uygulamaKur(async () => ({ metin: 'test', sure: 0.1 }));
    try {
      const tokensiz = await app.inject({
        method: 'POST',
        url: '/api/dikte',
        headers: { host, 'content-type': 'audio/webm' },
        payload: Buffer.from('veri'),
      });
      expect(tokensiz.statusCode).toBe(403);

      const bosAudio = await app.inject({
        method: 'POST',
        url: '/api/dikte',
        headers: { host, 'x-orkestra-token': guard.token, 'content-type': 'audio/webm;codecs=opus' },
        payload: Buffer.alloc(0),
      });
      expect(bosAudio.statusCode).toBe(400);
      expect(bosAudio.json()).toEqual({ hata: 'ses boş' });

      const bosBasliksiz = await app.inject({
        method: 'POST',
        url: '/api/dikte',
        headers: { host, 'x-orkestra-token': guard.token },
      });
      expect(bosBasliksiz.statusCode).toBe(400);
      expect(bosBasliksiz.json()).toEqual({ hata: 'ses boş' });
    } finally {
      await app.close();
    }
  });

  it('Nova komutuna da yetki uygular ve yalnız seçilen istekte Nova bağlamını işçiye iletir', async () => {
    const servis = sahteServisKur(geciciKlasorAc());
    const { app, guard } = uygulamaKur(servis.cevir.bind(servis));
    const gonder = (ek: string, token = guard.token, origin = 'http://' + host) => app.inject({
      method: 'POST',
      url: '/api/dikte' + ek,
      headers: { host, origin, 'content-type': 'audio/wav', 'x-orkestra-token': token },
      payload: Buffer.from('ses'),
    });
    try {
      expect((await gonder('?komut=alice', 'yanlis')).statusCode).toBe(403);
      expect((await gonder('?komut=alice', guard.token, 'https://example.org')).statusCode).toBe(403);
      const yanitlar = await Promise.all(['', '?komut=alice', '?komut=nova', '?komut=serbest', ''].map(ek => gonder(ek)));
      expect(yanitlar.map(r => r.json().metin)).toEqual(['ses', 'ses:alice', 'ses:nova', 'ses', 'ses']);
    } finally {
      await app.close();
    }
  });

  it('audio/webm;codecs=opus, audio/ogg ve audio/wav gövdesini çevirir ve işçi hatasında 500 döner', async () => {
    const dataDir = geciciKlasorAc();
    const servis = sahteServisKur(dataDir);
    const { app, guard } = uygulamaKur((ses, ct) => servis.cevir(ses, ct));
    const tabanBaslik = { host, 'x-orkestra-token': guard.token };

    try {
      const ok = await app.inject({
        method: 'POST',
        url: '/api/dikte',
        headers: { ...tabanBaslik, 'content-type': 'audio/webm;codecs=opus' },
        payload: Buffer.from('orkestra-panel', 'utf8'),
      });
      expect(ok.statusCode).toBe(200);
      expect(ok.json()).toEqual({ metin: 'orkestra-panel', sure: 0.12 });

      const hata = await app.inject({
        method: 'POST',
        url: '/api/dikte',
        headers: { ...tabanBaslik, 'content-type': 'audio/wav' },
        payload: Buffer.from('HATA', 'utf8'),
      });
      expect(hata.statusCode).toBe(500);
      expect(hata.json()).toEqual({ hata: 'sahte çeviri hatası' });
    } finally {
      await app.close();
    }
  });

  it('15 MiB üstündeki sesi işçiye göndermeden 413 döndürür', async () => {
    const { app, guard } = uygulamaKur(async () => { throw new Error('işçiye ulaşmamalı'); });
    try {
      const yanit = await app.inject({
        method: 'POST', url: '/api/dikte?komut=nova',
        headers: { host, 'x-orkestra-token': guard.token, 'content-type': 'audio/wav' },
        payload: Buffer.alloc(15 * 1024 * 1024 + 1),
      });
      expect(yanit.statusCode).toBe(413);
    } finally {
      await app.close();
    }
  });
});
