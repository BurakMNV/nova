import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { ModelAjani, ModelGrubu, ModelKatalogu, YetenekSecenek } from '../shared/model.ts';
import { VERI_KOKU } from './config.ts';

export const VARSAYILAN_MODEL = 'claude-opus-5-5';
export const GPT_VARSAYILAN = 'gpt-6.2-sol';
const GEMINI_VARSAYILAN = 'auto';
const GEMINI_TTL = 24 * 60 * 60_000;
const CODEX_DOSYASI = path.join(homedir(), '.codex', 'models_cache.json');
const GEMINI_DOSYA_ADI = 'modeller-gemini.json';
const CLAUDE_MODELLERI = [
  { id: VARSAYILAN_MODEL, ad: 'Opus 5.5' },
  { id: 'claude-sonnet-5-5', ad: 'Sonnet 5.5' },
  { id: 'claude-haiku-5-5', ad: 'Haiku 5.5' },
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

function gruplarOlustur(gpt: Model[] = [], gemini: Model[] = []): ModelGrubu[] {
  const geminiVarsayilan = gemini[0]?.id ?? GEMINI_VARSAYILAN;
  return [
    { ajan: 'claude', ad: 'Claude', varsayilan: VARSAYILAN_MODEL, modeller: CLAUDE_MODELLERI },
    { ajan: 'gpt', ad: 'GPT', varsayilan: GPT_VARSAYILAN, modeller: varsayilanIlk(gpt, GPT_VARSAYILAN) },
    { ajan: 'gemini', ad: 'Gemini', varsayilan: geminiVarsayilan, modeller: gemini.length ? gemini : [{ id: GEMINI_VARSAYILAN, ad: 'Gemini' }] },
  ];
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
      if (kayit.visibility !== 'list' || typeof id !== 'string' || !id || codexDislanan.has(id)) continue;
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
    typeof id === 'string' && /^gemini-[a-z0-9-]+$/.test(id) && typeof ad === 'string' ? [{ id, ad }] : []);
  return { modeller, guncellendi: Date.parse(ham?.guncellendi) };
}

export function yerelGruplar(): ModelGrubu[] {
  let gemini: Model[] = [];
  try {
    gemini = geminiOnbellegi(readFileSync(path.join(VERI_KOKU, 'data', GEMINI_DOSYA_ADI), 'utf8')).modeller;
  } catch {
    // Canlı katalog alınana kadar yerel Gemini varsayılanı kullanılabilir.
  }
  return gruplarOlustur(gptModelleri(CODEX_DOSYASI), gemini);
}

