import { odakYoneticisi } from './kare.js';

const kok = document.documentElement;
const hareket = window.orkestraHareket;
const hiz = getComputedStyle(kok).getPropertyValue('--hiz').trim();
const sayiSecici = '#sayaclar [data-ajan] b, .limit-olcum:not([hidden]) b, .kadran text:not([data-canli-yansi]), .ajan-kart .sayisal';
const vurgular = '[data-canli-durum], [data-canli-limit], [data-canli-cevap]';
const satirDurumlari = new WeakMap();
const akisSatirlari = new WeakSet();
const limitModlari = new WeakMap();
const sayiGecisleri = new Map();
const animasyonlar = new Map();
let oncekiSayilar = new Map();
let ilkDurumGeldi = false;
let renderDerinligi = 0;
let odak;

function etkin() {
  return !hareket.matches && !document.hidden && !odak?.durdu();
}

function sayiyiYaz(el, metin) {
  if (el.textContent !== metin) el.textContent = metin;
}

function sayiVurgusunuSil(gecis) {
  const { el, yansi } = gecis;
  delete el.dataset.canliSayi;
  delete el.dataset.canliParlakMetin;
  el.style.removeProperty('--canli-parlama-ofseti');
  yansi?.remove();
}

function sayiVurgusunuBagla(gecis, el) {
  gecis.el = el;
  gecis.yansi = null;
  if (el.ownerSVGElement) {
    gecis.yansi = el.cloneNode();
    gecis.yansi.dataset.canliYansi = '';
    el.after(gecis.yansi);
  }
  const katman = gecis.yansi || el;
  katman.style.setProperty('--canli-parlama-ofseti', `-${gecis.animasyon.time()}s`);
  katman.dataset.canliSayi = gecis.yon;
}

function sayiyiGoster(gecis, metin) {
  gecis.gorunen = metin;
  sayiyiYaz(gecis.el, metin);
  if (gecis.yansi) sayiyiYaz(gecis.yansi, metin);
  else gecis.el.dataset.canliParlakMetin = metin;
}

function sayiyiBitir(anahtar, gecis, hedefiYaz = true) {
  if (gecis.raf) cancelAnimationFrame(gecis.raf);
  if (gecis.bitisZamani) clearTimeout(gecis.bitisZamani);
  if (hedefiYaz) sayiyiYaz(gecis.el, gecis.hedef);
  sayiVurgusunuSil(gecis);
  sayiGecisleri.delete(anahtar);
}

function sayiyiCanlandir(anahtar, el, onceki, hedef, baslangic) {
  const parcalar = hedef.split(/(\d+|—)/);
  const eskiParcalar = onceki.split(/(\d+|—)/);
  const gorunenParcalar = baslangic.split(/(\d+|—)/);
  const bas = {};
  const son = {};
  let yon;
  for (let i = 1; i < parcalar.length; i += 2) {
    const eski = Number(eskiParcalar[i]);
    const yeni = Number(parcalar[i]);
    if (!Number.isFinite(eski) || !Number.isFinite(yeni)) continue;
    const gorunen = Number(gorunenParcalar[i]);
    if (eski === yeni && gorunen === yeni) continue;
    bas[i] = Number.isFinite(gorunen) ? gorunen : eski;
    son[i] = yeni;
    if (eski !== yeni) yon ??= yeni > eski ? 'artan' : 'azalan';
  }
  if (!yon) return;

  const baslangicAn = performance.now();
  const sureMs = 600;
  const gecis = {
    hedef,
    yon,
    raf: 0,
    bitisZamani: 0,
    animasyon: { time: () => (performance.now() - baslangicAn) / 1000 },
  };
  sayiGecisleri.set(anahtar, gecis);
  sayiVurgusunuBagla(gecis, el);
  const goster = (oran) => {
    const egri = oran >= 1 ? 1 : 1 - 2 ** (-10 * oran);
    for (const i of Object.keys(son)) {
      parcalar[i] = Math.round(bas[i] + (son[i] - bas[i]) * egri);
    }
    sayiyiGoster(gecis, parcalar.join(''));
  };
  goster(0);
  const adim = (now) => {
    const oran = Math.min(1, (now - baslangicAn) / sureMs);
    goster(oran);
    if (oran < 1) gecis.raf = requestAnimationFrame(adim);
    else gecis.raf = 0;
  };
  gecis.raf = requestAnimationFrame(adim);
  gecis.bitisZamani = setTimeout(() => sayiyiBitir(anahtar, gecis), 900);
}

