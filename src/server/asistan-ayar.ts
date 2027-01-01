import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { configGuncelle, VERI_KOKU } from './config.ts';

/** Gemini Live hazır sesleri (Live API belgesindeki liste). */
export const LIVE_SESLERI = [
  'Aoede', 'Puck', 'Charon', 'Kore', 'Fenrir', 'Leda', 'Orus', 'Zephyr',
  'Sulafat', 'Achird', 'Vindemiatrix', 'Zubenelgenubi',
  'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Despina', 'Erinome', 'Algenib',
  'Rasalgethi', 'Laomedeia', 'Achernar', 'Alnilam', 'Schedar', 'Gacrux', 'Pulcherrima', 'Sadachbia', 'Sadaltager',
] as const;

export const AsistanAyarSema = z.object({
  ad: z.string().trim().max(30).regex(/^[\p{L}\p{N} '’.-]*$/u).optional(),
  kurum: z.string().trim().max(60).optional(),
  ton: z.string().trim().max(120).optional(),
  ses: z.enum(LIVE_SESLERI).optional(),
  ekKurallar: z.string().max(2000).optional(),
  /** İstemde "izinli yollar" ifadesi; boşsa "kullanıcı klasörleri". */
  izinliYollar: z.string().trim().max(120).optional(),
  /** Konuşma dili; arayüzün dil seçimi oturum açılırken gönderir. */
  dil: z.enum(['tr', 'en']).optional(),
});
export type AsistanAyar = z.infer<typeof AsistanAyarSema>;

/** Ses modeli yabancı adı Türkçe harflerle okumasın diye örnekli verilir (ölçüldü: örneksiz "geminay", "ge-pe-te"). */
export const OKUNUS = 'Yabancı adları hep İngilizcedeki gibi söyle: Gemini “cemınay”, GPT “ci pi ti”, Claude “klod”, Spotify “spotifay”.';
export const VARSAYILAN_TON = 'kısa, kendinden emin ve sıcak';

let onbellek: { dosya: string; mtime: number; ayar: AsistanAyar } | undefined;

/** config.json'daki `asistan` nesnesi; dosya değişince yeniden okunur, bozuksa boş ayar. */
export function asistanAyarOku(dosya = path.join(VERI_KOKU, 'config.json')): AsistanAyar {
  try {
    if (!existsSync(dosya)) return {};
    const mtime = statSync(dosya).mtimeMs;
    if (onbellek?.dosya === dosya && onbellek.mtime === mtime) return onbellek.ayar;
    const ham = JSON.parse(readFileSync(dosya, 'utf8'))?.asistan ?? {};
    const sonuc = AsistanAyarSema.safeParse(ham);
    const ayar = sonuc.success ? sonuc.data : {};
    onbellek = { dosya, mtime, ayar };
    return ayar;
  } catch {
    return {};
  }
}

/** Yalnız `asistan` anahtarını günceller; config.json'un diğer alanları korunur. */
export async function asistanAyarYaz(ayar: AsistanAyar, dosya = path.join(VERI_KOKU, 'config.json')): Promise<AsistanAyar> {
  const temiz = AsistanAyarSema.parse(ayar);
  const bos = Object.fromEntries(Object.entries(temiz).filter(([, v]) => v !== undefined && v !== ''));
  configGuncelle(dosya, (ayarlar) => { ayarlar.asistan = bos; });
  onbellek = undefined;
  return bos;
}
