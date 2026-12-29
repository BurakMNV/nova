import { yerlesimKur } from './yerlesim.js';
import { orbTarget } from './orb-state.js';
const $ = id => document.getElementById(id);
const app = document.querySelector('.uygulama');
const motion = window.orkestraHareket;
const toggles = [...document.querySelectorAll('[data-pano]')];
const topbar = document.querySelector('.ust');
const leftToggle = document.querySelector('.ust [data-pano="sol"]');
const tools = document.querySelector('.ust .araclar');
const focus = $('odak-dugme');
const stageTop = document.querySelector('.sahne-ust');
if (tools && stageTop) tools.before(stageTop);
else if (stageTop) topbar.append(stageTop);
if (leftToggle && focus) leftToggle.after(focus);
$('komut').before($('sayaclar'));
$('sag').prepend($('uyari-seridi'), $('uyari-liste'), $('uyari-geri'));
const orb = $('alice-konus');
document.querySelectorAll('dialog:not(#sol-ayrinti)').forEach((dialog) => dialog.setAttribute('closedby', 'any'));
function focusMode(on) {
  app.toggleAttribute('data-odak', on);
  focus.setAttribute('aria-pressed',String(on));
  focus.title = on ? 'Geri (Esc)' : 'Odak';
  focus.setAttribute('aria-label', focus.title);
}
focus.addEventListener('click',()=>focusMode(!app.hasAttribute('data-odak')));
const easing='cubic-bezier(.32,.72,0,1)';
const springEasing='linear(0, .009, .035 2.1%, .141 4.4%, .723 12.9%, .938 16.7%, 1.017 19.4%, 1.067, 1.099 24.3%, 1.108 26%, 1.1, 1.078 30.1%, 1.049 32.5%, .994 37.3%, .981 40.2%, .974 43.4%, .975 46.8%, .997 57.8%, 1.004 65.8%, 1)';
// Nova'da menülerin ve pencerelerin açılıp kapanması CSS'te (nova-pencere.css, @starting-style + allow-discrete).
const cssMenu=true;
const pending=new WeakMap();

// Pencere veya diyalogun transform-origin noktasını onu açan düğmeye hizalar.
function kaynakOriginAyarla(hedef, tetik) {
  if (!hedef || !tetik?.getBoundingClientRect) return;
  const tr = tetik.getBoundingClientRect();
  const hr = hedef.getBoundingClientRect();
  if (!tr.width || !hr.width || !hr.height) return;
  const sx = tr.left + tr.width / 2 - hr.left;
  const sy = tr.top + tr.height / 2 - hr.top;
  const x = Math.round(Math.max(-hr.width * 0.35, Math.min(hr.width * 1.35, sx)));
  const y = Math.round(Math.max(-hr.height * 0.35, Math.min(hr.height * 1.35, sy)));
  hedef.style.transformOrigin = `${x}px ${y}px`;
}

// İçerik satırlarını 24 ms arayla, en çok 8 satır olarak yayla arkadan getirir.
function satirlariGecikmeliAc(kapsayici, secici) {
  if (!kapsayici || motion.matches || document.documentElement.dataset.hareket === 'az') return;
  const ogeler = [...kapsayici.querySelectorAll(secici)].filter((el) => !el.hidden && el.offsetParent !== null).slice(0, 8);
  ogeler.forEach((oge, i) => {
    oge.animate?.(
      [{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }],
      { delay: 24 * i, duration: 340, fill: 'backwards', easing },
    );
  });
}

globalThis.__novaAcilis = { origin: kaynakOriginAyarla, basamak: satirlariGecikmeliAc };

