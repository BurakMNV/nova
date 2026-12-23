import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelKaynagi, modelCoz, modelleriDuzListele } from '../src/server/modeller.ts';

let data: string;
let codexDosyasi: string;

beforeEach(() => {
  data = mkdtempSync(path.join(tmpdir(), 'orkestra-modeller-'));
  codexDosyasi = path.join(data, 'models_cache.json');
});

afterEach(() => rmSync(data, { recursive: true, force: true }));

const agyCiktisi = [
  'claude-opus-5-5\tOpus',
  'gemini-4-hydrogen-high\tHydrogen High',
  'gemini-4-pro-high\tGemini High',
  'gemini-4-carbon-medium\tCarbon Medium',
].join('\r\n');

describe('Model kataloğu', () => {
  it('sağlayıcıların görünür modellerini toplar, varsayılanları öne alır ve bir kez agy çağırır', async () => {
    writeFileSync(codexDosyasi, JSON.stringify({ models: [
      { slug: 'gpt-6.2-astra', visibility: 'list' },
      { slug: 'gpt-6.3-astra', visibility: 'list', display_name: 'Astra 6.3' },
      { slug: 'gpt-6.2-sol', visibility: 'list', display_name: 'Sol 6.2' },
      { slug: 'gpt-gizli', visibility: 'hide' },
      { slug: 'gpt-reserve', visibility: 'list' },
      { slug: 'codex-auto-review', visibility: 'list' },
    ] }));
    const agyListele = vi.fn().mockResolvedValue(agyCiktisi);
    const kaynak = new ModelKaynagi(data, { codexDosyasi, agyListele });
    const [katalog, ikinci] = await Promise.all([kaynak.oku(), kaynak.oku()]);
    expect(ikinci).toEqual(katalog);
    expect(agyListele).toHaveBeenCalledExactlyOnceWith('agy');
    expect(katalog.varsayilan).toBe('claude-opus-5-6');
    expect(new Date(katalog.guncellendi).toISOString()).toBe(katalog.guncellendi);
    expect(katalog.gruplar.map(({ ajan, ad }) => [ajan, ad])).toEqual([
      ['claude', 'Claude'], ['gpt', 'GPT'], ['gemini', 'Gemini'],
    ]);
    expect(katalog.gruplar.every(({ varsayilan, modeller }) => varsayilan === modeller[0]?.id)).toBe(true);
    expect(modelleriDuzListele(katalog)).toEqual([
      { id: 'claude-opus-5-6', ad: 'Opus 5.6', ajan: 'claude' },
      { id: 'claude-sonnet-5-6', ad: 'Sonnet 5.6', ajan: 'claude' },
      { id: 'claude-haiku-5-5', ad: 'Haiku 5.5', ajan: 'claude' },
      { id: 'claude-opus-5-5', ad: 'Opus 5.5', ajan: 'claude' },
      { id: 'claude-sonnet-5-5', ad: 'Sonnet 5.5', ajan: 'claude' },
      { id: 'gpt-6.3-astra', ad: 'Astra 6.3', ajan: 'gpt' },
      { id: 'gpt-6.2-astra', ad: 'gpt-6.2-astra', ajan: 'gpt' },
      { id: 'gpt-6.2-sol', ad: 'Sol 6.2', ajan: 'gpt' },
      { id: 'gemini-4-pro-high', ad: 'Gemini High', ajan: 'gemini' },
      { id: 'gemini-4-hydrogen-high', ad: 'Hydrogen High', ajan: 'gemini' },
      { id: 'gemini-4-carbon-medium', ad: 'Carbon Medium', ajan: 'gemini' },
    ]);

    const coz = (metin: string) => modelCoz(metin, katalog.gruplar);
    expect(coz('astra')).toEqual({ ajan: 'gpt', model: 'gpt-6.3-astra' });
    expect(coz('GPT astra')).toEqual({ ajan: 'gpt', model: 'gpt-6.3-astra' });
    expect(coz('astra 6.2')).toEqual({ ajan: 'gpt', model: 'gpt-6.2-astra' });
    expect(coz('altı nokta iki astra')).toEqual({ ajan: 'gpt', model: 'gpt-6.2-astra' });
    expect(coz('gpt')).toEqual({ ajan: 'gpt', model: 'gpt-6.3-astra' });
    expect(coz('cemini hidrojen yüksek')).toEqual({ ajan: 'gemini', model: 'gemini-4-hydrogen-high' });
    expect(coz('gemini karbon en yüksek')).toEqual({ ajan: 'gemini', model: 'gemini-4-carbon-medium' });
    expect(coz('klod sonet')).toEqual({ ajan: 'claude', model: 'claude-sonnet-5-6' });
    expect(coz('CLAUDE Haiku 5.5')).toEqual({ ajan: 'claude', model: 'claude-haiku-5-5' });
    expect(coz('fable')).toEqual({ ajan: 'claude', model: 'claude-opus-5-6' });
    expect(coz('xyz')).toEqual({ hata: 'model-bilinmiyor', oneriler: modelleriDuzListele(katalog).slice(0, 8).map(({ id }) => id) });
    expect(coz('astra 9')).toEqual({ hata: 'model-bilinmiyor', oneriler: ['gpt-6.3-astra', 'gpt-6.2-astra', 'gpt-6.2-sol'] });
  });

  it('geçerli Gemini önbelleği 24 saat agy gerektirmez, eski önbellek agy hatasında kullanılabilir', async () => {
    const agyListele = vi.fn().mockResolvedValueOnce(agyCiktisi).mockRejectedValue(new Error('agy başarısız'));
    const secenek = { codexDosyasi, agyListele };
    const ilk = await new ModelKaynagi(data, secenek).oku();
    const ikinci = await new ModelKaynagi(data, secenek).oku();
    expect(ikinci).toEqual(ilk);
    expect(agyListele).toHaveBeenCalledTimes(1);
    const dosya = path.join(data, 'modeller-gemini.json');
    const eskimis = { ...JSON.parse(readFileSync(dosya, 'utf8')), guncellendi: '2001-01-01T00:00:00.000Z' };
    writeFileSync(dosya, JSON.stringify(eskimis));
    const son = await new ModelKaynagi(data, secenek).oku();
    expect(agyListele).toHaveBeenCalledTimes(2);
    expect(son.gruplar.slice(1)).toEqual(ilk.gruplar.slice(1));
  });

  it('PATH hatasında config yoluna bakar ve kaynaklar yoksa tek GPT ve Gemini modeli verir', async () => {
    const agyListele = vi.fn().mockRejectedValueOnce(Object.assign(new Error('PATH'), { code: 'ENOENT' }))
      .mockRejectedValueOnce(new Error('config yolu çalışmadı'));
    const agyYolu = 'C:/Araclar/agy.exe';
    const katalog = await new ModelKaynagi(data, { codexDosyasi, agyListele, agyYolu }).oku();
    expect(agyListele.mock.calls).toEqual([['agy'], [agyYolu]]);
    expect(katalog.gruplar.slice(1).map(({ modeller }) => modeller.map(({ id }) => id))).toEqual([
      ['gpt-6.3-astra'], ['auto'],
    ]);
  });

  it('takma adları ve katalog görünen adlarını (orchestrator dahil) doğru çözer', async () => {
    const orchestratorCikti = [
      agyCiktisi,
      'gemini-pro-orchestrator\tOrchestrator (Pro)',
      'gemini-pro-orchestrator\tOrchestrator (Carbon)',
      'gemini-pro-orchestrator-argon\tOrchestrator (Argon)',
    ].join('\r\n');
    const kaynak = new ModelKaynagi(data, { codexDosyasi, agyListele: async () => orchestratorCikti });
    const katalog = await kaynak.oku();
    const coz = (metin: string) => modelCoz(metin, katalog.gruplar);

    expect(coz('çatgpt')).toEqual({ ajan: 'gpt', model: 'gpt-6.3-astra' });
    expect(coz('çetgipiti')).toEqual({ ajan: 'gpt', model: 'gpt-6.3-astra' });
    expect(coz('chat')).toEqual({ ajan: 'gpt', model: 'gpt-6.3-astra' });

    expect(coz('başkan')).toEqual({ ajan: 'claude', model: 'claude-opus-5-6' });
    expect(coz('varsayılan')).toEqual({ ajan: 'claude', model: 'claude-opus-5-6' });
    expect(coz('normal')).toEqual({ ajan: 'claude', model: 'claude-opus-5-6' });
    expect(coz('default')).toEqual({ ajan: 'claude', model: 'claude-opus-5-6' });

    expect(coz('orchestrator')).toEqual({ ajan: 'gemini', model: 'gemini-pro-orchestrator' });
    expect(coz('orchestrator carbon')).toEqual({ ajan: 'gemini', model: 'gemini-pro-orchestrator' });
    expect(coz('Orchestrator (Argon)')).toEqual({ ajan: 'gemini', model: 'gemini-pro-orchestrator-argon' });
    expect(coz('')).toMatchObject({ hata: 'model-bilinmiyor' });
  });
});

