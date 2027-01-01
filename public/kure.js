import { orbTarget } from './orb-state.js';
import { kapsulKur } from './kapsul.js';

const KURE_BOY = 84;
const HALE = 32;
const MERKEZ = HALE + KURE_BOY / 2; // 74
const KURE_YARICAP = KURE_BOY / 2;  // 42
// nova-v2.webp (1024x1024) içindeki boyalı küre çemberi (32..992, 960x960).
const KAYNAK_KENAR = 32;
const KAYNAK_BOY = 960;
const DUGME_MERKEZLER = [[38, 23], [110, 23]];
const DUGME_YARICAP = 22;

const top = document.querySelector('#kure');
const ses = document.querySelector('#ses');
const yuz = document.querySelector('#yuz');
const rozet = document.querySelector('#rozet');
const sozKutu = document.querySelector('#soz');
const sozKim = document.querySelector('#soz-kim');
const sozMetin = document.querySelector('#soz-metin');
const onayKutu = document.querySelector('#onay-karti');
const onayBaslik = document.querySelector('#onay-baslik');
const onayOzet = document.querySelector('#onay-ozet');
const onayEvet = document.querySelector('#onay-evet');
const onayHayir = document.querySelector('#onay-hayir');
const token = document.querySelector('meta[name="orkestra-token"]')?.content || '';
const gonder = window.kure.gonder;
const adlar = {
  kapali: 'Susturuldu', uyku: 'Boşta', dinliyor: 'Dinliyor', dusunuyor: 'Düşünüyor',
  konusuyor: 'Konuşuyor', baglaniyor: 'Bağlanıyor', calisiyor: 'Çalışıyor', onay: 'Onay bekliyor',
};
const BEKLEYEN_AD = {
  soru: 'Soru bekliyor',
  izin: 'İzin bekliyor',
  plan: 'Plan onayı bekliyor',
  harici: 'Oturumda bekliyor',
};
const ONAY_YOKLAMA_MS = 1200;

let durum, kartDurumu, kapat, tik, basma;
let solKonum = null;
let ustunde = false;
let kaynakGorsel;
let sonDpr = 0;
let aktifOzelKart = null;
let aktifSunucuOnay = null;
let aktifYazi = null;
let ekranKartiAcik = false;
let onayZamanlayici;
let onayIslemde = false;
let sunucuOnayBildirildi = false;
const reddedilenBekleyenler = new Set();

function ustundeYaz(acik) {
  if (ustunde === acik) return;
  ustunde = acik;
  top.toggleAttribute('data-ustunde', acik);
}

function dugmedeMi(x, y) {
  return DUGME_MERKEZLER.some(([bx, by]) => Math.hypot(x - bx, y - by) <= DUGME_YARICAP);
}

function noktayiDenetle(clientX, clientY) {
  if (basma) return false;
  let kurede = false;
  if (!top.hidden && solKonum !== null) {
    const lx = clientX - solKonum;
    const ly = clientY;
    const topta = Math.hypot(lx - MERKEZ, ly - MERKEZ) <= KURE_YARICAP;
    const dugmede = ustunde && dugmedeMi(lx, ly);
    kurede = topta || dugmede;
  }
  return kurede || !!document.elementFromPoint(clientX, clientY)?.closest('.ekran-karti:not([hidden])');
}

function klasorAdi(yol) {
  if (typeof yol !== 'string' || !yol) return '';
  return yol.replace(/[\\/]+$/u, '').split(/[\\/]/u).at(-1) || yol;
}

function yanYonuGuncelle() {
  const yanVar = ekranKartiAcik || Boolean(aktifOzelKart) || Boolean(aktifSunucuOnay) || Boolean(aktifYazi);
  if (yanVar && !top.hidden) document.body.dataset.yan = solKonum ? 'sol' : 'sag';
  else delete document.body.dataset.yan;
}

function sunucuOnayDurumuBildir(varMi) {
  if (sunucuOnayBildirildi === varMi) return;
  sunucuOnayBildirildi = varMi;
  gonder(varMi ? 'onay-var' : 'onay-yok');
}

