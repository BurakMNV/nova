import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adresDuzelt, BulutModel, modelAdaylari, sesAyariOku, sesBilgisi, sirketTani } from '../src/server/bulut-model.ts';
import { AliceServisi } from '../src/server/alice.ts';
import { kurulumApi } from '../src/server/kurulum.ts';
import { cleanEnv, seritOrtami } from '../src/server/runner/env.ts';

const ADLAR = ['SES_SAGLAYICI', 'SES_API_KEY', 'SES_API_ADRES', 'SES_MODEL', 'GEMINI_API_KEY'];
let kok: string;
let eski: Record<string, string | undefined>;
beforeEach(() => {
  kok = mkdtempSync(path.join(os.tmpdir(), 'bulut-'));
  eski = Object.fromEntries(ADLAR.map((a) => [a, process.env[a]]));
  for (const a of ADLAR) delete process.env[a];
});
afterEach(() => {
  for (const a of ADLAR) if (eski[a] === undefined) delete process.env[a]; else process.env[a] = eski[a];
  rmSync(kok, { recursive: true, force: true });
});

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
/** Sahte şirket: model listesi, sohbet ve istenirse hata. */
function sirket(hata?: number) {
  return vi.fn(async (url: string | URL | Request, ayar?: RequestInit) => {
    if (hata) return json({}, hata);
    if (String(url).includes('/models')) return json({ data: [{ id: 'text-embedding-9', created: 9 }, { id: 'buyuk-1', created: 5 }, { id: 'yeni-mini', created: 4 }] });
    const g = JSON.parse(String(ayar?.body));
    if (String(url).endsWith('/messages')) return json({ content: [{ type: 'text', text: 'Selam' }] });
    return json({ choices: [{ message: { content: `cevap ${g.messages.length}` } }] });
  });
}
async function kur(getir: ReturnType<typeof sirket>) {
  const app = Fastify();
  await app.register(kurulumApi, { kok, dataDir: kok, getir: getir as unknown as typeof fetch, durumOku: async () => ({ ses: false }) as never });
  const kaydet = (payload: object, remoteAddress = '127.0.0.1') => app.inject({ method: 'POST', url: '/api/kurulum/ses-anahtari', payload, remoteAddress });
  return { app, kaydet };
}
const env = () => (existsSync(path.join(kok, '.env')) ? readFileSync(path.join(kok, '.env'), 'utf8') : '');

describe('şirketi tanıma', () => {
  it.each([
    ['sk-ant-api03-x', 'anthropic'], ['sk-proj-x', 'openai'], ['sk-or-v1-x', 'openrouter'], ['AIzax', 'gemini'],
    ['gsk_x', 'groq'], ['xai-x', 'xai'], ['sk-1234', undefined], ['bilinmeyen', undefined],
  ])('%s → %s', (anahtar, beklenen) => expect(sirketTani(anahtar)).toBe(beklenen));

  it('adres yalnız https ya da bu bilgisayar olabilir', () => {
    expect(adresDuzelt('https://api.ornek.com/v1/')).toBe('https://api.ornek.com/v1');
    expect(adresDuzelt('https://api.ornek.com/v1/chat/completions')).toBe('https://api.ornek.com/v1');
    expect(adresDuzelt('http://127.0.0.1:1234/v1')).toBe('http://127.0.0.1:1234/v1');
    for (const kotu of ['http://api.ornek.com/v1', 'ftp://a.b', 'https://ad:sifre@a.b', 'https://a.b?key=1', '', 'metin']) expect(adresDuzelt(kotu), kotu).toBeUndefined();
  });

  it('sohbet dışı modelleri eler, hızlı olanı öne alır', () => {
    expect(modelAdaylari({ data: [{ id: 'whisper-1' }, { id: 'eski-mini', created: 1 }, { id: 'buyuk', created: 9 }, { id: 'yeni-mini', created: 3 }] }))
      .toEqual(['yeni-mini', 'eski-mini', 'buyuk']);
    expect(modelAdaylari(null)).toEqual([]);
  });
});

