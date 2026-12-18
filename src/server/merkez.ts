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
type Plan = { id:string; proje:string; talimat:string; zaman:number; gunluk:number };
type Kayit = { id:string; zaman:number; metin:string; isId:string|null; tur:string };
const gun = 86400000;
const zaman = z.number().int().positive();
const komut = z.discriminatedUnion('eylem', [
  z.object({eylem:z.literal('oku')}).strict(),
  z.object({eylem:z.literal('ozet')}).strict(),
  z.object({eylem:z.literal('iptal'),id:z.string().uuid()}).strict(),
  z.object({eylem:z.literal('gunluk'),zaman}).strict(),
  z.object({eylem:z.literal('incele'),zaman,proje:z.string().max(1024),talimat:z.string().trim().min(3).max(1200),onay:z.literal(true)}).strict(),
]);

export function rapor(d:Durum, an:number) {
  const son = d.isler.filter(i => i.bitti && Date.parse(i.bitti)>=an-gun);
  const karar = d.bekleyenler.length + d.aliceOnaylari.filter(o=>o.durum==='bekliyor').length;
  const calisan = d.isler.filter(i=>i.durum==='calisiyor').length;
  const biten = son.filter(i=>i.durum==='tamam').length;
  const sorun = son.filter(i=>['hata','ihlal','yarida'].includes(i.durum)).length;
  return calisan+' aktif iş · '+karar+' karar bekliyor. Son 24 saatte görünen kayıtlarda '+biten+' teslim, '+sorun+' sorun.';
}

