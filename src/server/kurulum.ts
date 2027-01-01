import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { configGuncelle, VERI_KOKU, yolAc } from './config.ts';
import { yolAnahtari } from './proje.ts';
import { asistanAyarOku, asistanAyarYaz, AsistanAyarSema, LIVE_SESLERI } from './asistan-ayar.ts';
import { sistemIstemiKur, sonIstemOku } from './alice.ts';
import { agYoluMu } from './klasor.ts';
import { adresDuzelt, BulutModelHatasi, SES_SIRKETLERI, sesAnahtariniDene, sesBilgisi, sirketTani } from './bulut-model.ts';
import {
  ANAHTAR_ADI, anahtarBicimiGecerli, anahtarDogrula, BaglamPaketleri, ekipDurumuOku, envAnahtarYaz, klasorMu, type Saglayici,
} from './ekip.ts';

export interface KurulumSecenek {
  kok?: string;
  dataDir?: string;
  /** Test için: anahtar doğrulama isteği. */
  getir?: typeof fetch;
  durumOku?: typeof ekipDurumuOku;
  /** Çalışan sunucunun ayarı: yeni proje kökü yeniden başlatmadan listeye girer. */
  config?: { projeKokleri: string[] };
}

const AnahtarGovde = z.object({
  saglayici: z.enum(['claude', 'gpt', 'gemini']),
  anahtar: z.string().trim().min(20).max(300),
});
const SesAnahtarGovde = z.object({
  sirket: z.string().max(20).optional(),
  anahtar: z.string().trim().min(8).max(500).regex(/^[\x21-\x7e]+$/),
  adres: z.string().trim().max(300).optional(),
  model: z.string().trim().max(120).regex(/^[\w./:@-]*$/).optional(),
}).strict();
const PaketGovde = z.object({ ad: z.string().trim().min(1).max(40), girdiler: z.array(z.string()).min(1).max(20) });

const yerelMi = (ip: string) => ip === '127.0.0.1' || ip === '::ffff:127.0.0.1';