function yanYuzeyCiz() {
  const onayGoster = !ekranKartiAcik && (aktifOzelKart || aktifSunucuOnay);
  if (onayGoster && onayKutu) {
    if (aktifOzelKart) {
      onayBaslik.textContent = aktifOzelKart.baslik;
      onayOzet.textContent = aktifOzelKart.ozet || '';
      onayEvet.textContent = aktifOzelKart.onayMetni || (aktifOzelKart.baglanti ? 'Aç' : 'Onayla');
      onayHayir.textContent = aktifOzelKart.redMetni || 'Vazgeç';
      onayEvet.disabled = false;
      onayHayir.disabled = false;
    } else if (aktifSunucuOnay.tip === 'alice') {
      const o = aktifSunucuOnay.veri;
      onayBaslik.textContent = o.ozet || 'Onay bekleniyor';
      onayOzet.textContent = o.elle ? 'Yalnızca inceleme'
        : o.hedef?.proje ? 'Proje: ' + klasorAdi(o.hedef.proje)
        : o.hedef?.isId ? 'İş: ' + o.hedef.isId
        : 'Nova onay istiyor';
      onayEvet.textContent = 'Onayla';
      onayHayir.textContent = 'Vazgeç';
      onayEvet.disabled = onayIslemde;
      onayHayir.disabled = onayIslemde;
    } else {
      const b = aktifSunucuOnay.veri;
      onayBaslik.textContent = b.baslik || 'Karar bekleniyor';
      onayOzet.textContent = (BEKLEYEN_AD[b.tur] || 'Karar bekleniyor') + (b.proje ? ' · ' + klasorAdi(b.proje) : '');
      onayEvet.textContent = 'Aç';
      onayHayir.textContent = 'Gizle';
      onayEvet.disabled = false;
      onayHayir.disabled = false;
    }
    onayKutu.hidden = false;
  } else if (onayKutu) {
    onayKutu.hidden = true;
  }

  if (!ekranKartiAcik && !onayGoster && aktifYazi && !top.hidden && sozKutu) {
    sozKim.textContent = aktifYazi.kim || '';
    sozKim.hidden = !aktifYazi.kim;
    sozMetin.textContent = aktifYazi.metin;
    sozKutu.hidden = false;
  } else if (sozKutu) {
    sozKutu.hidden = true;
  }
  yanYonuGuncelle();
}

function onayYoklamayiDurdur() {
  clearTimeout(onayZamanlayici);
  onayZamanlayici = undefined;
  if (aktifSunucuOnay) {
    aktifSunucuOnay = null;
    yanYuzeyCiz();
  }
  sunucuOnayDurumuBildir(false);
}

async function sunucuOnayYokla() {
  clearTimeout(onayZamanlayici);
  onayZamanlayici = undefined;
  if (durum !== 'onay' || ekranKartiAcik || aktifOzelKart) {
    onayYoklamayiDurdur();
    return;
  }
  try {
    const yanit = await fetch('/api/durum', {
      headers: token ? { 'x-orkestra-token': token } : {},
      cache: 'no-store',
    });
    if (durum !== 'onay' || ekranKartiAcik || aktifOzelKart) return;
    if (yanit.ok) {
      const veri = await yanit.json();
      const alice = (veri?.aliceOnaylari ?? []).find(o => o?.durum === 'bekliyor');
      const bekleyen = !alice
        ? (veri?.bekleyenler ?? []).find(b => b?.id && !reddedilenBekleyenler.has(b.id))
        : null;
      aktifSunucuOnay = alice ? { tip: 'alice', veri: alice }
        : bekleyen ? { tip: 'bekleyen', veri: bekleyen }
        : null;
      sunucuOnayDurumuBildir(Boolean(aktifSunucuOnay));
      yanYuzeyCiz();
    } else {
      aktifSunucuOnay = null;
      sunucuOnayDurumuBildir(false);
      yanYuzeyCiz();
    }
  } catch {
    // Bağlantı geçici olarak yoksa mevcut görünümü bozma.
  }
  if (durum === 'onay' && !ekranKartiAcik && !aktifOzelKart) {
    onayZamanlayici = setTimeout(() => void sunucuOnayYokla(), ONAY_YOKLAMA_MS);
  }
}

