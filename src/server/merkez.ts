import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Durum } from '../shared/model.ts';

type Kaynak = {
  durum: () => Durum;
  izin: (proje:string) => string | undefined;
  baslat: (proje:string, talimat:string) => string;
};

export type Tekrar = 'tek' | 'hergun' | 'haftaici' | 'gunler';

export type Plan = {
  id:string;
  proje:string;
  talimat:string;
  zaman:number;
  gunluk:number;
  tekrar:Tekrar;
  saat:string;
  gunler:number[];
  duraklat:boolean;
  sonIsId:string|null;
  sonZaman:number|null;
  sonSonuc:string;
  ardisikHata:number;
  duraklatNeden:string;
};

type PlanSatiri = {
  id:string;
  proje:string;
  talimat:string;
  zaman:number;
  gunluk:number;
  tekrar:string;
  saat:string;
  gunler:string;
  duraklat:number;
  sonIsId:string|null;
  sonZaman:number|null;
  sonSonuc:string;
  ardisikHata:number;
  duraklatNeden:string;
  islenenIsId:string|null;
};

type Kayit = { id:string; zaman:number; metin:string; isId:string|null; tur:string };

type YerelParca = {
  yil:number;
  ay:number;
  gun:number;
  saat:number;
  dakika:number;
  saniye:number;
  ms:number;
  haftaGunu:number;
};

const gun = 86400000;
const ONIKI_SAAT = 12 * 3600000;
const ARDISIK_HATA_ESIK = 3;
const LIMIT_METIN_DESEN = /(?:kota(?:s[ıi])?\s*(?:dol|bitti)|limit(?:i|ler|e)?\s*(?:dol|aş[ıi]l|bitti)|rate[\s_-]*limit|resource[_\s-]*exhausted|too\s+many\s+requests|\b429\b|\bquota\b)/iu;
const SAAT_DESEN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function limitHatasiMi(bilgi:unknown, limitler?:Durum['limitler']): boolean {
  if(!bilgi) return false;
  if(typeof bilgi === 'string') return LIMIT_METIN_DESEN.test(bilgi);
  if(bilgi instanceof Error){
    const ozel = bilgi as Error & { status?:unknown; code?:unknown; cikis?:unknown };
    if(ozel.status === 429 || ozel.cikis === 9 || ozel.code === 'LIMIT' || ozel.code === 'QUOTA') return true;
    return LIMIT_METIN_DESEN.test(bilgi.message || '');
  }
  if(typeof bilgi === 'object'){
    const is = bilgi as {
      cikis?:unknown;
      status?:unknown;
      code?:unknown;
      hata?:unknown;
      ozet?:unknown;
      ajan?:unknown;
      etkinlik?:Array<{ tur?:string; metin?:string }>;
    };
    if(is.cikis === 9 || is.status === 429 || is.code === 'LIMIT' || is.code === 'QUOTA') return true;
    if(typeof is.hata === 'string' && LIMIT_METIN_DESEN.test(is.hata)) return true;
    if(typeof is.ozet === 'string' && LIMIT_METIN_DESEN.test(is.ozet)) return true;
    if(Array.isArray(is.etkinlik)){
      const sonHata = [...is.etkinlik].reverse().find(e => e?.tur === 'hata' && typeof e.metin === 'string');
      if(sonHata?.metin && LIMIT_METIN_DESEN.test(sonHata.metin)) return true;
    }
    const ajan = is.ajan === 'neon' ? 'gemini' : is.ajan;
    if((ajan === 'claude' || ajan === 'gpt' || ajan === 'gemini')
      && !is.hata && !is.ozet
      && limitler?.[ajan]?.mod === 'DUR'){
      return true;
    }
  }
  return false;
}

function duraklatmaNedeniMetni(ayrinti?:string): string {
  const ilkCumle = ayrinti ? ayrinti.replace(/\s+/g, ' ').trim().split(/[.!?](?:\s|$)/u)[0] || '' : '';
  const temiz = ilkCumle ? kisa(ilkCumle, 90).replace(/[.!?]+$/u, '') : '';
  return temiz
    ? `Art arda ${ARDISIK_HATA_ESIK} kez hata verdiği için duraklatıldı: ${temiz}.`
    : `Art arda ${ARDISIK_HATA_ESIK} kez hata verdiği için duraklatıldı.`;
}
const HAFTA_GUN_HARITA: Record<string, number> = {
  Sun:0, Mon:1, Tue:2, Wed:3, Thu:4, Fri:5, Sat:6,
};

const zaman = z.number().int().positive();
const saatSemasi = z.string().regex(SAAT_DESEN);
const gunlerSemasi = z.array(z.number().int().min(0).max(6)).min(1).max(7);

const komut = z.discriminatedUnion('eylem', [
  z.object({eylem:z.literal('oku')}).strict(),
  z.object({eylem:z.literal('ozet')}).strict(),
  z.object({eylem:z.literal('iptal'),id:z.string().uuid()}).strict(),
  z.object({eylem:z.literal('duraklat'),id:z.string().uuid(),duraklat:z.boolean()}).strict(),
  z.object({eylem:z.literal('gunluk'),zaman:zaman.optional(),saat:saatSemasi.optional()}).strict(),
  z.object({
    eylem:z.literal('incele'),
    tekrar:z.enum(['tek','hergun','haftaici','gunler']).optional(),
    zaman:zaman.optional(),
    saat:saatSemasi.optional(),
    gunler:gunlerSemasi.optional(),
    proje:z.string().max(1024),
    talimat:z.string().trim().min(3).max(1200),
    onay:z.literal(true),
  }).strict(),
]);

