import { afterEach, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error Tarayıcı modülü, sunucuya bağlı değildir.
import { baloncukKur, sayfayaSig, bosKartKonumu, gorevAnalizi, serbestKonum, serbestOran, yiginUstundeMi } from '../public/baloncuk.js';

// Kart kutusunun davranışını denemek için en küçük sahte DOM.
class El {
  tag: string; children: El[] = []; parent?: El; className = ''; hidden = false; _text = '';
  dataset: Record<string, string> = {}; attrs = new Map<string, string>(); dinleyici = new Map<string, (e?: any) => void>();
  style: Record<string, any> = { setProperty() {}, removeProperty(a: string) { delete this[a]; } };
  offsetWidth = 300; offsetHeight = 120; title = '';
  get parentElement() { return this.parent; }
  after(e: El) { const p = this.parent!; const i = p.children.indexOf(this); e.remove(); e.parent = p; p.children.splice(i + 1, 0, e); }
  getBoundingClientRect() { return { left: parseFloat(this.style.left) || 900, top: parseFloat(this.style.top) || 80, width: 300, height: 120 }; }
  setPointerCapture() {}
  removeEventListener(t: string) { this.dinleyici.delete(t); }
  olay(t: string, e: any = {}) { this.dinleyici.get(t)?.({ isPrimary: true, button: 0, pointerId: 1, target: { closest: () => null }, stopPropagation() {}, preventDefault() {}, ...e }); }
  onclick?: () => void;
  constructor(tag: string) { this.tag = tag; }
  get textContent(): string { return this.tag === '#text' ? this._text : this.children.map((c) => c.textContent).join(''); }
  set textContent(v: string) {
    this.children = [];
    const t = new El('#text'); t._text = String(v); t.parent = this; this.children.push(t);
  }
  get kizlar() { return this.children.filter((c) => c.tag !== '#text'); }
  get childElementCount() { return this.kizlar.length; }
  get lastElementChild() { return this.kizlar.at(-1); }
  append(...ek: El[]) { for (const e of ek) { e.remove(); e.parent = this; this.children.push(e); } }
  prepend(e: El) { e.remove(); e.parent = this; this.children.unshift(e); }
  insertBefore(e: El, ref: El | null) {
    e.remove(); e.parent = this;
    const i = ref ? this.children.indexOf(ref) : -1;
    if (i < 0) this.children.push(e); else this.children.splice(i, 0, e);
  }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = undefined; }
  setAttribute(a: string, v: string) { this.attrs.set(a, String(v)); }
  getAttribute(a: string) { return this.attrs.get(a) ?? null; }
  toggleAttribute(a: string, f?: boolean) { const on = f ?? !this.attrs.has(a); if (on) this.attrs.set(a, ''); else this.attrs.delete(a); return on; }
  removeAttribute(a: string) { this.attrs.delete(a); }
  addEventListener(t: string, fn: (e?: any) => void) { this.dinleyici.set(t, fn); }
  click() { (this.dinleyici.get('click') ?? this.onclick)?.(); }
  focus() {}
  contains(e: unknown): boolean { return e === this || this.children.some((c) => c.contains(e)); }
  tum(): El[] { return this.children.flatMap((c) => [c, ...c.tum()]); }
  querySelector(s: string): El | null {
    return this.tum().find((e) => /^[a-z]+$/.test(s) ? e.tag === s : s.startsWith('.') ? e.className.split(' ').includes(s.slice(1))
      : e.attrs.has(s.slice(1, -1))) ?? null;
  }
}