function sayilariGuncelle(oynat) {
  const yeniSayilar = new Map();
  for (const el of document.querySelectorAll(sayiSecici)) {
    // Üst sayaçların düğümleri veri değişince yeniden oluşturulur.
    const anahtar = el.closest('#sayaclar') ? el.parentElement.dataset.ajan : el;
    const hedef = el.textContent;
    yeniSayilar.set(anahtar, hedef);
    if (!oynat) continue;

    const gecis = sayiGecisleri.get(anahtar);
    if (gecis?.hedef === hedef) {
      if (gecis.el !== el) {
        sayiVurgusunuSil(gecis);
        sayiVurgusunuBagla(gecis, el);
      }
      sayiyiGoster(gecis, gecis.gorunen);
    } else if (oncekiSayilar.has(anahtar) && oncekiSayilar.get(anahtar) !== hedef) {
      const onceki = oncekiSayilar.get(anahtar);
      if (gecis) {
        sayiyiBitir(anahtar, gecis, false);
        // Aynı düğümde art arda değişince parlama da yeniden başlar.
        if (gecis.el === el && !el.ownerSVGElement) void el.offsetWidth;
      }
      sayiyiCanlandir(anahtar, el, onceki, hedef, gecis?.gorunen ?? onceki);
    }
  }
  for (const [anahtar, gecis] of sayiGecisleri) {
    if (!yeniSayilar.has(anahtar)) sayiyiBitir(anahtar, gecis);
  }
  oncekiSayilar = yeniSayilar;
}

function oynat(el, kareler, secenekler, temizle = () => {}) {
  const animasyon = el.animate(kareler, { easing: hiz, fill: 'backwards', ...secenekler });
  const bitir = () => {
    if (animasyonlar.delete(animasyon)) temizle();
  };
  animasyonlar.set(animasyon, bitir);
  animasyon.finished.then(bitir, bitir);
}

function siraliGiris(el, siralar) {
  const ebeveyn = el.parentElement;
  const sira = siralar.get(ebeveyn) ?? 0;
  siralar.set(ebeveyn, sira + 1);
  oynat(el, [{ transform: 'translateY(8px)', opacity: 0 }, { transform: 'none', opacity: 1 }], {
    duration: 450, delay: sira * 40,
  });
  return sira * 40;
}

function vurgula(el, nitelik, deger = '') {
  if (el.hasAttribute(nitelik)) {
    el.removeAttribute(nitelik);
    // Aynı durum türüne hızlı geçişte de animasyon baştan başlamalı.
    void el.offsetWidth;
  }
  el.setAttribute(nitelik, deger);
}

function akisiAc(el, gecikme) {
  const akis = el.parentElement;
  const altta = () => akis.scrollHeight - akis.clientHeight - akis.scrollTop <= 2;
  const takip = altta();
  let konum = akis.scrollTop;
  let izleyici;
  const kaydir = () => {
    if (akis.scrollTop < konum - 2 && !altta()) {
      izleyici.disconnect();
      izleyici = null;
      return;
    }
    akis.scrollTop = akis.scrollHeight;
    konum = akis.scrollTop;
  };
  const icerik = document.createElement('div');
  icerik.className = 'canli-akis-icerik';
  icerik.append(...el.childNodes);
  el.append(icerik);
  el.dataset.canliAcilis = '';
  vurgula(el, 'data-canli-cevap');
  el.style.setProperty('--canli-cevap-gecikme', `${gecikme}ms`);
  if (takip) {
    izleyici = new ResizeObserver(kaydir);
    izleyici.observe(el);
  }
  oynat(el, [{ gridTemplateRows: '0fr' }, { gridTemplateRows: '1fr' }], {
    duration: 350, delay: gecikme,
  }, () => {
    const altiKoru = izleyici && (akis.scrollTop >= konum - 2 || altta());
    izleyici?.disconnect();
    delete el.dataset.canliAcilis;
    icerik.replaceWith(...icerik.childNodes);
    if (altiKoru) akis.scrollTop = akis.scrollHeight;
  });
}

