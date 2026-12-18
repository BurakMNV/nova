import { describe,expect,it } from 'vitest';
import { mkdtempSync,rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { telefonKokeni,telefonPilotKur } from '../src/server/telefon-pilot.ts';

const origin='http://127.0.0.1:4755',host='127.0.0.1:4755';
const sonuc={baslik:'README.md',satir:10,sha256:'a'.repeat(64)};
const headers=(token?:string)=>({host,origin,...(token?{authorization:'Bearer '+token}:{})});
async function esle(r:ReturnType<typeof telefonPilotKur>){
  const kod=r.kodUret();
  const y=await r.app.inject({method:'POST',url:'/esle',headers:headers(),payload:{kod}});
  expect(y.statusCode).toBe(200);
  expect((await r.app.inject({method:'POST',url:'/esle',headers:headers(),payload:{kod}})).statusCode).toBe(429);
  return y.json().token as string;
}
describe('Nova telefon pilotu',()=>{
  it('yalnızca loopback veya kuyruk ağı HTTPS kökenini kabul eder',()=>{
    for(const a of ['http://0.0.0.0:4755','http://192.168.1.4:4755','https://example.com','https://pc.ornek.ts.net/abc','https://pc.ornek.ts.net:8443','https://pc.ornek.ts.net/'])expect(()=>telefonKokeni(a)).toThrow();
    expect(telefonKokeni('https://pc.ornek.ts.net').hostname).toBe('pc.ornek.ts.net');
  });
  it('sahte host, çapraz köken, geçersiz yetki, süresi dolmuş kod ve cihaz iptalini durdurur',async()=>{
    let t=2_000_000_000_000;
    const r=telefonPilotKur({dosya:':memory:',koken:origin,cihazAdi:'PC',calistir:()=>sonuc,saat:()=>t});
    try{
      const kod=r.kodUret();
      expect((await r.app.inject({url:'/',headers:{host:'other.example'}})).statusCode).toBe(421);
      expect((await r.app.inject({method:'POST',url:'/esle',headers:{host,origin:'https://other.example'},payload:{kod}})).statusCode).toBe(403);
      expect((await r.app.inject({method:'POST',url:'/esle',headers:{host},payload:{kod}})).statusCode).toBe(403);
      expect((await r.app.inject({url:'/durum',headers:headers()})).statusCode).toBe(401);
      t+=300_001;
      expect((await r.app.inject({method:'POST',url:'/esle',headers:headers(),payload:{kod}})).statusCode).toBe(429);
      const token=await esle(r);
      r.bagKes();
      expect((await r.app.inject({url:'/durum',headers:headers(token)})).statusCode).toBe(401);
    }finally{await r.app.close()}
  });
  it('isteği aynı anda iki kez alsa veya baştan açılsa bile bir kez çalıştırır ve sonucu geri verir',async()=>{
    const folder=mkdtempSync(path.join(os.tmpdir(),'alice-telefon-test-'));
    const dosya=path.join(folder,'pilot.sqlite');
    let t=2_000_000_000_000,sayi=0, release!:()=>void;
    const opts={dosya,koken:origin,cihazAdi:'PC',saat:()=>t,calistir:async()=>{
      sayi++;await new Promise<void>(resolve=>{release=resolve});return sonuc;
    }};
    let r=telefonPilotKur(opts);
    try{
      const token=await esle(r), id=randomUUID();
      const payload={id,tur:'benioku',onay:true};
      const gonder=()=>r.app.inject({method:'POST',url:'/is',headers:headers(token),payload});
      const ilk=gonder();
      for(let i=0;sayi===0&&i<100;i++)await new Promise(resolve=>setImmediate(resolve));
      expect(sayi).toBe(1);
      try{
        expect((await gonder()).json().durum).toBe('calisiyor');
        expect((await r.app.inject({method:'POST',url:'/is',headers:headers(token),payload:{...payload,id:randomUUID()}})).statusCode).toBe(409);
        t+=30_001;
        expect((await gonder()).json().durum).toBe('kontrol_gerekli');
        expect(sayi).toBe(1);
      }finally{release()}
      expect((await ilk).json().sonuc).toEqual(sonuc);
      await r.app.close(); r=telefonPilotKur(opts);
      expect((await gonder()).json().durum).toBe('hazir');
      expect(sayi).toBe(1);
      expect((await r.app.inject({method:'POST',url:'/is',headers:headers(token),payload:{...payload,tur:'yolharitasi'}})).statusCode).toBe(409);
      const goruldu=()=>r.app.inject({method:'POST',url:'/goruldu',headers:headers(token),payload:{id}});
      expect((await goruldu()).json().goruldu).toBe(t);
      t+=999;
      expect((await goruldu()).json().goruldu).toBe(t-999);
      const baska=await esle(r);
      expect((await r.app.inject({url:'/durum',headers:headers(token)})).statusCode).toBe(401);
      expect((await r.app.inject({url:'/durum',headers:headers(baska)})).json().isler).toEqual([]);
    }finally{await r.app.close();rmSync(folder,{recursive:true,force:true})}
  });
  it('onaysız veya istemcinin yol seçtiği işleri kabul etmez',async()=>{
    const r=telefonPilotKur({dosya:':memory:',koken:origin,cihazAdi:'PC',calistir:()=>sonuc});
    try{
      const token=await esle(r),id=randomUUID();
      for(const payload of [{id,tur:'benioku'},{id,tur:'benioku',onay:true,yol:'C:/other'},{id,tur:'komut',onay:true}]){
        expect((await r.app.inject({method:'POST',url:'/is',headers:headers(token),payload})).statusCode).toBe(400);
      }
    }finally{await r.app.close()}
  });
});