const bicimleyiciOnbellek = new Map<string, Intl.DateTimeFormat>();
function parcaBicimleyici(saatDilimi:string){
  let fmt = bicimleyiciOnbellek.get(saatDilimi);
  if(!fmt){
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: saatDilimi,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    });
    bicimleyiciOnbellek.set(saatDilimi, fmt);
  }
  return fmt;
}

export function yerelParcalar(an:number, saatDilimi?:string): YerelParca {
  if(!saatDilimi){
    const d = new Date(an);
    return {
      yil: d.getFullYear(),
      ay: d.getMonth() + 1,
      gun: d.getDate(),
      saat: d.getHours(),
      dakika: d.getMinutes(),
      saniye: d.getSeconds(),
      ms: d.getMilliseconds(),
      haftaGunu: d.getDay(),
    };
  }
  const parcalar = parcaBicimleyici(saatDilimi).formatToParts(new Date(an));
  const deger = (tur:string) => parcalar.find(p => p.type === tur)?.value ?? '';
  const saatDegeri = Number(deger('hour'));
  return {
    yil: Number(deger('year')),
    ay: Number(deger('month')),
    gun: Number(deger('day')),
    saat: saatDegeri === 24 ? 0 : saatDegeri,
    dakika: Number(deger('minute')),
    saniye: Number(deger('second')),
    ms: ((an % 1000) + 1000) % 1000,
    haftaGunu: HAFTA_GUN_HARITA[deger('weekday')] ?? 0,
  };
}

function yerelAn(yil:number, ay:number, gunNo:number, saat:number, dakika:number, saniye:number, ms:number, saatDilimi?:string): number {
  if(!saatDilimi){
    return new Date(yil, ay - 1, gunNo, saat, dakika, saniye, ms).getTime();
  }
  const norm = new Date(Date.UTC(yil, ay - 1, gunNo));
  const ny = norm.getUTCFullYear();
  const na = norm.getUTCMonth() + 1;
  const ng = norm.getUTCDate();
  const hedef = Date.UTC(ny, na - 1, ng, saat, dakika, saniye, ms);
  const fark = (t:number) => {
    const p = yerelParcalar(t, saatDilimi);
    return Date.UTC(p.yil, p.ay - 1, p.gun, p.saat, p.dakika, p.saniye, p.ms) - t;
  };
  const t1 = hedef - fark(hedef);
  const t2 = hedef - fark(t1);
  if(t1 === t2) return t1;
  const p1 = yerelParcalar(t1, saatDilimi);
  const p2 = yerelParcalar(t2, saatDilimi);
  const eslesir = (p:YerelParca) => p.yil === ny && p.ay === na && p.gun === ng && p.saat === saat && p.dakika === dakika;
  if(eslesir(p1) && eslesir(p2)) return Math.min(t1, t2);
  if(eslesir(p2)) return t2;
  return t1;
}

function iki(n:number){ return String(n).padStart(2, '0'); }

function saatMetni(an:number, saatDilimi?:string){
  const p = yerelParcalar(an, saatDilimi);
  return `${iki(p.saat)}:${iki(p.dakika)}`;
}

function saatCoz(saat:string): [number, number] {
  const m = SAAT_DESEN.exec(saat);
  if(!m) throw new Error('Geçersiz zaman.');
  return [Number(m[1]), Number(m[2])];
}

function gunleriDuzenle(gunler:number[]){
  return [...new Set(gunler.filter(g => Number.isInteger(g) && g >= 0 && g <= 6))].sort((a,b) => a - b);
}

function gunUygunMu(haftaGunu:number, tekrar:Exclude<Tekrar, 'tek'>, gunler:number[]){
  if(tekrar === 'hergun') return true;
  if(tekrar === 'haftaici') return haftaGunu >= 1 && haftaGunu <= 5;
  return gunler.includes(haftaGunu);
}

export function sonrakiCalisma(
  an:number,
  tekrar:Exclude<Tekrar, 'tek'>,
  saat:string,
  gunler:number[] = [],
  saniye = 0,
  ms = 0,
  saatDilimi?:string,
): number {
  const [hh, mm] = saatCoz(saat);
  const temizGunler = tekrar === 'gunler' ? gunleriDuzenle(gunler) : [];
  if(tekrar === 'gunler' && !temizGunler.length) throw new Error('Gün seçimi gerekli.');
  const bas = yerelParcalar(an, saatDilimi);
  for(let ek = 0; ek <= 8; ek++){
    const aday = yerelAn(bas.yil, bas.ay, bas.gun + ek, hh, mm, saniye, ms, saatDilimi);
    if(aday <= an) continue;
    const p = yerelParcalar(aday, saatDilimi);
    if(gunUygunMu(p.haftaGunu, tekrar, temizGunler)) return aday;
  }
  throw new Error('Geçersiz zaman.');
}