function panelVisible(panel,show){
  const cssPano = panel.id === 'ayarlar' || panel.id === 'sol';
  if (cssPano) {
    const tetik = document.querySelector(`.ust [data-pano="${panel.id}"]`);
    const degisti = panel.hidden === show;
    panel.inert = !show;
    panel.hidden = !show;
    if (show && degisti) {
      kaynakOriginAyarla(panel, tetik);
      panel.dispatchEvent(new Event('alice:yerlesim'));
      satirlariGecikmeliAc(
        panel,
        panel.id === 'ayarlar' ? '.ayar-kutu, #alice-ust' : '.sol-bolum',
      );
    }
    return;
  }
  if (!pending.has(panel) && panel.hidden===!show)return;
  pending.get(panel)?.cancel();
  pending.delete(panel);
  panel.inert=!show;
  if(motion.matches || !panel.animate){panel.hidden=!show;return;}
  panel.hidden=false;
  const tetik = document.querySelector(`.ust [data-pano="${panel.id}"]`);
  kaynakOriginAyarla(panel, tetik);
  const from={opacity:0,transform:'translateY(-8px) scale(.94)'};
  const closeTo={opacity:0,transform:'translateY(-4px) scale(.97)'};
  const to={opacity:1,transform:'translate(0) scale(1)'};
  const animation=panel.animate(show?[from,to]:[to,closeTo],{
    duration:show?480:180,easing:show?springEasing:'cubic-bezier(.4,0,1,1)'
  });
  pending.set(panel,animation);
  animation.onfinish=()=>{
    if(pending.get(panel)!==animation)return;
    pending.delete(panel);
    panel.hidden=!show;
    if(show)panel.dispatchEvent(new Event('alice:yerlesim'));
  };
  if(show) [...panel.children].filter(child=>!child.hidden&&!child.matches('.kapat,.yer-tut,.pano-ust')).slice(0,8).forEach((child,i)=>{
    child.animate([{opacity:0,translate:'0 8px'},{opacity:1,translate:'0 0'}],{delay:24*i,duration:340,fill:'backwards',easing});
  });
}
function openPanel(id, restore = false) {
  const old = app.dataset.acik;
  app.dataset.acik = id;
  if (id !== 'ayarlar') closeAppleSelects();
  $('perde').hidden = !id;
  for (const button of toggles) {
    const target = button.dataset.pano;
    panelVisible($(target),id===target);
    button.setAttribute('aria-expanded',String(id === target));
    if (restore && old === target) button.focus();
  }
}
for (const button of toggles) {
  const id = button.dataset.pano;
  const close = document.createElement('button');
  close.type='button';
  close.className='kapat';
  close.setAttribute('aria-label','Kapat');
  const cross = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  cross.setAttribute('viewBox', '0 0 16 16');
  cross.setAttribute('aria-hidden', 'true');
  cross.setAttribute('focusable', 'false');
  const strokes = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  strokes.setAttribute('d', 'M4.5 4.5l7 7m0-7-7 7');
  cross.append(strokes);
  close.append(cross);
  close.onclick=()=>openPanel('',true);
  const baslik=document.createElement('strong');
  baslik.className='pano-baslik';
  baslik.textContent=(button.getAttribute('aria-label')||'').split(' · ')[0];
  if (id === 'ayarlar' || id === 'sol') {
    const ust = document.createElement('header');
    ust.className = 'pano-ust';
    ust.append(baslik, close);
    $(id).prepend(ust);
  } else {
    $(id).prepend(close,baslik);
  }
  button.onclick=()=>{
    openPanel(app.dataset.acik === id ? '' : id);
    if (app.dataset.acik) close.focus({preventScroll:true});
  };
}
yerlesimKur();
$('perde').onclick=()=>openPanel('',true);
document.addEventListener('alice-panel-gorunum', ({detail:d})=>{
  if(d?.bolum!=='isler')return;
  if(d.eylem==='ac'){
    if(!motion.matches) document.querySelectorAll('.profil:is([data-karar],[data-cakisma]) .yildiz').forEach(star=>
      star.animate([{scale:1},{scale:1.65,filter:'brightness(1.5)'},{scale:1}],{duration:1250,iterations:2}));
    if ($('sol-ayrinti').open) $('sol-ayrinti-kapat').click();
    openPanel('sag');
    $('sag').scrollTop=0;
  }
  if(d.eylem==='kapat' && app.dataset.acik==='sag')openPanel('',true);
  d.acik=app.dataset.acik==='sag';
  d.uygulandi=true;
});

