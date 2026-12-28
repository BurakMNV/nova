// Sesli asistan her şirketin API anahtarıyla konuşur. Gemini canlı ses oturumu açar;
// diğer şirketlerde söz bu bilgisayarda yazıya çevrilir, cevap metin olarak alınıp okunur.
import { bulutMetniMaskele, gizliTemizle } from './alice.ts';

export interface SesAyari { sirket: string; anahtar: string; adres: string; model: string }

export const SES_SIRKETLERI: Readonly<Record<string, { ad: string; adres: string }>> = {
  gemini: { ad: 'Google Gemini', adres: '' },
  openai: { ad: 'OpenAI', adres: 'https://api.openai.com/v1' },
  anthropic: { ad: 'Anthropic', adres: 'https://api.anthropic.com/v1' },
  xai: { ad: 'xAI', adres: 'https://api.x.ai/v1' },
  groq: { ad: 'Groq', adres: 'https://api.groq.com/openai/v1' },
  openrouter: { ad: 'OpenRouter', adres: 'https://openrouter.ai/api/v1' },
  deepseek: { ad: 'DeepSeek', adres: 'https://api.deepseek.com/v1' },
  mistral: { ad: 'Mistral', adres: 'https://api.mistral.ai/v1' },
  diger: { ad: 'Diğer', adres: '' },
};

export class BulutModelHatasi extends Error {
  constructor(readonly durumKodu: number, mesaj: string) {
    super(mesaj);
    this.name = 'BulutModelHatasi';
  }
}

/** Şirketi yalnız belirgin ön ekten tanır. Belirsiz anahtar başka şirketlere denenmez, kullanıcıya sorulur. */
export function sirketTani(anahtar: string): string | undefined {
  if (/^sk-ant-/.test(anahtar)) return 'anthropic';
  if (/^sk-or-/.test(anahtar)) return 'openrouter';
  if (/^sk-(?:proj|svcacct|admin)-/.test(anahtar)) return 'openai';
  if (/^AIza/.test(anahtar)) return 'gemini';
  if (/^gsk_/.test(anahtar)) return 'groq';
  if (/^xai-/.test(anahtar)) return 'xai';
  return undefined;
}

/** Anahtar şifresiz bağlantıyla yalnız bu bilgisayardaki bir sunucuya gidebilir. */
export function adresDuzelt(ham: string): string | undefined {
  try {
    const url = new URL(ham.trim());
    const yerel = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash) return undefined;
    if (url.protocol !== 'https:' && !(yerel && url.protocol === 'http:')) return undefined;
    return url.href.replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
  } catch { return undefined; }
}

/** Kayıtlı seçim; Gemini seçiliyse ya da ayar yoksa boş döner. */
export function sesAyariOku(env: NodeJS.ProcessEnv = process.env): SesAyari | undefined {
  const sirket = env.SES_SAGLAYICI?.trim() ?? '';
  const anahtar = env.SES_API_KEY?.trim() ?? '';
  const adres = env.SES_API_ADRES?.trim() ?? '';
  const model = env.SES_MODEL?.trim() ?? '';
  return sirket && sirket !== 'gemini' && SES_SIRKETLERI[sirket] && anahtar && adres && model
    ? { sirket, anahtar, adres, model } : undefined;
}

/** Arayüzde gösterilen bağlantı; anahtarın değeri hiç dönmez. */
export function sesBilgisi(env: NodeJS.ProcessEnv = process.env): { ad: string; model?: string; canli: boolean } | undefined {
  const ayar = sesAyariOku(env);
  if (ayar) return { ad: ayar.sirket === 'diger' ? new URL(ayar.adres).hostname : SES_SIRKETLERI[ayar.sirket]!.ad, model: ayar.model, canli: false };
  return env.GEMINI_API_KEY?.trim() ? { ad: SES_SIRKETLERI.gemini!.ad, canli: true } : undefined;
}

