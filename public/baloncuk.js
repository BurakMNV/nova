// Salt okunur görünüm. Eylemler mevcut panel kontrollerine gider.
import { miknatisla, yerOku } from './yerlesim.js';
import { hamCiktiMi, hamCiktiOzeti } from './hamcikti.js';
const sorunlar = new Set(['hata', 'ihlal', 'yarida']);
const sayi = new Intl.NumberFormat(globalThis.novaDil?.yerel ?? 'tr-TR', { maximumSignificantDigits: 6 });
const hedefler = new Set(['isler', 'ayarlar', 'merkez', 'gorevler']);
const temizYazi = (s, n) => typeof s === 'string' && s.trim() && s.length <= n;

const tonlar = new Set(['iyi', 'uyari', 'kritik']);
const KART_ACAN_KAYNAKLAR = new Set(['sonuc', 'onay', 'hata', 'limit', 'gorsel_kart', 'gorsel', 'kart_hazirla']);
const KART_GURULTU_DESENI = /^(?:(?:tamam|peki|olur|anlad[ıi]m|tabii|elbet(?:te)?|hemen|hay hay)[,.! ]*$|.*(?:ekibe (?:devrettim|ilettim|verdim|aktard[ıi]m)|ba[şs]kana (?:ilettim|verdim|devrettim)|ilgileniyorlar|kontrol ediyorum|bak[ıi]yorum|inceliyorum|haz[ıi]rl[ıi]yorum|durum g[üu]ncellemesi|durum [öo]zeti|senin s[öo]yledi[ğg]in|[öo]zetle[r]?sem))/iu;
const KART_ONEMLI_DESENI = /\b(?:hata|limit|kota|onay|uyar[ıi]|k[ıi]s[ıi]t|ba[şs]ar[ıi]s[ıi]z|ihlal|durdu|doldu|tamamland[ıi]|sonu[çc]|rapor)\b/iu;

function asistanAdi() {
  return 'Nova';
}

/**
 * Sağda kart açma kuralı (§4): yalnız iş sonucu, onay isteği, hata/limit veya
 * kullanıcının açıkça istediği görsel/metin kart açar. Sesli konuşmadaki ara
 * cümleler, devir/durum güncellemeleri ve konuşma tekrarı kart AÇMAZ.
 */
export function kartAcilmaliMi(girdi) {
  if (!girdi || typeof girdi !== 'object') return false;
  const gorselVar = Boolean(girdi.veriler?.length || girdi.tablo || girdi.ozetler?.length);
  if (gorselVar || girdi.hedef) return true;
  if (girdi.tip && ['karar', 'hata', 'limit', 'sonuc', 'grafik', 'gorsel', 'onay'].includes(girdi.tip)) return true;
  if (girdi.kaynak && KART_ACAN_KAYNAKLAR.has(girdi.kaynak)) return true;
  if (girdi.kaynak === 'sesli-soz' || girdi.kaynak === 'durum' || girdi.kaynak === 'ilerleme') return false;
  if (girdi.kaynak === 'sesli-yanit' || girdi.sesli === true) {
    const metin = String(girdi.metin || '').trim();
    if (!metin) return false;
    if (KART_GURULTU_DESENI.test(metin)) return false;
    return KART_ONEMLI_DESENI.test(metin);
  }
  return true;
}

export function kartDogrula(girdi) {
  if (!girdi || !temizYazi(girdi.baslik, 80) || !temizYazi(girdi.metin, 800)) return;
  const { baslik, metin, hedef, veriler = [], tablo, ozetler } = girdi;
  if (hedef !== undefined && !hedefler.has(hedef)) return;
  if (!Array.isArray(veriler) || veriler.length > 8 || veriler.some(v =>
    !temizYazi(v?.etiket, 36) || !Number.isFinite(v.deger) || v.deger < 0 || v.deger > Number.MAX_SAFE_INTEGER)) return;
  let temizTablo;
  if (tablo !== undefined) {
    if (!tablo || !Array.isArray(tablo.sutunlar) || !Array.isArray(tablo.satirlar)) return;
    if (tablo.sutunlar.length < 1 || tablo.sutunlar.length > 6 || tablo.satirlar.length > 12) return;
    if (tablo.sutunlar.some(s => !temizYazi(s, 36))) return;
    const satirlar = [];
    for (const sat of tablo.satirlar) {
      if (!Array.isArray(sat) || sat.length !== tablo.sutunlar.length) return;
      if (sat.some(h => typeof h !== 'string' && typeof h !== 'number')) return;
      satirlar.push(sat.map(h => String(h).trim().slice(0, 64)));
    }
    temizTablo = { sutunlar: tablo.sutunlar.map(s => s.trim()), satirlar };
  }
  let temizOzetler;
  if (ozetler !== undefined) {
    if (!Array.isArray(ozetler) || ozetler.length > 4) return;
    if (ozetler.some(o => !temizYazi(o?.etiket, 28) || (typeof o?.deger !== 'string' && typeof o?.deger !== 'number') || (o?.ton !== undefined && !tonlar.has(o.ton)))) return;
    temizOzetler = ozetler.map(o => ({ etiket: o.etiket.trim(), deger: String(o.deger).trim().slice(0, 32), ...(o.ton ? { ton: o.ton } : {}) }));
  }
  return {
    baslik, metin, hedef,
    veriler: veriler.map(({ etiket, deger }) => ({ etiket, deger })),
    ...(temizTablo ? { tablo: temizTablo } : {}),
    ...(temizOzetler ? { ozetler: temizOzetler } : {}),
  };
}