function satirlariGuncelle(oynatilabilir) {
  const siralar = new Map();
  for (const satir of document.querySelectorAll('.is[data-id]')) {
    const { durum, teslim } = satir.dataset;
    const onceki = satirDurumlari.get(satir);
    satirDurumlari.set(satir, { durum, teslim });
    const gorunur = oynatilabilir && !satir.closest('[hidden]');
    if (gorunur && (!onceki || (teslim === 'true' && onceki.teslim !== teslim))) siraliGiris(satir, siralar);
    if (gorunur && onceki && onceki.durum !== durum) {
      const sorunlu = durum === 'hata' || durum === 'ihlal';
      vurgula(satir, 'data-canli-durum', sorunlu ? 'sorun' : 'normal');
    }
    for (const akisSatiri of satir.querySelectorAll('.akis > .akis-satir')) {
      const yeni = !akisSatirlari.has(akisSatiri);
      akisSatirlari.add(akisSatiri);
      if (!gorunur || !yeni || akisSatiri.closest('[hidden], [inert]')) continue;
      const gecikme = siraliGiris(akisSatiri, siralar);
      if (akisSatiri.dataset.tur === 'metin') akisiAc(akisSatiri, gecikme);
    }
  }
}

function gostergeleriGuncelle(oynatilabilir) {
  for (const kart of document.querySelectorAll('.ajan-kart:not(:has(> .canli-kart-izi))')) {
    const iz = document.createElement('span');
    iz.className = 'canli-kart-izi';
    iz.setAttribute('aria-hidden', 'true');
    kart.append(iz);
  }
  for (const mod of document.querySelectorAll('.limit-mod')) {
    const onceki = limitModlari.get(mod);
    const yeni = mod.hidden ? undefined : mod.dataset.mod;
    limitModlari.set(mod, yeni);
    if (oynatilabilir && onceki !== yeni && (yeni === 'SIKI' || yeni === 'DUR')) {
      vurgula(mod.closest('.limit'), 'data-canli-limit', yeni);
    }
  }
}

function renderOnce() {
  if (renderDerinligi++ > 0) return;
  // Render kendi hedef metnini karşılaştırırken aradaki animasyon rakamını görmesin.
  for (const gecis of sayiGecisleri.values()) sayiyiYaz(gecis.el, gecis.hedef);
}

const AJAN_RENKLERI = { claude: '#ff9f6b', gpt: '#5fd6a4', gemini: '#b79cff' };
const HAT_ACILARI = { claude: -152, gpt: 180, gemini: 152 };
const HAT_GECIKME = { claude: '0s', gpt: '-0.66s', gemini: '-1.33s' };
const SVG_NS = 'http://www.w3.org/2000/svg';
let hatKaresi = 0;
let sonHatlar = '';

function hatCizimIste() {
  if (hatKaresi) return;
  hatKaresi = requestAnimationFrame(() => {
    hatKaresi = 0;
    hatlariCiz();
  });
}

