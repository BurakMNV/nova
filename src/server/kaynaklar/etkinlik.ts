import { createHash, randomUUID } from 'node:crypto';
import type { Etkinlik, EtkinlikPlan, EtkinlikTodoOge, PlanBolum } from '../../shared/model.ts';

export const ETKINLIK_SINIRI = 40;
export const DURUM_ETKINLIK_SINIRI = 20;
export const ARAC_METIN_SINIRI = 4000;
export const FARK_SINIRI = 20_000;
export const DUSUNCE_SINIRI = 2000;
export const WRITE_FARK_SATIR_SINIRI = 400;

/** Metni tek satıra indirger ve en çok `max` karaktere keser. */
export function tekSatir(metin: string, max = 300): string {
  const temiz = metin.replace(/\s+/g, ' ').trim();
  return temiz.length <= max ? temiz : temiz.slice(0, max);
}

/** Satır sonlarını normalleştirir, fazla boş satırı ikiye indirir ve kenar boşluğunu atar; kesmez. */
export function planMetniNorm(metin: string): string {
  return metin.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Başkan cevabı için: satır sonlarını korur, baştaki/sondaki boşluğu atar, en çok `max` karakter. */
export function tamMetin(metin: string, max = 20_000): string {
  const temiz = planMetniNorm(metin);
  return temiz.length <= max ? temiz : temiz.slice(0, max) + '\n\n… (cevap çok uzun, kesildi)';
}

/** Dış API/WS/Durum çıktısında sunucu içi `plan.tamMetin` alanını gizler. */
export function etkinlikDisaAktar(olay: Etkinlik): Etkinlik {
  if (!olay.plan || olay.plan.tamMetin === undefined) return olay;
  const { tamMetin: _tam, ...plan } = olay.plan;
  return { ...olay, plan };
}

/** Düşünce metnini satır sonlarını koruyarak kesin olarak `max` karakter içinde tutar. */
export function dusunceKes(metin: string, max = DUSUNCE_SINIRI): string {
  const temiz = metin.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (temiz.length <= max) return temiz;
  if (max <= 1) return temiz.slice(0, max);
  return temiz.slice(0, max - 1) + '…';
}

/** Araç çıktısını `max` karakter içinde tutar; uzun çıktıda sonunu (hata/özet kısmı) korur. */
export function ciktiKes(metin: string, max = ARAC_METIN_SINIRI): string {
  const temiz = metin.replace(/\r\n/g, '\n').trim();
  if (temiz.length <= max) return temiz;
  if (max <= 2) return temiz.slice(-max);
  return '…\n' + temiz.slice(-(max - 2));
}

/** Başından kesme (girdi ve fark metinleri için). */
function bastanKes(metin: string, max: number): string {
  if (metin.length <= max) return metin;
  if (max <= 1) return metin.slice(0, max);
  return metin.slice(0, max - 1) + '…';
}

function alanOku(girdi: Record<string, unknown> | undefined, anahtar: string): string {
  const deger = girdi?.[anahtar];
  return typeof deger === 'string' ? deger.replace(/\s+/g, ' ').trim() : '';
}

/**
 * Araç çağrısı için kısa ipucu üretir (`Ad: ipucu`).
 * Bash: description ya da command ilk 120; Read/Edit/Write: file_path;
 * Grep: pattern; Agent: description; diğerleri: yalnız araç adı.
 */
export function aracIpucu(ad: string, girdi?: Record<string, unknown>): string {
  let ipucu = '';
  switch (ad) {
    case 'Bash':
      ipucu = alanOku(girdi, 'description') || alanOku(girdi, 'command').slice(0, 120);
      break;
    case 'Read':
    case 'Edit':
    case 'MultiEdit':
    case 'Write':
      ipucu = alanOku(girdi, 'file_path');
      break;
    case 'Grep':
    case 'Glob':
      ipucu = alanOku(girdi, 'pattern');
      break;
    case 'Agent':
      ipucu = alanOku(girdi, 'description');
      break;
    case 'WebFetch':
      ipucu = alanOku(girdi, 'url');
      break;
    case 'WebSearch':
      ipucu = alanOku(girdi, 'query');
      break;
    default:
      return tekSatir(ad, 300);
  }

  return tekSatir(ipucu ? `${ad}: ${ipucu}` : ad, 300);
}

/**
 * Araç satırı için tek satır özet (`arac.ozet`):
 * Bash komutu, dosya yolu, arama deseni vb.
 */
export function aracOzeti(ad: string, girdi?: Record<string, unknown>): string {
  let ozet = '';
  switch (ad) {
    case 'Bash':
      ozet = alanOku(girdi, 'command') || alanOku(girdi, 'description');
      break;
    case 'Read':
    case 'Edit':
    case 'MultiEdit':
    case 'Write':
      ozet = alanOku(girdi, 'file_path');
      break;
    case 'Grep':
    case 'Glob':
      ozet = alanOku(girdi, 'pattern');
      break;
    case 'Agent':
      ozet = alanOku(girdi, 'description') || alanOku(girdi, 'prompt');
      break;
    case 'WebFetch':
      ozet = alanOku(girdi, 'url');
      break;
    case 'WebSearch':
      ozet = alanOku(girdi, 'query');
      break;
    default: {
      if (girdi) {
        for (const v of Object.values(girdi)) {
          if (typeof v === 'string' && v.trim()) {
            ozet = v;
            break;
          }
        }
      }
      break;
    }
  }
  return tekSatir(ozet, 200);
}

/** Araç girdisini okunabilir ve ≤ 4000 kr metne çevirir. */
export function aracGirdisi(ad: string, girdi?: Record<string, unknown>, max = ARAC_METIN_SINIRI): string | undefined {
  if (!girdi || Object.keys(girdi).length === 0) return undefined;
  if (ad === 'Bash' && typeof girdi.command === 'string' && girdi.command.trim()) {
    return bastanKes(girdi.command.replace(/\r\n/g, '\n').trim(), max);
  }
  try {
    const json = JSON.stringify(girdi, null, 2);
    return json ? bastanKes(json, max) : undefined;
  } catch {
    return undefined;
  }
}

/** tool_result içeriğinden düz metin çıkarır (satır sonlarını korur). */
export function blokMetni(icerik: unknown): string {
  if (typeof icerik === 'string') return icerik;
  if (!Array.isArray(icerik)) return '';
  const parcalar: string[] = [];
  for (const oge of icerik) {
    if (oge && typeof oge === 'object' && 'type' in oge && (oge as { type?: unknown }).type === 'text') {
      const t = (oge as { text?: unknown }).text;
      if (typeof t === 'string') parcalar.push(t);
    }
  }
  return parcalar.join('\n');
}

/** Hatalı tool_result içeriğini tek satır özetine çevirir. */
export function hataMetni(icerik: unknown): string {
  return tekSatir(blokMetni(icerik) || 'araç hatası', 300);
}

function satirlaraBol(metin: string): string[] {
  if (metin === '') return [];
  const norm = metin.replace(/\r\n/g, '\n');
  const satirlar = norm.split('\n');
  if (satirlar.length > 0 && satirlar[satirlar.length - 1] === '') {
    satirlar.pop();
  }
  return satirlar;
}

/** İki satır dizisi için birleşik fark gövdesi (` `, `-`, `+` önekli satırlar) üretir. */
function satirFarki(eski: string[], yeni: string[]): string[] {
  let bas = 0;
  while (bas < eski.length && bas < yeni.length && eski[bas] === yeni[bas]) bas++;

  let eskiSon = eski.length;
  let yeniSon = yeni.length;
  while (eskiSon > bas && yeniSon > bas && eski[eskiSon - 1] === yeni[yeniSon - 1]) {
    eskiSon--;
    yeniSon--;
  }

  const ortaEski = eski.slice(bas, eskiSon);
  const ortaYeni = yeni.slice(bas, yeniSon);
  const sonuc: string[] = [];

  for (let i = 0; i < bas; i++) sonuc.push(` ${eski[i]}`);

  if (ortaEski.length * ortaYeni.length <= 200_000 && ortaEski.length > 0 && ortaYeni.length > 0) {
    const m = ortaEski.length;
    const n = ortaYeni.length;
    const dp: Int32Array[] = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      const satir = dp[i]!;
      const alt = dp[i + 1]!;
      const eSatir = ortaEski[i];
      for (let j = n - 1; j >= 0; j--) {
        if (eSatir === ortaYeni[j]) {
          satir[j] = alt[j + 1]! + 1;
        } else {
          const a = alt[j]!;
          const b = satir[j + 1]!;
          satir[j] = a >= b ? a : b;
        }
      }
    }
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (ortaEski[i] === ortaYeni[j]) {
        sonuc.push(` ${ortaEski[i]}`);
        i++;
        j++;
      } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
        sonuc.push(`-${ortaEski[i]}`);
        i++;
      } else {
        sonuc.push(`+${ortaYeni[j]}`);
        j++;
      }
    }
    while (i < m) sonuc.push(`-${ortaEski[i++]}`);
    while (j < n) sonuc.push(`+${ortaYeni[j++]}`);
  } else {
    for (const s of ortaEski) sonuc.push(`-${s}`);
    for (const s of ortaYeni) sonuc.push(`+${s}`);
  }

  for (let i = eskiSon; i < eski.length; i++) sonuc.push(` ${eski[i]}`);
  return sonuc;
}

