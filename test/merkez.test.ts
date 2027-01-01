import { expect,it,vi,afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { guvenlikKancasiEkle } from '../src/server/api.ts';
import { createGuard } from '../src/server/security.ts';
import type { Durum } from '../src/shared/model.ts';
import { Merkez, merkezApi } from '../src/server/merkez.ts';

const an=Date.now(), gun=86400000;
const istek={eylem:'incele',proje:'web',onay:true,talimat:'Menüyü incele',zaman:an+1000};
const acik=new Set<Merkez>();
function kur(db=':memory:'){
  const d={isler:[],bekleyenler:[],aliceOnaylari:[]} as unknown as Durum;
  const izin=vi.fn((p:string):string|undefined=>p==='web'?p:undefined);
  const baslat=vi.fn(()=>'oturum1');
  const m=new Merkez(db,{durum:()=>d,izin,baslat});
  acik.add(m);
  return {m,d,izin,baslat,oku:()=>m.uygula({eylem:'oku'})};
}
afterEach(()=>{for(const m of acik)m.kapat();acik.clear();});

it('yeniden açılışta aynı incelemeyi bir kez gönderir',()=>{
  const tmp=mkdtempSync(path.join(os.tmpdir(),'alice-test-'));
  try{
    const f=path.join(tmp,'plan.sqlite');
    const ilk=kur(f);
    ilk.m.uygula(istek,an);
    ilk.m.kapat();acik.delete(ilk.m);
    const {m,baslat,oku}=kur(f);
    m.kontrol(an);expect(baslat).not.toHaveBeenCalled();
    m.kontrol(an+1001);m.kontrol(an+15000);
    expect(baslat).toHaveBeenCalledTimes(1);
    expect(oku().kayitlar[0]?.isId).toBe('oturum1');
    m.kapat();acik.delete(m);
  }finally{rmSync(tmp,{recursive:true,force:true});}
});
it('izin ve onay olmadan kabul etmez, zamanı gelince tekrar denetler',()=>{
  const {m,izin,baslat}=kur();
  for(const alan of [{onay:false},{proje:'başka'},{zaman:an},{mod:'bypassPermissions'}])
    expect(()=>m.uygula({...istek,...alan},an)).toThrow();
  m.uygula(istek,an);izin.mockReturnValue(undefined);m.kontrol(an+1500);
  expect(baslat).not.toHaveBeenCalled();
});
it('iptal ve gecikme sonrası göndermez',()=>{
  const {m,oku,baslat}=kur();m.uygula(istek,an);
  m.uygula({eylem:'iptal',id:oku().planlar[0]?.id});
  m.kontrol(an+1100);m.uygula(istek,an);m.kontrol(an+gun);
  expect(baslat).not.toHaveBeenCalled();expect(oku().kayitlar[0]?.tur).toBe('Süresi geçti');
});
it('günlük özeti telafi eder, tekrar etmez ve model çağırmaz',()=>{
  const {m,oku,baslat}=kur();
  for(const zaman of [an+2000,an+3000])m.uygula({eylem:'gunluk',zaman},an);
  m.kontrol(an+4*gun);m.kontrol(an+4*gun);
  expect(oku().planlar[0]?.zaman).toBe(an+4*gun+3000);
  expect(oku().kayitlar).toHaveLength(1);expect(baslat).not.toHaveBeenCalled();
});
it('durum değiştiğinde tek hata kaydı açar',()=>{
  const {m,d,oku}=kur();
  d.isler=[{id:'abc',gorev:'Test',durum:'calisiyor',basladi:new Date(an-120000).toISOString()} as Durum['isler'][number]];
  m.kontrol(an);d.isler[0]!.durum='hata';m.kontrol(an+1);m.kontrol(an+2);
  expect(oku().kayitlar).toHaveLength(1);
});
it('API okuma ve yazmada panel anahtarı ister',async()=>{
  const app=Fastify(),guard=createGuard(4545);
  guvenlikKancasiEkle(app,guard);merkezApi(app,kur().m);
  for(const eylem of ['oku','ozet']){
    const params={method:'POST' as const,url:'/api/merkez',payload:{eylem}};
    const host='127.0.0.1:4545';
    expect((await app.inject({...params,headers:{host}})).statusCode).toBe(403);
    expect((await app.inject({...params,headers:{host,'x-orkestra-token':guard.token}})).statusCode).toBe(200);
  }
  await app.close();
});
it('aynı incelemeyi iki kere kaydetmez',()=>{
  const {m,oku}=kur();m.uygula(istek,an);
  expect(()=>m.uygula(istek,an)).toThrow(/zaten/);
  expect(oku().planlar).toHaveLength(1);
});
it('boşta olan oturumu karar saymaz, yeni karar ve teslimi ayrı kaydeder',()=>{
  const {m,d,oku}=kur();
  const is={id:'1',gorev:'Rapor',durum:'bekliyor'} as Durum['isler'][number];
  d.isler=[is];m.kontrol(an);
  expect(oku().kayitlar).toHaveLength(0);
  d.bekleyenler=[{isId:'1',id:'s1'} as Durum['bekleyenler'][number]];
  m.kontrol(an+1);m.kontrol(an+2);
  d.bekleyenler=[];is.durum='tamam';is.degisen=['rapor.txt'];is.raporVar=true;
  m.kontrol(an+3);
  expect(oku().kayitlar.map(k=>k.tur)).toEqual(['Teslim','Karar bekliyor']);
  expect(oku().kayitlar[0]?.metin).toContain('1 dosya bildirildi · Rapor mevcut');
});

it('boşta değişiklik yokken SQLite yazma işlemi açmaz',()=>{
  const {m,d}=kur();
  d.isler=[{id:'sabit-1',gorev:'Sabit',durum:'tamam',basladi:new Date(an-120000).toISOString(),bitti:new Date(an-90000).toISOString()} as Durum['isler'][number]];
  m.kontrol(an);
  const db=(m as unknown as { db: { exec: (sql: string) => void } }).db;
  const execSpy=vi.spyOn(db,'exec');
  for(let i=1;i<=10;i++) m.kontrol(an+i*15000);
  expect(execSpy).not.toHaveBeenCalled();
  // Durum değişince yeniden yazma işlemi açar
  d.isler[0]!.durum='hata';
  m.kontrol(an+11*15000);
  expect(execSpy).toHaveBeenCalledWith('BEGIN IMMEDIATE');
});
