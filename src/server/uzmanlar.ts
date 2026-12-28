import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ModelAjani, SkillBilgi, YetenekTuru, YetenekYetkisi } from '../shared/model.ts';
import { tekSatir } from './kaynaklar/etkinlik.ts';

export const HAZIR_KLASOR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'hazir');
export const GOVDE_KARAKTER_SINIRI = 12_000;
export const LIDER_UZMAN_BLOGU_SINIRI = 600;
const ACIKLAMA_SINIRI = 140;

export const UZMAN_SIRASI = ['kasif', 'planci', 'yapici', 'denetci', 'testci', 'arastirmaci'] as const;
export const SKILL_SIRASI = [
  'bilgisayar-teshis',
  'dosya-duzenle',
  'belge-ozetle',
  'tablo-denetle',
  'belge-taslagi',
  'karsilastir',
  'proje-tani',
  'hata-ayikla',
] as const;

const UZMAN_SETI = new Set<string>(UZMAN_SIRASI);

/** `yetki: oku` turlarında Claude SDK'da devre dışı bırakılan yazan/kabuk/alt-ajan araçları. */
export const SALT_OKUMA_YASAK_ARACLAR: readonly string[] = [
  'Bash',
  'Edit',
  'Write',
  'MultiEdit',
  'NotebookEdit',
  'ExitPlanMode',
  'Agent',
  'Task',
  'EnterWorktree',
];

/** `yetki: oku` turlarında `canUseTool` kapısından geçebilen salt okuma araçları (`AskUserQuestion` ayrıca işlenir). */
export const SALT_OKUMA_IZINLI_ARACLAR: ReadonlySet<string> = new Set([
  'Read',
  'Glob',
  'Grep',
  'WebSearch',
  'WebFetch',
  'ToolSearch',
  'LS',
  'ListMcpResourcesTool',
  'ReadMcpResourceTool',
]);

export function saltOkumaAracIzinliMi(arac: string): boolean {
  return SALT_OKUMA_IZINLI_ARACLAR.has(arac);
}

export interface FrontmatterSonuc {
  name?: string;
  description?: string;
  tur?: YetenekTuru;
  yetki?: YetenekYetkisi;
  govde?: string;
}

export interface YetenekKaydi {
  ad: string;
  aciklama: string;
  kaynak: SkillBilgi['kaynak'];
  /** Dosyanın gerçek kökeni: proje komutları güvenilmez sayılır ve Nova hazırlarını ezemez. */
  koken: 'nova' | 'kullanici' | 'proje';
  tur?: YetenekTuru;
  yetki?: YetenekYetkisi;
  dosyaYolu: string;
  klasorYolu: string;
}

export interface IstekCozGirdi {
  metin: string;
  ajan: ModelAjani;
  claudeHome?: string;
  proje?: string;
  /** Yalnız yeni Claude oturumu açılışında (`/orkestra` öneki için). */
  yeniOturum?: boolean;
  hazirKok?: string;
}

export interface IstekCozum {
  gonderilecek: string;
  secilen?: YetenekKaydi;
  saltOkuma: boolean;
  kesildi?: true;
}

const SLASH_ISTEK_RE = /^\/([A-Za-z0-9][A-Za-z0-9._-]{0,79})(?:$|\s+([\s\S]*))/;

const UZMAN_KISA_OZET: Readonly<Record<string, string>> = {
  kasif: 'dosya ve kod akışını haritalar',
  planci: 'işi adımlara ve dosya sahipliğine böler',
  yapici: 'sınırlı değişikliği uygular ve doğrular',
  denetci: 'hata, gerileme ve sözleşme uyumunu inceler',
  testci: 'yalnız test dosyası yazar, kaynak koda dokunmaz',
  arastirmaci: 'dış/yerel belgeleri kanıtla karşılaştırır',
};

function tirnakTemizle(deger: string): string {
  const t = deger.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1);
  }
  return t;
}

