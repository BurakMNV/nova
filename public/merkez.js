const $ = id => document.getElementById(id);
const saat = new Intl.DateTimeFormat(globalThis.novaDil?.yerel ?? 'tr-TR',{hour:'2-digit',minute:'2-digit',day:'numeric',month:'short'});
const cevir = s => globalThis.novaDil?.cevir ? globalThis.novaDil.cevir(s) : s;
const iki = n => String(n).padStart(2,'0');
const GUN_SIRASI = [1,2,3,4,5,6,0];
const GUN_AD = {1:'Pzt',2:'Sal',3:'Çar',4:'Per',5:'Cum',6:'Cmt',0:'Paz'};
const BRIFING_TURLERI = new Set(['Sabah brifingi','Günlük özet','Anlık özet','Demo özeti']);

function yerelTarih(ms){
  const d=new Date(ms);
  return `${d.getFullYear()}-${iki(d.getMonth()+1)}-${iki(d.getDate())}T${iki(d.getHours())}:${iki(d.getMinutes())}`;
}
function yerelAn(tarih){
  const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(tarih||'');
  if(!m)return NaN;
  return new Date(Number(m[1]),Number(m[2])-1,Number(m[3]),Number(m[4]),Number(m[5]),0,0).getTime();
}
function saatYazi(ms){
  const d=new Date(ms);
  return `${iki(d.getHours())}:${iki(d.getMinutes())}`;
}
function sonrakiYerel(an,tekrar,saatMetni,gunler=[]){
  const m=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(saatMetni||'');
  if(!m)throw Error('Geçersiz zaman.');
  const hh=Number(m[1]), mm=Number(m[2]);
  const bas=new Date(an);
  for(let ek=0;ek<=8;ek++){
    const aday=new Date(bas.getFullYear(),bas.getMonth(),bas.getDate()+ek,hh,mm,0,0);
    if(aday.getTime()<=an)continue;
    const g=aday.getDay();
    if(tekrar==='hergun'||(tekrar==='haftaici'&&g>=1&&g<=5)||(tekrar==='gunler'&&gunler.includes(g)))return aday.getTime();
  }
  throw Error('Geçersiz zaman.');
}
function projeAdi(yol){ return (yol||'').split(/[\\/]/).filter(Boolean).at(-1)||yol||''; }
function tekrarMetni(p){
  const s=p.saat||saatYazi(p.zaman);
  if(p.tekrar==='hergun')return `Her gün · ${s}`;
  if(p.tekrar==='haftaici')return `Hafta içi · ${s}`;
  if(p.tekrar==='gunler'){
    const adlar=GUN_SIRASI.filter(g=>(p.gunler||[]).includes(g)).map(g=>cevir(GUN_AD[g]));
    return `${adlar.join(', ')} · ${s}`;
  }
  return 'Bir kez';
}
function demoBrifing(d,planlar,an=Date.now()){
  const gun=86400000;
  const kisa=s=>{const t=String(s||'').replace(/\s+/g,' ').trim();return t.length>80?t.slice(0,79)+'…':t;};
  const liste=arr=>{const ilk=arr.slice(0,5).map(kisa);return arr.length>5?`${ilk.join(', ')} (+${arr.length-5})`:ilk.join(', ');};
  const isHarita=new Map((d?.isler||[]).map(i=>[i.id,i]));
  const calisan=(d?.isler||[]).filter(i=>i.durum==='calisiyor');
  const kararlar=[
    ...(d?.bekleyenler||[]).map(k=>(isHarita.get(k.isId)?.gorev||k.baslik||'').trim()),
    ...(d?.aliceOnaylari||[]).filter(o=>o.durum==='bekliyor').map(o=>(o.ozet||o.islem||'').trim()),
  ].filter(Boolean);
  const son=(d?.isler||[]).filter(i=>i.bitti&&Date.parse(i.bitti)>=an-gun);
  const biten=son.filter(i=>i.durum==='tamam');
  const sonTur=i=>{for(const o of [...(i.etkinlik||[])].reverse()){if(o.turSonucu)return o.turSonucu;if(o.tur==='operator')return;}};
  const kararli=new Set((d?.bekleyenler||[]).map(k=>k.isId));
  const turuBiten=(d?.isler||[]).filter(i=>i.durum==='bekliyor'&&i.tur==='baskan'&&!i.soru&&!kararli.has(i.id)&&Date.parse(i.sonHareket||'')>=an-gun);
  const tamamTur=turuBiten.filter(i=>sonTur(i)==='tamam');
  const sorun=[...turuBiten.filter(i=>sonTur(i)==='hata'),...son.filter(i=>['hata','ihlal','yarida','kota'].includes(i.durum))];
  const bugun=new Date(an);
  const bugunPlan=planlar.filter(p=>!p.gunluk&&!p.duraklat&&p.zaman>=an).filter(p=>{
    const t=new Date(p.zaman);
    return t.getFullYear()===bugun.getFullYear()&&t.getMonth()===bugun.getMonth()&&t.getDate()===bugun.getDate();
  }).sort((a,b)=>a.zaman-b.zaman);
  const satirlar=[];
  if(calisan.length)satirlar.push(`Çalışan işler (${calisan.length}): ${liste(calisan.map(i=>i.gorev||i.id))}`);
  if(kararlar.length)satirlar.push(`Bekleyen kararlar (${kararlar.length}): ${liste(kararlar)}`);
  if(biten.length)satirlar.push(`Son 24 saatte bitenler (${biten.length}): ${liste(biten.map(i=>i.gorev||i.id))}`);
  if(tamamTur.length)satirlar.push(`Son 24 saatte turu biten (${tamamTur.length}): ${liste(tamamTur.map(i=>i.gorev||i.id))}`);
  if(sorun.length)satirlar.push(`Son 24 saatte sorunlu (${sorun.length}): ${liste(sorun.map(i=>i.gorev||i.id))}`);
  if(bugunPlan.length)satirlar.push(`Bugün zamanlanmış (${bugunPlan.length}): ${liste(bugunPlan.map(p=>`${saatYazi(p.zaman)} ${projeAdi(p.proje)} — ${kisa(p.talimat)}`))}`);
  return satirlar.length?satirlar.join('\n'):'Bugün için bekleyen karar, son 24 saatte biten iş veya zamanlanmış görev yok.';
}