it('picks the newest available generation and refreshes Claude aliases without fabricating unavailable IDs', async () => {
  writeFileSync(codexDosyasi, JSON.stringify({ models: [
    { slug: 'gpt-6.3-astra', visibility: 'list' },
    { slug: 'gpt-7.0-sol', visibility: 'list' },
    { slug: 'gpt-8.0-astra', visibility: 'hide' },
  ] }));
  const claudeListele = vi.fn().mockResolvedValue([
    { value: 'opus', resolvedModel: 'claude-opus-5-7', displayName: 'Opus 5.7' },
    { value: 'sonnet', resolvedModel: 'claude-sonnet-5-6', displayName: 'Sonnet 5.6' },
    { value: 'haiku', resolvedModel: 'claude-haiku-5-5', displayName: 'Haiku 5.5' },
  ]);
  const kaynak = new ModelKaynagi(data, {
    codexDosyasi, claudeListele,
    agyListele: async () => 'gemini-4-neon-high\tNeon High\ngemini-5-neon-high\tNeon Next\ngemini-5-neon-xhigh\tNeon Next XHigh',
  });
  const katalog = await kaynak.oku();
  expect(katalog.gruplar.map((g) => g.varsayilan)).toEqual(['claude-opus-5-7', 'gpt-7.0-sol', 'gemini-5-neon-high']);
  expect(modelCoz('opus', katalog.gruplar)).toEqual({ ajan: 'claude', model: 'claude-opus-5-7' });
  expect(modelCoz('neon high', katalog.gruplar)).toEqual({ ajan: 'gemini', model: 'gemini-5-neon-high' });
  await kaynak.oku();
  expect(claudeListele).toHaveBeenCalledTimes(1);
});

