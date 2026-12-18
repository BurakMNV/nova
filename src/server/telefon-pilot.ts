import Fastify from 'fastify';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { telefonHtml, telefonJs } from './telefon-pilot-ui.ts';

export const mobilIsler = ['benioku', 'yolharitasi'] as const;
export type MobilIs = typeof mobilIsler[number];
export const isAdlari: Record<MobilIs,string> = {benioku:'Proje özetini al', yolharitasi:'Yol haritasını kontrol et'};
type Sonuc = { baslik: string; satir: number; sha256: string };
type Is = { id:string; cihaz:string; tur:MobilIs; durum:'calisiyor'|'hazir'|'hata'; basladi:number; sonuc:string|null; goruldu:number|null };
const kodSure = 5 * 60_000, bagSure = 7 * 86400_000, beklemeSiniri = 30_000;
const iz = (deger:string) => createHash('sha256').update(deger).digest('hex');
const ayni = (a:string,b:string) => a.length===b.length && timingSafeEqual(Buffer.from(a),Buffer.from(b));
const idSemasi = z.object({id:z.string().uuid()}).strict();
const isSemasi = z.object({id:z.string().uuid(),tur:z.enum(mobilIsler),onay:z.literal(true)}).strict();

export function telefonKokeni(ham:string): URL {
  const u=new URL(ham);
  if (u.origin!==ham || !((u.protocol==='http:' && u.hostname==='127.0.0.1' && Boolean(u.port)) ||
    (u.protocol==='https:' && u.hostname.endsWith('.ts.net') && !u.port))) throw new Error('Pilot için özel HTTPS .ts.net adresi veya yerel test adresi gerekli.');
  return u;
}
export function telefonPilotKur(opts:{dosya:string;koken:string;cihazAdi:string;calistir:(tur:MobilIs)=>Promise<Sonuc>|Sonuc;saat?:()=>number}){
  const u=telefonKokeni(opts.koken);
  const saat=opts.saat??Date.now,db=new DatabaseSync(opts.dosya);
  db.exec(`PRAGMA busy_timeout = 2500;
    CREATE TABLE IF NOT EXISTS pilot_bag(id INTEGER PRIMARY KEY CHECK(id=1), iz TEXT NOT NULL, bitis INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS pilot_is(id TEXT PRIMARY KEY, cihaz TEXT NOT NULL, tur TEXT NOT NULL, durum TEXT NOT NULL, basladi INTEGER NOT NULL, sonuc TEXT, goruldu INTEGER);`);
  const app=Fastify({logger:false,bodyLimit:2048,requestTimeout:10000,keepAliveTimeout:4000});
  let esleme:{iz:string;bitis:number;kalan:number}|null=null;
  function kodUret() {
    const kod=randomBytes(12).toString('hex');
    esleme={iz:iz(kod),bitis:saat()+kodSure,kalan:8};
    return kod;
  }
  function bagKes() {db.exec('DELETE FROM pilot_bag');esleme=null;}
  const isOku=(id:string,cihaz:string)=>db.prepare('SELECT * FROM pilot_is WHERE id=? AND cihaz=?').get(id,cihaz) as Is|undefined;
  const goster=(i:Is)=>({id:i.id,tur:i.tur,ad:isAdlari[i.tur],basladi:i.basladi,
    durum:i.durum==='calisiyor' && saat()-i.basladi>beklemeSiniri?'kontrol_gerekli':i.durum,
    sonuc:i.sonuc?JSON.parse(i.sonuc) as Sonuc:null,goruldu:i.goruldu});
  app.addHook('onClose',async()=>db.close());
  app.addHook('onRequest',async(req,reply)=>{
    reply.header('Cache-Control','no-store').header('Referrer-Policy','no-referrer')
      .header('X-Content-Type-Options','nosniff').header('X-Frame-Options','DENY')
      .header('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    if (req.headers.host?.toLowerCase()!==u.host) return reply.code(421).send({hata:'Geçersiz adres.'});
    const origin=req.headers.origin;
    if ((req.method!=='GET' && req.method!=='HEAD' && origin!==u.origin) || (origin && origin!==u.origin))
      return reply.code(403).send({hata:'Bu istek pilot sayfasından gelmedi.'});
  });
  function cihazBul(auth:string|undefined){
    const token=/^Bearer ([a-f0-9]{64})$/.exec(auth??'')?.[1];
    if(!token)return null;
    const kayit=db.prepare('SELECT iz,bitis FROM pilot_bag WHERE id=1').get() as {iz:string;bitis:number}|undefined;
    const aday=iz(token);
    return kayit && kayit.bitis>saat() && ayni(kayit.iz,aday)?aday:null;
  }
  app.get('/',async(_req,reply)=>reply.type('text/html; charset=utf-8').send(telefonHtml));
  app.get('/pilot.js',async(_req,reply)=>reply.type('text/javascript; charset=utf-8').send(telefonJs));
  app.post('/esle',async(req,reply)=>{
    const b=z.object({kod:z.string().regex(/^[a-f0-9]{24}$/)}).strict().safeParse(req.body);
    const es=esleme;
    if(!es || es.bitis<=saat() || es.kalan<=0) return reply.code(429).send({hata:'Kod kapalı veya süresi doldu. PC’den yeni kod alın.'});
    if(!b.success || !ayni(es.iz,iz(b.data.kod))){
      es.kalan--;
      return reply.code(403).send({hata:'Kod yanlış.'});
    }
    const token=randomBytes(32).toString('hex');
    db.prepare('INSERT OR REPLACE INTO pilot_bag VALUES(1,?,?)').run(iz(token),saat()+bagSure);
    esleme=null;
    return {token};
  });
  app.get('/durum',async(req,reply)=>{
    const cihaz=cihazBul(req.headers.authorization);
    if(!cihaz)return reply.code(401).send({hata:'Eşleştirme gerekli.'});
    const isler=db.prepare('SELECT * FROM pilot_is WHERE cihaz=? ORDER BY basladi DESC LIMIT 15').all(cihaz) as Is[];
    return {pc:opts.cihazAdi,isler:isler.map(goster)};
  });
  app.post('/is',async(req,reply)=>{
    const cihaz=cihazBul(req.headers.authorization);
    if(!cihaz)return reply.code(401).send({hata:'Eşleştirme gerekli.'});
    const b=isSemasi.safeParse(req.body);
    if(!b.success)return reply.code(400).send({hata:'Geçersiz iş veya onay.'});
    const {id,tur}=b.data;
    const onceki=isOku(id,cihaz);
    if(onceki){
      if(onceki.tur!==tur)return reply.code(409).send({hata:'Bu iş kimliği başka bir istek için kullanıldı.'});
      return goster(onceki);
    }
    const an=saat();
    // Claim locally before any effect. A retry can never repeat this id,
    // including the case where the process stopped without recording a result.
    const alma=db.prepare(`INSERT OR IGNORE INTO pilot_is
      SELECT ?,?,?,'calisiyor',?,NULL,NULL
      WHERE NOT EXISTS(SELECT 1 FROM pilot_is WHERE cihaz=? AND durum='calisiyor' AND basladi>?)`)
      .run(id,cihaz,tur,an,cihaz,an-beklemeSiniri);
    if(!alma.changes){
      const yarisan=isOku(id,cihaz);
      if(yarisan && yarisan.tur===tur)return goster(yarisan);
      return reply.code(409).send({hata:'Başka bir iş çalışıyor veya iş kimliği kullanılmış.'});
    }
    try {
      const sonuc=await opts.calistir(tur);
      db.prepare("UPDATE pilot_is SET durum='hazir',sonuc=? WHERE id=? AND cihaz=?").run(JSON.stringify(sonuc),id,cihaz);
    } catch {
      db.prepare("UPDATE pilot_is SET durum='hata' WHERE id=? AND cihaz=?").run(id,cihaz);
    }
    return goster(isOku(id,cihaz)!);
  });
  app.post('/goruldu',async(req,reply)=>{
    const cihaz=cihazBul(req.headers.authorization);
    if(!cihaz)return reply.code(401).send({hata:'Eşleştirme gerekli.'});
    const b=idSemasi.safeParse(req.body);
    if(!b.success)return reply.code(400).send({hata:'Geçersiz iş.'});
    if(!db.prepare("UPDATE pilot_is SET goruldu=COALESCE(goruldu,?) WHERE id=? AND cihaz=? AND durum='hazir'").run(saat(),b.data.id,cihaz).changes)
      return reply.code(404).send({hata:'Hazır sonuç bulunamadı.'});
    return goster(isOku(b.data.id,cihaz)!);
  });
  return {app,kodUret,bagKes};
}
