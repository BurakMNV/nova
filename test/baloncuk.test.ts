import { describe, expect, it } from 'vitest';
// @ts-expect-error Tarayıcı modülü, sunucuya bağlı değildir.
import { kartDogrula, gorevAnalizi, sohbetKimligi, sohbeteEkle } from '../public/baloncuk.js';
import { readFileSync } from 'node:fs';

describe('Nova kartları', () => {
  const kart={baslik:'Kıyas',metin:'Örnek ölçüm',hedef:'isler'};
  it('ek alanları ayıklar, yalnız panel içinde gezinir',()=>{
    expect(kartDogrula({...kart,url:'https://example.org',html:'<script>'})).toEqual({...kart,veriler:[]});
    for(const hedef of ['https://example.org','komut','onayla','__proto__']) {
      expect(kartDogrula({...kart,hedef})).toBeUndefined();
    }
  });
  it('eksik, aşırı uzun veya geçersiz sayılı grafikleri reddeder',()=>{
    expect(kartDogrula({...kart,metin:' '.repeat(5)})).toBeUndefined();
    expect(kartDogrula({...kart,baslik:'x'.repeat(81)})).toBeUndefined();
    for (const deger of [NaN, Infinity, -1, '10', null]) {
      expect(kartDogrula({...kart,veriler:[{etiket:'A',deger}]})).toBeUndefined();
    }
    expect(kartDogrula({...kart,veriler:Array(9).fill({etiket:'A',deger:1})})).toBeUndefined();
    expect(kartDogrula({...kart,veriler:[{etiket:'A',deger:0}]})).toBeDefined();
  });
  it('aktif işler anlık, biten ve sorunlu işler yalnız 24 saat içindedir',()=>{
    const an=Date.parse('2026-12-15T10:00Z');
    const is=(durum:string,saat:number)=>({durum,bitti:new Date(an-saat*3600000).toISOString()});
    const sonuc=gorevAnalizi([{durum:'calisiyor'},{durum:'bekliyor'},is('tamam',24),is('tamam',25),
      is('hata',-1),is('ihlal',1),is('yarida',4),is('kapali',0)],[{id:'k'}],an);
    expect(sonuc.map((v:{deger:number})=>v.deger)).toEqual([1,1,1,2]);
  });
  it('Sabah özetim son 24 saatte turu biten başkan işlerini de biten/sorunlu sayar (bulgu 18c)', () => {
    const an = Date.parse('2026-12-15T10:00Z');
    const t = (saat: number) => new Date(an - saat * 3600000).toISOString();
    const isler = [
      { id: 'c1', tur: 'baskan', durum: 'bekliyor', sonHareket: t(2), etkinlik: [{ tur: 'operator', metin: 'a' }, { tur: 'sonuc', turSonucu: 'tamam' }] },
      { id: 'c2', tur: 'baskan', durum: 'bekliyor', sonHareket: t(3), etkinlik: [{ tur: 'operator', metin: 'b' }, { tur: 'sonuc', turSonucu: 'hata' }] },
      { id: 'c3', tur: 'baskan', durum: 'bekliyor', sonHareket: t(1), etkinlik: [{ tur: 'operator', metin: '1' }, { tur: 'sonuc', turSonucu: 'tamam' }, { tur: 'operator', metin: '2' }, { tur: 'metin', metin: 'Durduruldu.' }] },
      { id: 'c4', tur: 'baskan', durum: 'bekliyor', sonHareket: t(30), etkinlik: [{ tur: 'sonuc', turSonucu: 'tamam' }] },
    ];
    const sonuc = gorevAnalizi(isler, [], an);
    expect(sonuc.map((v: { etiket: string; deger: number }) => [v.etiket, v.deger])).toEqual([
      ['Çalışıyor', 0], ['Karar bekliyor', 0], ['Biten · 24 sa', 1], ['Sorun · 24 sa', 1],
    ]);
  });
  it('düz yanıtlar sohbet başına tek kartta toplanır, kart projeye göre gruplanır',()=>{
    const a=sohbetKimligi({proje:'C:\\work\\kuafor',isId:'is1',baslik:'Randevu sayfası\nayrıntı'});
    expect(a).toEqual({anahtar:'sohbet:C:\\work\\kuafor|is1',grup:'C:\\work\\kuafor',isId:'is1',baslik:'Nova · kuafor · Randevu sayfası'});
    // Aynı sohbet aynı anahtarı alır; aynı projenin başka sohbeti aynı gruptadır.
    expect(sohbetKimligi({proje:'C:\\work\\kuafor',isId:'is1'}).anahtar).toBe(a.anahtar);
    const b=sohbetKimligi({proje:'C:\\work\\kuafor',sessionId:'s2'});
    expect(b.anahtar).not.toBe(a.anahtar);
    expect(b.grup).toBe(a.grup);
    expect(sohbetKimligi({proje:'/home/b/site',projeAdi:'Kuaför sitesi'}).baslik).toBe('Nova · Kuaför sitesi');
    expect(sohbetKimligi({}).baslik).toBe('Nova · Genel');
    expect(sohbetKimligi(undefined as never).anahtar).toBe('sohbet:|');
    expect(sohbetKimligi({proje:'x',baslik:'y'.repeat(200),isId:'1'}).baslik.length).toBe(80);
  });
  it('sohbet kartı tekrar eden mesajı eklemez ve en çok 30 mesaj tutar',()=>{
    let m:{etiket:string,metin:string}[]=[];
    m=sohbeteEkle(m,{etiket:'',metin:'Merhaba'});
    expect(sohbeteEkle(m,{etiket:'',metin:'Merhaba'})).toBe(m);
    for(let i=0;i<40;i++) m=sohbeteEkle(m,{etiket:'',metin:'m'+i});
    expect(m).toHaveLength(30);
    expect(m.at(-1)?.metin).toBe('m39');
  });
  it('hazır analiz tablosu ve KPI özet çiplerini doğrular, geçersiz satırı reddeder', () => {
    const gecerli = kartDogrula({
      baslik: 'Limit analizi',
      metin: 'Üç ajanın canlı kota özeti',
      ozetler: [{ etiket: 'Claude', deger: '%18', ton: 'iyi' }, { etiket: 'GPT', deger: '%78', ton: 'uyari' }],
      tablo: { sutunlar: ['Ajan', '5 Saat', 'Haftalık'], satirlar: [['Claude', '%18', '%32'], ['GPT', '%60', '%78']] },
    });
    expect(gecerli?.ozetler).toHaveLength(2);
    expect(gecerli?.tablo?.satirlar).toHaveLength(2);
    // Sütun sayısı tutmayan satır reddedilir
    expect(kartDogrula({
      baslik: 'Bozuk tablo',
      metin: 'Test',
      tablo: { sutunlar: ['A', 'B'], satirlar: [['tek']] },
    })).toBeUndefined();
  });
  it('panelde gizlenen kartları geri getiren düğme vardır',()=>{
    const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
    expect(html).toMatch(/<aside id="balonlar"[\s\S]*data-gizli[\s\S]*<\/aside>/);
  });
});