function sonKacanCalisma(
  planZaman:number,
  an:number,
  tekrar:Exclude<Tekrar, 'tek'>,
  saat:string,
  gunler:number[] = [],
  saniye = 0,
  ms = 0,
  saatDilimi?:string,
): number {
  const [hh, mm] = saatCoz(saat);
  const temizGunler = tekrar === 'gunler' ? gunleriDuzenle(gunler) : [];
  const bas = yerelParcalar(an, saatDilimi);
  for(let ek = 0; ek >= -7; ek--){
    const aday = yerelAn(bas.yil, bas.ay, bas.gun + ek, hh, mm, saniye, ms, saatDilimi);
    if(aday > an || aday < planZaman) continue;
    const p = yerelParcalar(aday, saatDilimi);
    if(gunUygunMu(p.haftaGunu, tekrar, temizGunler)) return aday;
  }
  return planZaman;
}

function kisa(metin:string, ust = 80){
  const temiz = metin.replace(/\s+/g, ' ').trim();
  return temiz.length > ust ? temiz.slice(0, ust - 1) + '…' : temiz;
}

function listeMetni(ogeler:string[], ust = 5){
  const ilk = ogeler.slice(0, ust).map(o => kisa(o, 80));
  return ogeler.length > ust ? `${ilk.join(', ')} (+${ogeler.length - ust})` : ilk.join(', ');
}

function projeAdi(yol:string){
  return yol.split(/[\\/]/).filter(Boolean).at(-1) || yol;
}

type Is = Durum['isler'][number];

/** Başkan turu bitince iş "bekliyor"da kalır; son turun sonucu yalnız etkinlik satırındadır. */
function sonTurSonucu(is:Is){
  for(const olay of [...(is.etkinlik ?? [])].reverse()){
    if(olay.turSonucu) return olay.turSonucu;
    if(olay.tur === 'operator') return undefined;
  }
  return undefined;
}

/** Karar beklemeyen ama son turu hatayla biten iş, hatalı iş gibi sayılır. */
function etkinDurum(is:Is, karar?:string){
  return is.durum === 'bekliyor' && !karar && sonTurSonucu(is) === 'hata' ? 'hata' as const : is.durum;
}

export function rapor(d:Durum, an:number, planlar:Plan[] = [], saatDilimi?:string) {
  const isHarita = new Map(d.isler.map(i => [i.id, i]));
  const calisan = d.isler.filter(i => i.durum === 'calisiyor');
  const kararlar = [
    ...d.bekleyenler.map(k => (isHarita.get(k.isId)?.gorev || k.baslik || '').trim()),
    ...d.aliceOnaylari.filter(o => o.durum === 'bekliyor').map(o => (o.ozet || o.islem || '').trim()),
  ].filter(Boolean);
  const son = d.isler.filter(i => i.bitti && Date.parse(i.bitti) >= an - gun);
  const biten = son.filter(i => i.durum === 'tamam');
  const kararli = new Set(d.bekleyenler.map(k => k.isId));
  const turuBiten = d.isler.filter(i => i.durum === 'bekliyor' && i.tur === 'baskan' && !i.soru && !kararli.has(i.id)
    && Date.parse(i.sonHareket || '') >= an - gun && sonTurSonucu(i));
  const tamamTur = turuBiten.filter(i => sonTurSonucu(i) === 'tamam');
  const sorunIsler = d.isler.filter(i => ['hata', 'ihlal', 'yarida', 'kota'].includes(i.durum)
    && Date.parse(i.bitti || i.sonHareket || '') >= an - gun);
  const sorun = [...turuBiten.filter(i => sonTurSonucu(i) === 'hata'), ...sorunIsler];

  const simdi = yerelParcalar(an, saatDilimi);
  const bugunPlanlar = planlar
    .filter(p => !p.gunluk && !p.duraklat && p.zaman >= an)
    .filter(p => {
      const tp = yerelParcalar(p.zaman, saatDilimi);
      return tp.yil === simdi.yil && tp.ay === simdi.ay && tp.gun === simdi.gun;
    })
    .sort((a,b) => a.zaman - b.zaman);

  const satirlar:string[] = [];
  if(calisan.length){
    satirlar.push(`Çalışan işler (${calisan.length}): ${listeMetni(calisan.map(i => i.gorev || i.id), 5)}`);
  }
  if(kararlar.length){
    satirlar.push(`Bekleyen kararlar (${kararlar.length}): ${listeMetni(kararlar, 5)}`);
  }
  if(biten.length){
    satirlar.push(`Son 24 saatte bitenler (${biten.length}): ${listeMetni(biten.map(i => i.gorev || i.id), 5)}`);
  }
  if(tamamTur.length){
    satirlar.push(`Son 24 saatte turu biten (${tamamTur.length}): ${listeMetni(tamamTur.map(i => i.gorev || i.id), 5)}`);
  }
  if(sorun.length){
    satirlar.push(`Son 24 saatte sorunlu (${sorun.length}): ${listeMetni(sorun.map(i => i.gorev || i.id), 5)}`);
  }
  if(bugunPlanlar.length){
    satirlar.push(
      `Bugün zamanlanmış (${bugunPlanlar.length}): ${listeMetni(
        bugunPlanlar.map(p => `${saatMetni(p.zaman, saatDilimi)} ${projeAdi(p.proje)} — ${kisa(p.talimat, 60)}`),
        5,
      )}`,
    );
  }
  if(!satirlar.length){
    return 'Bugün için bekleyen karar, son 24 saatte biten iş veya zamanlanmış görev yok.';
  }
  return satirlar.join('\n');
}