/** SKILL.md / komut .md dosyasının YAML frontmatter'ından `name`, `description`, `tur`, `yetki` ve gövdeyi çıkarır. */
export function frontmatterOku(icerik: string): FrontmatterSonuc {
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
  let tur: YetenekTuru | undefined;
  let yetki: YetenekYetkisi | undefined;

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
    else if (anahtar === 'tur') {
      const k = deger.toLowerCase();
      if (k === 'uzman' || k === 'skill') tur = k;
    } else if (anahtar === 'yetki') {
      const k = deger.toLowerCase();
      if (k === 'oku' || k === 'yaz') yetki = k;
    }
  }

  return {
    name,
    description,
    ...(tur ? { tur } : {}),
    ...(yetki ? { yetki } : {}),
    govde,
  };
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

function skillKlasorOku(kok: string, kaynak: 'nova' | 'kullanici' | 'proje'): YetenekKaydi[] {
  let girdiler;
  try {
    girdiler = readdirSync(kok, { withFileTypes: true });
  } catch {
    return [];
  }

  const sonuc: YetenekKaydi[] = [];
  for (const g of girdiler) {
    if (!g.isDirectory() || g.name.startsWith('.')) continue;
    const klasorYolu = path.join(kok, g.name);
    const dosyaYolu = path.join(klasorYolu, 'SKILL.md');
    if (!existsSync(dosyaYolu)) continue;
    try {
      const icerik = readFileSync(dosyaYolu, 'utf8');
      const fm = frontmatterOku(icerik);
      const ad = tekSatir(fm.name || g.name, 80);
      const aciklama = tekSatir(fm.description || ilkSatirAciklama(fm.govde), ACIKLAMA_SINIRI);
      if (!ad) continue;
      const tur: YetenekTuru | undefined = kaynak === 'nova'
        ? (fm.tur ?? (UZMAN_SETI.has(ad.toLowerCase()) ? 'uzman' : 'skill'))
        : kaynak === 'kullanici' ? fm.tur : undefined;
      const yetki: YetenekYetkisi | undefined = kaynak === 'proje'
        ? (fm.yetki === 'oku' ? 'oku' : undefined)
        : fm.yetki;
      sonuc.push({
        ad,
        aciklama,
        kaynak,
        koken: kaynak,
        ...(tur ? { tur } : {}),
        ...(yetki ? { yetki } : {}),
        dosyaYolu,
        klasorYolu,
      });
    } catch {
      // Okunamayan dosya atlanır.
    }
  }
  return sonuc;
}

function komutKlasorOku(kok: string, koken: 'kullanici' | 'proje'): YetenekKaydi[] {
  let girdiler;
  try {
    girdiler = readdirSync(kok, { withFileTypes: true });
  } catch {
    return [];
  }

  const sonuc: YetenekKaydi[] = [];
  for (const g of girdiler) {
    if (!g.isFile() || !g.name.endsWith('.md') || g.name.startsWith('.')) continue;
    const dosyaYolu = path.join(kok, g.name);
    const ad = g.name.slice(0, -'.md'.length).trim();
    if (!ad) continue;
    try {
      const icerik = readFileSync(dosyaYolu, 'utf8');
      const fm = frontmatterOku(icerik);
      const aciklama = tekSatir(fm.description || ilkSatirAciklama(fm.govde), ACIKLAMA_SINIRI);
      const yetki: YetenekYetkisi | undefined = koken === 'proje'
        ? (fm.yetki === 'oku' ? 'oku' : undefined)
        : fm.yetki;
      sonuc.push({
        ad,
        aciklama,
        kaynak: 'komut',
        koken,
        ...(yetki ? { yetki } : {}),
        dosyaYolu,
        klasorYolu: kok,
      });
    } catch {
      // Okunamayan komut atlanır.
    }
  }
  return sonuc;
}

