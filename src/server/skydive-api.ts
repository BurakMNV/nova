import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { EkranGoreviServisi } from './ekran-gorevi.ts';
import { SKYDIVE_MESAJ, skydiveAcikMi, skydiveAcikYaz, type SkydiveKoprusu } from './skydive.ts';

export interface SkydiveApiSecenek {
  skydive: SkydiveKoprusu;
  ekranGorevi: Pick<EkranGoreviServisi, 'dur'>;
  /** Test için. */
  configDosyasi?: string;
  platform?: NodeJS.Platform;
}

const yerelMi = (ip: string) => ip === '127.0.0.1' || ip === '::ffff:127.0.0.1';

/** Ayarlar → Skydive: bağlantı durumu ve açma/kapama. */
export async function skydiveApi(app: FastifyInstance, s: SkydiveApiSecenek): Promise<void> {
  const platform = s.platform ?? process.platform;
  app.get('/api/skydive/durum', async () => {
    const { hal } = await s.skydive.durum();
    return {
      acik: skydiveAcikMi(s.configDosyasi), destekleniyor: platform === 'win32', hal, mesaj: SKYDIVE_MESAJ[hal],
      geminiVar: Boolean(process.env.GEMINI_API_KEY?.trim()),
      // Skydive'ın bütün MCP araçlarını Claude'a da açmak isteyen için; kullanıcı kendi terminalinde çalıştırır.
      ...(s.skydive.kurulu() ? { claudeKomutu: `claude mcp add open-skydive -s user -- "${s.skydive.exe}" --skydive-mcp` } : {}),
    };
  });
  app.post('/api/skydive/ayar', async (req, reply) => {
    if (!yerelMi(req.ip)) return reply.code(403).send({ hata: 'Yalnız bu bilgisayardan.' });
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
}