function hatlariCiz() {
  const svg = document.getElementById('kokpit-hatlar');
  if (!svg) return;
  const cekirdekPanel = document.getElementById('cekirdek-panel');
  const konus = document.getElementById('alice-konus');
  if (!etkin() || window.innerWidth < 1100 || !cekirdekPanel || cekirdekPanel.hidden || !konus) {
    if (svg.childElementCount) svg.replaceChildren();
    return;
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  const viewBox = `0 0 ${w} ${h}`;
  const hubR = konus.getBoundingClientRect();
  if (!hubR.width || !hubR.height) {
    if (svg.childElementCount) svg.replaceChildren();
    return;
  }
  const hedefX = hubR.left + hubR.width * 0.5;
  const hedefY = hubR.top + hubR.height * 0.5;
  const halkaR = Math.max(92, Math.min(156, hubR.width * 1.38));
  const kartlar = [...document.querySelectorAll('.ajan-kart[data-calisiyor="true"]')];
  if (!kartlar.length) {
    if (svg.childElementCount) svg.replaceChildren();
    return;
  }
  const hatlar = [];
  for (const kart of kartlar) {
    const ajan = kart.dataset.ajan;
    const renk = AJAN_RENKLERI[ajan];
    if (!renk) continue;
    const r = kart.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const x1 = r.right;
    const y1 = r.top + r.height * 0.5;
    const rad = ((HAT_ACILARI[ajan] ?? 180) * Math.PI) / 180;
    const x2 = hedefX + Math.cos(rad) * halkaR;
    const y2 = hedefY + Math.sin(rad) * halkaR;
    const ortaX = x1 + (x2 - x1) * 0.52;
    const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${ortaX.toFixed(1)} ${y1.toFixed(1)}, ${(ortaX + 36).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    hatlar.push({ ajan, renk, d, x2, y2 });
  }
  // Aynı geometriyi tekrar kurmak akan ışığı her durum mesajında başa sarar.
  const imza = viewBox + hatlar.map(({ ajan, d }) => ajan + d).join('');
  if (svg.childElementCount && sonHatlar === imza) return;
  sonHatlar = imza;
  if (!hatlar.length && !svg.childElementCount) return;
  svg.setAttribute('viewBox', viewBox);
  const parca = document.createDocumentFragment();
  for (const { ajan, renk, d, x2, y2 } of hatlar) {
    const gecikme = HAT_GECIKME[ajan] ?? '0s';

    const taban = document.createElementNS(SVG_NS, 'path');
    taban.setAttribute('class', 'hat-taban');
    taban.setAttribute('d', d);
    taban.setAttribute('stroke', renk);

    const akis = document.createElementNS(SVG_NS, 'path');
    akis.setAttribute('class', 'hat-akis');
    akis.setAttribute('d', d);
    akis.setAttribute('stroke', renk);
    akis.style.color = renk;
    akis.style.animationDelay = gecikme;

    const kivilcim = document.createElementNS(SVG_NS, 'path');
    kivilcim.setAttribute('class', 'hat-kivilcim');
    kivilcim.setAttribute('d', d);
    kivilcim.setAttribute('stroke', '#ffffff');
    kivilcim.style.color = renk;
    kivilcim.style.animationDelay = gecikme;

    const ucu = document.createElementNS(SVG_NS, 'circle');
    ucu.setAttribute('cx', x2.toFixed(1));
    ucu.setAttribute('cy', y2.toFixed(1));
    ucu.setAttribute('r', '3.2');
    ucu.setAttribute('fill', renk);

    parca.append(taban, akis, kivilcim, ucu);
  }
  svg.replaceChildren(parca);
}

function renderSonra() {
  if (--renderDerinligi > 0 || document.getElementById('sayaclar').hidden) return;
  const oynatilabilir = ilkDurumGeldi && etkin();
  sayilariGuncelle(oynatilabilir);
  satirlariGuncelle(oynatilabilir);
  gostergeleriGuncelle(oynatilabilir);
  hatCizimIste();
  ilkDurumGeldi = true;
}

function vurguyuSil(el) {
  delete el.dataset.canliDurum;
  delete el.dataset.canliLimit;
  delete el.dataset.canliCevap;
  el.style.removeProperty('--canli-cevap-gecikme');
}

function hareketiGuncelle() {
  kok.toggleAttribute('data-canli-gizli', document.hidden || Boolean(odak?.durdu()));
  hatCizimIste();
  if (!arayuzHareketEtkin()) {
    panoAnimasyonlariniDurdur(true);
    sekmeGostergeKonumla(false);
  }
  if (etkin()) return;
  for (const [anahtar, gecis] of sayiGecisleri) sayiyiBitir(anahtar, gecis);
  for (const [animasyon, bitir] of animasyonlar) {
    animasyon.cancel();
    bitir();
  }
  for (const el of document.querySelectorAll(vurgular)) vurguyuSil(el);
}

/* ==========================================================================
   Nova pano hareket koreografisi: kayan sekme hapı, yönlü pano geçişi,
   sıralı kart gelişi (en çok 8), grafik çubuk büyümesi (tek sefer) ve zil yayı
   ========================================================================== */

const SEKME_SIRASI = ['orkestra', 'ajanlar', 'projeler', 'analiz', 'sohbet'];
const panoAnimasyonlari = new Set();
let sekmeGosterge = null;
let oncekiHapKonum = null;
let hapAnimasyon = null;
let oncekiSekme = null;
let analizGrafikOynatildi = false;

// orkestraSahneDuraklat yalnız arka WebGL sahnesini duraklatır; pano hareketleri yalnız html[data-hareket=az] ile kapanır.
function arayuzHareketEtkin() {
  return kok.dataset.hareket !== 'az' && !document.hidden && !odak?.durdu();
}

function yayEgrisi() {
  const deger = getComputedStyle(kok).getPropertyValue('--h-yay').trim();
  return deger || 'cubic-bezier(.22, 1, .36, 1)';
}

function panoOynat(el, kareler, secenekler) {
  if (!el?.animate) return null;
  const animasyon = el.animate(kareler, secenekler);
  panoAnimasyonlari.add(animasyon);
  const temizle = () => panoAnimasyonlari.delete(animasyon);
  animasyon.finished.then(temizle, temizle);
  return animasyon;
}

function panoAnimasyonlariniDurdur(hapDahil = false) {
  if (hapDahil && hapAnimasyon) {
    hapAnimasyon.cancel();
    hapAnimasyon = null;
  }
  for (const animasyon of panoAnimasyonlari) animasyon.cancel();
  panoAnimasyonlari.clear();
}

function aktifSekmeAdi() {
  const secili = document.querySelector('#orta-sekmeler [role="tab"][aria-selected="true"]');
  return secili?.dataset.orkestraSekme || 'orkestra';
}

function sekmeGostergeKonumla(canlandir = false) {
  const kapsayici = document.getElementById('orta-sekmeler');
  if (!kapsayici || !sekmeGosterge) return;
  const aktif = kapsayici.querySelector('[role="tab"][aria-selected="true"]');
  if (!aktif) return;
  const x = aktif.offsetLeft;
  const w = aktif.offsetWidth;
  if (!w) return;

  if (hapAnimasyon) {
    hapAnimasyon.cancel();
    hapAnimasyon = null;
  }

  const onceki = oncekiHapKonum;
  oncekiHapKonum = { x, w };
  sekmeGosterge.style.width = `${w}px`;
  sekmeGosterge.style.transform = `translateX(${x}px)`;

  if (!canlandir || !arayuzHareketEtkin() || !onceki || (onceki.x === x && onceki.w === w) || !sekmeGosterge.animate) return;

  const dx = x - onceki.x;
  const oran0 = onceki.w / w;
  const esnemePx = Math.min(28, Math.abs(dx) * 0.24);
  const esnekW = Math.max(onceki.w, w) + esnemePx;
  const esnekOran = esnekW / w;
  const basMerkez = onceki.x + onceki.w / 2;
  const sonMerkez = x + w / 2;
  const ortaMerkez = basMerkez + (sonMerkez - basMerkez) * 0.54;
  const ortaX = ortaMerkez - esnekW / 2;
  const yon = Math.sign(dx);

  hapAnimasyon = sekmeGosterge.animate(
    [
      { transform: `translateX(${onceki.x}px) scaleX(${oran0.toFixed(4)}) scaleY(1)`, offset: 0 },
      { transform: `translateX(${ortaX.toFixed(2)}px) scaleX(${esnekOran.toFixed(4)}) scaleY(0.91)`, offset: 0.30 },
      { transform: `translateX(${(x + yon * 2.5).toFixed(2)}px) scaleX(1.02) scaleY(1.015)`, offset: 0.66 },
      { transform: `translateX(${x}px) scaleX(1) scaleY(1)`, offset: 1 },
    ],
    { duration: 460, easing: 'cubic-bezier(.22, 1, .36, 1)' },
  );
  const aktifAnim = hapAnimasyon;
  aktifAnim.finished.then(() => { if (hapAnimasyon === aktifAnim) hapAnimasyon = null; }, () => { if (hapAnimasyon === aktifAnim) hapAnimasyon = null; });
}

function analizGrafigiHazirla(canlandir = false) {
  const pano = document.getElementById('orkestra-pano-analiz');
  if (!pano || pano.hidden) return;
  const svg = pano.querySelector('.pano-grafik svg');
  if (!svg) return;
  const cubuklar = [...svg.querySelectorAll('rect')];
  for (const r of cubuklar) {
    r.setAttribute('rx', '6');
    r.setAttribute('ry', '6');
  }
  if (!canlandir || analizGrafikOynatildi || !arayuzHareketEtkin() || !cubuklar.length) return;
  analizGrafikOynatildi = true;
  const tabanCizgi = svg.querySelector('line:not([stroke-dasharray])');
  const tabanY = Number(tabanCizgi?.getAttribute('y1')) || 158;
  const sutunlar = [...new Set(cubuklar.map((r) => r.getAttribute('x')))];
  for (const r of cubuklar) {
    const sira = Math.max(0, sutunlar.indexOf(r.getAttribute('x')));
    r.style.transformBox = 'view-box';
    r.style.transformOrigin = `0px ${tabanY}px`;
    panoOynat(
      r,
      [
        { transform: 'scaleY(0)', opacity: 0.4 },
        { transform: 'scaleY(1)', opacity: 1 },
      ],
      {
        duration: 520,
        delay: sira * 32,
        easing: 'cubic-bezier(.22, 1, .36, 1)',
        fill: 'backwards',
      },
    );
  }
}

function sekmeGecisiOynat() {
  const hedef = aktifSekmeAdi();
  const onceki = oncekiSekme;
  oncekiSekme = hedef;
  sekmeGostergeKonumla(onceki !== null && onceki !== hedef);

  if (hedef !== 'analiz') analizGrafikOynatildi = false;
  if (!onceki || onceki === hedef) {
    if (hedef === 'analiz') analizGrafigiHazirla(true);
    return;
  }

  panoAnimasyonlariniDurdur();
  if (!arayuzHareketEtkin()) {
    if (hedef === 'analiz') analizGrafigiHazirla(false);
    return;
  }

  const eskiIndeks = SEKME_SIRASI.indexOf(onceki);
  const yeniIndeks = SEKME_SIRASI.indexOf(hedef);
  const yon = yeniIndeks >= eskiIndeks ? 1 : -1;
  const yay = yayEgrisi();

  if (hedef === 'ajanlar' || hedef === 'projeler' || hedef === 'analiz') {
    const pano = document.getElementById('orkestra-pano-' + hedef);
    if (pano && !pano.hidden) {
      panoOynat(
        pano,
        [
          { opacity: 0, transform: `translateX(${yon * 24}px) scale(0.985)`, offset: 0 },
          { opacity: 1, offset: 0.42 },
          { opacity: 1, transform: 'translateX(0) scale(1)', offset: 1 },
        ],
        { duration: 480, easing: yay, fill: 'backwards' },
      );

      const ogeler = [...pano.querySelectorAll('.pano-ajan, .pano-karar, .pano-satir, .pano-proje, .pano-metrik, .pano-grafik, .pano-limit')].slice(0, 8);
      ogeler.forEach((oge, i) => {
        panoOynat(
          oge,
          [
            { opacity: 0, transform: 'translateY(10px) scale(0.985)', offset: 0 },
            { opacity: 1, offset: 0.5 },
            { opacity: 1, transform: 'none', offset: 1 },
          ],
          { duration: 420, delay: 20 + i * 24, easing: yay, fill: 'backwards' },
        );
      });

      if (hedef === 'analiz') analizGrafigiHazirla(true);
    }
  } else if (hedef === 'orkestra') {
    const cekirdekPanel = document.getElementById('cekirdek-panel');
    if (cekirdekPanel && !cekirdekPanel.hidden) {
      // gunes.js'in aynı anda başlattığı dikey kaydırmayı susturup küreyi öne çıkar.
      cekirdekPanel.getAnimations().forEach((a) => a.cancel());
      panoOynat(
        cekirdekPanel,
        [
          { opacity: 0, transform: 'scale(0.955)' },
          { opacity: 1, transform: 'scale(1)' },
        ],
        { duration: 480, easing: yay, fill: 'backwards' },
      );
    }
  }
}

function sekmeKapsuluKur() {
  const kapsayici = document.getElementById('orta-sekmeler');
  if (!kapsayici) return;
  sekmeGosterge = kapsayici.querySelector('.sekme-gosterge');
  if (!sekmeGosterge) {
    sekmeGosterge = document.createElement('span');
    sekmeGosterge.className = 'sekme-gosterge';
    sekmeGosterge.setAttribute('aria-hidden', 'true');
    kapsayici.prepend(sekmeGosterge);
  }
  kok.classList.add('nova-sekme-hazir');
  oncekiSekme = aktifSekmeAdi();
  let sonGenislik = kapsayici.clientWidth;
  requestAnimationFrame(() => {
    sonGenislik = kapsayici.clientWidth;
    sekmeGostergeKonumla(false);
  });
  document.fonts?.ready?.then(() => {
    sonGenislik = kapsayici.clientWidth;
    sekmeGostergeKonumla(false);
  });
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => {
      const yeniGenislik = kapsayici.clientWidth;
      if (Math.abs(yeniGenislik - sonGenislik) <= 4) return;
      sonGenislik = yeniGenislik;
      sekmeGostergeKonumla(false);
    }).observe(kapsayici);
  }
}

