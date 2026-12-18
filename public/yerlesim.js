// Konumları piksel yerine kalan alanın oranı olarak sakla. Ekran küçülünce
// sınırla, genişleyince kullanıcının seçtiği yere dön.
const ETKILESIMLI='button,a,input,select,textarea,summary,label,option,[contenteditable],[role=button],[role=tab],[tabindex]';
const sinirla = x => Math.max(0, Math.min(1,x));
export function yerHesapla(genislik, yukseklik, w, h) {
  const x=Math.min(8,Math.max(0,(genislik-w)/2));
  const y=Math.min(8,Math.max(0,(yukseklik-h)/2));
  return {x,y,dx:Math.max(0,genislik-w-2*x),dy:Math.max(0,yukseklik-h-2*y)};
}
// Bırakırken kenara ya da ortaya 20 pikselden yakınsa oraya otursun (sol, orta, sağ / üst, orta, alt).
export function miknatisla(oran, alan, esik=20) {
  if (!(alan>0)) return oran;
  for (const hedef of [0,0.5,1]) if (Math.abs(oran-hedef)*alan<=esik) return hedef;
  return oran;
}
export function yerOku(v) {
  return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? {x:sinirla(v.x),y:sinirla(v.y)} : null;
}

export function yerlesimKur() {
  const paneller=new Map();
  const boyut=new ResizeObserver(kayitlar=>{
    for(const {target} of kayitlar) paneller.get(target)?.yerlestir();
  });
  function kur(id, ad, yuva) {
    const el=document.getElementById(id);
    if (!el) return;
    const tut=document.createElement('button');
    tut.type='button';
    tut.className='yer-tut';
    tut.title=ad+' · Sürükle veya ok tuşlarını kullan. Çift tıkla ya da Enter ile konumu sıfırla.';
    tut.setAttribute('aria-label',ad+' konumunu değiştir');
    tut.setAttribute('aria-description','Sürükleyin veya ok tuşlarını kullanın. İlk konum için Enter.');
    const kapsayici=yuva ? el.querySelector(yuva) : el;
    if(id==='balonlar') kapsayici.append(tut);
    else kapsayici.prepend(tut);
    const anahtar='alice-yer-v1-'+id;
    let yer=null, bas, kare=0, bekleyen, birakZamani;
    try { yer=yerOku(JSON.parse(localStorage.getItem(anahtar))); } catch {}
    function kaydet() {
      try {
        if(yer) localStorage.setItem(anahtar,JSON.stringify(yer));
        else localStorage.removeItem(anahtar);
      } catch {}
    }
    function olc() {
      const w=el.offsetWidth,h=el.offsetHeight;
      const kutu=el.getBoundingClientRect();
      // Sürüklemede yalnız bir kez ölç. Açılış animasyonunun ölçeği hesaba katılmaz.
      const onceX=Number(el.dataset.yerX)||0,onceY=Number(el.dataset.yerY)||0;
      return {...yerHesapla(innerWidth,innerHeight,w,h),sol:kutu.left-onceX,ust:kutu.top-onceY,w,h};
    }
    function ciz(b) {
      const x=Math.round(b.x+yer.x*b.dx-b.sol),y=Math.round(b.y+yer.y*b.dy-b.ust);
      el.dataset.yerX=String(x);el.dataset.yerY=String(y);
      el.style.setProperty('translate',x+'px '+y+'px','important');
      if(id==='komut'){
        const ust=b.ust+y, alt=innerHeight-ust-b.h;
        el.toggleAttribute('data-asagi',alt>ust);
        el.style.setProperty('--yer-bosluk',Math.max(80,Math.max(ust,alt)-20)+'px');
      }
    }
    function yerlestir() {
      if (bas || !yer || !el.getClientRects().length) return;
      const b=olc();
      if (b.w && b.h) ciz(b);
    }
    function sifirla() {
      if(bas) bitir(true);
      clearTimeout(birakZamani);el.removeAttribute('data-yer-birak');
      yer=null;
      kaydet();
      queueMicrotask(()=>window.dispatchEvent(new Event('orkestra:panel-yerlesim')));
      el.style.removeProperty('translate');
      el.style.removeProperty('--yer-bosluk');
      delete el.dataset.yerX;delete el.dataset.yerY;el.removeAttribute('data-asagi');
    }
    function tasi(x,y,b,miknatis=false) {
      let ox=b.dx?sinirla((x-b.x)/b.dx):yer?.x??0.5, oy=b.dy?sinirla((y-b.y)/b.dy):yer?.y??0.5;
      if(miknatis){ox=miknatisla(ox,b.dx);oy=miknatisla(oy,b.dy);}
      yer={x:ox,y:oy};
      const oturdu=v=>v===0||v===0.5||v===1;
      el.toggleAttribute('data-miknatis',miknatis&&(oturdu(ox)||oturdu(oy)));
      ciz(b);
    }
    function uygula() {
      kare=0;
      if(!bas || !bekleyen) return;
      const {x,y}=bekleyen;
      bas.hareket=true;
      tasi(x-bas.dx,y-bas.dy,bas.b);
      bekleyen=null;
    }
    function bitir(iptal=false) {
      if(!bas) return;
      cancelAnimationFrame(kare);
      if(!iptal) uygula();
      const eski=bas;
      bas=bekleyen=null;kare=0;
      el.removeAttribute('data-tasiniyor');
      if(tut.hasPointerCapture(eski.id)) tut.releasePointerCapture(eski.id);
      if(iptal){
        yer=eski.yer;
        if(!yer) return sifirla();
      } else if(eski.hareket && yer){
        const b=eski.b;
        if(!window.orkestraHareket?.matches){
          el.setAttribute('data-yer-birak','');
          // Önce hareketin son karesi; sonra yalnız bırakışta yumuşak mıknatıs.
          void getComputedStyle(el).translate;
          birakZamani=setTimeout(()=>{
            el.removeAttribute('data-yer-birak');el.removeAttribute('data-miknatis');
          },190);
        }
        tasi(b.x+yer.x*b.dx,b.y+yer.y*b.dy,b,true);
        if(window.orkestraHareket?.matches)el.removeAttribute('data-miknatis');
        kaydet();
        window.dispatchEvent(new Event('orkestra:panel-yerlesim'));
        return;
      }
      kaydet();yerlestir();
    }
    const basla=e=>{
      if(!e.isPrimary || e.button!==0 || bas) return;
      clearTimeout(birakZamani);
      el.removeAttribute('data-yer-birak');el.removeAttribute('data-miknatis');
      el.setAttribute('data-tasiniyor','');
      const b=olc();
      bas={id:e.pointerId,b,yer,dx:e.clientX-b.sol-(Number(el.dataset.yerX)||0),dy:e.clientY-b.ust-(Number(el.dataset.yerY)||0)};
      tut.setPointerCapture(e.pointerId);
    };
    tut.onpointerdown=basla;
    tut.onclick=()=>{tut.focus({preventScroll:true});};
    // Paneli başlığının boş yerinden de tutup taşı (düğme, bağlantı ve alanlar kendi işini yapar).
    el.addEventListener('pointerdown',e=>{
      const hedef=e.target instanceof Element ? e.target : null;
      if(!hedef || hedef===tut || !hedef.closest('header')?.closest('#'+CSS.escape(id))) return;
      if(hedef.closest(ETKILESIMLI)) return;
      e.preventDefault();
      basla(e);
    });
    tut.onpointermove=e=>{
      if(e.pointerId!==bas?.id)return;
      bekleyen={x:e.clientX,y:e.clientY};
      kare ||= requestAnimationFrame(uygula);
    };
    tut.onpointerup=e=>{
      if(e.pointerId!==bas?.id)return;
      if(bekleyen || bas.hareket) bekleyen={x:e.clientX,y:e.clientY};
      bitir();
    };
    tut.onlostpointercapture=tut.onpointercancel=e=>{if(e.pointerId===bas?.id)bitir(true);};
    tut.ondblclick=sifirla;
    tut.onkeydown=e=>{
      if(e.key==='Escape' && bas){bitir(true);e.stopPropagation();e.preventDefault();return;}
      if(e.key==='Enter'||e.key===' '){e.preventDefault();sifirla();return;}
      const v=({ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]})[e.key];
      if(!v || bas)return;
      e.preventDefault();e.stopPropagation();
      const b=olc(), adim=e.shiftKey?48:12;
      tasi(b.sol+(Number(el.dataset.yerX)||0)+v[0]*adim,b.ust+(Number(el.dataset.yerY)||0)+v[1]*adim,b);
      kaydet();
      window.dispatchEvent(new Event('orkestra:panel-yerlesim'));
    };
    paneller.set(el,{yerlestir,sifirla});
    boyut.observe(el);
    el.addEventListener('alice:yerlesim',yerlestir);
    el.addEventListener('animationend',e=>{if(e.target===el)yerlestir()});
    yerlestir();
  }
  kur('sol','Oturumlar');
  kur('sag','İşler');
  kur('ayarlar','Ayarlar');
  kur('balonlar','Kartlar','.balon-menu');
  kur('komut','Komut kutusu');
  kur('deneme','Test rehberi','header');
  kur('merkez','Görev merkezi','header');
  kur('hafiza','Hafıza merkezi','header');
  kur('sol-ayrinti','Ayrıntılar','header');
  kur('rapor','Rapor','header');
  kur('dagitim','Model seçimi');
  let zaman=0;
  addEventListener('resize',()=>{
    cancelAnimationFrame(zaman);
    zaman=requestAnimationFrame(()=>paneller.forEach(p=>p.yerlestir()));
  });
  document.getElementById('yer-sifirla').onclick=()=>paneller.forEach(p=>p.sifirla());
}
