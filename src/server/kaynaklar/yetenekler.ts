import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { SkillBilgi, YeteneklerYanit, YetenekSecenek } from '../../shared/model.ts';
import { tekSatir } from './etkinlik.ts';

export const VARSAYILAN_MODELLER: YetenekSecenek[] = [
  { id: 'claude-opus-5-6', ad: 'Opus 5.6' },
];

export const VARSAYILAN_EFORLAR: YetenekSecenek[] = [];

export const VARSAYILAN_MODLAR: YetenekSecenek[] = [
  { id: 'bypassPermissions', ad: 'Tam yetki' },
  { id: 'acceptEdits', ad: 'Düzenlemeleri onayla' },
  { id: 'plan', ad: 'Plan' },
];

const ACIKLAMA_SINIRI = 140;

function tirnakTemizle(deger: string): string {
  const t = deger.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1);
  }
  return t;
}

/** SKILL.md / komut .md dosyasının YAML frontmatter'ından `name` ve `description` alanlarını çıkarır. */
export function frontmatterOku(icerik: string): { name?: string; description?: string; govde?: string } {
  const norm = icerik.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  if (!norm.startsWith('---\n') && norm !== '---') {
    return { govde: norm };
  }
  const bitis = norm.indexOf('\n---', 3);
  if (bitis < 0) return { govde: norm };

  const ham = norm.slice(4, bitis);
  const govde = norm.slice(bitis + 4).trim();
  const satirlar = ham.split('\n');

  let name: string | undefined;
  let description: string | undefined;

  for (let i = 0; i < satirlar.length; i++) {
    const satir = satirlar[i]!;
    const eslesme = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(satir);
    if (!eslesme) continue;
    const anahtar = eslesme[1]!.toLowerCase();
    const kalan = eslesme[2]!.trim();

    let deger = '';
    if (kalan === '>' || kalan === '>-' || kalan === '|' || kalan === '|-') {
      const blok: string[] = [];
      let j = i + 1;
      while (j < satirlar.length) {
        const alt = satirlar[j]!;
        if (alt.trim() === '') {
          blok.push('');
          j++;
          continue;
        }
        if (!/^[ \t]+/.test(alt)) break;
        blok.push(alt.trim());
        j++;
      }
      i = j - 1;
      deger = blok.join(' ').trim();
    } else {
      deger = tirnakTemizle(kalan);
    }

    if (anahtar === 'name' && deger) name = deger;
    else if (anahtar === 'description' && deger) description = deger;
  }

  return { name, description, govde };
}

function ilkSatirAciklama(govde: string | undefined): string {
  if (!govde) return '';
  for (const ham of govde.split('\n')) {
    const temiz = ham.replace(/^#+\s*/, '').trim();
    if (temiz && !temiz.startsWith('<!--')) {
      return temiz;
    }
  }
  return '';
}

function skillKlasorOku(kok: string, kaynak: 'kullanici' | 'proje'): SkillBilgi[] {
  let girdiler;
  try {
    girdiler = readdirSync(kok, { withFileTypes: true });
  } catch {
    return [];
  }

  const sonuc: SkillBilgi[] = [];
  for (const g of girdiler) {
    if (!g.isDirectory() || g.name.startsWith('.')) continue;
    const dosya = path.join(kok, g.name, 'SKILL.md');
    if (!existsSync(dosya)) continue;
    try {
      const icerik = readFileSync(dosya, 'utf8');
      const fm = frontmatterOku(icerik);
      const ad = tekSatir(fm.name || g.name, 80);
      const aciklama = tekSatir(fm.description || ilkSatirAciklama(fm.govde), ACIKLAMA_SINIRI);
      if (ad) sonuc.push({ ad, aciklama, kaynak });
    } catch {
      // Okunamayan dosya atlanır.
    }
  }
  return sonuc;
}

function komutKlasorOku(kok: string): SkillBilgi[] {
  let girdiler;
  try {
    girdiler = readdirSync(kok, { withFileTypes: true });
  } catch {
    return [];
  }

  const sonuc: SkillBilgi[] = [];
  for (const g of girdiler) {
    if (!g.isFile() || !g.name.endsWith('.md') || g.name.startsWith('.')) continue;
    const dosya = path.join(kok, g.name);
    const ad = g.name.slice(0, -'.md'.length).trim();
    if (!ad) continue;
    try {
      const icerik = readFileSync(dosya, 'utf8');
      const fm = frontmatterOku(icerik);
      const aciklama = tekSatir(fm.description || ilkSatirAciklama(fm.govde), ACIKLAMA_SINIRI);
      sonuc.push({ ad, aciklama, kaynak: 'komut' });
    } catch {
      // Okunamayan komut atlanır.
    }
  }
  return sonuc;
}

/**
 * `claudeHome` altındaki `skills/*\/SKILL.md`, proje skill klasörleri ve
 * `commands/*.md` dosyalarından skill/komut listesini toplar.
 */
export function skilleriOku(claudeHome: string, proje?: string): SkillBilgi[] {
  const harita = new Map<string, SkillBilgi>();

  // Önce kullanıcı skill'leri ve komutları; proje skill'leri aynı ad varsa öne geçer.
  for (const s of komutKlasorOku(path.join(claudeHome, 'commands'))) {
    harita.set(s.ad.toLowerCase(), s);
  }
  for (const s of skillKlasorOku(path.join(claudeHome, 'skills'), 'kullanici')) {
    harita.set(s.ad.toLowerCase(), s);
  }
  if (proje) {
    for (const s of komutKlasorOku(path.join(proje, '.claude', 'commands'))) {
      harita.set(s.ad.toLowerCase(), s);
    }
    for (const s of skillKlasorOku(path.join(proje, '.claude', 'skills'), 'proje')) {
      harita.set(s.ad.toLowerCase(), s);
    }
  }

  return [...harita.values()].sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));
}

export function yetenekleriTopla(secenek: {
  claudeHome: string;
  proje?: string;
  modeller?: YetenekSecenek[];
}): YeteneklerYanit {
  const modeller = secenek.modeller && secenek.modeller.length > 0
    ? secenek.modeller
    : VARSAYILAN_MODELLER;
  return {
    modeller,
    eforlar: VARSAYILAN_EFORLAR,
    modlar: VARSAYILAN_MODLAR,
    skiller: skilleriOku(secenek.claudeHome, secenek.proje),
  };
}