it('takes the newest model from old and new Claude catalogues together, including single-number and dotted versions', async () => {
  const claudeListele = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue([
    { value: 'default', resolvedModel: 'claude-opus-5-6', displayName: 'Default (recommended)' },
    { value: 'opus', resolvedModel: 'claude-opus-5-6', displayName: 'Opus 5.6' },
    { value: 'sonnet', resolvedModel: 'claude-sonnet-5-6', displayName: 'Sonnet 5.6' },
    { value: 'claude-opus-5-20260101', displayName: 'Opus 5' },
    { value: 'claude-opus-4-8', displayName: 'Opus 4.8' },
    { value: 'opus', resolvedModel: 'claude-opus-6', displayName: 'Opus 6' },
    { value: 'opus[1m]', resolvedModel: 'claude-opus-6[1m]', displayName: 'Opus 6 (1M)' },
    { value: 'sonnet', resolvedModel: 'claude-sonnet-5-10', displayName: 'Sonnet 5.10' },
  ]);
  const agyListele = async () => 'gemini-4-neon-high\tNeon High\ngemini-4.5-neon-high\tNeon 4.5';
  const kaynak = new ModelKaynagi(data, { codexDosyasi, claudeListele, agyListele });
  expect((await kaynak.oku()).varsayilan).toBe('claude-opus-5-6');

  vi.useFakeTimers({ now: Date.now() + 11 * 60_000, toFake: ['Date'] });
  try {
    const { gruplar } = await kaynak.oku();
    expect(gruplar[0]?.modeller.map(({ id }) => id)).toEqual([
      'claude-opus-6', 'claude-sonnet-5-10', 'claude-opus-5-6', 'claude-sonnet-5-6', 'claude-opus-5-20260101',
    ]);
    expect(gruplar[2]?.varsayilan).toBe('gemini-4.5-neon-high');
    expect(modelCoz('neon', gruplar)).toEqual({ ajan: 'gemini', model: 'gemini-4.5-neon-high' });
    expect(modelCoz('opus', gruplar)).toEqual({ ajan: 'claude', model: 'claude-opus-6' });
  } finally {
    vi.useRealTimers();
  }
});
