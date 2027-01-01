import { it, expect } from 'vitest';
// @ts-expect-error public tarayıcı modülünde d.ts yok
import { cakismalariBul, sonrakiAdim } from '../public/rehber.js';

const a = { id:'a', proje:'C:\\Web', durum:'calisiyor', degisen:['src/Page.ts','./src/page.ts'] };
const b = { id:'b', proje:'C:/web', durum:'bekliyor' };
const arac = (ad:string,durum='tamam')=>({arac:{ad,ozet:'C:/Web/src/Page.ts',durum}});
it('Windows yollarını birleştirir, aynı işteki tekrarları saymaz',()=>{
  expect(cakismalariBul([a,{...b,etkinlik:[arac('Write')]}])).toEqual([{dosya:'src/Page.ts',isler:['a','b']}]);
});
it('okuma, hatalı yazma, farklı proje ve kapanmış işi ayırır',()=>{
  expect(cakismalariBul([a,{...b,etkinlik:[arac('Read'),arac('Edit','hata')]},
    {...a,id:'c',proje:'C:/Web2'}, {...a,id:'d',durum:'tamam'}])).toEqual([]);
});
it('tek oturumun iki görünümünü tek iş sayar',()=>{
  expect(cakismalariBul([{...a,sessionId:'abc'},{...a,id:'oturum:abc'}])).toEqual([]);
});
it('ilk kararı ve 3 dakikadır sessiz olan çalışanı bulur',()=>{
  const is = {...a,sonHareket:new Date(0).toISOString()};
  const yeni = {...a,id:'taze',sonHareket:new Date(120000).toISOString()};
  const eski = {ilkT:'2026-01-01'};
  const sonuc = sonrakiAdim({isler:[is,yeni,b]},[{ilkT:'2026-02-01'},eski],180000);
  expect(sonuc.karar).toBe(eski);
  expect(sonuc.takilanlar).toEqual([is]);
});