let kutu: El, liste: El, ac: El, gizli: El, govde: El;
let depo: Map<string, string>;
// Sürükleme hareketi belgeden dinlenir: kart serbest katmana taşınınca işaretçi yakalaması düşer.
const belgeKur = () => Object.assign(new El('#document'), { createElement: (t: string) => new El(t), createElementNS: (_ns: string, t: string) => new El(t), activeElement: null });
const belge = () => (globalThis as unknown as { document: El }).document;
const kartlar = () => liste.children as [El, ...El[]];
const dugmeler = (k: El) => k.tum().filter((e) => e.tag === 'button');
beforeEach(() => {
  Object.assign(globalThis, {
    document: belgeKur(),
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: (k: string) => depo.get(k) ?? null, setItem: (k: string, v: string) => { depo.set(k, v); } },
    innerWidth: 1300, innerHeight: 800,
  });
  depo ??= new Map();
  govde = new El('body');
  kutu = new El('aside');
  govde.append(kutu);
  const menu = new El('div');
  ac = new El('button'); ac.setAttribute('aria-expanded', 'true');
  gizli = new El('button'); gizli.setAttribute('data-gizli', ''); gizli.hidden = true;
  const analiz = new El('button'); analiz.setAttribute('aria-pressed', 'false');
  menu.append(ac, gizli, analiz);
  liste = new El('section');
  kutu.append(menu, liste);
});
afterEach(() => { for (const k of ['document', 'matchMedia', 'localStorage', 'innerWidth', 'innerHeight']) delete (globalThis as Record<string, unknown>)[k]; });

function kur() {
  const acilan: string[] = [];
  const b = baloncukKur({ kutu, temizle: (s: string) => s, kararAc() {}, isAc: (id: string) => { acilan.push(id); }, raporAc() {}, hedefAc() {} });
  b.guncelle([], []);
  return { b, acilan };
}

