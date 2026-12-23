import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { ModelAjani, ModelGrubu, ModelKatalogu, YetenekSecenek } from '../shared/model.ts';
import { VERI_KOKU } from './config.ts';

export const VARSAYILAN_MODEL = 'claude-opus-5-6';
export const GPT_VARSAYILAN = 'gpt-6.3-astra';
const GEMINI_VARSAYILAN = 'auto';
const KATALOG_TTL = 24 * 60 * 60_000;
const TEKRAR_DENE = 10 * 60_000;
const CODEX_DOSYASI = path.join(homedir(), '.codex', 'models_cache.json');
const GEMINI_DOSYA_ADI = 'modeller-gemini.json';
const CLAUDE_DOSYA_ADI = 'modeller-claude.json';
const CLAUDE_MODELLERI = [
  { id: VARSAYILAN_MODEL, ad: 'Opus 5.6' },
  { id: 'claude-sonnet-5-6', ad: 'Sonnet 5.6' },
  { id: 'claude-haiku-5-5', ad: 'Haiku 5.5' },
  { id: 'claude-opus-5-5', ad: 'Opus 5.5' },
  { id: 'claude-sonnet-5-5', ad: 'Sonnet 5.5' },
];

export interface ModelSecimi {
  ajan: ModelAjani;
  model: string;
}

type ModelSonucu = ModelSecimi | { hata: 'model-bilinmiyor'; oneriler: string[] };
type Model = ModelGrubu['modeller'][number];

function varsayilanIlk(modeller: Model[], id: string): Model[] {
  return [modeller.find((model) => model.id === id) ?? { id, ad: id }, ...modeller.filter((model) => model.id !== id)];
}

const surumKarsilastir = (a: string, b: string) => b.localeCompare(a, 'en', { numeric: true });

function enYeniGpt(modeller: Model[]): string {
  return [...modeller].filter(({ id }) => /^gpt-\d/.test(id)).sort((a, b) =>
    surumKarsilastir(a.id.match(/^gpt-([\d.]+)/)?.[1] ?? '', b.id.match(/^gpt-([\d.]+)/)?.[1] ?? '')
    || Number(/-astra$/.test(b.id)) - Number(/-astra$/.test(a.id)))[0]?.id
    ?? modeller[0]?.id ?? GPT_VARSAYILAN;
}

function enYeniGemini(modeller: Model[]): string {
  const adaylar = modeller.flatMap(({ id }) => {
    const m = /^gemini-(\d+(?:\.\d+)*)-([a-z]+)-(high|xhigh|medium|low)$/.exec(id);
    return m ? [{ id, surum: m[1]!, aile: m[2], efor: m[3] }] : [];
  });
  const aileSirasi = ['neon', 'pro', 'carbon', 'hydrogen'];
  const eforSirasi = ['high', 'xhigh', 'medium', 'low'];
  const sira = (liste: string[], deger: string) => liste.includes(deger) ? liste.indexOf(deger) : liste.length;
  adaylar.sort((a, b) => surumKarsilastir(a.surum, b.surum) ||
    sira(aileSirasi, a.aile!) - sira(aileSirasi, b.aile!) ||
    sira(eforSirasi, a.efor!) - sira(eforSirasi, b.efor!));
  return adaylar[0]?.id ?? modeller[0]?.id ?? GEMINI_VARSAYILAN;
}

function gruplarOlustur(gpt: Model[] = [], gemini: Model[] = [], claude: Model[] = CLAUDE_MODELLERI): ModelGrubu[] {
  const claudeVarsayilan = claude.find(({ id }) => id.startsWith('claude-opus-'))?.id ?? VARSAYILAN_MODEL;
  const gptVarsayilan = enYeniGpt(gpt);
  const geminiVarsayilan = enYeniGemini(gemini);
  return [
    { ajan: 'claude', ad: 'Claude', varsayilan: claudeVarsayilan, modeller: varsayilanIlk(claude, claudeVarsayilan) },
    { ajan: 'gpt', ad: 'GPT', varsayilan: gptVarsayilan, modeller: varsayilanIlk(gpt, gptVarsayilan) },
    { ajan: 'gemini', ad: 'Gemini', varsayilan: geminiVarsayilan, modeller: gemini.length ? varsayilanIlk(gemini, geminiVarsayilan) : [{ id: GEMINI_VARSAYILAN, ad: 'Gemini' }] },
  ];
}