// Nova'nın düz yanıtları sohbet başına tek kartta birikir; kart projeye göre gruplanır.
const sonParca = yol => String(yol || '').split(/[\\/]+/).filter(Boolean).pop() || '';
const kisalt = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
export function sohbetKimligi(hedef = {}) {
  const yazi = v => typeof v === 'string' ? v.trim() : '';
  const proje = yazi(hedef?.proje);
  const sohbet = yazi(hedef?.isId) || yazi(hedef?.sessionId);
  const projeAdi = yazi(hedef?.projeAdi) || sonParca(proje) || 'Genel';
  const konu = sohbet ? yazi(hedef?.baslik).split('\n')[0] : '';
  const ad = asistanAdi();
  return { anahtar: 'sohbet:' + proje + '|' + sohbet, grup: proje || 'genel', isId: yazi(hedef?.isId),
    baslik: kisalt(ad + ' · ' + kisalt(projeAdi, 28) + (konu ? ' · ' + konu : ''), 80) };
}

export function sohbeteEkle(mesajlar, mesaj, sinir = 30) {
  const son = mesajlar.at(-1);
  if (son && son.metin === mesaj.metin && son.etiket === mesaj.etiket) return mesajlar;
  return [...mesajlar, mesaj].slice(-sinir);
}

// Harici oturum taraması son durumunu önbellekte tutabilir. Eski sinyal çalışan işlem değildir.
const OTURUM_AKTIF_ESIGI = 2 * 60_000;
export function sessizHariciOturum(is, an = Date.now()) {
  if (is.tur !== 'oturum') return false;
  if (is.durum === 'bosta') return true;
  if (!['calisiyor', 'bekliyor'].includes(is.durum)) return false;
  const son = Date.parse(is.sonHareket || is.basladi);
  return !Number.isFinite(son) || an - son > OTURUM_AKTIF_ESIGI;
}
export function gorevAnalizi(isler, an = Date.now()) {
  const son = isler.filter(i => i.bitti && Date.parse(i.bitti) >= an-86400000 && Date.parse(i.bitti) <= an);
  return [
    {etiket:'Çalışıyor', deger:isler.filter(i=>i.durum==='calisiyor' && !sessizHariciOturum(i, an)).length},
    {etiket:'Bekliyor', deger:isler.filter(i=>i.durum==='bekliyor' && !sessizHariciOturum(i, an)).length},
    {etiket:'Biten · 24 sa', deger:son.filter(i=>i.durum==='tamam').length},
    {etiket:'Sorun · 24 sa', deger:son.filter(i=>sorunlar.has(i.durum)).length},
  ];
}

// Kart başlığından tutulan kart yığından çıkar ve ekranda istenen yere oturur. Konum ekran
// oranı olarak saklanır; ekran küçülünce kart içeride kalır. Çift tık yığına döndürür.
const YER_ANAHTARI = 'alice-balon-yer-v1';
const ETKILESIMLI = 'button,a,input,select,textarea,summary,label,[role=button]';
const PAY = 8;
export function serbestKonum(yer, alan, kart) {
  const dx = Math.max(0, alan.w - kart.w - 2 * PAY), dy = Math.max(0, alan.h - kart.h - 2 * PAY);
  return { sol: Math.round(PAY + yer.x * dx), ust: Math.round(PAY + yer.y * dy) };
}
export function serbestOran(sol, ust, alan, kart) {
  const dx = Math.max(0, alan.w - kart.w - 2 * PAY), dy = Math.max(0, alan.h - kart.h - 2 * PAY);
  const oran = (v, d) => d ? Math.max(0, Math.min(1, (v - PAY) / d)) : 0.5;
  return { x: miknatisla(oran(sol, dx), dx), y: miknatisla(oran(ust, dy), dy) };
}

// İstenen konuma en yakın boş kenara otur. Sığmıyorsa kart güvenle yığına döner.
export function bosKartKonumu(yer, alan, kart, engeller) {
  const { sol, ust } = serbestKonum(yer, alan, kart);
  const sag = alan.w - kart.w - PAY, alt = alan.h - kart.h - PAY;
  if (sag < PAY || alt < PAY) return null;
  const bosluk = 10;
  const xs = [sol, PAY, sag], ys = [ust, PAY, alt];
  for (const e of engeller) {
    xs.push(e.left - kart.w - bosluk, e.right + bosluk);
    ys.push(e.top - kart.h - bosluk, e.bottom + bosluk);
  }
  let iyi = null, mesafe = Infinity;
  for (const x of xs) for (const y of ys) {
    if (x < PAY || x > sag || y < PAY || y > alt) continue;
    if (engeller.some(e => x < e.right + bosluk && x + kart.w > e.left - bosluk &&
        y < e.bottom + bosluk && y + kart.h > e.top - bosluk)) continue;
    const d = (x-sol)**2 + (y-ust)**2;
    if (d < mesafe) { iyi = {sol:x, ust:y}; mesafe = d; }
  }
  return iyi;
}