describe('Nova sohbet kartı', () => {
  it('dar ekranda gelen işler ve Nova yanıtları kart yığınını kendiliğinden açmaz', () => {
    Object.assign(globalThis, { matchMedia: () => ({ matches: true }) });
    const { b } = kur();
    expect(liste.hidden).toBe(true);
    b.guncelle([{ id: 'is1', durum: 'calisiyor', ajan: 'gpt', gorev: 'Güncelle' }], []);
    expect(liste.hidden).toBe(true);
    b.goster({ baslik: 'Nova', metin: 'Bir yanıt', sohbet: { proje: '/p/a' } });
    expect(liste.hidden).toBe(true);
    ac.click();
    expect(ac.getAttribute('aria-expanded')).toBe('true');
    expect(liste.hidden).toBe(false);
    b.goster({ baslik: 'Nova', metin: 'İkinci yanıt', sohbet: { proje: '/p/a' } });
    expect(liste.hidden).toBe(false);
  });

  it('her yanıt ayrı kart açmaz; sohbet başına tek kart, projeye göre yan yana', () => {
    const { b, acilan } = kur();
    const s1 = { proje: '/p/kuafor', isId: 'i1', baslik: 'Randevu' };
    b.goster({ baslik: 'Nova', metin: 'Bir', sohbet: s1 });
    b.goster({ baslik: 'Nova', metin: 'İki', sohbet: s1 });
    b.goster({ baslik: 'Nova · Yerel', metin: 'Sesi kıstım', sohbet: s1 });
    expect(kartlar()).toHaveLength(1);
    expect(kartlar()[0].dataset.tip).toBe('sohbet');
    expect(kartlar()[0].textContent).toContain('Nova · kuafor · Randevu');
    expect(kartlar()[0].textContent).toContain('3');
    expect(kartlar()[0].textContent).toContain('Yerel · Sesi kıstım');
    expect(kartlar()[0].textContent).not.toContain('Bir');
    // Başka projede yeni sohbet, sonra ilk projenin başka sohbeti: aynı proje kartları yan yana.
    b.goster({ baslik: 'Nova', metin: 'Site', sohbet: { proje: '/p/site' } });
    b.goster({ baslik: 'Nova', metin: 'Fatura', sohbet: { proje: '/p/kuafor', sessionId: 's9' } });
    expect(kartlar().map((k) => k.kizlar[0]?.kizlar[0]?.textContent)).toEqual(['Nova · kuafor', 'Nova · kuafor · Randevu', 'Nova · site']);
    expect(ac.textContent).toBe('3 kart');
    // Aç: tüm mesajlar görünür, Küçült ile tek satıra döner; sohbete git o işi açar.
    const ilk = kartlar().find((k) => k.textContent.includes('Randevu'))!;
    dugmeler(ilk).find((d) => d.textContent === 'Aç')!.click();
    const acik = kartlar().find((k) => k.textContent.includes('Randevu'))!;
    expect(acik.textContent).toContain('Bir');
    expect(acik.textContent).toContain('İki');
    dugmeler(acik).find((d) => d.textContent === 'Sohbete git')!.click();
    expect(acilan).toEqual(['i1']);
  });

  it('gizlenen sohbet kartı yeni yanıtla geri açılmaz, gizli düğmesiyle geri gelir', () => {
    const { b } = kur();
    const s = { proje: '/p/a', isId: 'i1' };
    b.goster({ baslik: 'Nova', metin: 'Bir', sohbet: s });
    dugmeler(kartlar()[0]).find((d) => d.getAttribute('aria-label') === 'Sohbet kartını gizle')!.click();
    expect(kartlar()).toHaveLength(0);
    expect(gizli.hidden).toBe(false);
    expect(gizli.textContent).toBe('1 gizli');
    expect(kutu.hidden).toBe(false);
    b.goster({ baslik: 'Nova', metin: 'İki', sohbet: s });
    expect(kartlar()).toHaveLength(0);
    gizli.click();
    expect(kartlar()).toHaveLength(1);
    expect(kartlar()[0].textContent).toContain('İki');
    expect(gizli.hidden).toBe(true);
  });

  it('ajanın ham komut satırı çıktısı kartta sade satır olur', () => {
    const { b } = kur();
    const is = { id: 'g1', ajan: 'gpt', durum: 'calisiyor', gorev: 'merhaba.txt yaz', proje: '/p/a' };
    b.guncelle([is], []);
    const ham = 'Reading additional input from stdin...\nOpenAI Codex v0.177.1\n--------\nworkdir: C:/work/x\n--------\nuser\n## Notes vault\n- gizli not';
    b.guncelle([{ ...is, durum: 'hata', etkinlik: [{ tur: 'hata', metin: ham }] }], []);
    expect(kartlar()[0].textContent).toContain('GPT · Kontrol gerekli');
    expect(kartlar()[0].textContent).toContain('Codex işi rapor vermeden durdu.');
    expect(kartlar()[0].textContent).not.toMatch(/Notes vault|Reading additional/);
  });

  it('grafik ya da panel düğmesi olan kartlar ayrı kalır', () => {
    const { b } = kur();
    const s = { proje: '/p/a' };
    b.goster({ baslik: 'Kıyas', metin: 'Ölçüm', veriler: [{ etiket: 'A', deger: 1 }], sohbet: s });
    b.goster({ baslik: 'Kontrol', metin: 'Ayarları aç', hedef: 'ayarlar', sohbet: s });
    b.goster({ baslik: 'Nova', metin: 'Düz yanıt', sohbet: s });
    expect(kartlar().map((k) => k.dataset.tip).sort()).toEqual(['alice', 'grafik', 'sohbet']);
  });

  it('uzun iş sürerken sohbet kartında ne yapıldığı görünür, yanıt gelince kalkar', () => {
    const { b } = kur();
    const s = { proje: '/p/a', isId: 'i1' };
    b.ilerleme(s, 'Ajanların limitlerini kontrol ediyorum');
    expect(kartlar()).toHaveLength(1);
    expect(kartlar()[0].textContent).toContain('Ajanların limitlerini kontrol ediyorum…');
    b.ilerleme(s, '');
    expect(kartlar()).toHaveLength(0);
    b.ilerleme(s, 'Dosyalara bakıyorum');
    b.goster({ baslik: 'Nova', metin: 'Üç dosya var.', sohbet: s });
    expect(kartlar()[0].textContent).toContain('Üç dosya var.');
    expect(kartlar()[0].textContent).not.toContain('bakıyorum');
    // Boş ilerleme, kartı olmayan sohbette kart açmaz.
    b.ilerleme({ proje: '/p/b' }, '');
    expect(kartlar()).toHaveLength(1);
  });
});