function siraKarsilastir(a: YetenekKaydi, b: YetenekKaydi): number {
  const grup = (k: YetenekKaydi) => (k.kaynak === 'nova' ? (k.tur === 'uzman' ? 0 : 1) : 2);
  const gf = grup(a) - grup(b);
  if (gf !== 0) return gf;
  if (a.kaynak === 'nova' && b.kaynak === 'nova') {
    const sira: readonly string[] = a.tur === 'uzman' ? UZMAN_SIRASI : SKILL_SIRASI;
    const ia = sira.indexOf(a.ad.toLowerCase());
    const ib = sira.indexOf(b.ad.toLowerCase());
    if (ia >= 0 && ib >= 0 && ia !== ib) return ia - ib;
    if (ia >= 0 && ib < 0) return -1;
    if (ib >= 0 && ia < 0) return 1;
  }
  return a.ad.localeCompare(b.ad, 'tr');
}

/** `src/server/hazir/` altındaki Nova hazır uzman ve skill kayıtlarını sıralı döndürür. */
export function hazirYetenekleriOku(hazirKok = HAZIR_KLASOR): YetenekKaydi[] {
  return skillKlasorOku(hazirKok, 'nova').sort(siraKarsilastir);
}

/**
 * Öncelik sırası: kullanıcının kendi klasörü (`claudeHome`) > Nova hazır (`hazirKok`) > proje klasörü (güvenilmez).
 * Listenin başında Nova hazır uzmanlar, ardından Nova hazır skill'ler, sonra diğerleri yer alır.
 */
export function yetenekleriListele(
  claudeHome?: string,
  proje?: string,
  hazirKok = HAZIR_KLASOR,
): YetenekKaydi[] {
  const harita = new Map<string, YetenekKaydi>();

  if (proje) {
    for (const s of komutKlasorOku(path.join(proje, '.claude', 'commands'), 'proje')) {
      harita.set(s.ad.toLowerCase(), s);
    }
    for (const s of skillKlasorOku(path.join(proje, '.claude', 'skills'), 'proje')) {
      harita.set(s.ad.toLowerCase(), s);
    }
  }

  for (const s of skillKlasorOku(hazirKok, 'nova')) {
    harita.set(s.ad.toLowerCase(), s);
  }

  if (claudeHome) {
    for (const s of komutKlasorOku(path.join(claudeHome, 'commands'), 'kullanici')) {
      harita.set(s.ad.toLowerCase(), s);
    }
    for (const s of skillKlasorOku(path.join(claudeHome, 'skills'), 'kullanici')) {
      harita.set(s.ad.toLowerCase(), s);
    }
  }

  return [...harita.values()].sort(siraKarsilastir);
}

export function yetenekBilgisineCevir(kayit: YetenekKaydi): SkillBilgi {
  return {
    ad: kayit.ad,
    aciklama: kayit.aciklama,
    kaynak: kayit.kaynak,
    ...(kayit.tur ? { tur: kayit.tur } : {}),
    ...(kayit.yetki ? { yetki: kayit.yetki } : {}),
  };
}

/** Kullanıcının kendi `claudeHome` klasöründe `orkestra` skill'i veya komutu tanımlı mı? */
export function kullanicidaOrkestraVarMi(claudeHome?: string): boolean {
  if (!claudeHome) return false;
  return (
    existsSync(path.join(claudeHome, 'skills', 'orkestra', 'SKILL.md')) ||
    existsSync(path.join(claudeHome, 'commands', 'orkestra.md'))
  );
}

/**
 * `/ad istek` biçimindeki mesajları tek yerden çözer:
 * - Claude + kullanıcının/projenin kendi skill'i: ham geçer.
 * - Nova hazırları her sağlayıcıda, kullanıcı/proje skill'i GPT/Gemini'de: gövde (≤ 12.000 kr) + klasör yolu öne eklenir.
 * - Yeni Claude oturumunda `/orkestra` öneki yalnız skill kullanıcıda varsa ve hazır uzman/komut seçilmemişse eklenir.
 */