/** Nova'nın çalıştırdığı Claude modelleri: 5. nesil ve sonrası ("claude-opus-6" gibi tek sayılı adlar dahil). */
export const CLAUDE_ID = /^claude-(?:opus|sonnet|haiku)-(?:[5-9]|\d{2,})(?:-\d+)*$/;

interface ClaudeKaydi { value: string; resolvedModel?: string; displayName: string }

/** Her ailenin en yenisi başta (Opus, Sonnet, Haiku), eskiler arkada. */
function claudeModelleri(kayitlar: ClaudeKaydi[]): Model[] {
  const modeller = new Map<string, Model>();
  for (const { value, resolvedModel, displayName } of kayitlar) {
    const id = resolvedModel ?? value;
    if (value !== 'default' && CLAUDE_ID.test(id)) modeller.set(id, { id, ad: displayName });
  }
  // Sondaki sekiz haneli tarih sürüm sayılmaz: claude-opus-5-20260101, claude-opus-5-6'dan yeni değildir.
  const surum = ({ id }: Model) => id.replace(/^claude-[a-z]+-/, '').replace(/-\d{8}$/, '');
  const sirali = [...modeller.values()].sort((a, b) => surumKarsilastir(surum(a), surum(b)));
  const enYeniler = ['opus', 'sonnet', 'haiku'].flatMap((aile) => sirali.find(({ id }) => id.startsWith(`claude-${aile}-`)) ?? []);
  return [...new Set([...enYeniler, ...sirali])];
}

function claudeOnbellegi(dosya: string): { modeller: Model[]; guncellendi: number } {
  try {
    const ham = JSON.parse(readFileSync(dosya, 'utf8'));
    const modeller = girdiler(ham?.modeller).flatMap(({ id, ad }) =>
      typeof id === 'string' && CLAUDE_ID.test(id) && typeof ad === 'string' ? [{ id, ad }] : []);
    return { modeller, guncellendi: Date.parse(ham?.guncellendi) };
  } catch {
    return { modeller: [], guncellendi: 0 };
  }
}

const codexDislanan = new Set(['codex-auto-review', 'gpt-reserve']);
const girdiler = (deger: unknown): Record<string, unknown>[] =>
  Array.isArray(deger) ? deger.filter((oge) => oge && typeof oge === 'object') : [];

function gptModelleri(dosya: string): Model[] {
  try {
    const ham = JSON.parse(readFileSync(dosya, 'utf8'));
    const modeller = new Map<string, Model>();
    for (const kayit of girdiler(ham?.models)) {
      const id = kayit.slug;
      if (kayit.visibility !== 'list' || typeof id !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/i.test(id) || codexDislanan.has(id)) continue;
      const ad = typeof kayit.display_name === 'string' && kayit.display_name.trim() ? kayit.display_name : id;
      modeller.set(id, { id, ad });
    }
    return [...modeller.values()];
  } catch {
    return [];
  }
}

function geminiOnbellegi(metin: string): { modeller: Model[]; guncellendi: number } {
  const ham = JSON.parse(metin);
  const modeller = girdiler(ham?.modeller).flatMap(({ id, ad }) =>
    typeof id === 'string' && /^gemini-[a-z0-9.-]+$/.test(id) && typeof ad === 'string' ? [{ id, ad }] : []);
  return { modeller, guncellendi: Date.parse(ham?.guncellendi) };
}

export function yerelGruplar(): ModelGrubu[] {
  let gemini: Model[] = [];
  try {
    gemini = geminiOnbellegi(readFileSync(path.join(VERI_KOKU, 'data', GEMINI_DOSYA_ADI), 'utf8')).modeller;
  } catch {
    // Canlı katalog alınana kadar yerel Gemini varsayılanı kullanılabilir.
  }
  const claude = claudeOnbellegi(path.join(VERI_KOKU, 'data', CLAUDE_DOSYA_ADI)).modeller;
  return gruplarOlustur(gptModelleri(CODEX_DOSYASI), gemini, claude.length ? claude : undefined);
}

