import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { EkranGoreviServisi } from './ekran-gorevi.ts';
import { skydiveAcikMi, skydiveAcikYaz, type SkydiveMotoru } from './skydive.ts';

export interface SkydiveApiSecenek {
  skydive: Pick<SkydiveMotoru, 'onayla'>;
  ekranGorevi: Pick<EkranGoreviServisi, 'dur'>;
  /** Test için. */
  configDosyasi?: string;
  platform?: NodeJS.Platform;
}

const yerelMi = (ip: string) => ip === '127.0.0.1' || ip === '::ffff:127.0.0.1';

/** Ayarlar → Ekran kontrolü ve onay kartının düğmeleri. Onay sesli asistanın araçlarında yoktur. */
export async function skydiveApi(app: FastifyInstance, s: SkydiveApiSecenek): Promise<void> {
  const platform = s.platform ?? process.platform;
  app.addHook('preHandler', async (req, reply) => {
    if (!yerelMi(req.ip)) return reply.code(403).send({ hata: 'Yalnız bu bilgisayardan.' });
  });
  app.get('/api/skydive/durum', async () => ({
    acik: skydiveAcikMi(s.configDosyasi), destekleniyor: platform === 'win32',
    geminiVar: Boolean(process.env.GEMINI_API_KEY?.trim()),
  }));
  app.post('/api/skydive/ayar', async (req, reply) => {
    const ayr = z.object({ acik: z.boolean() }).strict().safeParse(req.body);
    if (!ayr.success) return reply.code(400).send({ hata: 'geçersiz istek' });
    try {
      skydiveAcikYaz(ayr.data.acik, s.configDosyasi);
    } catch {
      return reply.code(500).send({ hata: 'Ayar config.json dosyasına kaydedilemedi.' });
    }
    if (!ayr.data.acik) await s.ekranGorevi.dur();
    return { acik: ayr.data.acik };
  });
  app.post('/api/skydive/onay', async (req, reply) => {
    const ayr = z.object({ no: z.number().int().positive(), kabul: z.boolean() }).strict().safeParse(req.body);
    if (!ayr.success) return reply.code(400).send({ hata: 'geçersiz istek' });
    if (!s.skydive.onayla(ayr.data.no, ayr.data.kabul)) return reply.code(409).send({ hata: 'Bu adım artık onay beklemiyor.' });
    return { ok: true };
  });
}
