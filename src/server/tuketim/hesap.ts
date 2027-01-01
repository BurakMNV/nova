export const saglayiciAdlari = ['claude', 'gpt', 'gemini'] as const;
export const aralikAdlari = ['bugun', '7', '30'] as const;
export type Saglayici = typeof saglayiciAdlari[number];
export type AralikAdi = typeof aralikAdlari[number];

export interface Tokenler {
  girdi: number;
  cikti: number;
  onbellekOkuma: number;
  onbellekYazma: number;
}

export interface TuketimKaydi extends Tokenler {
  id: string;
  t: number;
  model: string;
  proje: string;
  oturumId?: string;
}

export interface SeritIsi {
  id: string;
  ajan: 'claude' | 'gpt' | 'neon';
  bas: number;
  bit?: number;
  oturumId?: string;
}

export interface GeminiKaydi extends TuketimKaydi {
  isId?: string;
}

type SaglayiciTablosu<T> = Record<Saglayici, T>;
type SaglayiciOzeti = Tokenler & { toplam: number; istek: number; veriBasi: string };
type ProjeOzeti = SaglayiciTablosu<number> & { ad: string; toplam: number };
type ModelOzeti = Tokenler & { model: string; saglayici: Saglayici; toplam: number };

export interface Tarama {
  durum: 'hazir' | 'taraniyor' | 'hata';
  islenen: number;
  toplam: number;
}

export const bosToken = (): Tokenler => ({ girdi: 0, cikti: 0, onbellekOkuma: 0, onbellekYazma: 0 });
export const toplam = (k: Tokenler): number => k.girdi + k.cikti + k.onbellekOkuma + k.onbellekYazma;
export const yeniIslenen = (k: Tokenler): number => k.girdi + k.cikti + k.onbellekYazma;
const bosGun = () => ({ claude: null, gpt: null, gemini: null });
const bosProje = (ad: string): ProjeOzeti => ({ ad, claude: 0, gpt: 0, gemini: 0, toplam: 0 });

function ekle(hedef: Tokenler, k: Tokenler): void {
  hedef.girdi += k.girdi;
  hedef.cikti += k.cikti;
  hedef.onbellekOkuma += k.onbellekOkuma;
  hedef.onbellekYazma += k.onbellekYazma;
}