function geminiSatirlari(cikti: string): Model[] {
  const modeller = new Map<string, Model>();
  for (const satir of cikti.split(/\r?\n/)) {
    const [hamId, hamAd] = satir.split('\t');
    const id = hamId?.trim();
    if (!id || !/^gemini-[a-z0-9.-]+$/.test(id)) continue;
    modeller.set(id, { id, ad: hamAd?.trim() || id });
  }
  return [...modeller.values()];
}

const komutCalistir = promisify(execFile);
type AgyListele = (komut: string) => Promise<string>;
const agyListele: AgyListele = async (komut) => (
  await komutCalistir(komut, ['models'], { windowsHide: true, timeout: 60_000, encoding: 'utf8' })
).stdout;

export class ModelKaynagi {
  private readonly geminiDosyasi: string;
  private readonly claudeDosyasi: string;
  private claudeYoklama?: Promise<Model[]>;
  private claudeGecerlilik = 0;
  private readonly codexDosyasi: string;
  private geminiYoklama?: Promise<Model[]>;
  private geminiGecerlilik = 0;
  private gruplar = gruplarOlustur();
  private guncellendi = new Date().toISOString();

  constructor(dataDir: string, private readonly secenek: {
    agyYolu?: string;
    agyListele?: AgyListele;
    codexDosyasi?: string;
    claudeListele?: () => Promise<ClaudeKaydi[]>;
  } = {}) {
    this.geminiDosyasi = path.join(dataDir, GEMINI_DOSYA_ADI);
    this.claudeDosyasi = path.join(dataDir, CLAUDE_DOSYA_ADI);
    this.codexDosyasi = secenek.codexDosyasi ?? CODEX_DOSYASI;
  }

  async oku(): Promise<ModelKatalogu> {
    if (!this.geminiYoklama || Date.now() >= this.geminiGecerlilik) {
      this.geminiGecerlilik = Date.now() + KATALOG_TTL;
      this.geminiYoklama = this.geminiOku();
    }
    if (!this.claudeYoklama || Date.now() >= this.claudeGecerlilik) {
      this.claudeGecerlilik = Date.now() + KATALOG_TTL;
      this.claudeYoklama = this.claudeOku();
    }
    const [gemini, claude] = await Promise.all([this.geminiYoklama, this.claudeYoklama]);
    const gpt = gptModelleri(this.codexDosyasi);
    this.gruplar = gruplarOlustur(gpt, gemini, claude.length ? claude : undefined);
    return { varsayilan: this.gruplar[0]!.varsayilan, gruplar: this.gruplar, guncellendi: this.guncellendi };
  }

  ad({ ajan, model }: ModelSecimi): string {
    return this.gruplar.find((grup) => grup.ajan === ajan)?.modeller.find(({ id }) => id === model)?.ad ?? model;
  }

  private async claudeOku(): Promise<Model[]> {
    const cache = claudeOnbellegi(this.claudeDosyasi);
    if (!this.secenek.claudeListele) return cache.modeller;
    if (cache.modeller.length && Date.now() < cache.guncellendi + KATALOG_TTL) {
      this.claudeGecerlilik = cache.guncellendi + KATALOG_TTL;
      return cache.modeller;
    }
    const modeller = claudeModelleri(await this.secenek.claudeListele().catch(() => []));
    if (!modeller.some(({ id }) => id.startsWith('claude-opus-'))) {
      this.claudeGecerlilik = Date.now() + TEKRAR_DENE;
      return cache.modeller;
    }
    await this.sakla(this.claudeDosyasi, new Date().toISOString(), modeller);
    return modeller;
  }

  private async sakla(dosya: string, guncellendi: string, modeller: Model[]): Promise<void> {
    try {
      await mkdir(path.dirname(dosya), { recursive: true });
      await writeFile(dosya, JSON.stringify({ guncellendi, modeller }), 'utf8');
    } catch {
      // Disk önbelleği yazılamasa da canlı katalog kullanılabilir.
    }
  }

