// Nova'nın tuttuğu yolu hatırlaması. Tarif modelin sözünden değil, gerçekten yapılan adımlardan çıkar
// (ekran-gorevi.ts); böylece okunan bir sayfa buraya kalıcı bir cümle bırakamaz.
import { randomUUID } from 'node:crypto';
import { readFileSync, renameSync } from 'node:fs';
import { z } from 'zod';
import { atomikYaz } from './tuketim/okuma.ts';
import { sade } from './yonlendirici.ts';

const Kayit = z.object({
  gorev: z.string().min(1).max(200), yol: z.string().min(1).max(500),
  an: z.number().nonnegative(), tuttu: z.number().int().nonnegative(), tutmadi: z.number().int().min(0).max(1),
});
export type HafizaKaydi = z.infer<typeof Kayit>;
const SINIR = 200;
const ESIK = 0.7;
const DOLGU = new Set('bana benim bir bi su bu o ya da de ki mi mu misin musun lutfen hadi icin ile ve simdi hemen nova hey bak baksana sunu bunu onu olan olarak'.split(' '));

/** İşin değişmeyen sözleri: tırnak içi, adres, e-posta ve sayı atılır; "25 kere 4" ile "12 kere 7" aynı işe düşer. */
export function isSozleri(gorev: string): string[] {
  const temiz = gorev.replace(/["“][^"”]*["”]/g, ' ').replace(/\S*(?:@|:\/\/|www\.)\S*/gi, ' ').replace(/['’][\p{L}]+/gu, ' ');
  return [...new Set(sade(temiz).split(/[^a-z]+/).filter((k) => k.length > 1 && !DOLGU.has(k)))].slice(0, 16);
}

/** Türkçe ekler: "listemi" ile "listem" aynı, "ses" ile "sesli" değil. */
const ayniSoz = (a: string, b: string) => {
  if (a === b) return true;
  const [kisa, uzun] = a.length < b.length ? [a, b] : [b, a];
  let ortak = 0;
  while (ortak < kisa.length && kisa[ortak] === uzun[ortak]) ortak++;
  return ortak >= 4 && kisa.length - ortak <= 2 && uzun.length - ortak <= 4
    || kisa.length === 3 && ortak === 3 && /^(?:i|u|e|a|in|un|ini|unu|ine|una)$/.test(uzun.slice(3))
    || kisa.length === 2 && /^(?:ar|er|ir|ur|abilir|ebilir|sana|sene|tir)$/.test(uzun.slice(2)) && ortak === 2;
};
function benzerlik(a: string[], b: string[]): number {
  const ortak = a.filter((x) => b.some((y) => ayniSoz(x, y))).length;
  return ortak ? ortak / Math.max(a.length, b.length) : 0;
}

export class BeyinHafizasi {
  private kayitlar: HafizaKaydi[] = [];
  private yazilabilir = true;
  private readonly simdi: () => number;

  constructor(private readonly dosya: string, sec: { simdi?: () => number } = {}) {
    this.simdi = sec.simdi ?? Date.now;
    try {
      this.kayitlar = Kayit.array().parse(JSON.parse(readFileSync(dosya, 'utf8'))).slice(0, SINIR);
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code === 'ENOENT') return;
      // Bozuk dosya silinmez, kenara konur; kenara konamazsa üstüne yazılmaz.
      try { renameSync(dosya, `${dosya}.bozuk-${randomUUID().slice(0, 8)}`); } catch { this.yazilabilir = false; }
    }
  }

  ara(gorev: string): HafizaKaydi[] {
    const sozler = isSozleri(gorev);
    return this.kayitlar.map((k) => ({ k, puan: benzerlik(sozler, k.gorev.split(' ')) })).filter(({ puan }) => puan >= ESIK)
      .sort((a, b) => b.puan - a.puan || a.k.tutmadi - b.k.tutmadi || b.k.an - a.k.an).slice(0, 3).map(({ k }) => ({ ...k }));
  }

  kaydet(gorev: string, yol: string): void {
    const ad = isSozleri(gorev).join(' ').slice(0, 200).trim();
    const tarif = yol.replace(/\s+/g, ' ').trim().slice(0, 500);
    if (!ad || !tarif) return;
    const eski = this.kayitlar.find((k) => k.gorev === ad);
    this.yaz(ad, { gorev: ad, yol: tarif, an: this.simdi(), tuttu: (eski?.tuttu ?? 0) + 1, tutmadi: 0 });
  }

  /** Üst üste iki kez tutmayan yol unutulur. */
  sonuc(gorev: string, tuttuMu: boolean): void {
    for (const k of this.ara(gorev).slice(0, 1)) {
      if (tuttuMu) this.yaz(k.gorev, { ...k, an: this.simdi(), tutmadi: 0 });
      else this.yaz(k.gorev, k.tutmadi ? undefined : { ...k, tutmadi: 1 });
    }
  }

  private yaz(ad: string, yeni?: HafizaKaydi): void {
    this.kayitlar = [...(yeni ? [yeni] : []), ...this.kayitlar.filter((k) => k.gorev !== ad)].slice(0, SINIR);
    if (this.yazilabilir) try { atomikYaz(this.dosya, this.kayitlar); } catch { /* disk hatası işi durdurmaz */ }
  }
}