window.addEventListener('orkestra:onay',()=>openPanel('sag'));
window.addEventListener('orkestra:sekme',()=>{
  if (!$('cekirdek-panel').hidden) return;
  openPanel('');
  focusMode(false);
});
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||document.querySelector('dialog[open],:is(#kutu-liste,#proje-panel,#proje-yeni-form,#uyari-liste,.apple-sec-menu):not([hidden])')) return;
  if(app.dataset.acik) openPanel('',true);
  else if(app.hasAttribute('data-odak')) { focusMode(false); focus.focus(); }
  else return;
  e.preventDefault();
});
document.addEventListener('focusin',e=>{
  if (app.dataset.acik && !e.target.closest('#sol,#sag,#ayarlar,[data-pano],dialog,.apple-sec-menu')) openPanel('');
});
const demo = document.documentElement.hasAttribute('data-demo') || new URLSearchParams(location.search).get('demo')==='1';
for (const id of ['onay-kartlari','alice-tarayici','uyari-seridi']) {
  const el=$(id);
  new MutationObserver(()=>{
    $('isler-ac').classList.toggle('uyari-var',!$('uyari-seridi').hidden || !$('alice-tarayici').hidden);
    if(!demo && !el.hidden && id==='alice-tarayici' && !document.querySelector('dialog[open]')) openPanel('sag');
  }).observe(el,{attributes:true,attributeFilter:['hidden']});
}
function voice(state){
  const core = $('cekirdek');
  core.dataset.ses=state;
  const target = orbTarget(state);
  core.style.setProperty('--orb-rgb', target.color.map(c=>Math.round(c*255)).join(' '));
  core.style.setProperty('--orb-glow', target.glow);
  const label = $('alice-ust-konus').textContent;
  const brand = 'Nova';
  orb.querySelector('span').textContent=label;
  orb.setAttribute('aria-label',brand+' · '+label);
}
const update=()=>voice($('alice-ust-durum').dataset.durum);
new MutationObserver(update).observe($('alice-ust-konus'),{childList:true,subtree:true,characterData:true});
document.addEventListener('alice-durum',e=>voice(e.detail.durum));
update();
window.addEventListener('alice:genlik',({detail})=>{
  if (!motion.matches) orb.style.setProperty('--ses',Math.min(1,Math.max(0,detail.deger)));
});
motion.addEventListener('change',()=>orb.style.removeProperty('--ses'));