function satirdanPlan(s:PlanSatiri): Plan {
  const tekrar:Tekrar = s.tekrar === 'hergun' || s.tekrar === 'haftaici' || s.tekrar === 'gunler' ? s.tekrar : 'tek';
  const gunler = s.gunler
    ? gunleriDuzenle(s.gunler.split(',').filter(Boolean).map(Number))
    : [];
  return {
    id: s.id,
    proje: s.proje,
    talimat: s.talimat,
    zaman: s.zaman,
    gunluk: s.gunluk,
    tekrar,
    saat: s.saat || '',
    gunler,
    duraklat: Boolean(s.duraklat),
    sonIsId: s.sonIsId ?? null,
    sonZaman: s.sonZaman ?? null,
    sonSonuc: s.sonSonuc || '',
    ardisikHata: Number.isFinite(s.ardisikHata) ? Math.max(0, Math.floor(s.ardisikHata)) : 0,
    duraklatNeden: s.duraklatNeden || '',
  };
}

// Bir süreç, tek yerel dosya. Dış etki öncesi SQLite işlemini tamamla.
// Başlatma sırasında kesinti olursa ikinci kez göndermek yerine belirsizliği göster.
export class Merkez {
  private db:DatabaseSync;
  private sonGorulenTemizlik = 0;
  constructor(dosya:string,private kaynak:Kaynak,readonly surekli=false,private readonly saatDilimi?:string) {
    this.db=new DatabaseSync(dosya);
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS plan(" +
        "id TEXT PRIMARY KEY,proje TEXT,talimat TEXT,zaman INTEGER,gunluk INTEGER," +
        "tekrar TEXT NOT NULL DEFAULT 'tek',saat TEXT NOT NULL DEFAULT '',gunler TEXT NOT NULL DEFAULT ''," +
        "duraklat INTEGER NOT NULL DEFAULT 0,sonIsId TEXT,sonZaman INTEGER,sonSonuc TEXT NOT NULL DEFAULT ''," +
        "ardisikHata INTEGER NOT NULL DEFAULT 0,duraklatNeden TEXT NOT NULL DEFAULT '',islenenIsId TEXT" +
      ");" +
      "CREATE TABLE IF NOT EXISTS kayit(id TEXT PRIMARY KEY,zaman INTEGER,metin TEXT,isId TEXT,tur TEXT);" +
      "CREATE TABLE IF NOT EXISTS gorulen(id TEXT PRIMARY KEY,durum TEXT,t INTEGER)"
    );
    this.semaTasi();
  }
  private semaTasi(){
    const sutunlar = new Set(
      (this.db.prepare('PRAGMA table_info(plan)').all() as Array<{ name:string }>).map(s => s.name),
    );
    const ekler: Array<[string, string]> = [
      ['tekrar', "TEXT NOT NULL DEFAULT 'tek'"],
      ['saat', "TEXT NOT NULL DEFAULT ''"],
      ['gunler', "TEXT NOT NULL DEFAULT ''"],
      ['duraklat', 'INTEGER NOT NULL DEFAULT 0'],
      ['sonIsId', 'TEXT'],
      ['sonZaman', 'INTEGER'],
      ['sonSonuc', "TEXT NOT NULL DEFAULT ''"],
      ['ardisikHata', 'INTEGER NOT NULL DEFAULT 0'],
      ['duraklatNeden', "TEXT NOT NULL DEFAULT ''"],
      ['islenenIsId', 'TEXT'],
    ];
    for(const [ad, tanim] of ekler){
      if(!sutunlar.has(ad)) this.db.exec(`ALTER TABLE plan ADD COLUMN ${ad} ${tanim}`);
    }
    // Önceki sürüm başarılı turu, oturumun nihai sonucu işlenmiş gibi işaretliyordu.
    this.db.exec("UPDATE plan SET islenenIsId='bekliyor:' || sonIsId WHERE sonSonuc='Tur sona erdi' AND islenenIsId=sonIsId");
    const eskiGunlukler = this.db.prepare(
      "SELECT id, zaman, tekrar, saat FROM plan WHERE gunluk=1 AND (tekrar='tek' OR saat='')",
    ).all() as Array<{ id:string; zaman:number; tekrar:string; saat:string }>;
    if(eskiGunlukler.length){
      const guncelle = this.db.prepare("UPDATE plan SET tekrar='hergun', saat=? WHERE id=?");
      this.islem(() => {
        for(const r of eskiGunlukler){
          const yeniSaat = SAAT_DESEN.test(r.saat) ? r.saat : saatMetni(r.zaman, this.saatDilimi);
          guncelle.run(yeniSaat, r.id);
        }
      });
    }
  }
  kapat(){this.db.close();}
  private kaydet(an:number,tur:string,metin:string,isId:string|null=null,id=randomUUID()){
    this.db.prepare('INSERT OR REPLACE INTO kayit VALUES(?,?,?,?,?)').run(id,an,metin,isId,tur);
    this.db.exec('DELETE FROM kayit WHERE rowid NOT IN (SELECT rowid FROM kayit ORDER BY zaman DESC,rowid DESC LIMIT 100)');
  }
  /** Zamanı gelecek (duraklatılmamış) plan var mı? Varken sunucu boşta kapanmaz. */
  bekleyenPlanVarMi(): boolean {
    return Boolean(this.db.prepare('SELECT 1 FROM plan WHERE duraklat=0 LIMIT 1').get());
  }
  private planSatirlari(): PlanSatiri[] {
    return this.db.prepare(
      'SELECT id,proje,talimat,zaman,gunluk,tekrar,saat,gunler,duraklat,sonIsId,sonZaman,sonSonuc,ardisikHata,duraklatNeden,islenenIsId FROM plan ORDER BY duraklat ASC, zaman ASC',
    ).all() as PlanSatiri[];
  }
  private planlar(): Plan[] {
    return this.planSatirlari().map(satirdanPlan);
  }
  private tekrarliHataKaydet(p:Plan, an:number, ayrinti:string, isId:string|null){
    if(p.gunluk || p.tekrar === 'tek') return;
    const yeniHata = p.ardisikHata + 1;
    if(yeniHata >= ARDISIK_HATA_ESIK){
      const neden = duraklatmaNedeniMetni(ayrinti);
      this.db.prepare(
        'UPDATE plan SET ardisikHata=?, duraklat=1, duraklatNeden=?, islenenIsId=COALESCE(?, islenenIsId) WHERE id=?',
      ).run(yeniHata, neden, isId, p.id);
      this.kaydet(an, 'Otomatik duraklatıldı', `${kisa(p.talimat, 90)} — ${neden}`, isId);
      return;
    }
    this.db.prepare(
      'UPDATE plan SET ardisikHata=?, islenenIsId=COALESCE(?, islenenIsId) WHERE id=?',
    ).run(yeniHata, isId, p.id);
  }
  private islem(fn:()=>void){
    this.db.exec('BEGIN IMMEDIATE');
    try {fn();this.db.exec('COMMIT');}
    catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  kontrol(an=Date.now()){
    const d=this.kaynak.durum();
    const kararlar=new Map(d.bekleyenler.map(k=>[k.isId,k.id]));
    const isHarita=new Map(d.isler.map(i=>[i.id,i]));
    const oku=this.db.prepare('SELECT durum FROM gorulen WHERE id=?');
    const canliSonuclar = new Set(['İnceleme başlatıldı','Çalışıyor','Karar bekliyor','Tur sona erdi']);
    const degisenIsler: Array<{ i: Durum['isler'][number]; onceki: string | undefined; karar: string | undefined; adim: string }> = [];
    for(const i of d.isler){
      const onceki=oku.get(i.id)?.durum as string | undefined;
      // Boşta olan bir başkan da "bekliyor" durumundadır. Kararı kimliğiyle izle.
      const karar=kararlar.get(i.id) ?? i.soru?.id;
      const adim=karar ? 'karar:'+karar : i.durum;
      if(onceki===adim)continue;
      degisenIsler.push({ i, onceki, karar, adim });
    }
    const planSatirlari = this.planSatirlari();
    let planDegisik = false;
    for(const satir of planSatirlari){
      const p = satirdanPlan(satir);
      if(!p.sonIsId) continue;
      const is = isHarita.get(p.sonIsId);
      if(!is) continue;
      const karar = kararlar.get(is.id) ?? is.soru?.id;
      const isDurumu = etkinDurum(is, karar);
      const yeniSonuc = karar ? 'Karar bekliyor' : ({
        calisiyor:'Çalışıyor',
        bekliyor:'Tur sona erdi',
        tamam:'Tamamlandı',
        kapali:'Tamamlandı',
        hata:'Hata',
        ihlal:'Yetki sorunu',
        yarida:'Yarım kaldı',
      } as Record<string,string>)[isDurumu];
      const limitHata = ['hata','ihlal','yarida'].includes(isDurumu) && limitHatasiMi(is, d.limitler);
      const gorunenSonuc = limitHata ? 'Limit dolu, hata sayılmadı' : yeniSonuc;
      if(canliSonuclar.has(p.sonSonuc) && gorunenSonuc && gorunenSonuc !== p.sonSonuc){
        planDegisik = true;
        break;
      }
      if(p.gunluk || p.tekrar === 'tek' || satir.islenenIsId === p.sonIsId) continue;
      if(['tamam','kapali','hata','ihlal','yarida'].includes(isDurumu)){
        planDegisik = true;
        break;
      }
      if(isDurumu === 'bekliyor' && !karar && !is.hata && satir.islenenIsId !== 'bekliyor:'+is.id){
        planDegisik = true;
        break;
      }
    }
    let eskiGorulenSil = false;
    if(this.sonGorulenTemizlik === 0 || an < this.sonGorulenTemizlik || an - this.sonGorulenTemizlik >= 3_600_000){
      this.sonGorulenTemizlik = an;
      eskiGorulenSil = Boolean(this.db.prepare('SELECT 1 FROM gorulen WHERE t<? LIMIT 1').get(an - 30 * gun));
    }
    if(degisenIsler.length > 0 || planDegisik || eskiGorulenSil){
      const yaz=this.db.prepare('INSERT OR REPLACE INTO gorulen VALUES(?,?,?)');
      const sonSonucGuncelle = this.db.prepare('UPDATE plan SET sonSonuc=? WHERE id=?');
      this.islem(()=>{
        for(const { i, onceki, karar, adim } of degisenIsler){
          yaz.run(i.id,adim,an);
          const tur=karar?'Karar bekliyor':({
            hata:'Hata',ihlal:'Yetki sorunu',yarida:'Yarım kaldı',tamam:'Teslim',durduruldu:'Durduruldu',
            calisiyor:'Çalışıyor',bekliyor:'Tur sona erdi'
          } as Record<string,string>)[etkinDurum(i, karar)];
          if(!tur || (!onceki && !karar && Date.parse(i.bitti || i.basladi || '')<an-60000))continue;
          if(!onceki && !karar && !i.bitti && i.durum!=='calisiyor')continue;
          const kanit=[
            i.degisen?.length ? i.degisen.length+' dosya bildirildi' : '',
            i.raporVar ? 'Rapor mevcut' : '',
          ].filter(Boolean);
          this.kaydet(an,tur,[i.gorev.slice(0,160),...kanit].join(' · '),i.id);
        }
        if(planDegisik){
          for(const satir of planSatirlari){
            const p = satirdanPlan(satir);
            if(!p.sonIsId) continue;
            const is = isHarita.get(p.sonIsId);
            if(!is) continue;
            const karar = kararlar.get(is.id) ?? is.soru?.id;
            const isDurumu = etkinDurum(is, karar);
            const yeniSonuc = karar ? 'Karar bekliyor' : ({
              calisiyor:'Çalışıyor',
              bekliyor:'Tur sona erdi',
              tamam:'Tamamlandı',
              kapali:'Tamamlandı',
              hata:'Hata',
              ihlal:'Yetki sorunu',
              yarida:'Yarım kaldı',
            } as Record<string,string>)[isDurumu];
            const limitHata = ['hata','ihlal','yarida'].includes(isDurumu) && limitHatasiMi(is, d.limitler);
            const gorunenSonuc = limitHata ? 'Limit dolu, hata sayılmadı' : yeniSonuc;
            if(canliSonuclar.has(p.sonSonuc) && gorunenSonuc && gorunenSonuc !== p.sonSonuc){
              sonSonucGuncelle.run(gorunenSonuc, p.id);
            }
            if(p.gunluk || p.tekrar === 'tek' || satir.islenenIsId === p.sonIsId) continue;
            if(is.durum === 'tamam' || is.durum === 'kapali'){
              this.db.prepare('UPDATE plan SET ardisikHata=0, duraklatNeden=?, islenenIsId=? WHERE id=?')
                .run('', p.sonIsId, p.id);
            }else if(isDurumu === 'bekliyor' && !karar && !is.hata && satir.islenenIsId !== 'bekliyor:'+is.id){
              this.db.prepare('UPDATE plan SET ardisikHata=0, duraklatNeden=?, islenenIsId=? WHERE id=?')
                .run('', 'bekliyor:'+is.id, p.id);
            }else if(isDurumu === 'hata' || isDurumu === 'ihlal' || isDurumu === 'yarida'){
              if(limitHata){
                this.db.prepare('UPDATE plan SET islenenIsId=? WHERE id=?').run(p.sonIsId, p.id);
              }else{
                const ayrinti = is.durum === 'bekliyor'
                  ? is.hata || is.etkinlik?.findLast(e => e.tur === 'hata')?.metin || 'Tur hatayla bitti'
                  : is.hata || is.ozet || yeniSonuc || 'İş başarısız oldu';
                this.tekrarliHataKaydet(p, an, ayrinti, p.sonIsId);
              }
            }
          }
        }
        if(eskiGorulenSil){
          this.db.prepare('DELETE FROM gorulen WHERE t<?').run(an-30*gun);
        }
      });
    }
    const guncelPlanlar = planDegisik ? this.planlar() : planSatirlari.map(satirdanPlan);
    for(const p of guncelPlanlar){
      if(p.duraklat || p.zaman>an) continue;
      let gonder=false;
      const id=randomUUID();
      if(p.gunluk){
        const parca = yerelParcalar(p.zaman, this.saatDilimi);
        const hedefSaat = SAAT_DESEN.test(p.saat) ? p.saat : saatMetni(p.zaman, this.saatDilimi);
        const sonraki = sonrakiCalisma(an, 'hergun', hedefSaat, [], parca.saniye, parca.ms, this.saatDilimi);
        this.islem(()=>{
          if(!this.db.prepare(
            'UPDATE plan SET zaman=?, sonZaman=?, sonSonuc=? WHERE id=? AND zaman=? AND duraklat=0',
          ).run(sonraki, an, 'Sabah brifingi hazırlandı', p.id, p.zaman).changes) return;
          this.kaydet(an, 'Sabah brifingi', rapor(d, an, this.planlar(), this.saatDilimi));
        });
        continue;
      }
      const tekrarli = p.tekrar !== 'tek';
      const sonKacan = tekrarli
        ? sonKacanCalisma(p.zaman, an, p.tekrar as Exclude<Tekrar, 'tek'>, p.saat, p.gunler, 0, 0, this.saatDilimi)
        : p.zaman;
      const sonraki = tekrarli
        ? sonrakiCalisma(an, p.tekrar as Exclude<Tekrar, 'tek'>, p.saat, p.gunler, 0, 0, this.saatDilimi)
        : 0;
      const oncekiSuruyor = Boolean(p.sonIsId && isHarita.get(p.sonIsId)?.durum === 'calisiyor');
      this.islem(()=>{
        if(an - sonKacan > ONIKI_SAAT){
          if(tekrarli){
            if(!this.db.prepare(
              'UPDATE plan SET zaman=?, sonZaman=?, sonSonuc=? WHERE id=? AND zaman=? AND duraklat=0',
            ).run(sonraki, an, '12 saatten fazla gecikti, atlandı', p.id, p.zaman).changes) return;
            this.kaydet(an, 'Atlandı', '12 saatten fazla gecikti, atlandı. ' + p.talimat.slice(0, 100));
          }else{
            if(!this.db.prepare('DELETE FROM plan WHERE id=? AND zaman=? AND duraklat=0').run(p.id, p.zaman).changes) return;
            this.kaydet(an, 'Süresi geçti', '12 saatten fazla gecikti, atlandı. ' + p.talimat.slice(0, 100));
          }
          return;
        }
        if(oncekiSuruyor){
          if(tekrarli){
            if(!this.db.prepare(
              'UPDATE plan SET zaman=?, sonZaman=?, sonSonuc=? WHERE id=? AND zaman=? AND duraklat=0',
            ).run(sonraki, an, 'Önceki hâlâ sürüyor', p.id, p.zaman).changes) return;
          }else{
            if(!this.db.prepare('DELETE FROM plan WHERE id=? AND zaman=? AND duraklat=0').run(p.id, p.zaman).changes) return;
          }
          this.kaydet(an, 'Önceki hâlâ sürüyor', p.talimat.slice(0, 160), p.sonIsId);
          return;
        }
        if(tekrarli){
          if(!this.db.prepare(
            'UPDATE plan SET zaman=?, sonZaman=?, sonSonuc=? WHERE id=? AND zaman=? AND duraklat=0',
          ).run(sonraki, an, 'Gönderim doğrulanamadı', p.id, p.zaman).changes) return;
        }else{
          if(!this.db.prepare('DELETE FROM plan WHERE id=? AND zaman=? AND duraklat=0').run(p.id, p.zaman).changes) return;
        }
        this.kaydet(an,'Kontrol gerekli','Gönderim doğrulanamadı. '+p.talimat.slice(0,100),null,id);
        gonder=true;
      });
      if(!gonder)continue;
      if(this.kaynak.izin(p.proje)!==p.proje){
        this.kaydet(an,'Gönderilmedi','Proje erişimi değişti.',null,id);
        if(tekrarli){
          this.islem(()=>{
            this.db.prepare('UPDATE plan SET sonSonuc=? WHERE id=?').run('Proje erişimi değişti', p.id);
            this.tekrarliHataKaydet(p, an, 'Proje erişimi değişti', null);
          });
        }
        continue;
      }
      try{
        const isId=this.kaynak.baslat(p.proje,p.talimat);
        this.kaydet(an,'İnceleme başlatıldı',p.talimat.slice(0,160),isId,id);
        if(tekrarli){
          this.db.prepare('UPDATE plan SET sonIsId=?, sonZaman=?, sonSonuc=? WHERE id=?')
            .run(isId, an, 'İnceleme başlatıldı', p.id);
        }
      }catch(hata){
        if(limitHatasiMi(hata, d.limitler)){
          this.kaydet(an,'Limit dolu','Limit dolduğu için çalışmadı, hata sayılmadı. '+p.talimat.slice(0,100),null,id);
          if(tekrarli){
            this.db.prepare('UPDATE plan SET sonSonuc=? WHERE id=?').run('Limit dolu, hata sayılmadı', p.id);
          }
          continue;
        }
        this.kaydet(an,'Kontrol gerekli','Başlatma doğrulanamadı. Oturumları kontrol et.',null,id);
        if(tekrarli){
          const ayrinti = hata instanceof Error && hata.message ? hata.message : 'Başlatma doğrulanamadı';
          this.islem(()=>{
            this.db.prepare('UPDATE plan SET sonSonuc=? WHERE id=?').run('Başlatma doğrulanamadı', p.id);
            this.tekrarliHataKaydet(p, an, ayrinti, null);
          });
        }
      }
    }
  }
  uygula(girdi:unknown,an=Date.now()){
    const c=komut.parse(girdi);
    if(c.eylem==='ozet'){
      this.kaydet(an,'Anlık özet',rapor(this.kaynak.durum(),an,this.planlar(),this.saatDilimi));
    }
    if(c.eylem==='iptal'&&!this.db.prepare('DELETE FROM plan WHERE id=?').run(c.id).changes){
      throw new Error('Plan artık beklemiyor.');
    }
    if(c.eylem==='duraklat'){
      this.islem(()=>{
        const satir = this.db.prepare(
          'SELECT id,proje,talimat,zaman,gunluk,tekrar,saat,gunler,duraklat,sonIsId,sonZaman,sonSonuc,ardisikHata,duraklatNeden,islenenIsId FROM plan WHERE id=?',
        ).get(c.id) as PlanSatiri | undefined;
        if(!satir) throw new Error('Plan artık beklemiyor.');
        const p = satirdanPlan(satir);
        if(c.duraklat){
          this.db.prepare('UPDATE plan SET duraklat=1, duraklatNeden=? WHERE id=?').run('', c.id);
          return;
        }
        let yeniZaman = p.zaman;
        if(p.tekrar !== 'tek'){
          const parca = yerelParcalar(p.zaman, this.saatDilimi);
          const hedefSaat = SAAT_DESEN.test(p.saat) ? p.saat : saatMetni(p.zaman, this.saatDilimi);
          const saniye = p.gunluk ? parca.saniye : 0;
          const ms = p.gunluk ? parca.ms : 0;
          yeniZaman = sonrakiCalisma(an, p.tekrar, hedefSaat, p.gunler, saniye, ms, this.saatDilimi);
        }else if(p.zaman <= an){
          throw new Error('Bu görevin zamanı geçti.');
        }
        this.db.prepare('UPDATE plan SET duraklat=0, zaman=?, ardisikHata=0, duraklatNeden=? WHERE id=?')
          .run(yeniZaman, '', c.id);
      });
    }
    if(c.eylem==='gunluk'){
      let hedefZaman:number;
      let hedefSaat:string;
      if(c.saat){
        hedefSaat = c.saat;
        hedefZaman = sonrakiCalisma(an, 'hergun', c.saat, [], 0, 0, this.saatDilimi);
      }else if(c.zaman !== undefined){
        if(c.zaman<=an || c.zaman>an+gun) throw new Error('Geçersiz zaman.');
        hedefZaman = c.zaman;
        hedefSaat = saatMetni(c.zaman, this.saatDilimi);
      }else{
        throw new Error('Geçersiz zaman.');
      }
      this.islem(()=>{
        this.db.exec('DELETE FROM plan WHERE gunluk=1');
        this.db.prepare(
          'INSERT INTO plan(id,proje,talimat,zaman,gunluk,tekrar,saat,gunler,duraklat,sonIsId,sonZaman,sonSonuc) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
        ).run(randomUUID(), '', '', hedefZaman, 1, 'hergun', hedefSaat, '', 0, null, null, '');
      });
    }
    if(c.eylem==='incele'){
      const tekrar:Tekrar = c.tekrar ?? 'tek';
      let hedefZaman:number;
      let hedefSaat = '';
      let temizGunler:number[] = [];
      if(tekrar === 'tek'){
        if(c.zaman === undefined || c.zaman<=an || c.zaman>an+30*gun) throw new Error('Geçersiz zaman.');
        hedefZaman = c.zaman;
      }else{
        if(!c.saat) throw new Error('Geçersiz zaman.');
        hedefSaat = c.saat;
        if(tekrar === 'gunler'){
          temizGunler = c.gunler ? gunleriDuzenle(c.gunler) : [];
          if(!temizGunler.length) throw new Error('Gün seçimi gerekli.');
        }
        hedefZaman = sonrakiCalisma(an, tekrar, hedefSaat, temizGunler, 0, 0, this.saatDilimi);
      }
      const proje = this.kaynak.izin(c.proje);
      if(!proje) throw new Error('Proje bulunamadı.');
      const gunlerStr = temizGunler.join(',');
      this.islem(()=>{
        const tek = this.planlar().filter(p => !p.gunluk);
        const ayni = tek.some(p =>
          p.proje === proje &&
          p.talimat === c.talimat &&
          p.tekrar === tekrar &&
          (tekrar === 'tek'
            ? p.zaman === hedefZaman
            : p.saat === hedefSaat && p.gunler.join(',') === gunlerStr),
        );
        if(ayni) throw new Error('Aynı inceleme zaten planlandı.');
        if(tek.length>=10) throw new Error('Plan sınırı.');
        this.db.prepare(
          'INSERT INTO plan(id,proje,talimat,zaman,gunluk,tekrar,saat,gunler,duraklat,sonIsId,sonZaman,sonSonuc) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
        ).run(randomUUID(), proje, c.talimat, hedefZaman, 0, tekrar, hedefSaat, gunlerStr, 0, null, null, '');
      });
    }
    return {
      surekli:this.surekli,
      planlar:this.planlar(),
      kayitlar:this.db.prepare('SELECT * FROM kayit ORDER BY zaman DESC,rowid DESC LIMIT 30').all() as Kayit[],
    };
  }
}
export function merkezApi(app:FastifyInstance,merkez:Merkez){
  app.post('/api/merkez',{bodyLimit:8192},async(req,reply)=>{
    reply.header('cache-control','no-store');
    try{return merkez.uygula(req.body);}
    catch(e){
      const bilinen=[
        'Plan artık beklemiyor.',
        'Geçersiz zaman.',
        'Proje bulunamadı.',
        'Plan sınırı.',
        'Aynı inceleme zaten planlandı.',
        'Gün seçimi gerekli.',
        'Bu görevin zamanı geçti.',
      ];
      return reply.code(400).send({hata:e instanceof Error&&bilinen.includes(e.message)?e.message:'Merkez isteği tamamlanamadı.'});
    }
  });
}