// Bırakma noktası yığının üstündeyse kart yığındaki varsayılan yerine döner.
export function yiginUstundeMi(x, y, yigin) {
  return Boolean(yigin) && x >= yigin.sol && x <= yigin.sol + yigin.w && y >= yigin.ust && y <= yigin.ust + yigin.h;
}

const uzunMu = m => m.length>65 || m.includes('\n') || /\S{22}/.test(m);

const KART_ARASI = 10;
const FAZLA_BOY = 62;

/** Kart boylarından `bas`tan başlayıp alana tam sığanları seçer; hepsi sığmıyorsa alttaki düğmeye yer ayırır. */
export function sayfayaSig(boylar, alan, bas = 0) {
  const say = (sinir) => {
    let son = bas, toplam = 0;
    while (son < boylar.length) {
      const yeni = toplam + (son > bas ? KART_ARASI : 0) + boylar[son];
      if (yeni > sinir) break;
      toplam = yeni; son++;
    }
    return son;
  };
  if (bas === 0 && say(alan) === boylar.length) return { son: boylar.length, alan };
  const dar = alan - FAZLA_BOY;
  return { son: Math.min(boylar.length, Math.max(bas + 1, say(dar))), alan: dar };
}

export function baloncukKur({kutu, temizle, kararAc, isAc, raporAc, hedefAc}) {
  const darEkran = matchMedia('(max-width: 960px)');
  const liste = kutu.querySelector('section');
  const ac = kutu.querySelector('[aria-expanded]');
  const analiz = kutu.querySelector('[aria-pressed]');
  const gizliAc = kutu.querySelector('[data-gizli]');
  const kayitlar = new Map(), onceki = new Map(), sohbetler = new Map();
  let konumlar = {};
  try { konumlar = JSON.parse(localStorage.getItem(YER_ANAHTARI)) || {}; } catch { konumlar = {}; }
  const serbest = document.createElement('div');
  serbest.id = 'balon-serbest';
  serbest.className = 'balon-serbest';
  kutu.after?.(serbest);
  function konumKaydet() {
    const anahtarlar = Object.keys(konumlar);
    for (const eski of anahtarlar.slice(0, Math.max(0, anahtarlar.length - 40))) delete konumlar[eski];
    try { localStorage.setItem(YER_ANAHTARI, JSON.stringify(konumlar)); } catch { /* İsteğe bağlı. */ }
  }
  const serbestMi = id => Boolean(yerOku(konumlar[id]));
  function yiginaDon(k) {
    delete konumlar[k.id];
    konumKaydet();
    ciz();
    genislet(true);
    k.el?.querySelector('.balon-kapat')?.focus({preventScroll:true});
  }
  const dikdortgen = el => { const r = el.getBoundingClientRect(); return { sol: r.left, ust: r.top, w: r.width, h: r.height }; };
  // Gizli (ör. panel açıkken display:none) öğenin ölçüsü sıfırdır; ölçü yokken yer değiştirilmez.
  const olculu = r => r.w > 0 && r.h > 0;
  const yiginAlani = () => { if (kutu.hidden) return null; const r = dikdortgen(kutu); return olculu(r) ? r : null; };
  function tasinabilir(el, k) {
    const ust = el.querySelector('header');
    if (!ust) return el;
    ust.title = 'Sürükle · kenara yakın bırakınca oturur';
    const geri = dugme('↩', () => yiginaDon(k), 'balon-geri');
    geri.title = 'Varsayılan yerine döndür';
    geri.setAttribute('aria-label', geri.title);
    ust.insertBefore(geri, ust.querySelector('.balon-kapat'));
    ust.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || e.target?.closest?.(ETKILESIMLI)) return;
      e.stopPropagation();
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const bas = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height, basladi: false };
      // Kart sürüklenirken serbest katmana taşınır; DOM taşıması işaretçi yakalamasını
      // düşürdüğü için hareket ve bırakma belgeden dinlenir.
      const hedef = el.ownerDocument ?? globalThis.document ?? ust;
      let kare = 0, son;
      const cizSurukle = () => {
        kare = 0;
        if(!son) return;
        el.style.left = Math.round(son.x - bas.dx) + 'px';
        el.style.top = Math.round(son.y - bas.dy) + 'px';
      };
      const hareket = ev => {
        if (ev.pointerId !== bas.id) return;
        if (!bas.basladi) {
          if (Math.hypot(ev.clientX - bas.x, ev.clientY - bas.y) < 4) return;
          bas.basladi = true;
          el.style.width = bas.w + 'px';
          el.dataset.serbest = '';
          delete el.dataset.kartBirak;
          el.dataset.tasiniyor = '';
          if (el.parentElement !== serbest) serbest.append(el);
        }
        son = { x: ev.clientX, y: ev.clientY };
        if (typeof globalThis.requestAnimationFrame === 'function') {
          if (!kare) kare = globalThis.requestAnimationFrame(cizSurukle);
        } else cizSurukle();
        // Yığının üstüne gelince bırakılırsa yığına döneceği belli olur.
        kutu.toggleAttribute?.('data-birak', yiginUstundeMi(ev.clientX, ev.clientY, yiginAlani()));
      };
      const bitir = ev => {
        if (ev.pointerId !== bas.id) return;
        hedef.removeEventListener('pointermove', hareket);
        hedef.removeEventListener('pointerup', bitir);
        hedef.removeEventListener('pointercancel', bitir);
        if (!bas.basladi) return;
        if (kare) globalThis.cancelAnimationFrame?.(kare);
        if (ev.type !== 'pointercancel') son = { x: ev.clientX, y: ev.clientY };
        cizSurukle();
        delete el.dataset.tasiniyor;
        kutu.removeAttribute?.('data-birak');
        if (ev.type !== 'pointercancel') {
          // Yığının üstüne bırakılan kart yığındaki varsayılan yerine döner.
          if (yiginUstundeMi(son.x, son.y, yiginAlani())) delete konumlar[k.id];
          else {
            konumlar[k.id] = serbestOran(son.x - bas.dx, son.y - bas.dy, { w: innerWidth, h: innerHeight }, { w: bas.w, h: bas.h });
            if (!globalThis.window?.orkestraHareket?.matches) {
              el.dataset.kartBirak = '';
              setTimeout(() => { delete el.dataset.kartBirak; }, 210);
            }
          }
          konumKaydet();
        }
        ciz();
      };
      hedef.addEventListener('pointermove', hareket);
      hedef.addEventListener('pointerup', bitir);
      hedef.addEventListener('pointercancel', bitir);
    });
    ust.addEventListener('dblclick', e => {
      if (e.target?.closest?.(ETKILESIMLI) || !serbestMi(k.id)) return;
      yiginaDon(k);
    });
    return el;
  }
  // Yığında yalnız tam sığan kartlar durur; kalanı alttaki cam düğme sayfa sayfa getirir. Yarım kart hiç görünmez.
  let bas = 0;
  let sayfaSonu = 0;
  const yigindakiler = () => [...liste.children].filter((e) => e.classList?.contains('balon'));
  const fazla = dugme('', () => {
    bas = sayfaSonu >= yigindakiler().length ? 0 : sayfaSonu;
    tasimGuncelle();
  }, 'balon-fazla');
  fazla.hidden = true;
  liste?.after?.(fazla);
  function tasimGuncelle() {
    if (!liste) return;
    const yer = liste.hidden || typeof getComputedStyle !== 'function' ? undefined : liste.getBoundingClientRect?.();
    if (!yer?.width) { fazla.hidden = true; return; }
    const kartlar = yigindakiler();
    // Yığından serbest katmana geçen kart da sayfa izini taşımaz.
    for (const e of [...kartlar, ...serbest.children]) { delete e.dataset.sayfaDisi; e.style.removeProperty('max-height'); }
    const dok = document.querySelector('#komut')?.getBoundingClientRect();
    // Yazma alanı yığının altına giriyorsa sınır odur; yanından geçiyorsa ekranın altına kadar inilir.
    const sutun = kutu.getBoundingClientRect();
    const altta = dok?.width && dok.right > sutun.left && dok.left < sutun.right;
    const alan = (altta ? Math.min(dok.top, innerHeight) : innerHeight) - yer.top - 32;
    const boylar = kartlar.map((e) => e.offsetHeight);
    if (bas >= kartlar.length) bas = 0;
    const sayfa = sayfayaSig(boylar, alan, bas);
    sayfaSonu = sayfa.son;
    kartlar.forEach((e, i) => { if (i < bas || i >= sayfa.son) e.dataset.sayfaDisi = ''; });
    // Tek kart bile sığmıyorsa kart kendi içinde kayar, kenarı yine görünür.
    if (boylar[bas] > sayfa.alan) kartlar[bas].style.maxHeight = Math.max(96, sayfa.alan) + 'px';
    const kalan = kartlar.length - sayfa.son;
    const yazi = kalan ? `+${kalan} kart daha` : 'Başa dön';
    if (fazla.textContent !== yazi) fazla.textContent = yazi;
    fazla.dataset.istif = String(Math.min(2, kalan));
    fazla.hidden = kartlar.length === sayfa.son - bas;
  }
  const tasimPlanla = () => {
    if (typeof globalThis.requestAnimationFrame === 'function') globalThis.requestAnimationFrame(tasimGuncelle);
    else tasimGuncelle();
  };
  // Yeni kart en üste gelir; başka sayfa açıksa görünmesi için ilk sayfaya dönülür.
  const basaDon = () => { bas = 0; tasimPlanla(); };
  globalThis.addEventListener?.('resize', ciz);
  globalThis.addEventListener?.('orkestra:panel-yerlesim', ciz);
  const boyut = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    if (Object.keys(konumlar).length) ciz();
    tasimGuncelle();
  }) : null;
  for (const el of [kutu, liste, document.getElementById?.('komut'), document.getElementById?.('sohbet')]) if (el) boyut?.observe(el);
  // Yazma alanı açılışta kayarak yerine oturur; boyu değişmediği için gözlemci bunu görmez.
  const komut = document.getElementById?.('komut');
  for (const olay of ['animationend', 'transitionend']) komut?.addEventListener(olay, (e) => { if (e.target === komut) tasimPlanla(); });
  document.getElementById?.('yer-sifirla')?.addEventListener('click', () => { konumlar = {}; konumKaydet(); ciz(); });
  let isler=[], sira=0, ilk=true;
  const yazi = s => temizle(String(s || ''));
  function eleman(tur, sinif, metin) {
    const el = document.createElement(tur);
    el.className = sinif;
    if (metin !== undefined) el.textContent = metin;
    return el;
  }
  function dugme(ad, fn, sinif='') {
    const b=eleman('button',sinif,ad);
    b.type='button';
    b.addEventListener('click',fn);
    return b;
  }
  function genislet(acik) {
    liste.hidden=!acik;
    ac.setAttribute('aria-expanded', String(acik));
    tasimPlanla();
  }
  ac.onclick=()=>genislet(liste.hidden);
  function ekle(id, veri) {
    const once = kayitlar.get(id);
    if (once?.imza === veri.imza) return;
    if (once?.gizli && veri.tip===once.tip && ['is','sohbet'].includes(veri.tip)) veri.gizli=true;
    const ayniIsBirlesim = Boolean(once && (id.startsWith('is:') || id.startsWith('is-kart:')));
    const adet = ayniIsBirlesim ? (once.adet || 1) + 1 : (veri.adet || 1);
    kayitlar.set(id, {...veri, adet, no:++sira, id});
    if (!ilk && !darEkran.matches && (!once || veri.tip !== once.tip) && !kutu.contains(document.activeElement)) { bas = 0; genislet(true); }
  }
  function grafik(veriler) {
    const grup=eleman('div','balon-grafik');
    const max=Math.max(...veriler.map(v=>v.deger)) || 1;
    for (const {etiket,deger} of veriler) {
      const satir=eleman('div','');
      const cubuk=eleman('i','');
      cubuk.style.setProperty('--pay',String(deger/max));
      satir.append(eleman('span','',yazi(etiket)),cubuk,eleman('strong','',sayi.format(deger)));
      grup.append(satir);
    }
    return grup;
  }
  function sohbetKarti(k) {
    const s=sohbetler.get(k.id);
    const el=eleman('article','balon');
    el.dataset.tip='sohbet';
    const ust=eleman('header','');
    ust.append(eleman('span','',yazi(k.baslik)));
    if (s.mesajlar.length>1) ust.append(eleman('small','balon-sayi',String(s.mesajlar.length)));
    const icerik=eleman('div','balon-sohbet');
    const ac=dugme(s.acik?'Küçült':'Aç',()=>{
      s.acik=!s.acik;
      k.el=undefined;
      ciz();
      kayitlar.get(k.id)?.el?.querySelector('.balon-ac')?.focus({preventScroll:true});
    },'balon-ac');
    ac.setAttribute('aria-expanded',String(s.acik));
    ac.setAttribute('aria-label',s.acik?'Sohbeti küçült':'Sohbetin tamamını aç');
    if (!s.acik && s.mesajlar.length<2 && !s.mesajlar.some(m=>uzunMu(m.metin))) ac.hidden=true;
    const kapat=dugme('×',()=>kartKaldir(el,()=>{
      k.gizli=true;
      ciz();
      gizliAc?.focus({preventScroll:true});
    }),'balon-kapat');
    kapat.setAttribute('aria-label','Sohbet kartını gizle');
    ust.append(ac,kapat);
    for (const m of s.acik ? s.mesajlar : s.mesajlar.slice(-1)) {
      const p=eleman('p','',yazi(m.metin));
      if (m.etiket) p.prepend(eleman('b','',yazi(m.etiket)+' · '));
      if (s.acik) p.dataset.tam='';
      icerik.append(p);
    }
    if (s.suren) icerik.append(eleman('p','balon-suren',yazi(s.suren)+'…'));
    el.append(ust,icerik);
    if (s.acik) queueMicrotask(()=>{icerik.scrollTop=icerik.scrollHeight;});
    if (k.eylem) {
      const alt=eleman('footer','');
      alt.append(dugme(k.etiket,()=>{ if (k.eylem() !== false) genislet(false); },'balon-git'));
      el.append(alt);
    }
    return el;
  }
  function ozetKutulari(ozetler) {
    const kap = eleman('div', 'balon-ozetler');
    for (const o of ozetler) {
      const kutuO = eleman('div', 'balon-ozet');
      if (o.ton) kutuO.dataset.ton = o.ton;
      kutuO.append(eleman('span', '', yazi(o.etiket)), eleman('strong', '', yazi(o.deger)));
      kap.append(kutuO);
    }
    return kap;
  }
  function analizTablosu(tablo) {
    const kap = eleman('div', 'balon-tablo-kap');
    const tbl = eleman('table', 'balon-tablo');
    const thead = document.createElement('thead');
    const trH = document.createElement('tr');
    for (const s of tablo.sutunlar) {
      const th = document.createElement('th');
      th.textContent = yazi(s);
      trH.append(th);
    }
    thead.append(trH);
    const tbody = document.createElement('tbody');
    for (const sat of tablo.satirlar) {
      const tr = document.createElement('tr');
      for (const h of sat) {
        const td = document.createElement('td');
        td.textContent = yazi(h);
        tr.append(td);
      }
      tbody.append(tr);
    }
    tbl.append(thead, tbody);
    kap.append(tbl);
    return kap;
  }
  function onaySimgesi() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('class', 'balon-onay-ikon');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', 'M4.5 10.5 8.3 14.3 15.8 6.2');
    svg.append(p);
    return svg;
  }
  function kart(k) {
    if (k.tip==='sohbet') return sohbetKarti(k);
    const el=eleman('article','balon');
    el.dataset.tip=k.tip;
    if (k.ajan) el.dataset.ajan=k.ajan;
    if (k.teslim) el.dataset.teslim=k.teslim;
    const ust=eleman('header','');
    if (k.teslim==='tamam') ust.append(onaySimgesi());
    ust.append(eleman('span','',yazi(k.baslik)));
    if (k.adet > 1) ust.append(eleman('small','balon-sayi',String(k.adet)));
    const kapat=dugme('×',()=>kartKaldir(el,()=>{
      k.gizli=true;
      if (k.id==='grafik') kayitlar.delete('grafik');
      ciz();
      ac.focus({preventScroll:true});
    }),'balon-kapat');
    kapat.setAttribute('aria-label','Kartı gizle');
    ust.append(kapat);
    const metin=eleman('p','',yazi(k.metin));
    el.append(ust,metin);
    if (k.ozetler?.length) el.append(ozetKutulari(k.ozetler));
    if (k.veriler?.length) el.append(grafik(k.veriler));
    if (k.tablo?.sutunlar?.length) el.append(analizTablosu(k.tablo));
    const alt=eleman('footer','');
    if (k.eylem) alt.append(dugme(k.etiket,()=>{
      if (k.eylem() !== false) genislet(false);
    },'balon-git'));
    if (k.tablo?.sutunlar?.length && navigator.clipboard?.writeText) {
      const kopyala = dugme('Tabloyu kopyala', async () => {
        const tsv = [k.tablo.sutunlar.join('\t'), ...k.tablo.satirlar.map(r => r.join('\t'))].join('\n');
        try { await navigator.clipboard.writeText(tsv); kopyala.textContent = 'Kopyalandı'; setTimeout(() => { kopyala.textContent = 'Tabloyu kopyala'; }, 1600); } catch { /* İsteğe bağlı */ }
      });
      alt.append(kopyala);
    }
    if (k.rapor) {
      const hata=eleman('p','');
      hata.hidden=true;
      hata.setAttribute('role','alert');
      alt.append(dugme('Raporu aç',e=>raporAc(k.isId,e.currentTarget,hata)));
      el.append(hata);
    }
    if (uzunMu(k.metin)) {
      const oku=dugme('Devamı',()=>{
        const tam=metin.toggleAttribute('data-tam');
        oku.textContent=tam?'Kısalt':'Devamı';
        oku.setAttribute('aria-expanded',String(tam));
      });
      oku.setAttribute('aria-expanded','false');
      alt.append(oku);
    }
    if (alt.childElementCount) el.append(alt);
    return el;
  }
  function ciz() {
    // Aynı projenin kartları yan yana, en son hareket eden proje en üstte.
    const grupSon=new Map();
    for (const k of kayitlar.values()) if (k.grup) grupSon.set(k.grup, Math.max(grupSon.get(k.grup) || 0, k.no));
    const oncelik=k=>k.grup ? grupSon.get(k.grup) : k.no;
    const tum=[...kayitlar.values()].sort((a,b)=>oncelik(b)-oncelik(a) || b.no-a.no);
    const gecmis=tum.filter(k=>!k.kalici);
    for(const eski of gecmis.slice(12)) {
      kayitlar.delete(eski.id);
      sohbetler.delete(eski.id);
    }
    const gorunen=tum.filter(k=>!k.gizli && kayitlar.has(k.id));
    const gizli=tum.filter(k=>k.gizli && kayitlar.has(k.id)).length;
    if (gizliAc) {
      gizliAc.hidden=!gizli;
      const yazi=gizli+' gizli';
      if (gizliAc.textContent!==yazi) gizliAc.textContent=yazi;
    }
    kutu.hidden=!gorunen.length && !gizli;
    analiz.setAttribute('aria-pressed', String(kayitlar.has('grafik')));
    const ad=gorunen.length+' kart';
    if(ac.textContent!==ad) ac.textContent=ad;
    const mevcut=new Set();
    for (const k of gorunen) {
      k.el ??= tasinabilir(kart(k), k);
      k.el.dataset.balonId = k.id;
      mevcut.add(k.el);
    }
    // Önce yığın ölçüsünü kur. Sürüklenen kart veri yenilenirken elden alınmaz.
    for (const kap of [liste, serbest]) for (const e of [...kap.children]) if(!mevcut.has(e)) e.remove();
    const yigin = [];
    const ayrik = gorunen.filter(k=>serbestMi(k.id) && !('tasiniyor' in k.el.dataset));
    function yig(k, i) {
      if ('serbest' in k.el.dataset) {
        delete k.el.dataset.serbest;
        for (const a of ['left','top','width']) k.el.style.removeProperty?.(a);
      }
      if (liste.children[i]!==k.el) liste.insertBefore(k.el,liste.children[i] || null);
    }
    for (const k of gorunen) {
      if ('tasiniyor' in k.el.dataset) continue;
      if (serbestMi(k.id)) {
        k.el.dataset.serbest = '';
        if (k.el.parentElement!==serbest) serbest.append(k.el);
      } else { yig(k,yigin.length); yigin.push(k); }
    }
    const alan = { w: innerWidth, h: innerHeight };
    const olculur = e=>e?.width && e.height && Number.isFinite(e.right);
    const yiginEngeli = kutu.getBoundingClientRect?.();
    const engeller = [yiginEngeli, ...['.uygulama > .ust','#komut','#sohbet'].map(s=>document.querySelector?.(s)?.getBoundingClientRect())]
      .filter(olculur);
    for (const k of ayrik) {
      const el = k.el, kart = {w:el.offsetWidth||300,h:el.offsetHeight||120};
      const yer = bosKartKonumu(yerOku(konumlar[k.id]), alan, kart, engeller);
      if (!yer) {
        yig(k,yigin.length);yigin.push(k);
        // Sığmayan kartlar güvenle yığına geçer; ölçüm döngüsü oluşturmamak için
        // konum ancak kullanıcı yeniden tutup bıraktığında değişir.
        continue;
      }
      const {sol,ust}=yer;
      el.style.left=sol+'px';el.style.top=ust+'px';
      engeller.push({left:sol,top:ust,right:sol+kart.w,bottom:ust+kart.h});
    }
    // Dönen kartlar yığını uzatmışsa, yeni yığının üstüne taşan kartları da kaldır.
    if (olculur(yiginEngeli) && ayrik.some(k=>k.el.parentElement===liste)) {
      const b=kutu.getBoundingClientRect();
      for (const k of ayrik) {
        if (k.el.parentElement!==serbest) continue;
        const x=parseFloat(k.el.style.left), y=parseFloat(k.el.style.top);
        if (x<b.right+10 && x+k.el.offsetWidth>b.left-10 && y<b.bottom+10 && y+k.el.offsetHeight>b.top-10) {
          yig(k,yigin.length);yigin.push(k);
        }
      }
    }
    tasimGuncelle(); // Aynı adımda: yeni kart eklenince taşan yığın hiç çizilmez.
  }
  function analizYaz() {
    const veriler=gorevAnalizi(isler);
    ekle('grafik',{tip:'grafik', baslik:'Görev analizi', metin:'Paneldeki işler ve son 24 saatin sonuçları',
      veriler,imza:JSON.stringify(veriler),kalici:true,etiket:'Görev merkezi',eylem:()=>hedefAc('merkez')});
  }
  function analizAc() {
    kayitlar.delete('grafik');
    analizYaz(); genislet(true); ciz(); basaDon();
  }
  if (gizliAc) gizliAc.onclick=()=>{
    for (const k of kayitlar.values()) k.gizli=false;
    genislet(true); ciz();
  };
  analiz.onclick=()=>{
    if (kayitlar.has('grafik') && !liste.hidden) {kayitlar.delete('grafik'); ciz();}
    else analizAc();
  };
  function guncelle(yeni, bekleyen) {
    const eskiSira=sira, eskiAdet=kayitlar.size, baslangic=ilk;
    isler=yeni;
    const ids=new Set(yeni.map(i=>i.id));
    const kararlar=new Set(bekleyen.map(b=>'karar:'+b.id));
    const sorulan=new Set(bekleyen.map(b=>b.isId));
    for(const id of onceki.keys()) if(!ids.has(id)) onceki.delete(id);
    for(const [id,k] of kayitlar) {
      if ((k.tip==='karar' && !kararlar.has(id)) || (k.isId && (!ids.has(k.isId)||sorulan.has(k.isId)))) kayitlar.delete(id);
    }
    for (const is of yeni) {
      const eski=onceki.get(is.id);
      const id='is:'+is.id;
      const sessiz=sessizHariciOturum(is);
      onceki.set(is.id,sessiz?'bosta':is.durum);
      const aktif=is.durum==='calisiyor' && !sessiz;
      if (sorulan.has(is.id) || is.durum==='kapali' || sessiz) {kayitlar.delete(id);continue;}
      if (!aktif && !kayitlar.has(id) && (!eski || eski===is.durum)) continue;
      const hata=sorunlar.has(is.durum);
      const olay=is.etkinlik?.findLast(o=>['metin','operator','hata'].includes(o.tur));
      const yanit=olay && ['metin','hata'].includes(olay.tur) ? (hamCiktiMi(olay.metin) ? hamCiktiOzeti(olay.metin) : olay.metin) : '';
      const metin=(aktif ? is.gorev : yanit || is.gorev) || 'Görev';
      const rapor = !aktif && is.raporVar === true;
      const ajan=({claude:'Claude',gpt:'GPT',gemini:'Gemini'})[is.ajan] || asistanAdi();
      const durum=aktif?'Çalışıyor':hata?'Kontrol gerekli':yanit?'Yanıt geldi':is.durum==='tamam'?'Tamamlandı':'Bekliyor';
      const yeniTeslim = !ilk && eski && eski !== 'tamam' && is.durum === 'tamam';
      if (yeniTeslim) globalThis.window?.dispatchEvent?.(new Event('orkestra:teslim'));
      ekle(id,{ajan:is.ajan,tip:aktif?'is':hata?'hata':'yanit',teslim:is.durum==='tamam'?'tamam':undefined,baslik:ajan+' · '+durum, metin:metin.slice(0,4000),isId:is.id,
        rapor,imza:JSON.stringify([durum,metin.slice(0,4000),rapor]),kalici:aktif,grup:is.proje || undefined,etiket:'Göreve git',eylem:()=>isAc(is.id)});
    }
    for (const b of bekleyen) {
      ekle('karar:'+b.id,{tip:'karar',baslik:'Senden bekleniyor',metin:b.baslik || 'Kararı incele',imza:b.baslik || b.id,
        kalici:true,etiket:({soru:'Yanıtla',plan:'Planı incele',harici:'Nerede bekliyor?'})[b.tur] || 'İsteği incele',eylem:()=>kararAc(b.id)});
    }
    if(kayitlar.has('grafik')) analizYaz();
    if(ilk) genislet(!darEkran.matches);
    ilk=false;
    if (baslangic || eskiSira!==sira || eskiAdet!==kayitlar.size) ciz();
  }
  function sohbeteYaz(hedef, degistir) {
    const {anahtar,grup,baslik,isId}=sohbetKimligi(hedef);
    const s=sohbetler.get(anahtar) ?? {mesajlar:[],acik:false,surum:0};
    degistir(s);
    if (!s.mesajlar.length && !s.suren) {
      kayitlar.delete(anahtar);
      sohbetler.delete(anahtar);
      return;
    }
    s.surum++;
    sohbetler.set(anahtar,s);
    const son=s.mesajlar.at(-1)?.metin || s.suren;
    ekle(anahtar,{tip:'sohbet',baslik,metin:son,grup,imza:String(s.surum),
      etiket:isId ? 'Sohbete git' : undefined,eylem:isId ? ()=>isAc(isId) : undefined});
    return kayitlar.get(anahtar);
  }
  // Uzun süren araç çalışırken sohbet kartında ne yapıldığı görünür; metin boşsa kalkar.
  function ilerleme(hedef, metin) {
    const temiz=typeof metin==='string' ? metin.trim().slice(0,120) : '';
    const {anahtar}=sohbetKimligi(hedef);
    if (!temiz && !sohbetler.get(anahtar)?.suren) return;
    sohbeteYaz(hedef,s=>{s.suren=temiz;});
    ciz();
  }
  function goster(girdi) {
    if (!kartAcilmaliMi(girdi)) return false;
    const veri=kartDogrula(girdi);
    if (!veri) return false;
    const {hedef}=veri;
    const ad = asistanAdi();
    // Grafik, tablo, KPI ya da panel düğmesi olmayan düz yanıt ayrı kart açmaz, sohbetin kartına eklenir.
    const gorselVar = Boolean(veri.veriler.length || veri.tablo || veri.ozetler?.length);
    if (girdi.sohbet && typeof girdi.sohbet==='object' && !gorselVar && !hedef) {
      const etiket=veri.baslik==='Nova' ? '' : veri.baslik.replace(/^Nova\s*·\s*/,'');
      const k=sohbeteYaz(girdi.sohbet,s=>{s.suren=''; s.mesajlar=sohbeteEkle(s.mesajlar,{etiket,metin:veri.metin});});
      if (k && !k.gizli) {if (!darEkran.matches) genislet(true); ciz(); basaDon();}
      else ciz();
      return true;
    }
    if (hedef==='gorevler' && !gorselVar) {
      analizAc();
      return true;
    }
    const etiket=({merkez:'Görev merkezi',isler:'İşleri aç',ayarlar:'Ayarları aç',gorevler:'Analizi aç'})[hedef];
    const isId = typeof girdi.isId === 'string' && girdi.isId.trim() ? girdi.isId.trim()
      : (typeof girdi.sohbet?.isId === 'string' && girdi.sohbet.isId.trim() ? girdi.sohbet.isId.trim() : '');
    const kartId = isId && !gorselVar ? 'is-kart:' + isId : 'alice:' + sira;
    ekle(kartId,{...veri,baslik:gorselVar?ad+' · '+veri.baslik:veri.baslik,imza:JSON.stringify([veri.baslik,veri.metin,veri.veriler,veri.tablo,veri.ozetler]),tip:gorselVar?'grafik':(girdi.tip||'alice'),isId:isId||undefined,etiket,
      eylem:hedef && (()=>{if(hedef==='gorevler'){analizAc();return false;} hedefAc(hedef);})});
    if (!darEkran.matches) genislet(true);
    ciz();
    basaDon();
    return true;
  }
  return {guncelle,goster,analizAc,ilerleme};
}