  private async geminiOku(): Promise<Model[]> {
    let onbellek: Model[] = [];
    try {
      const kayit = geminiOnbellegi(await readFile(this.geminiDosyasi, 'utf8'));
      onbellek = kayit.modeller;
      if (onbellek.length && Number.isFinite(kayit.guncellendi)) {
        this.guncellendi = new Date(kayit.guncellendi).toISOString();
        if (Date.now() < kayit.guncellendi + KATALOG_TTL) {
          this.geminiGecerlilik = kayit.guncellendi + KATALOG_TTL;
          return onbellek;
        }
      }
    } catch {
      // Geçerli önbellek yok.
    }

    this.geminiGecerlilik = Date.now() + TEKRAR_DENE;
    const listele = this.secenek.agyListele ?? agyListele;
    try {
      const cikti = await listele('agy').catch((hata: unknown) => {
        if ((hata as NodeJS.ErrnoException)?.code !== 'ENOENT' || !this.secenek.agyYolu) throw hata;
        return listele(this.secenek.agyYolu);
      });
      const modeller = geminiSatirlari(cikti);
      if (!modeller.length) return onbellek;
      this.geminiGecerlilik = Date.now() + KATALOG_TTL;
      this.guncellendi = new Date().toISOString();
      await this.sakla(this.geminiDosyasi, this.guncellendi, modeller);
      return modeller;
    } catch {
      return onbellek;
    }
  }
}

export function modelleriDuzListele(katalog: ModelKatalogu): YetenekSecenek[] {
  return katalog.gruplar.flatMap(({ ajan, modeller }) => modeller.map((model) => ({ ...model, ajan })));
}

const gptTakmaAd = 'gpt|cipiti|cipt|gepete|chatgpt|cetgpt|codex|kodeks|openai|catgpt|cetgipiti|chat';
const geminiTakmaAd = 'gemini|cemini|jemini|google';
const claudeTakmaAd = 'claude|klod|cloud|klot';
const varsayilanTakmaAd = 'baskan|varsayilan|normal|default';
const aileler = 'sol|astra|luna|terra';
const sayilar = ['sifir', 'bir', 'iki', 'uc', 'dort', 'bes', 'alti', 'yedi', 'sekiz', 'dokuz'];

function sadelestir(metin: string): string {
  return metin.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i').trim();
}

function bitistir(metin: string): string {
  return metin.replace(/[\s.-]+/g, '');
}

function adSadelestir(metin: string): string {
  return sadelestir(metin).replace(/[()]+/g, ' ').replace(/[\s-]+/g, ' ').trim();
}