describe('anahtar kaydı', () => {
  it('belirsiz anahtar hiçbir şirkete gönderilmez, şirket sorulur', async () => {
    const getir = sirket();
    const { kaydet } = await kur(getir);
    const r = await kaydet({ anahtar: 'sk-0123456789abcdef' });
    expect(r.statusCode).toBe(400);
    expect(r.json().sirketSec).toBe(true);
    expect(getir).not.toHaveBeenCalled();
    expect(env()).toBe('');
  });

  it('anahtar yalnız kendi şirketine gider, yanıtta değeri yoktur, .env’ye yazılır', async () => {
    const getir = sirket();
    const { kaydet } = await kur(getir);
    const r = await kaydet({ anahtar: 'sk-proj-gizli-deger-123' });
    expect(r.json()).toEqual({ kaydedildi: true, ses: { ad: 'OpenAI', model: 'yeni-mini', canli: false } });
    expect(r.body).not.toContain('gizli-deger');
    expect(getir.mock.calls.every(([u]) => String(u).startsWith('https://api.openai.com/v1/'))).toBe(true);
    expect(env()).toContain('SES_API_KEY=sk-proj-gizli-deger-123');
    expect(sesAyariOku()?.model).toBe('yeni-mini');
  });

  it('seçilen şirket ön ekten önce gelir; kendi adresi olan şirket de eklenir', async () => {
    const getir = sirket();
    const { kaydet } = await kur(getir);
    expect((await kaydet({ sirket: 'deepseek', anahtar: 'sk-0123456789abcdef' })).json().ses.ad).toBe('DeepSeek');
    expect(String(getir.mock.calls[0]![0])).toBe('https://api.deepseek.com/v1/models');
    expect((await kaydet({ sirket: 'diger', anahtar: 'herhangi-bir-anahtar', adres: 'https://api.ornek.com/v1', model: 'ozel-model' })).json().ses)
      .toEqual({ ad: 'api.ornek.com', model: 'ozel-model', canli: false });
    expect((await kaydet({ sirket: 'diger', anahtar: 'herhangi-bir-anahtar', adres: 'http://api.ornek.com' })).statusCode).toBe(400);
  });

  it.each([[401, 'kabul etmedi'], [429, 'kotası'], [500, 'hata verdi']])('şirket %i dönerse kaydetmez ve nedenini söyler', async (kod, metin) => {
    const { kaydet } = await kur(sirket(kod));
    const r = await kaydet({ anahtar: 'gsk_0123456789' });
    expect(r.statusCode).toBe(400);
    expect(r.json().hata).toContain(metin);
    expect(env()).toBe('');
    expect(process.env.SES_API_KEY).toBeUndefined();
  });

  it('başka bilgisayardan kaydedilemez, satır sonu ve bilinmeyen şirket reddedilir', async () => {
    const { kaydet } = await kur(sirket());
    expect((await kaydet({ anahtar: 'gsk_0123456789' }, '10.0.0.5')).statusCode).toBe(403);
    expect((await kaydet({ anahtar: 'gsk_01234\nPATH=x' })).statusCode).toBe(400);
    expect((await kaydet({ sirket: 'constructor', anahtar: 'gsk_0123456789' })).statusCode).toBe(400);
  });

  it('mevcut Gemini anahtarı bağlı kalır; Gemini yeniden seçilince canlı ses döner', async () => {
    process.env.GEMINI_API_KEY = 'eski-gemini';
    expect(sesBilgisi()).toEqual({ ad: 'Google Gemini', canli: true });
    const { kaydet } = await kur(sirket());
    await kaydet({ anahtar: 'gsk_0123456789' });
    expect(process.env.GEMINI_API_KEY).toBe('eski-gemini');
    await expect(new AliceServisi({ belirtecUret: vi.fn() }).oturumAc()).rejects.toMatchObject({ durumKodu: 503 });
    await kaydet({ anahtar: 'AIza' + 'x'.repeat(35) });
    expect(sesBilgisi()?.canli).toBe(true);
    const belirtecUret = vi.fn(async () => ({ name: 'auth_tokens/x', expireTime: new Date(Date.now() + 60_000).toISOString() }));
    await new AliceServisi({ belirtecUret }).oturumAc();
    expect(belirtecUret).toHaveBeenCalledOnce();
  });

  it('ses anahtarı işçilere ve başlatılan programlara geçmez', () => {
    const kaynak = { PATH: 'x', SES_API_KEY: 'gizli' };
    expect(cleanEnv(kaynak, [])).not.toHaveProperty('SES_API_KEY');
    expect(seritOrtami('GPT', kaynak as never)).not.toHaveProperty('SES_API_KEY');
    expect(seritOrtami('Gemini', kaynak as never)).not.toHaveProperty('SES_API_KEY');
  });
});

describe('sohbet', () => {
  const ayar = (s: string, adres: string) => ({ SES_SAGLAYICI: s, SES_API_KEY: 'anahtar-degeri', SES_API_ADRES: adres, SES_MODEL: 'm' });
  it('önceki turları hatırlar', async () => {
    const m = new BulutModel(sirket() as unknown as typeof fetch, ayar('openai', 'https://api.openai.com/v1'));
    expect(m.durum()).toMatchObject({ hazir: true, bulut: true, ad: 'OpenAI' });
    expect(await m.sohbet('bir')).toBe('cevap 2');
    expect(await m.sohbet('iki')).toBe('cevap 4');
  });
  it('Anthropic kendi biçimiyle sorulur', async () => {
    const getir = sirket();
    expect(await new BulutModel(getir as unknown as typeof fetch, ayar('anthropic', 'https://api.anthropic.com/v1')).sohbet('selam')).toBe('Selam');
    expect(getir.mock.calls[0]![1]!.headers).toMatchObject({ 'x-api-key': 'anahtar-degeri' });
  });
  it('ayar yoksa hazır değildir', () => expect(new BulutModel(fetch, {}).durum()).toBeUndefined());
});

it('canlı ses Türkçe aksanla ayarlanır ve her sesin dinleme örneği vardır', async () => {
  const { aliceKisitlariOlustur } = await import('../src/server/alice.ts');
  const { LIVE_SESLERI } = await import('../src/server/asistan-ayar.ts');
  expect(aliceKisitlariOlustur().config.liveConnectConstraints?.config?.speechConfig?.languageCode).toBe('tr-TR');
  for (const s of LIVE_SESLERI) expect(existsSync(path.join(import.meta.dirname, '../public/sesler', `${s}.mp3`)), s).toBe(true);
});
