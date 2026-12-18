export const telefonHtml = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Nova · Telefon pilotu</title><style>
:root{color-scheme:dark;font:16px/1.5 system-ui,sans-serif;color:#fff3e4;background:#14111c}*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;min-height:100vh;background:radial-gradient(ellipse at 14% 0%,#583443 0%,transparent 54%),#14111c}
main{max-width:37rem;margin:auto;padding:1.5rem}h1{font-weight:470;font-size:2.5rem;margin:.1em 0}h2{font-size:1.05rem}p{margin:.35rem 0 1rem}
section,li{padding:1rem;border:1px solid #e3baaa47;border-radius:1rem;background:#191522cf;margin:1rem 0}
ul{padding:0;list-style:none}label{display:block;margin:.6rem 0}.izin{display:flex;align-items:baseline;gap:.55rem}
input:not([type=checkbox]),select,button{font:inherit;width:100%;border:1px solid #d4a79b80;border-radius:.75rem;padding:.62rem .8rem;margin:.25rem 0;min-height:2.75rem;color:inherit;background:#2b2434}
button{color:#241815;background:#f7cfab;font-weight:650;cursor:pointer}button:disabled{opacity:.5;cursor:not-allowed}
:focus-visible{outline:2px solid #ffe4a8;outline-offset:2px}small,.soluk{color:#e5cfc7}code{overflow-wrap:anywhere}.ikincil{background:transparent;color:#fae8db}
</style><script src="/pilot.js" defer></script></head><body><main><p class="soluk">NOVA / YEREL PİLOT</p><h1>Nova</h1>
<p>Telefondan PC’ye iş gönder, sonucu burada gör.</p><p id="ileti" role="status" aria-live="polite"></p>
<section id="esleme"><h2>Cihaz eşleştir</h2><form id="esle"><label for="kod">PC’de görünen tek kullanımlık kod</label>
<input id="kod" required maxlength="24" autocomplete="off" spellcheck="false" autocapitalize="off" aria-describedby="kod-not" pattern="[a-fA-F0-9]{24}"><small id="kod-not">Kod özel ağda çalışır ve beş dakika geçerlidir.</small><button>Eşleştir</button></form></section>
<div id="panel" hidden><section><h2 id="cihaz">PC</h2><form id="is">
<label for="tur">Okuma görevi</label><select id="tur"><option value="benioku">Proje özetini al</option><option value="yolharitasi">Yol haritasını kontrol et</option></select>
<label class="izin"><input id="izin" type="checkbox" required> Bu salt okunur görevi PC’de çalıştır.</label>
<button id="gonder">PC’ye gönder</button></form><button class="ikincil" id="yenile">Durumu yenile</button></section>
<h2>Son işler</h2><ul id="isler"></ul></div></main></body></html>`;

export const telefonJs = `'use strict';
const el=id=>document.getElementById(id), oturum='alice-pilot-session-v1', taslak='alice-pilot-pending-v1';
const durumlar={calisiyor:'Çalışıyor',hazir:'Teslim hazır',hata:'Tamamlanamadı',kontrol_gerekli:'Kesinti oldu · PC’den kontrol et'};
let basiliyor=false, esleniyor=false, yeniden=false;
const soyle=metin=>{el('ileti').textContent=metin};
function cikti(ad,metin){const e=document.createElement(ad);e.textContent=metin;return e}
async function api(yol,govde,auth=true){
 const headers={};
 if(auth){const token=localStorage.getItem(oturum);if(token)headers.Authorization='Bearer '+token}
 if(govde!==undefined)headers['Content-Type']='application/json';
 const r=await fetch(yol,{method:govde===undefined?'GET':'POST',headers,body:govde===undefined?undefined:JSON.stringify(govde),cache:'no-store',signal:AbortSignal.timeout(9000)});
 const j=await r.json();
 if(!r.ok){const err=new Error(j.hata||'İstek tamamlanamadı.');err.status=r.status;throw err}
 return j;
}
function liste(d){
 el('panel').hidden=false;el('esleme').hidden=true;el('cihaz').textContent=d.pc;
 const eski=el('isler').querySelector(':focus')?.dataset.isid;
 const frag=document.createDocumentFragment();const bekleyen=localStorage.getItem(taslak);
 if(!d.isler.length)frag.append(cikti('li','Henüz iş yok.'));
 for(const i of d.isler){
  const li=cikti('li','');li.append(cikti('strong',i.ad),cikti('p',durumlar[i.durum]||'Durum bilinmiyor'));
  if(i.sonuc){
   li.append(cikti('p',i.sonuc.baslik+' · '+i.sonuc.satir+' satır'),cikti('small','Dosya doğrulaması: '),cikti('code',i.sonuc.sha256));
   if(i.goruldu)li.append(cikti('p','Görüldü'));
   else {const b=cikti('button','Sonucu gördüm');b.className='ikincil';b.dataset.isid=i.id;
    b.addEventListener('click',async()=>{b.disabled=true;try{await api('/goruldu',{id:i.id});await yukle(true)}catch(e){soyle(e.message);b.disabled=false}});li.append(b)}
  }
  frag.append(li);
 }
 el('isler').replaceChildren(frag);
 if(eski)Array.from(el('isler').querySelectorAll('button')).find(b=>b.dataset.isid===eski)?.focus();
 if(bekleyen){el('tur').disabled=true;try{if(d.isler.some(i=>i.id===JSON.parse(bekleyen).id)){localStorage.removeItem(taslak);el('izin').checked=false;el('gonder').textContent='PC’ye gönder';el('tur').disabled=false;el('tur').disabled=false}}catch{localStorage.removeItem(taslak)}}
}
async function yukle(elle=false){
 if(!localStorage.getItem(oturum)||yeniden)return;yeniden=true;
 try{liste(await api('/durum'));if(elle)soyle('PC’ye bağlı.');}
 catch(e){if(e.status===401){localStorage.removeItem(oturum);el('panel').hidden=true;el('esleme').hidden=false;soyle('Yeniden eşleştirme gerekli.')}
 else soyle('PC’ye ulaşılamıyor. Önceki isteğin durumu belirsiz olabilir; aynı kimlikle tekrar kontrol edebilirsin.');}
 finally{yeniden=false;}
}
el('esle').addEventListener('submit',async e=>{
 e.preventDefault();if(esleniyor)return;esleniyor=true;
 try{const r=await api('/esle',{kod:el('kod').value.trim().toLowerCase()},false);
 localStorage.setItem(oturum,r.token);el('kod').value='';await yukle(true)}
 catch(err){soyle(err.message||'PC’ye ulaşılamıyor.')}finally{esleniyor=false}
});
el('is').addEventListener('submit',async e=>{
 e.preventDefault();if(basiliyor||!el('izin').checked)return;basiliyor=true;el('gonder').disabled=true;
 try{
  const onceki=localStorage.getItem(taslak);
  const is=onceki?JSON.parse(onceki):{id:crypto.randomUUID(),tur:el('tur').value,onay:true};
  localStorage.setItem(taslak,JSON.stringify(is));el('tur').value=is.tur;el('tur').disabled=true;
  const r=await api('/is',is);
  localStorage.removeItem(taslak);el('izin').checked=false;el('gonder').textContent='PC’ye gönder';
  soyle(durumlar[r.durum]||'İş kaydedildi.');await yukle();
 }catch(err){el('gonder').textContent='Aynı isteği yeniden kontrol et';soyle(err.status?err.message:'Bağlantı kesildi. İstek yeni bir kimlikle tekrar gönderilmeyecek.')}
 finally{basiliyor=false;el('gonder').disabled=false;}
});
el('yenile').addEventListener('click',()=>yukle(true));
if(localStorage.getItem(taslak))el('gonder').textContent='Aynı isteği yeniden kontrol et';
yukle();
setInterval(()=>{if(!document.hidden && !basiliyor && !el('isler').contains(document.activeElement))yukle()},6000);
`;