describe('Kartlar tek tek taşınır', () => {
  const serbestKap = () => govde.querySelector('.balon-serbest')!;
  const surukle = (k: El, x: number, y: number) => {
    const ust = k.querySelector('header')!;
    ust.olay('pointerdown', { clientX: 910, clientY: 90 });
    belge().olay('pointermove', { clientX: 912, clientY: 91 });
    belge().olay('pointermove', { clientX: x, clientY: y });
    belge().olay('pointerup', { clientX: x, clientY: y });
    expect(belge().dinleyici.has('pointermove')).toBe(false);
  };
  beforeEach(() => { depo = new Map(); });

  it('başlıktan sürüklenen kart yığından çıkar, diğerleri yerinde kalır, konum hatırlanır', () => {
    const { b } = kur();
    b.goster({ baslik: 'Kontrol', metin: 'Ayarları aç', hedef: 'ayarlar' });
    b.goster({ baslik: 'Nova', metin: 'Selam', sohbet: { proje: '/p/a' } });
    expect(kartlar()).toHaveLength(2);
    const tasinan = kartlar()[1]!;
    surukle(tasinan, 210, 310);
    expect(kartlar()).toHaveLength(1);
    expect(serbestKap().kizlar).toEqual([tasinan]);
    expect('serbest' in tasinan.dataset).toBe(true);
    expect(tasinan.style.left).toBe('200px');
    expect(tasinan.style.top).toBe('300px');
    expect(JSON.parse(depo.get('alice-balon-yer-v1')!)).toHaveProperty(tasinan.dataset.balonId!);
    // Panel yeniden açılınca kart aynı yerde başlar.
    govde = new El('body'); kutu.remove(); govde.append(kutu);
    for (const k of [...liste.children]) k.remove();
    const { b: b2 } = kur();
    b2.goster({ baslik: 'Kontrol', metin: 'Ayarları aç', hedef: 'ayarlar' });
    b2.goster({ baslik: 'Nova', metin: 'Selam', sohbet: { proje: '/p/a' } });
    expect(serbestKap().kizlar).toHaveLength(1);
    expect(serbestKap().kizlar[0]!.style.left).toBe('200px');
  });

  it('küçük kıpırdama kartı yığından koparmaz; çift tık yığına döndürür', () => {
    const { b } = kur();
    b.goster({ baslik: 'Kontrol', metin: 'Ayarları aç', hedef: 'ayarlar' });
    const kart = kartlar()[0];
    const ust = kart.querySelector('header')!;
    ust.olay('pointerdown', { clientX: 910, clientY: 90 });
    belge().olay('pointermove', { clientX: 912, clientY: 92 });
    belge().olay('pointerup', { clientX: 912, clientY: 92 });
    expect(kartlar()).toEqual([kart]);
    surukle(kart, 400, 400);
    expect(kartlar()).toHaveLength(0);
    ust.olay('dblclick');
    expect(kartlar()).toEqual([kart]);
    expect('serbest' in kart.dataset).toBe(false);
    expect(kart.style.left).toBeUndefined();
  });

  it('serbest kart başka kartın üstüne binmez, en yakın boş yana kayar', () => {
    const { b } = kur();
    b.goster({ baslik: 'Kontrol', metin: 'Ayarları aç', hedef: 'ayarlar' });
    b.goster({ baslik: 'Nova', metin: 'Selam', sohbet: { proje: '/p/a' } });
    b.goster({ baslik: 'Nova', metin: 'Merhaba', sohbet: { proje: '/p/b' } });
    const [a, c] = [kartlar()[0]!, kartlar()[1]!];
    surukle(a, 210, 310);
    surukle(c, 260, 330);
    expect(serbestKap().kizlar).toHaveLength(2);
    expect([a.style.left, a.style.top]).toEqual(['200px', '300px']);
    expect([c.style.left, c.style.top]).toEqual(['250px', '430px']);
  });

  it('yığının üstüne bırakılan kart yığındaki yerine döner', () => {
    const { b } = kur();
    b.goster({ baslik: 'Kontrol', metin: 'Ayarları aç', hedef: 'ayarlar' });
    b.goster({ baslik: 'Nova', metin: 'Selam', sohbet: { proje: '/p/a' } });
    const kart = kartlar()[1]!;
    surukle(kart, 400, 400);
    expect(kartlar()).toHaveLength(1);
    // Yığının üstüne gelince bırakma yeri belli olur.
    const ust = kart.querySelector('header')!;
    ust.olay('pointerdown', { clientX: 410, clientY: 400 });
    belge().olay('pointermove', { clientX: 420, clientY: 410 });
    belge().olay('pointermove', { clientX: 950, clientY: 120 });
    expect(kutu.getAttribute('data-birak')).toBe('');
    belge().olay('pointerup', { clientX: 950, clientY: 120 });
    expect(kartlar()).toHaveLength(2);
    expect(serbestKap().kizlar).toHaveLength(0);
    expect(kutu.getAttribute('data-birak')).toBeNull();
    expect(JSON.parse(depo.get('alice-balon-yer-v1')!)).not.toHaveProperty(kart.dataset.balonId!);
  });

  it('panel açıkken (kartlar gizli, ölçü sıfır) yeniden çizim kayıtlı yerleri bozmaz', () => {
    const { b } = kur();
    b.goster({ baslik: 'Kontrol', metin: 'Ayarları aç', hedef: 'ayarlar' });
    b.goster({ baslik: 'Nova', metin: 'Selam', sohbet: { proje: '/p/a' } });
    const kart = kartlar()[1]!;
    surukle(kart, 210, 310);
    const once = depo.get('alice-balon-yer-v1');
    const asil = El.prototype.getBoundingClientRect;
    El.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0 });
    try {
      b.goster({ baslik: 'Nova', metin: 'Yeni yanıt', sohbet: { proje: '/p/a' } });
      b.goster({ baslik: 'Nova', metin: 'Başka sohbet', sohbet: { proje: '/p/b' } });
    } finally { El.prototype.getBoundingClientRect = asil; }
    expect(depo.get('alice-balon-yer-v1')).toBe(once);
    expect(serbestKap().kizlar).toEqual([kart]);
    expect([kart.style.left, kart.style.top]).toEqual(['200px', '300px']);
  });

  it('düğmeye basmak sürükleme başlatmaz', () => {
    const { b } = kur();
    b.goster({ baslik: 'Kontrol', metin: 'Ayarları aç', hedef: 'ayarlar' });
    const ust = kartlar()[0].querySelector('header')!;
    ust.olay('pointerdown', { clientX: 910, clientY: 90, target: { closest: () => ({}) } });
    expect(belge().dinleyici.has('pointermove')).toBe(false);
  });
});