export function modelCoz(metin: string, gruplar = yerelGruplar()): ModelSonucu {
  const sec = (grup: ModelGrubu, model = grup.varsayilan): ModelSecimi => ({ ajan: grup.ajan, model });
  for (const grup of gruplar) {
    const tam = grup.modeller.find(({ id }) => id === metin);
    if (tam) return sec(grup, tam.id);
  }

  const sade = sadelestir(metin);
  const kisa = bitistir(sade);
  for (const grup of gruplar) {
    const eslesen = grup.modeller.find(({ id }) => bitistir(sadelestir(id)) === kisa);
    if (eslesen) return sec(grup, eslesen.id);
  }

  const [claude, gpt, gemini] = gruplar as [ModelGrubu, ModelGrubu, ModelGrubu];
  const claudeModel = new RegExp(`^(?:(?:${claudeTakmaAd}))?(opus|sonnet|sonet|sone|haiku|hayku)$`).exec(kisa)?.[1];
  if (claudeModel) {
    const ad = claudeModel === 'opus' ? 'opus' : claudeModel.startsWith('son') ? 'sonnet' : 'haiku';
    const aday = claude.modeller.find(({ id }) => id.startsWith('claude-' + ad + '-'));
    return aday ? sec(claude, aday.id) : sec(claude);
  }
  if (new RegExp(`^(?:${claudeTakmaAd}|${varsayilanTakmaAd})$`).test(kisa) || /fable/.test(kisa)) return sec(claude);
  if (new RegExp(`^(?:${gptTakmaAd})$`).test(kisa)) return sec(gpt);
  if (new RegExp(`^(?:${geminiTakmaAd})$`).test(kisa)) return sec(gemini);

  const sayisal = sade.replace(new RegExp(`\\b(${sayilar.join('|')})\\b`, 'g'), (sayi) => String(sayilar.indexOf(sayi)))
    .replace(/\s+nokta\s+|(?<=\d)[\s-]+(?=\d)/g, '.').replace(/[\s-]+/g, '')
    .replace(/(?<!\d)\.|\.(?!\d)/g, '');
  const gptKisa = sayisal.replace(new RegExp(`^(?:${gptTakmaAd})`), '');
  const surumDeseni = '\\d+(?:\\.\\d+)*';
  const gptAile = new RegExp(`^(?:(${surumDeseni}))?(${aileler})(?:(${surumDeseni}))?$`).exec(gptKisa);
  if (gptAile) {
    const [, onceki, aile, sonraki] = gptAile;
    const surum = onceki ?? sonraki;
    const adaylar = gpt.modeller.flatMap(({ id }) => {
      const adaySurum = new RegExp(`^gpt-(${surumDeseni})-${aile}$`).exec(id)?.[1];
      return adaySurum && (!surum || surum === adaySurum) ? [{ id, surum: adaySurum }] : [];
    }).sort((a, b) => b.surum.localeCompare(a.surum, 'en', { numeric: true }));
    if (adaylar[0]) return sec(gpt, adaylar[0].id);
  }

  const geminiKisa = kisa.replace(new RegExp(`^(?:${geminiTakmaAd})(?:\\d+)?`), '');
  const geminiAile = /^(pro|neon|karbon|carbon|hidrojen|hydrogen)(low|medium|high|xhigh|dusuk|orta|yuksek|enyuksek)?$/.exec(geminiKisa);
  if (geminiAile) {
    const [, hamAile, hamEfor = 'high'] = geminiAile;
    const aile = hamAile === 'karbon' ? 'carbon' : hamAile === 'hidrojen' ? 'hydrogen' : hamAile;
    const efor = ({ dusuk: 'low', orta: 'medium', yuksek: 'high', enyuksek: 'xhigh' } as Record<string, string>)[hamEfor] ?? hamEfor;
    const eforlar = ['low', 'medium', 'high', 'xhigh'];
    const uzaklik = (aday: string) => Math.abs(eforlar.indexOf(aday) - eforlar.indexOf(efor));
    const aday = gemini.modeller.flatMap(({ id }) => {
      const eslesme = new RegExp(`^gemini-(${surumDeseni})-${aile}-(low|medium|high|xhigh)$`).exec(id);
      return eslesme ? [{ id, surum: eslesme[1]!, efor: eslesme[2]! }] : [];
    }).sort((a, b) => surumKarsilastir(a.surum, b.surum) || uzaklik(a.efor) - uzaklik(b.efor))[0]?.id;
    if (aday) return sec(gemini, aday);
  }

  const arananAd = adSadelestir(metin);
  if (arananAd) {
    const arananAdKisa = bitistir(arananAd);
    for (const grup of gruplar) {
      const tamAd = grup.modeller.find(({ ad }) => {
        const sadeAd = adSadelestir(ad);
        return sadeAd === arananAd || bitistir(sadeAd) === arananAdKisa;
      });
      if (tamAd) return sec(grup, tamAd.id);
    }
    for (const grup of gruplar) {
      const basAd = grup.modeller.find(({ ad }) => adSadelestir(ad).startsWith(`${arananAd} `));
      if (basAd) return sec(grup, basAd.id);
    }
  }

  const grup = gptAile || new RegExp(`^(?:${gptTakmaAd}|${aileler})`).test(kisa) ? gpt
    : geminiAile || new RegExp(`^(?:${geminiTakmaAd}|gemini|neon|karbon|carbon|hidrojen|hydrogen)`).test(kisa) ? gemini
    : new RegExp(`^(?:${claudeTakmaAd}|opus|sonet|sonnet|sone|haiku|hayku)`).test(kisa) ? claude
    : undefined;
  return { hata: 'model-bilinmiyor', oneriler: (grup ? [grup] : gruplar).flatMap((g) => g.modeller.map(({ id }) => id)).slice(0, 8) };
}