async function aliceOnayKarar(onayId, karar) {
  if (onayIslemde) return;
  onayIslemde = true;
  if (onayEvet) onayEvet.disabled = true;
  if (onayHayir) onayHayir.disabled = true;
  try {
    const yanit = await fetch('/api/alice/onay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { 'x-orkestra-token': token } : {}) },
      body: JSON.stringify({ onayId, karar, kaynak: 'kart' }),
    });
    if (yanit.ok || yanit.status === 409) {
      aktifSunucuOnay = null;
      sunucuOnayDurumuBildir(false);
      yanYuzeyCiz();
      void sunucuOnayYokla();
    } else {
      if (onayOzet) onayOzet.textContent = 'Karar gönderilemedi, tekrar dene.';
      if (onayEvet) onayEvet.disabled = false;
      if (onayHayir) onayHayir.disabled = false;
    }
  } catch {
    if (onayOzet) onayOzet.textContent = 'Bağlantı hatası, tekrar dene.';
    if (onayEvet) onayEvet.disabled = false;
    if (onayHayir) onayHayir.disabled = false;
  } finally {
    onayIslemde = false;
  }
}

function boya() {
  const kod = kartDurumu || (aktifOzelKart ? 'onay' : durum) || 'uyku';
  if (top.dataset.durum === kod) return;
  const hedef = orbTarget(kod === 'onay' ? 'baglaniyor' : kod);
  const etkin = !['uyku', 'kapali', 'onay'].includes(kod);
  top.dataset.durum = kod;
  top.toggleAttribute('data-etkin', etkin);
  rozet.hidden = kod !== 'onay';
  top.style.setProperty('--orb-rgb', hedef.color.map(c => Math.round(255 * c)).join(' '));
  top.style.setProperty('--orb-glow', String(hedef.glow));
  top.style.setProperty('--ritim', (2.2 / hedef.speed).toFixed(2) + 's');
  if (!['konusuyor', 'dinliyor'].includes(kod)) top.style.setProperty('--ses', '0');
  ses.title = 'Nova · ' + (adlar[kod] || adlar.uyku);
}

async function yuzuCiz() {
  if (!kaynakGorsel) return;
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  if (dpr === sonDpr) return;
  sonDpr = dpr;
  const boy = Math.round(KURE_BOY * dpr);
  yuz.width = boy;
  yuz.height = boy;
  const ctx = yuz.getContext('2d');
  ctx.clearRect(0, 0, boy, boy);
  ctx.save();
  ctx.beginPath();
  ctx.arc(boy / 2, boy / 2, boy / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  try {
    const bmp = await createImageBitmap(kaynakGorsel, KAYNAK_KENAR, KAYNAK_KENAR, KAYNAK_BOY, KAYNAK_BOY, {
      resizeWidth: boy,
      resizeHeight: boy,
      resizeQuality: 'high',
    });
    ctx.drawImage(bmp, 0, 0, boy, boy);
    bmp.close();
  } catch {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(kaynakGorsel, KAYNAK_KENAR, KAYNAK_KENAR, KAYNAK_BOY, KAYNAK_BOY, 0, 0, boy, boy);
  }
  ctx.restore();
}

function dprIzle() {
  const mq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
  mq.addEventListener('change', () => {
    void yuzuCiz();
    dprIzle();
  }, { once: true });
}

function gorseliYukle() {
  return new Promise(coz => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = async () => {
      kaynakGorsel = img;
      await yuzuCiz();
      dprIzle();
      coz();
    };
    img.onerror = () => coz();
    img.src = new URL('./kobalt/nova-v2.webp', import.meta.url).href;
  });
}