// Desktop changes the native window. Web previews constrain only the app viewport.
const native = window.orkestraEkran;
const size=$('boyut'), full=$('tam-ekran'), speed=$('donus'), output=$('ekran-bilgi');
const save=(key,value)=>{try{localStorage.setItem('orkestra-'+key,value);}catch{}};
function restore(key,select,fallback) {
  try {
    const value=localStorage.getItem('orkestra-'+key);
    if([...select.options].some(o=>o.value===value))return value;
  } catch {}
  return fallback;
}
// Apple-style frosted-glass popover menus synced to native <select> elements
const appleSelects = [];
function closeAppleSelects(except) {
  for (const item of appleSelects) {
    if (item !== except) item.close();
  }
}
function enhanceAppleSelect(select) {
  if (!select || select.dataset.appleSec) return;
  select.dataset.appleSec = '1';
  select.classList.add('apple-sec-gizli');
  select.tabIndex = -1;

  const wrap = document.createElement('div');
  wrap.className = 'apple-sec';
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'apple-sec-tetik';
  trigger.setAttribute('role', 'combobox');
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  const labelEl = document.querySelector(`label[for="${select.id}"]`);
  if (labelEl) {
    if (!labelEl.id) labelEl.id = select.id + '-etiket-oto';
    trigger.setAttribute('aria-labelledby', labelEl.id);
    labelEl.addEventListener('click', (e) => { e.preventDefault(); trigger.focus(); api.toggle(); });
  }
  const textSpan = document.createElement('span');
  textSpan.className = 'apple-sec-yazi';
  const chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  chevron.setAttribute('viewBox', '0 0 16 16');
  chevron.setAttribute('class', 'apple-sec-ok');
  chevron.setAttribute('aria-hidden', 'true');
  const p1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p1.setAttribute('d', 'M5 6.2 8 3.2l3 3M5 9.8 8 12.8l3-3');
  chevron.append(p1);
  trigger.append(textSpan, chevron);
  wrap.append(trigger);
  select.after(wrap);

  const menu = document.createElement('div');
  menu.className = 'apple-sec-menu';
  menu.id = select.id + '-apple-menu';
  menu.setAttribute('role', 'listbox');
  menu.hidden = true;
  trigger.setAttribute('aria-controls', menu.id);
  app.append(menu);

  let items = [];
  function buildItems() {
    menu.replaceChildren();
    items = [...select.options].map((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'apple-sec-oge';
      btn.setAttribute('role', 'option');
      btn.dataset.value = opt.value;
      const check = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      check.setAttribute('viewBox', '0 0 16 16');
      check.setAttribute('class', 'apple-sec-tik');
      check.setAttribute('aria-hidden', 'true');
      const cp = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      cp.setAttribute('d', 'M3.5 8.5 6.6 11.6 12.8 4.8');
      check.append(cp);
      const lbl = document.createElement('span');
      lbl.textContent = opt.textContent;
      btn.append(check, lbl);
      btn.addEventListener('click', () => {
        if (select.value !== opt.value) {
          select.value = opt.value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
        }
        sync();
        api.close(true);
      });
      menu.append(btn);
      return btn;
    });
    sync();
  }

  function sync() {
    const selected = select.options[select.selectedIndex];
    textSpan.textContent = selected ? selected.textContent : '';
    for (const btn of items) {
      btn.setAttribute('aria-selected', String(btn.dataset.value === select.value));
    }
  }

  function positionMenu() {
    const tr = trigger.getBoundingClientRect();
    const ar = app.getBoundingClientRect();
    const minW = Math.max(tr.width, 184);
    menu.style.minWidth = minW + 'px';
    const mh = menu.offsetHeight || items.length * 36 + 14;
    const spaceBelow = ar.bottom - tr.bottom - 14;
    const above = spaceBelow < mh && tr.top - ar.top > mh + 14;
    const top = above ? Math.max(ar.top + 10, tr.top - mh - 8) : Math.min(ar.bottom - mh - 10, tr.bottom + 8);
    const right = Math.max(12, ar.right - tr.right);
    menu.style.top = Math.round(top - ar.top) + 'px';
    menu.style.right = Math.round(right) + 'px';
    menu.style.left = 'auto';
    menu.style.transformOrigin = above ? 'bottom right' : 'top right';
  }

  const api = {
    sync,
    open() {
      if (!menu.hidden) return;
      closeAppleSelects(api);
      sync();
      menu.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      positionMenu();
      if (!cssMenu && !motion.matches && menu.animate) {
        menu.animate(
          [
            { opacity: 0, transform: 'translateY(-6px) scale(.94)' },
            { opacity: 1, transform: 'translateY(1px) scale(1.01)', offset: 0.72 },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 260, easing },
        );
      }
      const activeBtn = items.find((b) => b.dataset.value === select.value) || items[0];
      activeBtn?.focus({ preventScroll: true });
    },
    close(restoreFocus = false) {
      if (menu.hidden) return;
      menu.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      if (restoreFocus) trigger.focus({ preventScroll: true });
    },
    toggle() {
      if (menu.hidden) api.open();
      else api.close(true);
    },
  };

  trigger.addEventListener('click', (e) => { e.stopPropagation(); api.toggle(); });
  trigger.addEventListener('keydown', (e) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      api.open();
    }
  });
  menu.addEventListener('keydown', (e) => {
    const idx = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); api.close(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(idx + 1) % items.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(idx - 1 + items.length) % items.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); items[0]?.focus(); }
    else if (e.key === 'End') { e.preventDefault(); items.at(-1)?.focus(); }
    else if (e.key === 'Tab') { api.close(); }
  });
  select.addEventListener('change', sync);
  // Değeri kod değiştirdiğinde (change olmadan) görünen yazıyı tazelemek için.
  select.addEventListener('secim-yenile', sync);
  buildItems();
  appleSelects.push(api);
  return api;
}