/**
 * Edit / MultiEdit / Write araç girdilerinden birleşik fark (≤ 20000 kr) üretir.
 * Write: yeni dosyanın ilk 400 satırı `+` ile.
 */
export function farkUret(ad: string, girdi?: Record<string, unknown>, max = FARK_SINIRI): string | undefined {
  if (!girdi) return undefined;
  const dosya = typeof girdi.file_path === 'string' && girdi.file_path.trim()
    ? girdi.file_path.trim()
    : 'dosya';

  if (ad === 'Edit') {
    const oldStr = typeof girdi.old_string === 'string' ? girdi.old_string : undefined;
    const newStr = typeof girdi.new_string === 'string' ? girdi.new_string : undefined;
    if (oldStr === undefined && newStr === undefined) return undefined;
    const eski = satirlaraBol(oldStr ?? '');
    const yeni = satirlaraBol(newStr ?? '');
    const satirlar = [
      `--- a/${dosya}`,
      `+++ b/${dosya}`,
      `@@ -1,${eski.length} +1,${yeni.length} @@`,
      ...satirFarki(eski, yeni),
    ];
    return bastanKes(satirlar.join('\n'), max);
  }

  if (ad === 'MultiEdit') {
    const edits = Array.isArray(girdi.edits) ? girdi.edits : undefined;
    if (!edits || edits.length === 0) return undefined;
    const satirlar = [`--- a/${dosya}`, `+++ b/${dosya}`];
    for (const e of edits) {
      if (!e || typeof e !== 'object') continue;
      const rec = e as Record<string, unknown>;
      const eski = satirlaraBol(typeof rec.old_string === 'string' ? rec.old_string : '');
      const yeni = satirlaraBol(typeof rec.new_string === 'string' ? rec.new_string : '');
      satirlar.push(`@@ -1,${eski.length} +1,${yeni.length} @@`);
      satirlar.push(...satirFarki(eski, yeni));
    }
    return satirlar.length > 2 ? bastanKes(satirlar.join('\n'), max) : undefined;
  }

  if (ad === 'Write') {
    const icerik = typeof girdi.content === 'string' ? girdi.content : undefined;
    if (icerik === undefined) return undefined;
    const tumSatirlar = satirlaraBol(icerik);
    const gorunen = tumSatirlar.slice(0, WRITE_FARK_SATIR_SINIRI);
    const satirlar = [
      '--- /dev/null',
      `+++ b/${dosya}`,
      `@@ -0,0 +1,${gorunen.length} @@`,
      ...gorunen.map((s) => `+${s}`),
    ];
    if (tumSatirlar.length > WRITE_FARK_SATIR_SINIRI) {
      satirlar.push(` ... (+${tumSatirlar.length - WRITE_FARK_SATIR_SINIRI} satır daha)`);
    }
    return bastanKes(satirlar.join('\n'), max);
  }

  return undefined;
}