function kureyiBagla() {
  window.kure.imlec(noktayiDenetle, () => {
    if (basma && ses.hasPointerCapture(basma.id)) ses.releasePointerCapture(basma.id);
    basma = undefined;
  });
  window.kure.ustundeDinle?.(ustundeYaz);
  window.kure.dinle(({ sol, kart, durum: kod, ozelKart, yazi }) => {
    durum = kod;
    solKonum = sol;
    ekranKartiAcik = Boolean(kart);
    aktifOzelKart = ozelKart || null;
    aktifYazi = yazi || null;
    top.hidden = sol === null;
    if (top.hidden) {
      clearTimeout(tik);
      tik = basma = undefined;
      ustundeYaz(false);
    }
    top.style.left = (sol || 0) + 'px';
    if (kart && !kapat) {
      kartDurumu = 'calisiyor';
      kapat = kapsulKur(() => gonder('bitti'), d => {
        kartDurumu = d === 'onay_bekliyor' ? 'onay' : 'calisiyor';
        boya();
      });
    } else if (!kart && kapat) {
      kapat();
      kapat = kartDurumu = undefined;
    }
    if (kod === 'onay' && !ekranKartiAcik && !aktifOzelKart) {
      if (!onayZamanlayici && !aktifSunucuOnay) void sunucuOnayYokla();
    } else {
      onayYoklamayiDurdur();
    }
    yanYuzeyCiz();
    boya();
  });

  if (onayEvet) onayEvet.onclick = () => {
    if (aktifOzelKart) {
      onayEvet.disabled = true;
      onayHayir.disabled = true;
      gonder(aktifOzelKart.baglanti ? 'kart-baglanti' : 'kart-onay', aktifOzelKart.id);
      return;
    }
    if (aktifSunucuOnay?.tip === 'alice') {
      void aliceOnayKarar(aktifSunucuOnay.veri.onayId, 'evet');
      return;
    }
    if (aktifSunucuOnay?.tip === 'bekleyen') {
      gonder('ac');
    }
  };
  if (onayHayir) onayHayir.onclick = () => {
    if (aktifOzelKart) {
      onayEvet.disabled = true;
      onayHayir.disabled = true;
      gonder('kart-iptal', aktifOzelKart.id);
      return;
    }
    if (aktifSunucuOnay?.tip === 'alice') {
      void aliceOnayKarar(aktifSunucuOnay.veri.onayId, 'hayir');
      return;
    }
    if (aktifSunucuOnay?.tip === 'bekleyen') {
      reddedilenBekleyenler.add(aktifSunucuOnay.veri.id);
      aktifSunucuOnay = null;
      sunucuOnayDurumuBildir(false);
      yanYuzeyCiz();
    }
  };

  window.kure.sesDinle?.(seviye => {
    const n = Number.isFinite(seviye) ? Math.min(1, Math.max(0, seviye)) : 0;
    top.style.setProperty('--ses', String(n));
  });
}

top.oncontextmenu = e => {
  e.preventDefault();
  clearTimeout(tik);
  tik = undefined;
  gonder('menu');
};
for (const ad of ['ac', 'gizle']) document.getElementById(ad).onclick = () => {
  clearTimeout(tik);
  tik = undefined;
  ustundeYaz(false);
  gonder(ad);
};
ses.onpointerdown = e => {
  if (!e.isPrimary || e.button !== 0) return;
  try { ses.setPointerCapture(e.pointerId); } catch {}
  basma = { id: e.pointerId, x: e.screenX, y: e.screenY, cift: Boolean(tik) };
  clearTimeout(tik);
  tik = undefined;
  gonder('tut');
};
window.addEventListener('pointermove', e => {
  if (basma?.id !== e.pointerId) return;
  if (Math.hypot(e.screenX - basma.x, e.screenY - basma.y) >= 5) basma.tasindi = true;
  if (basma.tasindi) gonder('tasi');
});
window.addEventListener('pointerup', e => {
  if (basma?.id !== e.pointerId) return;
  const { tasindi, cift } = basma;
  basma = undefined;
  if (tasindi) {
    gonder('birak');
    return;
  }
  gonder('sal');
  if (cift) return gonder('ac');
  tik = setTimeout(() => { tik = undefined; gonder('konus'); }, 320);
});
ses.onpointercancel = () => {
  if (basma) {
    basma = undefined;
    gonder('vazgec');
  }
};

void gorseliYukle().then(kureyiBagla);