/** Kurulum sihirbazı, Ayarlar → Asistan ve bağlam paketleri. */
export async function kurulumApi(app: FastifyInstance, secenek: KurulumSecenek = {}): Promise<void> {
  const kok = secenek.kok ?? VERI_KOKU;
  const durumOku = secenek.durumOku ?? ekipDurumuOku;
  const paketler = new BaglamPaketleri(path.join(secenek.dataDir ?? path.join(kok, 'data'), 'baglam-paketleri.json'));

  app.get('/api/kurulum/durum', async (req) => {
    const tazele = (req.query as { tazele?: string } | undefined)?.tazele === '1';
    return { ...(await durumOku(tazele)), sesBilgi: sesBilgisi() ?? null, platform: process.platform };
  });

  app.post('/api/kurulum/anahtar', async (req, reply) => {
    reply.header('cache-control', 'no-store');
    // Anahtar yalnız bu bilgisayardan yazılır; yanıt ve günlükte değeri asla yer almaz.
    if (!yerelMi(req.ip)) return reply.code(403).send({ hata: 'Anahtar yalnız bu bilgisayardan kaydedilir.' });
    const ayr = AnahtarGovde.safeParse(req.body);
    if (!ayr.success) return reply.code(400).send({ hata: 'Sağlayıcı ve anahtar gerekli.' });
    const { saglayici, anahtar } = ayr.data;
    if (!anahtarBicimiGecerli(saglayici as Saglayici, anahtar)) return reply.code(400).send({ hata: 'Anahtar biçimi tanınmadı.' });
    const gecerli = await anahtarDogrula(saglayici as Saglayici, anahtar, secenek.getir);
    if (!gecerli) return { kaydedildi: false, gecerli: false };
    const ad = ANAHTAR_ADI[saglayici as Saglayici];
    try {
      await envAnahtarYaz(path.join(kok, '.env'), ad, anahtar);
    } catch {
      return reply.code(500).send({ hata: '.env yazılamadı.' });
    }
    process.env[ad] = anahtar;
    await durumOku(true);
    return { kaydedildi: true, gecerli: true };
  });

  app.post('/api/kurulum/ses-anahtari', async (req, reply) => {
    reply.header('cache-control', 'no-store');
    if (!yerelMi(req.ip)) return reply.code(403).send({ hata: 'Anahtar yalnız bu bilgisayardan kaydedilir.' });
    const ayr = SesAnahtarGovde.safeParse(req.body);
    if (!ayr.success) return reply.code(400).send({ hata: 'Anahtarı boşluksuz ve eksiksiz yapıştır.' });
    const { anahtar, model } = ayr.data;
    const sirket = ayr.data.sirket || sirketTani(anahtar);
    if (!sirket || !Object.hasOwn(SES_SIRKETLERI, sirket)) {
      return reply.code(400).send({ hata: 'Bu anahtarın şirketi anlaşılamadı. Listeden şirketi seç.', sirketSec: true });
    }
    const yaz: Record<string, string> = { SES_SAGLAYICI: sirket };
    if (sirket === 'gemini') {
      if (!await anahtarDogrula('gemini', anahtar, secenek.getir)) return reply.code(400).send({ hata: 'Şirket bu anahtarı kabul etmedi.' });
      yaz.GEMINI_API_KEY = anahtar;
    } else {
      const adres = sirket === 'diger' ? adresDuzelt(ayr.data.adres ?? '') : SES_SIRKETLERI[sirket]!.adres;
      if (!adres) return reply.code(400).send({ hata: 'Şirketin API adresini https:// ile yaz.' });
      try {
        const ayar = await sesAnahtariniDene({ sirket, anahtar, adres, ...(model ? { model } : {}) }, secenek.getir);
        Object.assign(yaz, { SES_API_KEY: anahtar, SES_API_ADRES: adres, SES_MODEL: ayar.model });
      } catch (hata) {
        return reply.code(400).send({ hata: hata instanceof BulutModelHatasi ? hata.message : 'Anahtar denenemedi.' });
      }
    }
    try {
      for (const [ad, deger] of Object.entries(yaz)) await envAnahtarYaz(path.join(kok, '.env'), ad, deger);
    } catch {
      return reply.code(500).send({ hata: '.env yazılamadı.' });
    }
    Object.assign(process.env, yaz);
    await durumOku(true);
    return { kaydedildi: true, ses: sesBilgisi() };
  });

  app.post('/api/kurulum/proje-koku', async (req, reply) => {
    if (!yerelMi(req.ip)) return reply.code(403).send({ hata: 'Yalnız bu bilgisayardan.' });
    const yol = String((req.body as { yol?: unknown } | undefined)?.yol ?? '').trim();
    if (agYoluMu(yol)) return reply.code(400).send({ hata: 'Ağ klasörü eklenemez; bu bilgisayardaki bir klasörü seç.' });
    if (!path.isAbsolute(yol) || !klasorMu(yol)) return reply.code(400).send({ hata: 'Var olan bir klasörün tam yolunu yaz.' });
    const dosya = path.join(kok, 'config.json');
    const ayni = (a: string) => yolAnahtari(yolAc(a)) === yolAnahtari(yol);
    try {
      const projeKokleri = configGuncelle(dosya, (ayar) => {
        const kokler = z.array(z.string()).parse(ayar.projeKokleri ?? []);
        if (!kokler.some(ayni)) kokler.push(yol);
        ayar.projeKokleri = kokler;
        return kokler;
      });
      if (secenek.config && !secenek.config.projeKokleri.some(ayni)) secenek.config.projeKokleri.push(yol);
      return { projeKokleri };
    } catch {
      return reply.code(500).send({ hata: 'Proje kökü config.json dosyasına kaydedilemedi.' });
    }
  });

  app.get('/api/asistan', async () => ({ ayar: asistanAyarOku(path.join(kok, 'config.json')), sesler: LIVE_SESLERI }));
  app.post('/api/asistan', async (req, reply) => {
    const ayr = AsistanAyarSema.safeParse(req.body);
    if (!ayr.success) return reply.code(400).send({ hata: 'Alanları kontrol et (ek kurallar en çok 2000 karakter).' });
    return { ayar: await asistanAyarYaz(ayr.data, path.join(kok, 'config.json')) };
  });
  app.get('/api/asistan/son-istem', async (_req, reply) => {
    reply.header('cache-control', 'no-store');
    const istem = sonIstemOku();
    // Henüz konuşma yoksa güncel ayarla kurulmuş istemin önizlemesi (hafıza notları konuşmada eklenir).
    if (istem) return { istem };
    return { istem: sistemIstemiKur('Nova', asistanAyarOku(path.join(kok, 'config.json'))), onizleme: true };
  });

  app.get('/api/baglam-paketleri', async () => ({ paketler: await paketler.oku() }));
  app.post('/api/baglam-paketleri', async (req, reply) => {
    const ayr = PaketGovde.safeParse(req.body);
    if (!ayr.success) return reply.code(400).send({ hata: 'Ad ve en az bir girdi gerekli.' });
    try {
      const sonuc = await paketler.kaydet(ayr.data.ad, ayr.data.girdiler);
      if (sonuc.reddedilen.length) return reply.code(400).send({ hata: 'Bazı girdiler reddedildi.', reddedilen: sonuc.reddedilen });
      return { ad: ayr.data.ad, girdiler: sonuc.gecerli };
    } catch (err) {
      return reply.code(400).send({ hata: (err as Error).message });
    }
  });
  app.delete<{ Params: { ad: string } }>('/api/baglam-paketleri/:ad', async (req, reply) => {
    return (await paketler.sil(req.params.ad)) ? { ok: true } : reply.code(404).send({ hata: 'Paket yok.' });
  });
}

export function baglamPaketiOkuyucu(dataDir: string): (ad: string) => Promise<string[] | undefined> {
  const paketler = new BaglamPaketleri(path.join(dataDir, 'baglam-paketleri.json'));
  return async (ad) => {
    const tum = await paketler.oku();
    return Object.hasOwn(tum, ad) ? tum[ad] : undefined;
  };
}