const basliklar = (a: Pick<SesAyari, 'sirket' | 'anahtar'>): Record<string, string> => a.sirket === 'anthropic'
  ? { 'x-api-key': a.anahtar, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' }
  : { authorization: `Bearer ${a.anahtar}`, 'content-type': 'application/json' };

async function iste(ayar: Pick<SesAyari, 'sirket' | 'anahtar' | 'adres'>, yol: string, getir: typeof fetch, govde?: object): Promise<unknown> {
  let yanit: Response;
  try {
    yanit = await getir(ayar.adres + yol, {
      method: govde ? 'POST' : 'GET', headers: basliklar(ayar), redirect: 'error',
      ...(govde ? { body: JSON.stringify(govde) } : {}), signal: AbortSignal.timeout(govde ? 45_000 : 10_000),
    });
  } catch { throw new BulutModelHatasi(503, 'Şirketin sunucusuna ulaşılamadı.'); }
  if (yanit.status === 401 || yanit.status === 403) throw new BulutModelHatasi(401, 'Şirket bu anahtarı kabul etmedi.');
  if (yanit.status === 402 || yanit.status === 429) throw new BulutModelHatasi(429, 'Anahtar doğru ama kotası ya da bakiyesi dolu.');
  if (!yanit.ok) throw new BulutModelHatasi(502, `Şirketin sunucusu hata verdi (${yanit.status}).`);
  try { return await yanit.json(); } catch { throw new BulutModelHatasi(502, 'Şirketten anlaşılır cevap gelmedi.'); }
}

type Mesaj = { role: 'user' | 'assistant'; content: string };

async function sor(ayar: SesAyari, sistem: string, mesajlar: Mesaj[], getir: typeof fetch): Promise<string> {
  let metin: unknown;
  if (ayar.sirket === 'anthropic') {
    const v = await iste(ayar, '/messages', getir, { model: ayar.model, max_tokens: 1024, system: sistem, messages: mesajlar }) as
      { content?: { type?: string; text?: string }[] };
    metin = v.content?.filter((p) => p.type === 'text').map((p) => p.text).join('');
  } else {
    const v = await iste(ayar, '/chat/completions', getir, { model: ayar.model, messages: [{ role: 'system', content: sistem }, ...mesajlar] }) as
      { choices?: { message?: { content?: string } }[] };
    metin = v.choices?.[0]?.message?.content;
  }
  const cevap = typeof metin === 'string' ? metin.trim() : '';
  if (!cevap) throw new BulutModelHatasi(502, 'Model boş cevap verdi.');
  return cevap;
}

const SOHBET_DISI = /embed|whisper|tts|audio|realtime|image|imagine|video|vision|transcri|moderation|guard|rerank|ocr|search|instruct|codex|sora|dall|davinci|babbage/i;
const HIZLI = /mini|haiku|flash|small|fast|lite/i;

/** Şirketin kendi listesinden sohbet modelleri: önce hızlı ve yeni olan. */
export function modelAdaylari(veri: unknown): string[] {
  const liste = (veri as { data?: { id?: unknown; created?: unknown; created_at?: unknown }[] } | null)?.data;
  if (!Array.isArray(liste)) return [];
  const an = (m: { created?: unknown; created_at?: unknown }) => Number(m.created) || Date.parse(String(m.created_at ?? '')) / 1000 || 0;
  return liste.filter((m) => typeof m?.id === 'string' && !SOHBET_DISI.test(m.id))
    .sort((a, b) => Number(HIZLI.test(String(b.id))) - Number(HIZLI.test(String(a.id))) || an(b) - an(a))
    .map((m) => String(m.id));
}

/** Anahtarı yalnız seçilen şirkette dener ve gerçekten cevap veren modeli bulur. */
export async function sesAnahtariniDene(g: { sirket: string; anahtar: string; adres: string; model?: string }, getir: typeof fetch = fetch): Promise<SesAyari> {
  let adaylar = g.model ? [g.model] : g.sirket === 'openrouter' ? ['openrouter/auto'] : [];
  if (!adaylar.length) adaylar = modelAdaylari(await iste(g, '/models', getir)).slice(0, 4);
  if (!adaylar.length) throw new BulutModelHatasi(400, 'Şirketin model listesi boş. Model adını yaz.');
  let sonHata: unknown;
  for (const model of adaylar) {
    const ayar: SesAyari = { sirket: g.sirket, anahtar: g.anahtar, adres: g.adres, model };
    try {
      await sor(ayar, 'Tek kelimeyle cevap ver.', [{ role: 'user', content: 'Merhaba' }], getir);
      return ayar;
    } catch (hata) {
      sonHata = hata;
      if (hata instanceof BulutModelHatasi && [401, 429, 503].includes(hata.durumKodu)) throw hata;
    }
  }
  throw sonHata;
}

const SISTEM = 'Sen Nova\'sın: kullanıcının dilinde konuşan sesli asistan. Cevabın sesli okunacak: en çok üç kısa cümle, liste ve işaret kullanma. '
  + 'Bilmediğini uydurma. Bu bağlantıda dosya açamaz, mesaj gönderemez, ekibe iş veremezsin; istenirse yazı kutusundan yazmasını söyle, yaptım deme.';
const HAFIZA_MS = 10 * 60_000;

export class BulutModel {
  private gecmis: Mesaj[] = [];
  private son = 0;
  private kimlik = '';
  constructor(private readonly getir: typeof fetch = fetch, private readonly env: NodeJS.ProcessEnv = process.env) {}

  durum(): { acik: true; hazir: true; bulut: true; ad: string; model?: string } | undefined {
    const bilgi = sesAyariOku(this.env) && sesBilgisi(this.env);
    return bilgi ? { acik: true, hazir: true, bulut: true, ad: bilgi.ad, model: bilgi.model } : undefined;
  }

  async sohbet(metin: string): Promise<string> {
    const ayar = sesAyariOku(this.env);
    if (!ayar) throw new BulutModelHatasi(503, 'Sesli asistan için anahtar kayıtlı değil.');
    const kimlik = ayar.adres + ayar.model;
    if (Date.now() - this.son > HAFIZA_MS || kimlik !== this.kimlik) this.gecmis = [];
    this.kimlik = kimlik;
    const soru: Mesaj = { role: 'user', content: gizliTemizle(bulutMetniMaskele(metin), [ayar.anahtar]) };
    const cevap = gizliTemizle(await sor(ayar, SISTEM, [...this.gecmis, soru], this.getir), [ayar.anahtar]);
    this.gecmis = [...this.gecmis, soru, { role: 'assistant' as const, content: cevap }].slice(-12);
    this.son = Date.now();
    return cevap;
  }
}