// Çıkıştan sonra yalnız gerçekten yer değiştiren satırları eski konumlarından kaydır.
export function kartKaldir(el, kaldir) {
  if (!el.getAnimations || document.documentElement.dataset.hareket === 'az') return kaldir();
  if (el.dataset.ayriliyor) return;
  el.dataset.ayriliyor = 'true';
  const cikis = el.getAnimations().find(a => a.animationName === 'nova-ayril');
  function bitir() {
    const satirlar = [...(el.parentElement?.children || [])].filter(s => s !== el && !s.hidden);
    const konum = satirlar.map(s => s.offsetTop);
    delete el.dataset.ayriliyor;
    kaldir();
    satirlar.forEach((s, i) => {
      const fark = konum[i] - s.offsetTop;
      if (!fark || !s.isConnected || s.hidden) return;
      s.style.setProperty('--eski-yer', fark + 'px');
      s.dataset.kaydir = 'true';
      const kayma = s.getAnimations().find(a => a.animationName === 'nova-kay');
      const temizle = () => { delete s.dataset.kaydir; s.style.removeProperty('--eski-yer'); };
      if (kayma) kayma.finished.then(temizle, temizle);
      else temizle();
    });
  }
  if (cikis) cikis.finished.then(bitir, bitir);
  else bitir();
}