export function istekCoz(girdi: IstekCozGirdi): IstekCozum {
  const ham = girdi.metin.trim();
  if (!ham) return { gonderilecek: '', saltOkuma: false };

  const eslesme = SLASH_ISTEK_RE.exec(ham);
  if (eslesme) {
    const ad = eslesme[1]!.toLowerCase();
    const kalanIstek = (eslesme[2] ?? '').trim();
    const secilen = yetenekleriListele(girdi.claudeHome, girdi.proje, girdi.hazirKok)
      .find((k) => k.ad.toLowerCase() === ad);

    if (!secilen) {
      return { gonderilecek: ham, saltOkuma: false };
    }

    const saltOkuma = secilen.yetki === 'oku';
    if (girdi.ajan === 'claude' && secilen.kaynak !== 'nova') {
      return { gonderilecek: ham, secilen, saltOkuma };
    }

    let hamGovde = '';
    try {
      const icerik = readFileSync(secilen.dosyaYolu, 'utf8');
      hamGovde = (frontmatterOku(icerik).govde ?? '').trim();
    } catch {
      return { gonderilecek: ham, secilen, saltOkuma };
    }

    let govde = hamGovde;
    let kesildi = false;
    if (govde.length > GOVDE_KARAKTER_SINIRI) {
      govde = govde.slice(0, GOVDE_KARAKTER_SINIRI).replace(/[\uD800-\uDBFF]$/u, '');
      kesildi = true;
    }

    const rolEtiketi = secilen.tur === 'uzman' ? 'Seçilen uzman' : 'Seçilen skill';
    const yetkiNotu = saltOkuma ? ' (yetki: oku — salt okunur)' : '';
    const kesilmeNotu = kesildi
      ? `\n\n[Not: Yönerge gövdesi ${GOVDE_KARAKTER_SINIRI} karakter sınırında kesildi; tamamı için klasördeki SKILL.md dosyasını okuyabilirsin.]`
      : '';

    const gonderilecek = [
      `${rolEtiketi}: /${secilen.ad}${yetkiNotu}`,
      ...(secilen.kaynak === 'nova' ? [] : [`Klasör: ${secilen.klasorYolu}`]),
      '',
      govde + kesilmeNotu,
      '',
      'Kullanıcı isteği:',
      kalanIstek || 'İlgili proje veya gönderilen ek üzerinde seçilen yönergeyi uygula.',
    ].join('\n');

    return {
      gonderilecek,
      secilen,
      saltOkuma,
      ...(kesildi ? { kesildi: true as const } : {}),
    };
  }

  if (girdi.yeniOturum && girdi.ajan === 'claude' && !ham.startsWith('/') && kullanicidaOrkestraVarMi(girdi.claudeHome)) {
    return { gonderilecek: `/orkestra ${ham}`, saltOkuma: false };
  }

  return { gonderilecek: ham, saltOkuma: false };
}

/** İşçi dağıtan lider briefine eklenen kısa uzman listesi (en çok 600 karakter). */
export function liderUzmanBlogu(hazirKok = HAZIR_KLASOR): string {
  const uzmanlar = hazirYetenekleriOku(hazirKok).filter((u) => u.tur === 'uzman');
  if (!uzmanlar.length) return '';
  const satirlar = [
    'Hazır uzmanlar (işçi briefinde rol ve yetkiyi belirt; oku yetkili yazamaz):',
    ...uzmanlar.map((u) => {
      const kisa = UZMAN_KISA_OZET[u.ad.toLowerCase()] ?? tekSatir(u.aciklama, 52);
      const yetki = u.yetki ?? 'yaz';
      return `- /${u.ad} (${yetki}): ${kisa}`;
    }),
  ];
  const blok = satirlar.join('\n');
  if (blok.length <= LIDER_UZMAN_BLOGU_SINIRI) return blok;
  return blok.slice(0, LIDER_UZMAN_BLOGU_SINIRI - 1).replace(/[\uD800-\uDBFF]$/u, '') + '…';
}