function zilRozetiniIzle() {
  const rozet = document.getElementById('bekleyen-adet');
  if (!rozet || typeof MutationObserver !== 'function') return;
  let sonMetin = rozet.hidden ? '' : rozet.textContent;
  new MutationObserver(() => {
    const yeniMetin = rozet.hidden ? '' : rozet.textContent;
    if (yeniMetin && yeniMetin !== sonMetin && arayuzHareketEtkin() && rozet.animate) {
      rozet.animate(
        [
          { scale: 0.45, opacity: 0.3 },
          { scale: 1, opacity: 1 },
        ],
        { duration: 420, easing: yayEgrisi() },
      );
    }
    sonMetin = yeniMetin;
  }).observe(rozet, { attributes: true, attributeFilter: ['hidden'], childList: true, characterData: true, subtree: true });
}

function analizPanosunuIzle() {
  const analizPano = document.getElementById('orkestra-pano-analiz');
  if (!analizPano || typeof MutationObserver !== 'function') return;
  new MutationObserver(() => analizGrafigiHazirla(false)).observe(analizPano, { childList: true });
}

window.addEventListener('orkestra:render-once', renderOnce);
window.addEventListener('orkestra:render-sonra', renderSonra);
window.addEventListener('orkestra:sekme', () => {
  hatCizimIste();
  sekmeGecisiOynat();
});
window.addEventListener('resize', () => {
  hatCizimIste();
  sekmeGostergeKonumla(false);
}, { passive: true });
document.fonts?.ready?.then(hatCizimIste);
document.querySelector('.sol')?.addEventListener('scroll', hatCizimIste, { passive: true });
hareket.addEventListener('change', hareketiGuncelle);
document.addEventListener('visibilitychange', hareketiGuncelle);
document.addEventListener('animationend', ({ animationName, target }) => {
  if (animationName === 'canli-limit-nabzi' || animationName === 'canli-cevap-isigi') {
    vurguyuSil(target);
  }
  const satir = target.closest('.is[data-canli-durum]');
  if ((animationName === 'canli-durum-supur' && satir?.dataset.canliDurum === 'normal')
      || (animationName === 'canli-durum-halka' && satir?.dataset.canliDurum === 'sorun')) vurguyuSil(satir);
});
sekmeKapsuluKur();
zilRozetiniIzle();
analizPanosunuIzle();
odak = odakYoneticisi({ onDegisim: hareketiGuncelle });
hareketiGuncelle();