describe('Serbest kart konumu', () => {
  it('yer yoksa kart yığına döner (null), engel yoksa istenen yerde kalır', () => {
    const alan = { w: 400, h: 300 };
    const engel = { left: 0, top: 0, right: 400, bottom: 300 };
    expect(bosKartKonumu({ x: 0.2, y: 0.2 }, alan, { w: 300, h: 120 }, [engel])).toBeNull();
    expect(bosKartKonumu({ x: 0, y: 0 }, alan, { w: 100, h: 50 }, [])).toEqual({ sol: 8, ust: 8 });
  });

  it('yığının üstü yalnız yığın ölçülüyken sayılır', () => {
    const yigin = { sol: 900, ust: 60, w: 300, h: 200 };
    expect(yiginUstundeMi(950, 120, yigin)).toBe(true);
    expect(yiginUstundeMi(850, 120, yigin)).toBe(false);
    expect(yiginUstundeMi(950, 120, null)).toBe(false);
  });

  it('oran ekran içinde kalır, kenara yakın bırakınca kenara oturur', () => {
    const alan = { w: 1000, h: 700 }, kart = { w: 300, h: 100 };
    expect(serbestKonum({ x: 1, y: 1 }, alan, kart)).toEqual({ sol: 692, ust: 592 });
    expect(serbestKonum({ x: 1, y: 1 }, { w: 200, h: 90 }, kart)).toEqual({ sol: 8, ust: 8 });
    expect(serbestOran(15, 300, alan, kart).x).toBe(0);
    const o = serbestOran(300, 250, alan, kart);
    expect(serbestKonum(o, alan, kart)).toEqual({ sol: 300, ust: 250 });
  });
});

