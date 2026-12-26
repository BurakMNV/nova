const $ = id => document.getElementById(id);
const saat = new Intl.DateTimeFormat(globalThis.novaDil?.yerel ?? 'tr-TR',{timeZone:'Europe/Istanbul',hour:'2-digit',minute:'2-digit',day:'numeric',month:'short'});
const istanbul = ms => new Date(ms + 10800000).toISOString().slice(0,16);
const an = tarih => Date.parse(tarih + '+03:00');

export function merkezKur({istek,demo,projeYolu,durumAl,sec}){
  const dialog=$('merkez'), form=$('plan-form'), mesaj=$('merkez-mesaj');
  let veri, proje, meşgul=false, sonOkuma;
  const ornek={planlar:[],kayitlar:[]};
  function dene(c){
    const d=durumAl();
    if(c.eylem==='ozet')ornek.kayitlar.unshift({zaman:Date.now(),tur:'Demo özeti',
      metin:d.isler.filter(i=>i.durum==='calisiyor').length+' aktif iş · '+d.bekleyenler.length+' bekleyen karar · '+d.isler.filter(i=>i.durum==='tamam').length+' teslim'});
    if(c.eylem==='iptal')ornek.planlar=ornek.planlar.filter(p=>p.id!==c.id);
    if(c.eylem==='gunluk'||c.eylem==='incele'){
      if(c.zaman<=Date.now()||c.zaman>Date.now()+30*86400000)throw Error('Gelecek 30 gün içinde bir saat seç.');
      if(c.eylem==='incele'&&ornek.planlar.some(p=>p.zaman===c.zaman&&p.proje===c.proje&&p.talimat===c.talimat))
        throw Error('Aynı inceleme zaten planlandı.');
      const gunluk=c.eylem==='gunluk';
      if(gunluk)ornek.planlar=ornek.planlar.filter(p=>!p.gunluk);
      ornek.planlar.push({...c,id:crypto.randomUUID(),gunluk});
      ornek.planlar.sort((a,b)=>a.zaman-b.zaman);
    }
    return ornek;
  }
  function satir(kutu,ad,icerik,eylem,fn){
    const el=document.createElement('article'), b=document.createElement('strong'), p=document.createElement('p');
    b.textContent=ad;p.textContent=icerik;
    el.append(b,p);
    if(eylem){
      const btn=document.createElement('button');
      btn.textContent=eylem;btn.onclick=fn;el.append(btn);
    }
    kutu.append(el);
  }
  function yaz(){
    $('merkez-mod').textContent=demo?'Demo · Planlar yalnızca önizlemedir. Gerçek görev çalışmaz.':
      veri.surekli?'Merkez çalışıyor · Panel kapalıyken de takip sürer.':'Planladığın iş, saati geldiğinde Nova açıksa başlar.';
    const plan=$('merkez-plan'), akis=$('merkez-akis');
    plan.textContent=veri.planlar.length?'':'Henüz bir plan yok.';
    akis.textContent=veri.kayitlar.length?'':'İlk rapor için “Şimdi özetle”yi seç.';
    for(const p of veri.planlar) satir(plan,saat.format(p.zaman),p.gunluk?'Her gün · Durum özeti':
      p.proje.split(/[\\/]/).pop()+' · '+p.talimat,'İptal et',()=>guncelle({eylem:'iptal',id:p.id}));
    for(const k of veri.kayitlar){
      const ac=k.isId&&durumAl()?.isler.some(i=>i.id===k.isId);
      satir(akis,k.tur+' · '+saat.format(k.zaman),k.metin,ac?'İşe git':'',()=>{dialog.close();sec(k.isId);});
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
  async function guncelle(c={eylem:'oku'}){
    if(meşgul)return;
    meşgul=true;
    const okuma=c.eylem==='oku';
    try{
      const yeni=demo?dene(c):await istek('/api/merkez',c);
      const fark=!okuma||JSON.stringify(yeni)!==JSON.stringify(veri);
      veri=yeni;sonOkuma=Date.now();
      if(dialog.open&&fark)yaz();
      if(!okuma)mesaj.textContent=c.eylem==='iptal'?'Plan iptal edildi.':c.eylem==='ozet'?'Özet günlüğe eklendi.':'Plan kaydedildi.';
      if(c.eylem==='incele'){ form.elements.talimat.value='';form.elements.onay.checked=false; }
    }catch(e){
      sonOkuma=0;
      if(dialog.open)mesaj.textContent=e.message+' Kayıtları kontrol et.';
    }finally{meşgul=false;}
  }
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
      form.querySelector('button').disabled=!proje;
      form.elements.onay.checked=false;
    };
    liste.onchange();
    form.elements.onay.checked=false;
    form.elements.tarih.value=istanbul(Date.now()+3600000);
    mesaj.textContent='';
    dialog.showModal();
    if(veri)yaz();
    guncelle();
  };
  $('merkez-kapat').onclick=()=>dialog.close();
  $('simdi-ozet').onclick=()=>guncelle({eylem:'ozet'});
  $('gunluk-form').onsubmit=e=>{
    e.preventDefault();
    let zaman=an(istanbul(Date.now()).slice(0,11)+e.target.elements.saat.value);
    if(zaman<=Date.now())zaman+=86400000;
    guncelle({eylem:'gunluk',zaman});
  };
  form.onsubmit=e=>{
    e.preventDefault();
    if(!proje||!durumAl()?.projeler.includes(proje)){mesaj.textContent='Proje değişti. Merkezi tekrar aç.';return;}
    guncelle({eylem:'incele',proje,zaman:an(form.elements.tarih.value),talimat:form.elements.talimat.value.trim(),onay:form.elements.onay.checked});
  };
  if(!demo){
    guncelle();
    setInterval(()=>{if(!document.hidden)guncelle();},30000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)guncelle();});
  }
  return {ozet:()=>veri?{demo,sonOkuma,planlar:veri.planlar.map(({zaman,gunluk})=>({zaman:saat.format(zaman),gunluk})),
    son:veri.kayitlar.slice(0,5).map(({tur,zaman,isId})=>({tur,zaman:saat.format(zaman),isId}))}:null};
}