document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.apple-sec, .apple-sec-menu')) closeAppleSelects();
});
window.addEventListener('resize', () => closeAppleSelects());

const appleSize = enhanceAppleSelect(size);
enhanceAppleSelect($('dagit'));
enhanceAppleSelect($('alice-animasyon'));
const dilSecimi = $('dil');
if (dilSecimi && window.novaDil) dilSecimi.value = window.novaDil.kod;
enhanceAppleSelect(dilSecimi);
const appleSpeed = enhanceAppleSelect(speed);

// Ayarlar ve Sol paneli iOS/macOS gruplu listeler hâline getirir (mevcut düğümleri koruyarak).
function ayarlariGrupla() {
  const ayarlar = $('ayarlar');
  if (!ayarlar || ayarlar.dataset.gruplu) return;
  ayarlar.dataset.gruplu = '1';

  const satirYap = (sol, sag, ekSinif = '') => {
    const s = document.createElement('div');
    s.className = 'ayar-satir' + (ekSinif ? ' ' + ekSinif : '');
    if (sol) s.append(sol);
    if (sag) s.append(sag);
    return s;
  };
  const etiketKume = (etiket, not) => {
    const k = document.createElement('div');
    k.className = 'ayar-etiket';
    if (etiket) k.append(etiket);
    if (not) k.append(not);
    return k;
  };
  const secimKume = (selectEl) => {
    const k = document.createElement('div');
    k.className = 'ayar-kontrol';
    const sarmal = selectEl?.nextElementSibling?.classList.contains('apple-sec') ? selectEl.nextElementSibling : null;
    if (selectEl) k.append(selectEl);
    if (sarmal) k.append(sarmal);
    return k;
  };

  const ekran = ayarlar.querySelector('section.ekran:not(#uyandirma-ayarlar)');
  if (ekran) {
    const baslik = $('ekran-baslik');
    const g1 = document.createElement('div');
    g1.className = 'ayar-kutu';
    g1.append(
      satirYap($('boyut-etiket'), secimKume(size)),
      satirYap(full, output, 'ayar-satir-ekran'),
      satirYap(etiketKume(ekran.querySelector('label[for="dagit"]'), $('dagit-not')), secimKume($('dagit'))),
      satirYap(etiketKume($('ucretli-api-etiket'), $('ucretli-api-not')), $('ucretli-api')),
    );
    const g2 = document.createElement('div');
    g2.className = 'ayar-kutu';
    const sifirla = $('yer-sifirla');
    if (sifirla) sifirla.style.removeProperty('grid-column');
    g2.append(
      satirYap(ekran.querySelector('label[for="alice-animasyon"]'), secimKume($('alice-animasyon'))),
      satirYap(etiketKume($('oyun-modu-etiket'), $('oyun-modu-not')), $('oyun-modu')),
      satirYap(ekran.querySelector('label[for="donus"]'), secimKume(speed)),
      satirYap(sifirla, null, 'ayar-satir-eylem'),
    );
    ekran.replaceChildren(baslik, g1, g2);
  }

  const aliceUst = $('alice-ust');
  if (aliceUst) {
    const durum = $('alice-ust-durum');
    const konus = $('alice-ust-konus');
    const durdur = $('alice-kapat');
    aliceUst.replaceChildren(
      satirYap(durum, konus, 'ayar-satir-ses'),
      satirYap(durdur, null, 'ayar-satir-eylem ayar-satir-tehlike'),
    );
  }

  const uyandirma = $('uyandirma-ayarlar');
  if (uyandirma) {
    const baslik = $('uyandirma-baslik');
    const etiket = uyandirma.querySelector('label[for="alice-uyandirma"]');
    const dugme = $('alice-uyandirma');
    const masaustu = $('uyandirma-masaustu');
    const g = document.createElement('div');
    g.className = 'ayar-kutu';
    g.append(satirYap(etiket, dugme));
    if (masaustu) g.append(masaustu);
    uyandirma.replaceChildren(baslik, g);
  }

  const linkler = document.createElement('div');
  linkler.className = 'ayar-kutu ayar-linkler';
  const saatKutu = ayarlar.querySelector('.saat-kutusu');
  for (const id of ['kurulum-ac', 'asistan-ac', 'telefon-ac', 'skydive-ac', 'deneme-ac', 'bildirim']) {
    const el = $(id);
    if (el) linkler.append(el);
  }
  const cikis = document.createElement('div');
  cikis.className = 'ayar-kutu ayar-cikis';
  const kapat = $('panel-kapat');
  if (kapat) cikis.append(kapat);
  if (saatKutu) saatKutu.before(linkler, cikis);
  else ayarlar.append(linkler, cikis);
}