describe('Yörünge ve kart regresyonları', () => {
  it('eski harici işleri çalışan saymaz ve aktif sinyal kaybolunca kart kalkar', () => {
    const { b } = kur();
    const zaman = Date.now();
    const eski = {id:'e', tur:'oturum', ajan:'gpt', durum:'calisiyor', sonHareket:new Date(zaman-3*86400000).toISOString()};
    const canli = {...eski, id:'y', sonHareket:new Date(zaman-1000).toISOString()};
    const yerel = {...eski, id:'p', tur:'baskan'};
    b.guncelle([eski,canli,yerel],[]);
    expect(kartlar()).toHaveLength(2);
    expect(gorevAnalizi([eski,canli,yerel], zaman)[0]?.deger).toBe(2);
    b.guncelle([eski,{...eski,id:'y'},yerel],[]);
    expect(kartlar().map(k=>k.dataset.balonId)).toEqual(['is:p']);
  });
  it('aynı konuma gelen ikinci kartı boş yere alır; yer yoksa yığına döner', () => {
    const e={left:8,top:8,right:308,bottom:128};
    const alan={w:1100,h:700}, kart={w:300,h:120};
    expect(bosKartKonumu({x:0,y:0},alan,kart,[e])).toEqual({sol:8,ust:138});
    expect(bosKartKonumu({x:0,y:0},{w:340,h:150},kart,[e])).toBeNull();
  });

  it('§4: sesli ara cümleler kart açmaz; aynı işin ardışık kartları tek kartta sayaçla birleşir', () => {
    const { b } = kur();
    expect(b.goster({ baslik: 'Nova', metin: 'Ekibe devrettim, ilgileniyorlar.', sohbet: { proje: '/p/a', isId: 'i9' }, kaynak: 'sesli-yanit', sesli: true })).toBe(false);
    expect(b.goster({ baslik: 'Sen', metin: 'Durumu kontrol et', sohbet: { proje: '/p/a', isId: 'i9' }, kaynak: 'sesli-soz', sesli: true })).toBe(false);
    expect(kartlar()).toHaveLength(0);

    // Aynı işin ardışık güncellemeleri tek kartta toplanır (sayaç artar).
    const is1 = { id: 'j42', ajan: 'claude', durum: 'calisiyor', gorev: 'İlk adım', proje: '/p/a' };
    b.guncelle([is1], []);
    b.guncelle([{ ...is1, durum: 'tamam', etkinlik: [{ tur: 'metin', metin: 'Sonuç hazır' }] }], []);
    expect(kartlar()).toHaveLength(1);
    expect(kartlar()[0].querySelector('.balon-sayi')?.textContent).toBe('2');
  });
});

describe('yığında yarım kart görünmez', () => {
  it('hepsi sığıyorsa düğmeye yer ayırmaz', () => expect(sayfayaSig([100, 100, 100], 320)).toEqual({ son: 3, alan: 320 }));
  it('sığmıyorsa yalnız tam sığanları gösterir ve düğmeye yer bırakır', () => expect(sayfayaSig([100, 100, 100, 100], 320)).toEqual({ son: 2, alan: 258 }));
  it('sonraki sayfa kaldığı yerden sürer', () => {
    expect(sayfayaSig([100, 100, 100, 100], 320, 2).son).toBe(4);
    expect(sayfayaSig([100, 300, 100], 320, 1).son).toBe(2);
  });
  it('tek kart bile sığmıyorsa yine bir kart seçer, sayfa ilerler', () => expect(sayfayaSig([500, 80], 200).son).toBe(1));
});
