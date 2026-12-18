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

function etkin() {
  return !hareket.matches && !document.hidden;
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

const AJAN_RENKLERI = { claude: '#e0895f', gpt: '#46c99c', gemini: '#8f9dff' };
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
  kok.toggleAttribute('data-canli-gizli', document.hidden);
  hatCizimIste();
  if (etkin()) return;
  for (const [anahtar, gecis] of sayiGecisleri) sayiyiBitir(anahtar, gecis);
  for (const [animasyon, bitir] of animasyonlar) {
    animasyon.cancel();
    bitir();
  }
  for (const el of document.querySelectorAll(vurgular)) vurguyuSil(el);
}

window.addEventListener('orkestra:render-once', renderOnce);
window.addEventListener('orkestra:render-sonra', renderSonra);
window.addEventListener('orkestra:sekme', hatCizimIste);
window.addEventListener('resize', hatCizimIste, { passive: true });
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
hareketiGuncelle();