function soluGrupla() {
  const sol = $('sol');
  if (!sol || sol.dataset.gruplu) return;
  sol.dataset.gruplu = '1';
  const grup = document.createElement('div');
  grup.className = 'sol-grup';
  for (const secici of ['.oturumlar', '.ajanlar', '.limitler']) {
    const bolum = sol.querySelector(secici);
    if (bolum) grup.append(bolum);
  }
  sol.append(grup);
}

ayarlariGrupla();
soluGrupla();
speed.value=restore('donus',speed,'1');
appleSpeed?.sync();
speed.onchange=()=>{ save('donus',speed.value); appleSpeed?.sync(); };
size.value = native ? '1280x720' : restore('sahne', size, 'max');
appleSize?.sync();
if(!native) $('boyut-etiket').textContent='Sahne boyutu';
let isFull=false;
let raporSirasi = 0;
async function report(){
  const istek = ++raporSirasi;
  try {
    const state=native?await native.oku():{width:app.clientWidth,height:app.clientHeight,full:Boolean(document.fullscreenElement)};
    if (istek !== raporSirasi) return;
    isFull = state.full;
    if (native && [...size.options].some(option => option.value === state.windowed)) {
      size.value = state.windowed;
      appleSize?.sync();
    }
    full.setAttribute('aria-pressed',String(isFull));
    full.textContent=isFull?'Tam ekrandan çık':'Tam ekran';
    output.textContent=state.width+' × '+state.height+' px';
  }catch{ output.textContent='Pencere bilgisi alınamadı'; }
}
async function applySize(){
  try{
    if(native) await native.uygula(size.value);
    else{
      if(document.fullscreenElement) await document.exitFullscreen();
      const [w,h]=size.value.split('x');
      app.style.setProperty('--panel-w',size.value==='max'?'100vw':w+'px');
      app.style.setProperty('--panel-h',size.value==='max'?'100dvh':h+'px');
    }
    if (!native) save('sahne',size.value);
    appleSize?.sync();
    report();
  }catch{output.textContent='Boyut değiştirilemedi';}
}
full.onclick=async()=>{
  try{
    if (isFull && native) await native.uygula('windowed');
    else if (isFull) await applySize();
    else if (native) await native.uygula('full');
    else await document.documentElement.requestFullscreen();
    report();
  }catch{output.textContent='Bu pencerede tam ekran kullanılamıyor.';}
};
size.onchange=applySize;
window.addEventListener('resize',report);
document.addEventListener('fullscreenchange',report);
if (!native && size.value !== 'max') applySize();
else report();
import { startKobaltStage } from './kobalt-sahne.js';
startKobaltStage(app,orb,motion);

