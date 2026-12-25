import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { configGuncelle, VERI_KOKU, yolAc } from './config.ts';
import { yolAnahtari } from './proje.ts';
import { asistanAyarOku, asistanAyarYaz, AsistanAyarSema, LIVE_SESLERI } from './asistan-ayar.ts';
import { claudeProgramMetni, type ClaudeProgrami } from './claude-model-katalog.ts';
import { sistemIstemiKur, sonIstemOku } from './alice.ts';
import {
  ANAHTAR_ADI, anahtarBicimiGecerli, anahtarDogrula, BaglamPaketleri, ekipDurumuOku, envAnahtarYaz, klasorMu, type Saglayici,
} from './ekip.ts';

export interface KurulumSecenek {
  kok?: string;
  dataDir?: string;
  /** Test için: anahtar doğrulama isteği. */
  getir?: typeof fetch;
  durumOku?: typeof ekipDurumuOku;
  claudeProgrami?: (tazele?: boolean) => ClaudeProgrami;
  /** Çalışan sunucunun ayarı: yeni proje kökü yeniden başlatmadan listeye girer. */
  config?: { projeKokleri: string[] };
}

const AnahtarGovde = z.object({
  saglayici: z.enum(['claude', 'gpt', 'gemini']),
  anahtar: z.string().trim().min(20).max(300),
});
const PaketGovde = z.object({ ad: z.string().trim().min(1).max(40), girdiler: z.array(z.string()).min(1).max(20) });

const yerelMi = (ip: string) => ip === '127.0.0.1' || ip === '::ffff:127.0.0.1';

/** Kurulum sihirbazı, Ayarlar → Asistan ve bağlam paketleri. */
export async function kurulumApi(app: FastifyInstance, secenek: KurulumSecenek = {}): Promise<void> {
  const kok = secenek.kok ?? VERI_KOKU;
  const durumOku = secenek.durumOku ?? ekipDurumuOku;
  const paketler = new BaglamPaketleri(path.join(secenek.dataDir ?? path.join(kok, 'data'), 'baglam-paketleri.json'));

  app.get('/api/kurulum/durum', async (req) => {
    const tazele = (req.query as { tazele?: string } | undefined)?.tazele === '1';
    const temel = { ...(await durumOku(tazele)), platform: process.platform };
    if (!secenek.claudeProgrami) return temel;
    const p = secenek.claudeProgrami(tazele);
    return {
      ...temel,
      claudeProgrami: {
        kaynak: p.kaynak,
        surum: p.surum,
        ...(p.neden ? { neden: p.neden } : {}),
        ...(p.kuruluSurum ? { kuruluSurum: p.kuruluSurum } : {}),
        metin: claudeProgramMetni(p),
      },
    };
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

  app.post('/api/kurulum/proje-koku', async (req, reply) => {
    if (!yerelMi(req.ip)) return reply.code(403).send({ hata: 'Yalnız bu bilgisayardan.' });
    const yol = String((req.body as { yol?: unknown } | undefined)?.yol ?? '').trim();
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