/** TodoWrite aracının `todos` dizisini sözleşmedeki `todo` biçimine çevirir. */
export function todoCevir(girdi?: Record<string, unknown>): EtkinlikTodoOge[] | undefined {
  if (!girdi || !Array.isArray(girdi.todos)) return undefined;
  const sonuc: EtkinlikTodoOge[] = [];
  for (const oge of girdi.todos) {
    if (!oge || typeof oge !== 'object') continue;
    const rec = oge as Record<string, unknown>;
    const metin = typeof rec.content === 'string' ? tekSatir(rec.content, 200) : '';
    if (!metin) continue;
    let durum: EtkinlikTodoOge['durum'] = 'bekliyor';
    if (rec.status === 'in_progress') durum = 'suruyor';
    else if (rec.status === 'completed') durum = 'bitti';
    sonuc.push({ metin, durum });
  }
  return sonuc;
}

const PLAN_BASLIK_RE = /^#{1,2}[ \t]+(.+?)$/;
const PLAN_NUMARA_RE = /^\d+[.)]\s+(.+?)\s*$/;
const KOD_CITI_AC_RE = /^(`{3,}|~{3,})(.*)$/;

interface PlanBolumDilim extends PlanBolum {
  satirBas: number;
  satirSon: number;
}

function girintiGenisligi(satir: string): number {
  let sutun = 0;
  for (let i = 0; i < satir.length; i++) {
    const ch = satir[i];
    if (ch === ' ') sutun += 1;
    else if (ch === '\t') sutun += 4 - (sutun % 4);
    else break;
  }
  return sutun;
}

function trKatla(metin: string): string {
  return metin
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
}

function planBolumDilimleri(metin: string): { satirlar: string[]; bolumler: PlanBolumDilim[] } {
  const satirlar = metin.replace(/\r\n/g, '\n').split('\n');
  const basliklar: { baslik: string; satir: number }[] = [];
  const numaralar: { baslik: string; satir: number }[] = [];
  let cit: { karakter: '`' | '~'; uzunluk: number } | undefined;

  for (let i = 0; i < satirlar.length; i++) {
    const ham = satirlar[i]!;
    const girinti = girintiGenisligi(ham);
    const kirpBas = ham.trimStart();

    if (cit) {
      if (girinti < 4) {
        const kapRe = cit.karakter === '`' ? /^(`{3,})[ \t]*$/ : /^(~{3,})[ \t]*$/;
        const km = kapRe.exec(kirpBas);
        if (km && km[1]!.length >= cit.uzunluk) {
          cit = undefined;
        }
      }
      continue;
    }

    // 4+ boşluk ya da tab ile girintili kod satırları atlanır.
    if (girinti >= 4) continue;

    const ac = KOD_CITI_AC_RE.exec(kirpBas);
    if (ac) {
      const isaret = ac[1]!;
      const bilgi = ac[2] ?? '';
      const karakter = isaret[0] as '`' | '~';
      if (karakter === '~' || !bilgi.includes('`')) {
        cit = { karakter, uzunluk: isaret.length };
        continue;
      }
    }

    const bm = PLAN_BASLIK_RE.exec(kirpBas);
    if (bm?.[1]) {
      const hamBaslik = bm[1].trimEnd();
      if (!/^#+$/.test(hamBaslik)) {
        const temizBaslik = hamBaslik.replace(/[ \t]+#+$/, '').trim();
        const temiz = tekSatir(temizBaslik, 120);
        if (temiz) basliklar.push({ baslik: temiz, satir: i });
      }
      continue;
    }

    if (girinti <= 2) {
      const nm = PLAN_NUMARA_RE.exec(kirpBas);
      if (nm?.[1]) {
        const temiz = tekSatir(nm[1], 120);
        if (temiz) numaralar.push({ baslik: temiz, satir: i });
      }
    }
  }

  const secilen = basliklar.length > 0 ? basliklar : numaralar;
  const bolumler: PlanBolumDilim[] = secilen.map((oge, idx) => ({
    no: idx + 1,
    baslik: oge.baslik,
    satirBas: oge.satir,
    satirSon: idx + 1 < secilen.length ? secilen[idx + 1]!.satir : satirlar.length,
  }));
  return { satirlar, bolumler };
}

/** Plan metninin SHA-256 hex ilk 12 hanesini hesaplar. */
export function planOzetiHesapla(metin: string): string {
  return createHash('sha256').update(metin, 'utf8').digest('hex').slice(0, 12);
}

/** Plan metninden `#`/`##` başlıklarını, yoksa `1.`/`2)` numaralı satırları çıkarır. */
export function planBolumleriCikar(metin: string): PlanBolum[] {
  return planBolumDilimleri(metin).bolumler.map(({ no, baslik }) => ({ no, baslik }));
}

/** Normalleştirilmiş tam plan metninden `EtkinlikPlan` üretir (`ozet` ve `bolumler` kesilmemiş metinden hesaplanır). */
export function planBilgisiOlustur(
  hamMetin: string,
  durum: EtkinlikPlan['durum'],
): EtkinlikPlan {
  const tam = planMetniNorm(hamMetin);
  const metin = tamMetin(tam);
  return {
    metin,
    ...(tam !== metin ? { tamMetin: tam } : {}),
    durum,
    ozet: planOzetiHesapla(tam),
    bolumler: planBolumleriCikar(tam),
  };
}

/** Plan metninin tamamını ya da numara/ad ile istenen bölümünü döndürür; bulunmazsa `undefined`. */
export function planBolumuOku(
  planMetni: string,
  bolum?: string,
): { baslik: string; metin: string } | undefined {
  const aranan = bolum?.trim();
  if (!aranan) {
    return { baslik: 'Plan', metin: planMetni };
  }
  const { satirlar, bolumler } = planBolumDilimleri(planMetni);
  if (bolumler.length === 0) return undefined;

  let bulunan: PlanBolumDilim | undefined;
  if (/^\d+$/.test(aranan)) {
    const no = Number(aranan);
    bulunan = bolumler.find((b) => b.no === no);
  } else {
    const kucuk = aranan.toLocaleLowerCase('tr');
    bulunan = bolumler.find((b) => b.baslik.toLocaleLowerCase('tr') === kucuk)
      ?? bolumler.find((b) => b.baslik.toLocaleLowerCase('tr').includes(kucuk));
    if (!bulunan) {
      const katli = trKatla(aranan);
      bulunan = bolumler.find((b) => trKatla(b.baslik) === katli)
        ?? bolumler.find((b) => trKatla(b.baslik).includes(katli));
    }
  }
  if (!bulunan) return undefined;
  return {
    baslik: bulunan.baslik,
    metin: satirlar.slice(bulunan.satirBas, bulunan.satirSon).join('\n').trim(),
  };
}

/**
 * Etkinlik listesindeki plan olayını (isteğe bağlı bölümle) tam metinden okur.
 * `olayId` verilirse yalnız o kimlikteki plan olayı aranır; verilmezse bekleyen ya da son plan seçilir.
 */
export function etkinliktenPlanOku(
  etkinlik: readonly Etkinlik[],
  bolum?: string,
  olayId?: string,
): { baslik: string; metin: string } | undefined {
  let secilen: Etkinlik | undefined;
  const arananId = olayId?.trim();
  if (arananId) {
    for (let i = etkinlik.length - 1; i >= 0; i--) {
      const e = etkinlik[i]!;
      if (e.tur === 'plan' && e.id === arananId && (e.plan?.tamMetin || e.plan?.metin)) {
        secilen = e;
        break;
      }
    }
  } else {
    for (let i = etkinlik.length - 1; i >= 0; i--) {
      const e = etkinlik[i]!;
      if (e.tur === 'plan' && (e.plan?.tamMetin || e.plan?.metin) && e.plan?.durum === 'bekliyor') {
        secilen = e;
        break;
      }
    }
    if (!secilen) {
      for (let i = etkinlik.length - 1; i >= 0; i--) {
        const e = etkinlik[i]!;
        if (e.tur === 'plan' && (e.plan?.tamMetin || e.plan?.metin)) {
          secilen = e;
          break;
        }
      }
    }
  }
  const kaynakMetin = secilen?.plan?.tamMetin ?? secilen?.plan?.metin;
  if (!kaynakMetin) return undefined;
  return planBolumuOku(kaynakMetin, bolum);
}

/**
 * Etkinlik listesindeki son tamamlanmış asistan metin olayını döndürür.
 * Listede `sonuc` tur bitiş olayı varsa, son `sonuc`tan sonraki devam eden turun metinlerini atlar.
 */
export function etkinliktenSonYanitOku(
  etkinlik: readonly Etkinlik[],
): { metin: string; olayId: string } | undefined {
  let sonSonucIdx = -1;
  for (let i = etkinlik.length - 1; i >= 0; i--) {
    if (etkinlik[i]!.tur === 'sonuc') {
      sonSonucIdx = i;
      break;
    }
  }
  const baslangic = sonSonucIdx >= 0 ? sonSonucIdx - 1 : etkinlik.length - 1;
  for (let i = baslangic; i >= 0; i--) {
    const e = etkinlik[i]!;
    if (e.tur === 'metin' && e.metin.trim()) {
      return { metin: e.metin, olayId: e.id };
    }
  }
  return undefined;
}

function etkinlikHazirla(yeni: Omit<Etkinlik, 'id'> & { id?: string }): Etkinlik | undefined {
  let metin: string;
  if (yeni.tur === 'metin') {
    metin = tamMetin(yeni.metin);
  } else if (yeni.tur === 'dusunce') {
    metin = dusunceKes(yeni.metin, DUSUNCE_SINIRI);
  } else if (yeni.tur === 'operator') {
    const temiz = tamMetin(yeni.metin, 8000);
    metin = temiz || (yeni.gorsel ? '(görsel)' : '');
  } else if (yeni.tur === 'todo') {
    metin = tekSatir(yeni.metin || 'Yapılacaklar', 300);
  } else {
    metin = tekSatir(yeni.metin, 300);
  }
  if (!metin) return undefined;

  const hazir: Etkinlik = {
    id: yeni.id && yeni.id.trim() ? yeni.id : randomUUID(),
    t: yeni.t,
    tur: yeni.tur,
    metin,
  };
  if (yeni.arac) hazir.arac = { ...yeni.arac };
  if (yeni.fark !== undefined) hazir.fark = bastanKes(yeni.fark, FARK_SINIRI);
  if (yeni.gorsel !== undefined && yeni.gorsel > 0) hazir.gorsel = yeni.gorsel;
  if (yeni.gorunen !== undefined) hazir.gorunen = tamMetin(yeni.gorunen, 8000);
  if (yeni.soruYaniti) hazir.soruYaniti = true;
  if (yeni.todo !== undefined) hazir.todo = yeni.todo.map((t) => ({ ...t }));
  if (yeni.plan) hazir.plan = planBilgisiOlustur(yeni.plan.tamMetin ?? yeni.plan.metin, yeni.plan.durum);
  if (yeni.izin) hazir.izin = { ...yeni.izin };
  if (yeni.model) hazir.model = yeni.model;
  if (yeni.efor) hazir.efor = yeni.efor;
  if (yeni.ajan) hazir.ajan = yeni.ajan;
  if (yeni.yardimci) hazir.yardimci = true;
  return hazir;
}

/** Etkinliği halka tampona ekler (eskiden yeniye, en çok `sinir` kayıt; `sinir = 0` sınırsız). */
export function etkinlikEkle(
  liste: Etkinlik[],
  yeni: Omit<Etkinlik, 'id'> & { id?: string },
  sinir = ETKINLIK_SINIRI,
): Etkinlik | undefined {
  const hazir = etkinlikHazirla(yeni);
  if (!hazir) return undefined;
  liste.push(hazir);
  if (sinir > 0 && liste.length > sinir) {
    liste.splice(0, liste.length - sinir);
  }
  return hazir;
}

/** Aynı `id` varsa yerinde günceller, yoksa sona ekler. */
export function etkinlikGuncelleVeyaEkle(
  liste: Etkinlik[],
  yeni: Omit<Etkinlik, 'id'> & { id?: string },
  sinir = 0,
): Etkinlik | undefined {
  const hazir = etkinlikHazirla(yeni);
  if (!hazir) return undefined;
  const idx = liste.findIndex((e) => e.id === hazir.id);
  if (idx >= 0) {
    liste[idx] = hazir;
    return hazir;
  }
  liste.push(hazir);
  if (sinir > 0 && liste.length > sinir) {
    liste.splice(0, liste.length - sinir);
  }
  return hazir;
}