const composer=$('komut');
for (const selector of ['proje-panel','kutu-liste','proje-yeni-form','sohbet','cekirdek-panel']){
  const target=$(selector);
  new MutationObserver(()=>{
    if(target.hidden||motion.matches)return;
    const menu=selector!=='sohbet'&&selector!=='cekirdek-panel';
    if(menu&&cssMenu)return;
    target.animate(
      menu
        ? [{opacity:0,transform:'translateY(10px) scale(.96)'},{opacity:1,transform:'translateY(-1px) scale(1.005)',offset:.74},{opacity:1,transform:'none'}]
        : [{opacity:0,transform:'translateY(12px) scale(.985)'},{opacity:1,transform:'none'}],
      {duration:menu?300:390,easing}
    );
  }).observe(target,{attributes:true,attributeFilter:['hidden']});
}

// Specular glass cursor highlight + shockwave pulse + rising light impulse on submit
const pulseStage = () => { if (!motion.matches) window.dispatchEvent(new Event('orkestra:nabiz')); };
function launchSendBeam() {
  if (motion.matches || !orb || !composer) return;
  const from = $('komut-gonder')?.getBoundingClientRect() || composer.getBoundingClientRect();
  const to = orb.getBoundingClientRect();
  if (!from.width || !to.width) return;
  const beam = document.createElement('i');
  beam.className = 'kobalt-gonder-dalga';
  const sx = from.left + from.width / 2;
  const sy = from.top + from.height / 2;
  const ex = to.left + to.width / 2;
  const ey = to.top + to.height / 2;
  beam.style.left = sx + 'px';
  beam.style.top = sy + 'px';
  document.body.append(beam);
  const anim = beam.animate(
    [
      { transform: 'translate(-50%,-50%) scale(0.7)', opacity: 0.95 },
      { transform: `translate(calc(-50% + ${(ex - sx) * 0.55}px), calc(-50% + ${(ey - sy) * 0.55}px)) scale(1.35)`, opacity: 1, offset: 0.55 },
      { transform: `translate(calc(-50% + ${ex - sx}px), calc(-50% + ${ey - sy}px)) scale(2.4)`, opacity: 0 },
    ],
    { duration: 520, easing: 'cubic-bezier(.2,.88,.24,1)' },
  );
  anim.onfinish = () => beam.remove();
}
orb.addEventListener('pointerdown', pulseStage);
composer.addEventListener('submit', () => {
  pulseStage();
  launchSendBeam();
  if (!motion.matches && composer.animate) {
    composer.animate([{scale:1},{scale:1.014,offset:.28},{scale:1}],{duration:380,easing});
  }
});
for (const glassEl of [composer, $('sol'), $('sag'), $('ayarlar')]) {
  let pointerFrame=0,x=0,y=0;
  glassEl?.addEventListener('pointermove', (e) => {
    if (motion.matches || glassEl.hasAttribute('data-tasiniyor')) return;
    x=e.clientX;y=e.clientY;
    if (pointerFrame) return;
    pointerFrame=requestAnimationFrame(()=>{
      pointerFrame=0;
      const r=glassEl.getBoundingClientRect();
      if(!r.width || !r.height)return;
      glassEl.style.setProperty('--mx', ((x-r.left)/r.width*100).toFixed(1)+'%');
      glassEl.style.setProperty('--my', ((y-r.top)/r.height*100).toFixed(1)+'%');
    });
  }, { passive: true });
}

// Let visitors preview speech without a microphone or provider credentials.
if(demo) {
  let timer;
  orb.addEventListener('click',()=>{
    clearTimeout(timer);
    if($('cekirdek').dataset.ses!=='dinliyor')return;
    timer=setTimeout(()=>{
      if($('cekirdek').dataset.ses!=='dinliyor')return;
      window.__aliceDemoDurum?.('konusuyor');
      timer=setTimeout(()=>{
        if($('cekirdek').dataset.ses==='konusuyor')window.__aliceDemoDurum?.('uyku');
      },5500);
    },1000);
  });
  document.addEventListener('alice-durum',e=>{
    if(!e.detail.etkin)clearTimeout(timer);
  });
}
window.addEventListener('orkestra:incele',()=>openPanel(''));
if(new URLSearchParams(location.search).get('mobil')==='1')openPanel('sag');