export function merkezKur({istek,demo,projeYolu,durumAl,sec}){
  const dialog=$('merkez'), form=$('plan-form'), mesaj=$('merkez-mesaj');
  let veri, proje, meşgul=false, sonOkuma;
  const ornek={planlar:[],kayitlar:[]};
  function dene(c){
    const d=durumAl(), simdi=Date.now();
    if(c.eylem==='ozet')ornek.kayitlar.unshift({zaman:simdi,tur:'Demo özeti',metin:demoBrifing(d,ornek.planlar,simdi)});
    if(c.eylem==='iptal')ornek.planlar=ornek.planlar.filter(p=>p.id!==c.id);
    if(c.eylem==='duraklat'){
      const p=ornek.planlar.find(x=>x.id===c.id);
      if(!p)throw Error('Plan artık beklemiyor.');
      if(c.duraklat){ p.duraklat=true; p.duraklatNeden=''; }
      else{
        if(p.tekrar!=='tek')p.zaman=sonrakiYerel(simdi,p.tekrar,p.saat,p.gunler);
        else if(p.zaman<=simdi)throw Error('Bu görevin zamanı geçti.');
        p.duraklat=false;
        p.ardisikHata=0;
        p.duraklatNeden='';
      }
      ornek.planlar.sort((a,b)=>Number(a.duraklat)-Number(b.duraklat)||a.zaman-b.zaman);
    }
    if(c.eylem==='gunluk'){
      const hedefZaman=c.saat?sonrakiYerel(simdi,'hergun',c.saat):c.zaman;
      if(!Number.isFinite(hedefZaman)||hedefZaman<=simdi)throw Error('Geçersiz zaman.');
      ornek.planlar=ornek.planlar.filter(p=>!p.gunluk);
      ornek.planlar.push({
        id:crypto.randomUUID(),proje:'',talimat:'',zaman:hedefZaman,gunluk:1,
        tekrar:'hergun',saat:c.saat||saatYazi(hedefZaman),gunler:[],duraklat:false,
        sonIsId:null,sonZaman:null,sonSonuc:'',ardisikHata:0,duraklatNeden:'',
      });
      ornek.planlar.sort((a,b)=>Number(a.duraklat)-Number(b.duraklat)||a.zaman-b.zaman);
    }
    if(c.eylem==='incele'){
      const tekrar=c.tekrar||'tek';
      let hedefZaman;
      let gunler=[];
      if(tekrar==='tek'){
        if(!Number.isFinite(c.zaman)||c.zaman<=simdi||c.zaman>simdi+30*86400000)throw Error('Gelecek 30 gün içinde bir saat seç.');
        hedefZaman=c.zaman;
      }else{
        if(tekrar==='gunler'){
          gunler=[...new Set(c.gunler||[])].sort((a,b)=>a-b);
          if(!gunler.length)throw Error('En az bir gün seç.');
        }
        hedefZaman=sonrakiYerel(simdi,tekrar,c.saat,gunler);
      }
      const ayni=ornek.planlar.some(p=>!p.gunluk&&p.proje===c.proje&&p.talimat===c.talimat&&p.tekrar===tekrar&&
        (tekrar==='tek'?p.zaman===hedefZaman:p.saat===c.saat&&p.gunler.join(',')===gunler.join(',')));
      if(ayni)throw Error('Aynı inceleme zaten planlandı.');
      ornek.planlar.push({
        id:crypto.randomUUID(),proje:c.proje,talimat:c.talimat,zaman:hedefZaman,gunluk:0,
        tekrar,saat:tekrar==='tek'?'':c.saat,gunler,duraklat:false,
        sonIsId:null,sonZaman:null,sonSonuc:'',ardisikHata:0,duraklatNeden:'',
      });
      ornek.planlar.sort((a,b)=>Number(a.duraklat)-Number(b.duraklat)||a.zaman-b.zaman);
    }
    return ornek;
  }
  function satir(kutu,ad,icerikler,dugmeler=[]){
    const el=document.createElement('article'), b=document.createElement('strong');
    b.textContent=ad;
    el.append(b);
    const liste=Array.isArray(icerikler)?icerikler:[icerikler];
    for(const metin of liste){
      if(!metin)continue;
      const oge = typeof metin === 'object' ? metin : { metin };
      if(!oge.metin)continue;
      for(const parca of String(oge.metin).split('\n')){
        if(!parca)continue;
        const p=document.createElement('p');
        if(oge.sinif)p.className=oge.sinif;
        p.textContent=parca;
        el.append(p);
      }
    }
    if(dugmeler.length){
      const arac=document.createElement('div');
      arac.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin-top:8px';
      for(const [etiket,fn] of dugmeler){
        const btn=document.createElement('button');
        btn.type='button';btn.textContent=etiket;
        if(etiket==='Sil')btn.className='nova-tehlike';
        btn.onclick=fn;arac.append(btn);
      }
      el.append(arac);
    }
    kutu.append(el);
  }
  function yaz(){
    $('merkez-mod').textContent=demo?'Demo · Planlar yalnızca önizlemedir. Gerçek görev çalışmaz.':
      veri.surekli?'Merkez çalışıyor · Panel kapalıyken de takip sürer.':'Planladığın iş, saati geldiğinde Nova açıksa başlar.';
    const plan=$('merkez-plan'), akis=$('merkez-akis');
    plan.textContent=veri.planlar.length?'':'Henüz bir plan yok.';
    akis.textContent=veri.kayitlar.length?'':'İlk rapor için “Şimdi özetle”yi seç.';
    for(const p of veri.planlar){
      const baslik=p.gunluk
        ? `Sabah brifingi · Her gün · ${p.saat||saatYazi(p.zaman)}`
        : `${projeAdi(p.proje)} · ${tekrarMetni(p)}`;
      const sonrakiSatir=p.duraklat ? 'Sonraki çalışma: Duraklatıldı' : 'Sonraki çalışma: '+saat.format(p.zaman);
      const sonucSatir=p.sonSonuc
        ? 'Son sonuç: '+p.sonSonuc+(p.sonZaman?' · '+saat.format(p.sonZaman):'')
        : 'Son sonuç: Henüz çalışmadı';
      const nedenSatir=p.duraklat && p.duraklatNeden ? { metin: p.duraklatNeden, sinif: 'merkez-duraklat-neden' } : null;
      const icerik=p.gunluk
        ? [sonrakiSatir, nedenSatir, sonucSatir]
        : [p.talimat, sonrakiSatir, nedenSatir, sonucSatir];
      satir(plan, baslik, icerik, [
        [p.duraklat?'Yeniden aç':'Duraklat', ()=>guncelle({eylem:'duraklat',id:p.id,duraklat:!p.duraklat})],
        ['Sil', ()=>guncelle({eylem:'iptal',id:p.id})],
      ]);
    }
    for(const k of veri.kayitlar){
      const ac=k.isId&&durumAl()?.isler.some(i=>i.id===k.isId);
      satir(akis,k.tur+' · '+saat.format(k.zaman),k.metin,ac?[['İşe git',()=>{dialog.close();sec(k.isId);}]]:[]);
      const gecmis=k.isId && veri.kayitlar.filter(r=>r.isId===k.isId).reverse();
      if(gecmis?.length>1 && gecmis.at(-1)===k){
        const detay=document.createElement('details'), baslik=document.createElement('summary');
        baslik.textContent='İş geçmişi · '+gecmis.length+' kayıt';
        detay.append(baslik);
        for(const r of gecmis){
          const adim=document.createElement('p');
          adim.textContent=saat.format(r.zaman)+' · '+r.tur;
          detay.append(adim);
        }
        akis.lastElementChild.append(detay);
      }
    }
  }
  function tekrarAlaniGuncelle(){
    const secilen=form.elements.tekrar.value;
    const tek=secilen==='tek';
    const tarihAlan=$('plan-tarih-alan'), saatAlan=$('plan-saat-alan'), gunlerAlan=$('plan-gunler');
    tarihAlan.hidden=!tek;
    form.elements.tarih.disabled=!tek;
    form.elements.tarih.required=tek;
    saatAlan.hidden=tek;
    form.elements.saat.disabled=tek;
    form.elements.saat.required=!tek;
    gunlerAlan.hidden=secilen!=='gunler';
  }
  async function guncelle(c={eylem:'oku'}){
    if(meşgul)return;
    meşgul=true;
    const okuma=c.eylem==='oku';
    try{
      const yeni=demo?dene(c):await istek('/api/merkez',c);
      const fark=!okuma||JSON.stringify(yeni)!==JSON.stringify(veri);
      veri=yeni;sonOkuma=Date.now();
      if(dialog.open&&fark)yaz();
      if(!okuma){
        mesaj.textContent=c.eylem==='iptal'?'Plan silindi.'
          :c.eylem==='duraklat'?(c.duraklat?'Plan duraklatıldı.':'Plan yeniden açıldı.')
          :c.eylem==='ozet'?'Özet günlüğe eklendi.'
          :'Plan kaydedildi.';
      }
      if(c.eylem==='incele'){ form.elements.talimat.value='';form.elements.onay.checked=false; }
    }catch(e){
      sonOkuma=0;
      if(dialog.open)mesaj.textContent=e.message+' Kayıtları kontrol et.';
    }finally{meşgul=false;}
  }
  form.elements.tekrar.onchange=tekrarAlaniGuncelle;
  $('merkez-ac').onclick=()=>{
    proje=projeYolu();
    const liste=$('merkez-proje');
    liste.replaceChildren(new Option('Proje seç',''));
    // Klasör adı okunur; aynı adlı klasörler numara alır, tam yol ipucunda durur.
    const yollar=durumAl()?.projeler||[];
    const ad=(yol)=>yol.split(/[\\/]/).filter(Boolean).at(-1)||yol;
    for(const [i,yol] of yollar.entries()){
      const sira=yollar.slice(0,i).filter((y)=>ad(y)===ad(yol)).length;
      const secenek=new Option(ad(yol)+(sira?' ('+(sira+1)+')':''),yol);
      secenek.title=yol;
      liste.add(secenek);
    }
    liste.value=proje;
    liste.onchange=()=>{
      proje=liste.value;
      const gonder=form.querySelector('button[type="submit"], button:not([type])');
      if(gonder)gonder.disabled=!proje;
      form.elements.onay.checked=false;
    };
    liste.onchange();
    form.elements.onay.checked=false;
    form.elements.tarih.value=yerelTarih(Date.now()+3600000);
    tekrarAlaniGuncelle();
    const mevcutGunluk=veri?.planlar?.find(p=>p.gunluk&&p.saat);
    if(mevcutGunluk)$('gunluk-form').elements.saat.value=mevcutGunluk.saat;
    mesaj.textContent='';
    dialog.showModal();
    globalThis.__novaAcilis?.origin?.(dialog, $('merkez-ac'));
    globalThis.__novaAcilis?.basamak?.(dialog, '.merkez-ic > section, .merkez-ic article');
    if(veri)yaz();
    guncelle();
  };
  $('merkez-kapat').onclick=()=>dialog.close();
  $('simdi-ozet').onclick=()=>guncelle({eylem:'ozet'});
  $('gunluk-form').onsubmit=e=>{
    e.preventDefault();
    guncelle({eylem:'gunluk',saat:e.target.elements.saat.value});
  };
  form.onsubmit=e=>{
    e.preventDefault();
    if(!proje||!durumAl()?.projeler.includes(proje)){mesaj.textContent='Proje değişti. Merkezi tekrar aç.';return;}
    const tekrar=form.elements.tekrar.value;
    const ortak={eylem:'incele',tekrar,proje,talimat:form.elements.talimat.value.trim(),onay:form.elements.onay.checked};
    if(tekrar==='tek'){
      guncelle({...ortak,zaman:yerelAn(form.elements.tarih.value)});
      return;
    }
    if(tekrar==='gunler'){
      const gunler=[...form.querySelectorAll('input[name="gun"]:checked')].map(el=>Number(el.value));
      if(!gunler.length){mesaj.textContent='En az bir gün seç.';return;}
      guncelle({...ortak,saat:form.elements.saat.value,gunler});
      return;
    }
    guncelle({...ortak,saat:form.elements.saat.value});
  };
  if(!demo){
    guncelle();
    setInterval(()=>{if(!document.hidden)guncelle();},30000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)guncelle();});
  }
  return {ozet:()=>{
    if(!veri)return null;
    const brifing=veri.kayitlar.find(k=>BRIFING_TURLERI.has(k.tur));
    return {
      demo,sonOkuma,
      planlar:veri.planlar.map(({zaman,gunluk,tekrar,duraklat,sonSonuc,duraklatNeden,ardisikHata})=>({
        zaman:duraklat?'Duraklatıldı':saat.format(zaman),gunluk,tekrar,duraklat,sonSonuc,duraklatNeden,ardisikHata,
      })),
      son:veri.kayitlar.slice(0,5).map(({tur,zaman,isId})=>({tur,zaman:saat.format(zaman),isId})),
      sonBrifing:brifing?{zaman:saat.format(brifing.zaman),metin:brifing.metin}:null,
    };
  }};
}