export function gunAdi(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function aralik(ad: AralikAdi, simdi: number) {
  const bas = new Date(simdi);
  bas.setHours(0, 0, 0, 0);
  bas.setDate(bas.getDate() - (ad === 'bugun' ? 0 : Number(ad) - 1));
  return { ad, bas: bas.toISOString(), bit: new Date(simdi).toISOString() };
}

function kazanc(isler: readonly SeritIsi[], gemini: readonly GeminiKaydi[], gpt: readonly TuketimKaydi[], bas: number, bit: number) {
  const eslesenIsler = new Set<string>();
  const gptOturumlari = new Set<string>();
  const araliklar: { bas: number; bit: number }[] = [];
  const gosterilecek: { id: string; ajan: SeritIsi['ajan']; gorev: string; basladi: string; bitti: string }[] = [];
  let sureyiBilinmeyen = 0;
  let toplamIsMs = 0;
  for (const is of isler) {
    if (is.bas > bit) continue;
    if (is.bit === undefined || is.bit < is.bas) {
      if (is.bas >= bas) sureyiBilinmeyen++;
      // Bitişi bilinmeyen iş süre hesabına girmez, ama kesin oturumu biliniyorsa arkaToken'a sayılır.
      eslesenIsler.add(is.id);
      if (is.ajan === 'gpt' && is.oturumId) gptOturumlari.add(is.oturumId);
      continue;
    }
    const ilk = Math.max(bas, is.bas);
    const son = Math.min(bit, is.bit);
    // Tam aralık başında biten iş önceki güne aittir.
    if (son < ilk || is.bit < bas || (is.bit === bas && is.bas < bas)) continue;
    toplamIsMs += son - ilk;
    araliklar.push({ bas: ilk, bit: son });
    eslesenIsler.add(is.id);
    if (is.ajan === 'gpt' && is.oturumId) gptOturumlari.add(is.oturumId);
    // Görev ve rapor metni bu uçta taşınmaz.
    gosterilecek.push({ id: is.id, ajan: is.ajan, gorev: 'Şerit işi', basladi: new Date(ilk).toISOString(), bitti: new Date(son).toISOString() });
  }
  araliklar.sort((a, b) => a.bas - b.bas);
  let kaplananMs = 0;
  let son = bas;
  for (const a of araliklar) {
    kaplananMs += Math.max(0, a.bit - Math.max(son, a.bas));
    son = Math.max(son, a.bit);
  }
  let arkaToken: number | null = null;
  for (const k of gemini) {
    if (k.isId && eslesenIsler.has(k.isId) && k.t >= bas && k.t <= bit) arkaToken = (arkaToken ?? 0) + toplam(k);
  }
  const eslesmeyenGpt = new Set<string>();
  for (const k of gpt) {
    if (k.t < bas || k.t > bit) continue;
    if (k.oturumId && gptOturumlari.has(k.oturumId)) arkaToken = (arkaToken ?? 0) + toplam(k);
    else if (k.oturumId) eslesmeyenGpt.add(k.oturumId);
  }
  gosterilecek.sort((a, b) => b.bitti.localeCompare(a.bitti));
  return {
    ozet: { isSayisi: araliklar.length, toplamIsMs, kaplananMs, ortusenMs: toplamIsMs - kaplananMs,
      sureyiBilinmeyen, arkaToken, isler: gosterilecek.slice(0, 50) },
    eslesmeyenGptOturumu: eslesmeyenGpt.size,
  };
}

export const kapsamNotlari = [
  'Claude alt ajanları dahildir; Codex yalnız erişilebilen yerel oturumları kapsar.',
  'Gemini yalnız bulunan şerit kayıtlarını kapsar; etkileşimli oturumlar ve daha önce ezilmiş şeritler eksiktir.',
  'Arka ajan tokenı, oturum kimliği eşleşen GPT ve Gemini şeritlerini kapsar.',
];

function projeleriSirala(harita: Map<string, ProjeOzeti>): ProjeOzeti[] {
  const sira = [...harita.values()].sort((a, b) => b.toplam - a.toplam || a.ad.localeCompare(b.ad));
  const ilk = sira.slice(0, 12);
  if (sira.length > 12) {
    const diger = bosProje('Diğer');
    for (const p of sira.slice(12)) {
      for (const s of saglayiciAdlari) diger[s] += p[s];
      diger.toplam += p.toplam;
    }
    ilk.push(diger);
  }
  return ilk;
}

export function ozetle(ad: AralikAdi, simdi: number, kayitlar: SaglayiciTablosu<readonly TuketimKaydi[]>,
  isler: readonly SeritIsi[], gemini: readonly GeminiKaydi[], notlar = kapsamNotlari) {
  const secim = aralik(ad, simdi);
  const bas = Date.parse(secim.bas);
  const saglayicilar: SaglayiciTablosu<SaglayiciOzeti | null> = bosGun();
  const gunler = new Map<string, SaglayiciTablosu<number | null> & { gun: string }>();
  const gunlerYeni = new Map<string, SaglayiciTablosu<number | null> & { gun: string }>();
  const projeler = new Map<string, ProjeOzeti>();
  const projelerYeni = new Map<string, ProjeOzeti>();
  const modeller = new Map<string, ModelOzeti>();
  const sonGun = gunAdi(simdi);
  const d = new Date(bas);
  d.setHours(12, 0, 0, 0);
  for (let sayac = 0; sayac < 40; sayac++) {
    const gun = gunAdi(d.getTime());
    gunler.set(gun, { gun, ...bosGun() });
    gunlerYeni.set(gun, { gun, ...bosGun() });
    if (gun >= sonGun) break;
    d.setDate(d.getDate() + 1);
  }
  for (const saglayici of saglayiciAdlari) {
    const ozet = { ...bosToken(), toplam: 0, istek: 0, veriBasi: '' };
    let ilk = Infinity;
    for (const k of kayitlar[saglayici]) {
      if (k.t > simdi || k.t < bas) continue;
      ilk = Math.min(ilk, k.t);
      const adet = toplam(k);
      const yeniAdet = yeniIslenen(k);
      ekle(ozet, k);
      ozet.toplam += adet;
      ozet.istek++;
      const gunKey = gunAdi(k.t);
      const gun = gunler.get(gunKey);
      if (gun) gun[saglayici] = (gun[saglayici] ?? 0) + adet;
      const gunY = gunlerYeni.get(gunKey);
      if (gunY) gunY[saglayici] = (gunY[saglayici] ?? 0) + yeniAdet;
      const proje = projeler.get(k.proje) ?? bosProje(k.proje);
      proje[saglayici] += adet;
      proje.toplam += adet;
      projeler.set(k.proje, proje);
      const projeY = projelerYeni.get(k.proje) ?? bosProje(k.proje);
      projeY[saglayici] += yeniAdet;
      projeY.toplam += yeniAdet;
      projelerYeni.set(k.proje, projeY);
      const anahtar = `${saglayici}:${k.model}`;
      const model = modeller.get(anahtar) ?? { ...bosToken(), model: k.model, saglayici, toplam: 0 };
      ekle(model, k);
      model.toplam += adet;
      modeller.set(anahtar, model);
    }
    if (ozet.istek > 0) saglayicilar[saglayici] = { ...ozet, veriBasi: new Date(ilk).toISOString() };
  }
  const kazancSonuc = kazanc(isler, gemini, kayitlar.gpt, bas, simdi);
  const sonNotlar = kazancSonuc.eslesmeyenGptOturumu > 0
    ? [...notlar, `${kazancSonuc.eslesmeyenGptOturumu} GPT oturumu şerit işiyle eşleşmediği için arka ajan tokenına katılmadı.`]
    : [...notlar];
  return { aralik: secim, saglayicilar, gunler: [...gunler.values()], gunlerYeni: [...gunlerYeni.values()],
    projeler: projeleriSirala(projeler), projelerYeni: projeleriSirala(projelerYeni),
    modeller: [...modeller.values()].sort((a, b) => b.toplam - a.toplam || a.model.localeCompare(b.model)),
    kazanc: kazancSonuc.ozet, notlar: sonNotlar };
}

export type TuketimOzeti = ReturnType<typeof ozetle>;