// Bir süreç, tek yerel dosya. Dış etki öncesi SQLite işlemini tamamla.
// Başlatma sırasında kesinti olursa ikinci kez göndermek yerine belirsizliği göster.
export class Merkez {
  private db:DatabaseSync;
  constructor(dosya:string,private kaynak:Kaynak,readonly surekli=false) {
    this.db=new DatabaseSync(dosya);
    this.db.exec("CREATE TABLE IF NOT EXISTS plan(id TEXT PRIMARY KEY,proje TEXT,talimat TEXT,zaman INTEGER,gunluk INTEGER);"+
      "CREATE TABLE IF NOT EXISTS kayit(id TEXT PRIMARY KEY,zaman INTEGER,metin TEXT,isId TEXT,tur TEXT);"+
      "CREATE TABLE IF NOT EXISTS gorulen(id TEXT PRIMARY KEY,durum TEXT,t INTEGER)");
  }
  kapat(){this.db.close();}
  private kaydet(an:number,tur:string,metin:string,isId:string|null=null,id=randomUUID()){
    this.db.prepare('INSERT OR REPLACE INTO kayit VALUES(?,?,?,?,?)').run(id,an,metin,isId,tur);
    this.db.exec('DELETE FROM kayit WHERE rowid NOT IN (SELECT rowid FROM kayit ORDER BY zaman DESC,rowid DESC LIMIT 100)');
  }
  private planlar(){
    return this.db.prepare('SELECT * FROM plan ORDER BY zaman').all() as Plan[];
  }
  private islem(fn:()=>void){
    this.db.exec('BEGIN IMMEDIATE');
    try {fn();this.db.exec('COMMIT');}
    catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  kontrol(an=Date.now()){
    const d=this.kaynak.durum();
    const kararlar=new Map(d.bekleyenler.map(k=>[k.isId,k.id]));
    const oku=this.db.prepare('SELECT durum FROM gorulen WHERE id=?');
    const yaz=this.db.prepare('INSERT OR REPLACE INTO gorulen VALUES(?,?,?)');
    this.islem(()=>{
      for(const i of d.isler){
        const onceki=oku.get(i.id)?.durum;
        // Boşta olan bir başkan da "bekliyor" durumundadır. Kararı kimliğiyle izle.
        const karar=kararlar.get(i.id) ?? i.soru?.id;
        const adim=karar ? 'karar:'+karar : i.durum;
        if(onceki===adim)continue;
        yaz.run(i.id,adim,an);
        const tur=karar?'Karar bekliyor':({
          hata:'Hata',ihlal:'Yetki sorunu',yarida:'Yarım kaldı',tamam:'Teslim',
          calisiyor:'Çalışıyor',bekliyor:'Tur sona erdi'
        } as Record<string,string>)[i.durum];
        if(!tur || (!onceki && !karar && Date.parse(i.bitti || i.basladi || '')<an-60000))continue;
        if(!onceki && !karar && !i.bitti && i.durum!=='calisiyor')continue;
        const kanit=[
          i.degisen?.length ? i.degisen.length+' dosya bildirildi' : '',
          i.raporVar ? 'Rapor mevcut' : '',
        ].filter(Boolean);
        this.kaydet(an,tur,[i.gorev.slice(0,160),...kanit].join(' · '),i.id);
      }
      this.db.prepare('DELETE FROM gorulen WHERE t<?').run(an-30*gun);
    });
    for(const p of this.planlar()){
      if(p.zaman>an)break;
      let gonder=false;
      const id=randomUUID();
      this.islem(()=>{
        if(!this.db.prepare('DELETE FROM plan WHERE id=? AND zaman=?').run(p.id,p.zaman).changes)return;
        if(p.gunluk){
          const sonraki=p.zaman+(1+Math.floor((an-p.zaman)/gun))*gun;
          this.db.prepare("INSERT INTO plan VALUES(?,'','',?,1)").run(p.id,sonraki);
          this.kaydet(an,'Günlük özet',rapor(d,an));
        }else if(an-p.zaman>15*60000){
          this.kaydet(an,'Süresi geçti','15 dakikadan fazla gecikti, gönderilmedi. '+p.talimat.slice(0,100));
        }else{
          this.kaydet(an,'Kontrol gerekli','Gönderim doğrulanamadı. '+p.talimat.slice(0,100),null,id);
          gonder=true;
        }
      });
      if(!gonder)continue;
      if(this.kaynak.izin(p.proje)!==p.proje){
        this.kaydet(an,'Gönderilmedi','Proje erişimi değişti.',null,id);
        continue;
      }
      try{
        const isId=this.kaynak.baslat(p.proje,p.talimat);
        this.kaydet(an,'İnceleme başlatıldı',p.talimat.slice(0,160),isId,id);
      }catch{
        this.kaydet(an,'Kontrol gerekli','Başlatma doğrulanamadı. Oturumları kontrol et.',null,id);
      }
    }
  }
  uygula(girdi:unknown,an=Date.now()){
    const c=komut.parse(girdi);
    if(c.eylem==='ozet')this.kaydet(an,'Anlık özet',rapor(this.kaynak.durum(),an));
    if(c.eylem==='iptal'&&!this.db.prepare('DELETE FROM plan WHERE id=?').run(c.id).changes)throw new Error('Plan artık beklemiyor.');
    if(c.eylem==='gunluk'||c.eylem==='incele'){
      if(c.zaman<=an||c.zaman>an+(c.eylem==='gunluk'?1:30)*gun)throw new Error('Geçersiz zaman.');
      const proje=c.eylem==='incele'?this.kaynak.izin(c.proje):'';
      if(proje===undefined||c.eylem==='incele'&&!proje)throw new Error('Proje bulunamadı.');
      this.islem(()=>{
        if(c.eylem==='gunluk')this.db.exec('DELETE FROM plan WHERE gunluk=1');
        else {
          const tek=this.planlar().filter(p=>!p.gunluk);
          if(tek.some(p=>p.zaman===c.zaman && p.proje===proje && p.talimat===c.talimat))
            throw new Error('Aynı inceleme zaten planlandı.');
          if(tek.length>=10)throw new Error('Plan sınırı.');
        }
        this.db.prepare('INSERT INTO plan VALUES(?,?,?,?,?)').run(randomUUID(),proje,c.eylem==='incele'?c.talimat:'',c.zaman,Number(c.eylem==='gunluk'));
      });
    }
    return {surekli:this.surekli,planlar:this.planlar(),kayitlar:this.db.prepare('SELECT * FROM kayit ORDER BY zaman DESC,rowid DESC LIMIT 30').all() as Kayit[]};
  }
}
export function merkezApi(app:FastifyInstance,merkez:Merkez){
  app.post('/api/merkez',{bodyLimit:8192},async(req,reply)=>{
    reply.header('cache-control','no-store');
    try{return merkez.uygula(req.body);}
    catch(e){
      const bilinen=['Plan artık beklemiyor.','Geçersiz zaman.','Proje bulunamadı.','Plan sınırı.','Aynı inceleme zaten planlandı.'];
      return reply.code(400).send({hata:e instanceof Error&&bilinen.includes(e.message)?e.message:'Merkez isteği tamamlanamadı.'});
    }
  });
}