function geminiSatirlari(cikti: string): Model[] {
  const modeller = new Map<string, Model>();
  for (const satir of cikti.split(/\r?\n/)) {
    const [hamId, hamAd] = satir.split('\t');
    const id = hamId?.trim();
    if (!id || !/^gemini-[a-z0-9-]+$/.test(id)) continue;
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
  private readonly codexDosyasi: string;
  private geminiYoklama?: Promise<Model[]>;
  private geminiGecerlilik = 0;
  private gruplar = gruplarOlustur();
  private guncellendi = new Date().toISOString();

  constructor(dataDir: string, private readonly secenek: {
    agyYolu?: string;
    agyListele?: AgyListele;
    codexDosyasi?: string;
  } = {}) {
    this.geminiDosyasi = path.join(dataDir, GEMINI_DOSYA_ADI);
    this.codexDosyasi = secenek.codexDosyasi ?? CODEX_DOSYASI;
  }

  async oku(): Promise<ModelKatalogu> {
    if (!this.geminiYoklama || Date.now() >= this.geminiGecerlilik) {
      this.geminiGecerlilik = Date.now() + GEMINI_TTL;
      this.geminiYoklama = this.geminiOku();
    }
    const gemini = await this.geminiYoklama;
    const gpt = gptModelleri(this.codexDosyasi);
    this.gruplar = gruplarOlustur(gpt, gemini);
    return { varsayilan: VARSAYILAN_MODEL, gruplar: this.gruplar, guncellendi: this.guncellendi };
  }

  ad({ ajan, model }: ModelSecimi): string {
    return this.gruplar.find((grup) => grup.ajan === ajan)?.modeller.find(({ id }) => id === model)?.ad ?? model;
  }

  private async geminiOku(): Promise<Model[]> {
    let onbellek: Model[] = [];
    try {
      const kayit = geminiOnbellegi(await readFile(this.geminiDosyasi, 'utf8'));
      onbellek = kayit.modeller;
      if (onbellek.length && Number.isFinite(kayit.guncellendi)) {
        this.guncellendi = new Date(kayit.guncellendi).toISOString();
        if (Date.now() < kayit.guncellendi + GEMINI_TTL) {
          this.geminiGecerlilik = kayit.guncellendi + GEMINI_TTL;
          return onbellek;
        }
      }
    } catch {
      // Geçerli önbellek yok.
    }

    const listele = this.secenek.agyListele ?? agyListele;
    try {
      const cikti = await listele('agy').catch((hata: unknown) => {
        if ((hata as NodeJS.ErrnoException)?.code !== 'ENOENT' || !this.secenek.agyYolu) throw hata;
        return listele(this.secenek.agyYolu);
      });
      const modeller = geminiSatirlari(cikti);
      if (!modeller.length) return onbellek;
      this.guncellendi = new Date().toISOString();
      try {
        await mkdir(path.dirname(this.geminiDosyasi), { recursive: true });
        await writeFile(this.geminiDosyasi, JSON.stringify({ guncellendi: this.guncellendi, modeller }), 'utf8');
      } catch {
        // Disk önbelleği yazılamasa da canlı katalog kullanılabilir.
      }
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
  const claudeModel = new RegExp(`^(?:(?:${claudeTakmaAd}))?(opus|sonnet|sonet|sone|haiku|hayku)(?:55)?$`).exec(kisa)?.[1];
  if (claudeModel) {
    const ad = claudeModel === 'opus' ? 'opus' : claudeModel.startsWith('son') ? 'sonnet' : 'haiku';
    return sec(claude, `claude-${ad}-5-5`);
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

  const geminiKisa = kisa.replace(new RegExp(`^(?:${geminiTakmaAd})4?`), '');
  const geminiAile = /^(pro|karbon|carbon|hidrojen|hydrogen)(low|medium|high|xhigh|dusuk|orta|yuksek|enyuksek)?$/.exec(geminiKisa);
  if (geminiAile) {
    const [, hamAile, hamEfor = 'high'] = geminiAile;
    const aile = hamAile === 'karbon' ? 'carbon' : hamAile === 'hidrojen' ? 'hydrogen' : hamAile;
    const efor = ({ dusuk: 'low', orta: 'medium', yuksek: 'high', enyuksek: 'xhigh' } as Record<string, string>)[hamEfor] ?? hamEfor;
    const eforlar = ['low', 'medium', 'high', 'xhigh'];
    const uzaklik = (aday: string) => Math.abs(eforlar.indexOf(aday) - eforlar.indexOf(efor));
    const aday = eforlar.sort((a, b) => uzaklik(a) - uzaklik(b))
      .map((duzey) => `gemini-4-${aile}-${duzey}`)
      .find((id) => gemini.modeller.some((model) => model.id === id));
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
    : geminiAile || new RegExp(`^(?:${geminiTakmaAd}|gemini|karbon|carbon|hidrojen|hydrogen)`).test(kisa) ? gemini
    : new RegExp(`^(?:${claudeTakmaAd}|opus|sonet|sonnet|sone|haiku|hayku)`).test(kisa) ? claude
    : undefined;
  return { hata: 'model-bilinmiyor', oneriler: (grup ? [grup] : gruplar).flatMap((g) => g.modeller.map(({ id }) => id)).slice(0, 8) };
}
