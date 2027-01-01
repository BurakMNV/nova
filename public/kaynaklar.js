// Projeye bağlı Kaynaklar (asset kütüphanesi) ve mevcut Bağlam Paketleri yardımcı penceresi.
// Dosyalar kopyalanmaz, yolu tutulur; çıkarma diskteki dosyayı silmez.
// Kullanıcı metni yalnız textContent ile yazılır.

import { acilirMenuKur } from './acilir-menu.js';

const SUZGECLER = [
  ['tumu', 'Tümü'],
  ['gorseller', 'Görseller'],
  ['belgeler', 'Belgeler'],
  ['baglantilar', 'Bağlantılar'],
  ['paketler', 'Paketler'],
];

const TUR_ADLARI = {
  logo: 'Logo',
  gorsel: 'Görsel',
  belge: 'Belge',
  video: 'Video',
  baglanti: 'Bağlantı',
  klasor: 'Klasör',
};

const tarihBicimi = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });

function el(etiket, sinif, metin) {
  const d = document.createElement(etiket);
  if (sinif) d.className = sinif;
  if (metin !== undefined) d.textContent = metin;
  return d;
}

function boyutBicimle(bayt) {
  if (!Number.isFinite(bayt) || bayt < 0) return '';
  if (bayt < 1024) return `${bayt} B`;
  if (bayt < 1024 * 1024) return `${(bayt / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bayt / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

function zamanBicimle(ms) {
  if (!Number.isFinite(ms)) return '';
  try { return tarihBicimi.format(new Date(ms)); } catch { return ''; }
}

function ikonSvg(tur) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const ekle = (tag, attrs) => {
    const n = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    svg.append(n);
  };
  if (tur === 'baglanti') {
    ekle('path', { d: 'M10 13a5 5 0 0 0 7.1 0l2.8-2.8a5 5 0 0 0-7.1-7.1L11 4.9' });
    ekle('path', { d: 'M14 11a5 5 0 0 0-7.1 0L4.1 13.8a5 5 0 1 0 7.1 7.1L13 19.1' });
  } else if (tur === 'klasor') {
    ekle('path', { d: 'M3.5 6.5A2.5 2.5 0 0 1 6 4h3.6a2 2 0 0 1 1.5.7l1.2 1.3a2 2 0 0 0 1.5.7H18a2.5 2.5 0 0 1 2.5 2.5v8.3A2.5 2.5 0 0 1 18 20H6a2.5 2.5 0 0 1-2.5-2.5Z' });
  } else if (tur === 'video') {
    ekle('rect', { x: '3', y: '5', width: '15', height: '14', rx: '2.5' });
    ekle('path', { d: 'm18 10 4-2.5v9L18 14Z' });
  } else if (tur === 'paket') {
    ekle('path', { d: 'M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z' });
    ekle('path', { d: 'M12 12 4 7.5M12 12l8-4.5M12 12v9' });
  } else if (tur === 'logo' || tur === 'gorsel') {
    ekle('rect', { x: '3', y: '4', width: '18', height: '16', rx: '3' });
    ekle('circle', { cx: '9', cy: '9.5', r: '1.5' });
    ekle('path', { d: 'm21 16-5-5-6 6-2.5-2.5L3 19' });
  } else {
    ekle('path', { d: 'M6 3h8l5 5v13H6Z' });
    ekle('path', { d: 'M14 3v5h5' });
  }
  return svg;
}

function kapatSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', 'M4.5 4.5l7 7m0-7-7 7');
  svg.append(p);
  return svg;
}

export function kaynaklarKur({ istek, token, demo, projelerOku, seciliProjeOku, iseEkle, klasor }) {
  let dialog = document.getElementById('kaynaklar-pencere');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'kaynaklar-pencere';
    dialog.setAttribute('closedby', 'any');
    dialog.setAttribute('aria-labelledby', 'kaynaklar-baslik');
    document.body.append(dialog);
  }
  let sonTetik = null;

  let aktifSuzgec = 'tumu';
  let arama = '';
  let yalnizSeciliProje = false;
  let revizyon = 0;
  let kaynaklar = [];
  let paketler = {};
  let yukleniyor = false;
  let formAcik = null; // 'kaynak' | 'paket' | null
  let istekNo = 0;
  let aramaOnbellek = null;
  let aramaOnbellekZamani = 0;
  const onizlemeUrlleri = new Map();
  let durumZamanlayici;

  function aramaOnbelleginiTemizle() {
    aramaOnbellek = null;
    aramaOnbellekZamani = 0;
  }

  // İskelet DOM
  const ust = el('header', 'kp-ust');
  const baslikKutu = el('div', 'kp-baslik-kutu');
  const baslik = el('h2', '', 'Kaynaklar');
  baslik.id = 'kaynaklar-baslik';
  const altBaslik = el('p', 'kp-alt-baslik', 'Dosyalar kopyalanmaz, yolu tutulur · mevcut paketler birlikte görünür');
  baslikKutu.append(baslik, altBaslik);

  const ustEylem = el('div', 'kp-ust-eylem');
  const ekleAc = el('button', 'pano-dugme kurulum-birincil', '+ Ekle');
  ekleAc.type = 'button';
  ekleAc.id = 'kaynaklar-ekle-ac';
  const kapat = el('button', 'kurulum-kapat');
  kapat.type = 'button';
  kapat.id = 'kaynaklar-kapat';
  kapat.setAttribute('aria-label', 'Kaynaklar penceresini kapat');
  kapat.append(kapatSvg());
  ustEylem.append(ekleAc, kapat);
  ust.append(baslikKutu, ustEylem);

  const govde = el('div', 'kp-govde');
  const durumKutusu = el('div', 'kp-durum');
  durumKutusu.setAttribute('role', 'status');
  durumKutusu.setAttribute('aria-live', 'polite');
  durumKutusu.hidden = true;

  // Kaynak ekleme formu
  const kaynakForm = el('form', 'kp-form');
  kaynakForm.hidden = true;
  const kaynakFormBaslik = el('h3', 'kp-form-baslik', 'Yeni kaynak ekle');
  const kaynakIzgara = el('div', 'kp-form-izgara');

  const yolAlan = el('label', 'kp-alan kp-alan-tam', 'Dosya yolu, klasör veya bağlantı');
  const yolInput = el('input');
  yolInput.name = 'yol';
  yolInput.type = 'text';
  yolInput.required = true;
  yolInput.autocomplete = 'off';
  yolInput.placeholder = 'C:\\Projeler\\site\\logo.png veya https://…';
  yolAlan.append(yolInput);

  const adAlan = el('label', 'kp-alan', 'Görünen ad (isteğe bağlı)');
  const adInput = el('input');
  adInput.name = 'ad';
  adInput.type = 'text';
  adInput.maxLength = 120;
  adInput.placeholder = 'Boş bırakılırsa dosya adı alınır';
  adAlan.append(adInput);

  const turAlan = el('label', 'kp-alan', 'Tür');
  const turSelect = el('select');
  turSelect.name = 'tur';
  for (const [v, t] of [['', 'Otomatik algıla'], ['logo', 'Logo'], ['gorsel', 'Görsel'], ['belge', 'Belge'], ['video', 'Video'], ['klasor', 'Klasör'], ['baglanti', 'Bağlantı']]) {
    const o = el('option', '', t);
    o.value = v;
    turSelect.append(o);
  }
  turAlan.append(turSelect);

  const projeAlan = el('label', 'kp-alan', 'Proje');
  const projeSelect = el('select');
  projeSelect.name = 'proje';
  projeAlan.append(projeSelect);

  const notAlan = el('label', 'kp-alan', 'Kısa not (isteğe bağlı)');
  const notInput = el('input');
  notInput.name = 'not';
  notInput.type = 'text';
  notInput.maxLength = 240;
  notInput.placeholder = 'Ör. Onaylı baskı logosu';
  notAlan.append(notInput);

  kaynakIzgara.append(yolAlan, adAlan, turAlan, projeAlan, notAlan);
  const kaynakNot = el('p', 'kp-not', 'Dosya kopyalanmaz, yalnız yolu saklanır. Gizli dosyalar (.env, anahtar, credentials) reddedilir.');
  const kaynakFormAlt = el('div', 'kp-form-alt');
  const kaynakIptal = el('button', 'pano-dugme', 'Vazgeç');
  kaynakIptal.type = 'button';
  const kaynakKaydet = el('button', 'pano-dugme kurulum-birincil', 'Kaynağı kaydet');
  kaynakKaydet.type = 'submit';
  kaynakFormAlt.append(kaynakIptal, kaynakKaydet);
  kaynakForm.append(kaynakFormBaslik, kaynakIzgara, kaynakNot, kaynakFormAlt);

  // Bağlam paketi ekleme formu (mevcut /api/baglam-paketleri)
  const paketForm = el('form', 'kp-form');
  paketForm.hidden = true;
  const paketBaslik = el('h3', 'kp-form-baslik', 'Yeni bağlam paketi');
  const paketIzgara = el('div', 'kp-form-izgara');
  const paketAdAlan = el('label', 'kp-alan kp-alan-tam', 'Paket adı');
  const paketAdInput = el('input');
  paketAdInput.name = 'ad';
  paketAdInput.type = 'text';
  paketAdInput.maxLength = 40;
  paketAdInput.required = true;
  paketAdInput.placeholder = 'ör. marka-rehberi';
  paketAdAlan.append(paketAdInput);

  const paketGirdilerAlan = el('label', 'kp-alan kp-alan-tam', 'Yollar veya bağlantılar (her satıra bir öğe)');
  const paketGirdilerInput = el('textarea');
  paketGirdilerInput.name = 'girdiler';
  paketGirdilerInput.required = true;
  paketGirdilerInput.placeholder = 'C:\\Projeler\\site\\README.md\nhttps://example.com/guide';
  paketGirdilerAlan.append(paketGirdilerInput);
  paketIzgara.append(paketAdAlan, paketGirdilerAlan);

  const paketAlt = el('div', 'kp-form-alt');
  const paketIptal = el('button', 'pano-dugme', 'Vazgeç');
  paketIptal.type = 'button';
  const paketKaydet = el('button', 'pano-dugme kurulum-birincil', 'Paketi kaydet');
  paketKaydet.type = 'submit';
  paketAlt.append(paketIptal, paketKaydet);
  paketForm.append(paketBaslik, paketIzgara, paketAlt);

  // Arama + Süzgeçler
  const arac = el('div', 'kp-arac');
  const aracUst = el('div', 'kp-arac-ust');
  const araInput = el('input', 'kp-ara');
  araInput.type = 'search';
  araInput.placeholder = 'Kaynak veya paket ara…';
  araInput.setAttribute('aria-label', 'Kaynaklarda ara');
  araInput.autocomplete = 'off';

  const kapsamDugme = el('button', 'pano-filtre kp-kapsam', 'Tüm projeler');
  kapsamDugme.type = 'button';
  kapsamDugme.setAttribute('aria-pressed', 'false');

  const paketAc = el('button', 'pano-dugme', '+ Paket');
  paketAc.type = 'button';
  aracUst.append(araInput, paketAc);

  const suzgecKutu = el('div', 'kp-suzgec');
  suzgecKutu.setAttribute('role', 'group');
  suzgecKutu.setAttribute('aria-label', 'Kaynak türleri');
  const suzgecDugmeleri = SUZGECLER.map(([kod, ad]) => {
    const b = el('button', 'pano-filtre', ad);
    b.type = 'button';
    b.dataset.suzgec = kod;
    b.setAttribute('aria-pressed', String(kod === aktifSuzgec));
    b.addEventListener('click', () => {
      aktifSuzgec = kod;
      for (const x of suzgecDugmeleri) x.setAttribute('aria-pressed', String(x.dataset.suzgec === aktifSuzgec));
      ciz();
    });
    return b;
  });
  suzgecKutu.append(...suzgecDugmeleri, kapsamDugme);
  arac.append(aracUst, suzgecKutu);

  const listeKutu = el('ul', 'kp-liste');
  listeKutu.setAttribute('aria-label', 'Kaynaklar ve paketler');
  const bosKutu = el('p', 'kp-bos');
  bosKutu.hidden = true;

  govde.append(durumKutusu, kaynakForm, paketForm, arac, listeKutu, bosKutu);
  dialog.replaceChildren(ust, govde);
  const satirMenu = acilirMenuKur({ kapsayici: dialog, id: 'kaynaklar-satir-menu', etiket: 'Kaynak işlemleri' });

  function kisaYol(yol, proje) {
    const ham = String(yol || '').trim();
    if (!ham || /^https?:\/\//i.test(ham)) return ham;
    const norm = ham.replaceAll('\\', '/');
    const esle = (kok) => {
      const pNorm = String(kok || '').trim().replaceAll('\\', '/').replace(/\/+$/u, '');
      if (!pNorm) return null;
      const nK = norm.toLowerCase();
      const pK = pNorm.toLowerCase();
      if (nK === pK) return klasor(ham) || ham;
      if (nK.startsWith(pK + '/')) return norm.slice(pNorm.length + 1);
      return null;
    };
    const dogrudan = proje ? esle(proje) : null;
    if (dogrudan) return dogrudan;
    for (const p of projelerOku?.() || []) {
      const bulunan = esle(p?.yol);
      if (bulunan) return bulunan;
    }
    const parcalar = norm.split('/').filter(Boolean);
    return parcalar.length > 2 ? '…/' + parcalar.slice(-2).join('/') : norm;
  }

  function durumGoster(metin, tur = 'bilgi', ekDugme) {
    clearTimeout(durumZamanlayici);
    if (!metin) {
      durumKutusu.hidden = true;
      durumKutusu.replaceChildren();
      return;
    }
    durumKutusu.dataset.tur = tur;
    durumKutusu.setAttribute('role', tur === 'hata' ? 'alert' : 'status');
    const yazi = el('span', '', metin);
    durumKutusu.replaceChildren(yazi);
    if (ekDugme) durumKutusu.append(ekDugme);
    durumKutusu.hidden = false;
    if (tur === 'tamam' && !ekDugme) {
      durumZamanlayici = setTimeout(() => durumGoster(''), 4500);
    }
  }

  function yenileDugmesi() {
    const b = el('button', 'pano-dugme', 'Yenile');
    b.type = 'button';
    b.addEventListener('click', () => void yukle());
    return b;
  }

  function onizlemeleriTemizle() {
    for (const url of onizlemeUrlleri.values()) {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    }
    onizlemeUrlleri.clear();
  }

  async function onizlemeYukle(kaynak, kutu) {
    if (demo) {
      if (kaynak.demoOnizleme) {
        const img = document.createElement('img');
        img.src = kaynak.demoOnizleme;
        img.alt = kaynak.ad;
        kutu.replaceChildren(img);
      }
      return;
    }
    const mevcut = onizlemeUrlleri.get(kaynak.id);
    if (mevcut) {
      const img = document.createElement('img');
      img.src = mevcut;
      img.alt = kaynak.ad;
      kutu.replaceChildren(img);
      return;
    }
    try {
      const yanit = await fetch('/api/kaynaklar/' + encodeURIComponent(kaynak.id) + '/onizleme', {
        headers: token ? { 'x-orkestra-token': token } : {},
      });
      if (!yanit.ok) return;
      const blob = await yanit.blob();
      const url = URL.createObjectURL(blob);
      onizlemeUrlleri.set(kaynak.id, url);
      if (!kutu.isConnected) return;
      const img = document.createElement('img');
      img.src = url;
      img.alt = kaynak.ad;
      kutu.replaceChildren(img);
    } catch { /* Önizleme yüklenemezse tür ikonu kalır. */ }
  }

  function projeSecenekleriniYaz() {
    const secili = seciliProjeOku?.() || '';
    const mevcut = projeSelect.value;
    const list = projelerOku?.() || [];
    const secenekler = [el('option', '', 'Tüm projeler (genel)')];
    secenekler[0].value = '';
    for (const p of list) {
      const o = el('option', '', p.ad || klasor(p.yol));
      o.value = p.yol;
      secenekler.push(o);
    }
    projeSelect.replaceChildren(...secenekler);
    if (mevcut && list.some((p) => p.yol === mevcut)) projeSelect.value = mevcut;
    else if (secili && list.some((p) => p.yol === secili)) projeSelect.value = secili;
  }

  function formGoster(tur, odakDondur = false) {
    const onceki = formAcik;
    formAcik = formAcik === tur ? null : tur;
    kaynakForm.hidden = formAcik !== 'kaynak';
    paketForm.hidden = formAcik !== 'paket';
    ekleAc.hidden = formAcik !== null;
    ekleAc.setAttribute('aria-expanded', String(formAcik === 'kaynak'));
    paketAc.setAttribute('aria-expanded', String(formAcik === 'paket'));
    if (formAcik === 'kaynak') {
      projeSecenekleriniYaz();
      yolInput.focus();
    } else if (formAcik === 'paket') {
      paketAdInput.focus();
    } else if (odakDondur && onceki) {
      (onceki === 'paket' ? paketAc : ekleAc).focus({ preventScroll: true });
    }
  }

  function suzulenKaynaklar() {
    const secili = (seciliProjeOku?.() || '').toLowerCase();
    const q = arama.trim().toLocaleLowerCase('tr-TR');
    return kaynaklar.filter((k) => {
      if (yalnizSeciliProje && secili && k.proje && k.proje.toLowerCase() !== secili) return false;
      if (aktifSuzgec === 'paketler') return false;
      if (aktifSuzgec === 'gorseller' && !['logo', 'gorsel', 'video'].includes(k.tur)) return false;
      if (aktifSuzgec === 'belgeler' && !['belge', 'klasor'].includes(k.tur)) return false;
      if (aktifSuzgec === 'baglantilar' && k.tur !== 'baglanti') return false;
      if (q && ![k.ad, k.yol, k.not, k.proje].some((s) => String(s || '').toLocaleLowerCase('tr-TR').includes(q))) return false;
      return true;
    });
  }

  function suzulenPaketler() {
    if (!['tumu', 'paketler'].includes(aktifSuzgec)) return [];
    const q = arama.trim().toLocaleLowerCase('tr-TR');
    return Object.entries(paketler).filter(([ad, girdiler]) => {
      if (!q) return true;
      return ad.toLocaleLowerCase('tr-TR').includes(q)
        || (Array.isArray(girdiler) && girdiler.some((g) => String(g).toLocaleLowerCase('tr-TR').includes(q)));
    });
  }

  function kaynakSatiri(k) {
    const li = el('li', 'kp-satir');
    const onizleme = el('div', 'kp-onizleme');
    onizleme.append(ikonSvg(k.tur));
    if (k.onizlemeVar) void onizlemeYukle(k, onizleme);

    const bilgi = el('div', 'kp-bilgi');
    const adSatir = el('div', 'kp-ad-satir');
    const ad = el('span', 'kp-ad', k.ad);
    ad.title = k.ad;
    const rozet = el('span', 'kp-rozet', k.durumMetni || 'Güncel');
    rozet.dataset.durum = k.durum || 'guncel';
    adSatir.append(ad, rozet);

    const metaParca = [TUR_ADLARI[k.tur] || k.tur];
    if (k.proje) metaParca.push(klasor(k.proje));
    else metaParca.push('Genel');
    if (k.durum === 'degisti') {
      const detay = [boyutBicimle(k.mevcutBoyut), zamanBicimle(k.mevcutMtimeMs)].filter(Boolean).join(' · ');
      if (detay) metaParca.push('Yeni: ' + detay);
    } else if (k.kayitBoyut !== undefined) {
      metaParca.push(boyutBicimle(k.kayitBoyut));
    }
    if (k.kullanimSayisi > 0) metaParca.push(`${k.kullanimSayisi} kullanım`);
    if (k.not) metaParca.push(k.not);
    const meta = el('span', 'kp-meta', metaParca.join(' · '));
    meta.title = meta.textContent;

    const yol = el('span', 'kp-yol', kisaYol(k.yol, k.proje));
    yol.title = k.yol;
    bilgi.append(adSatir, meta, yol);

    const eylemler = el('div', 'kp-eylemler');
    const ekleBtn = el('button', 'pano-dugme', 'Bu işe ekle');
    ekleBtn.type = 'button';
    ekleBtn.disabled = k.durum === 'yok';
    ekleBtn.title = k.durum === 'yok' ? 'Dosya diskte bulunamadığı için eklenemiyor' : 'Komut kutusuna bağlam olarak ekle';
    ekleBtn.addEventListener('click', async () => {
      if (ekleBtn.disabled) return;
      ekleBtn.disabled = true;
      iseEkle?.({ tur: 'kaynak', id: k.id, ad: k.ad, yol: k.yol });
      try {
        const y = await istek('/api/kaynaklar/' + encodeURIComponent(k.id), { kullanimArtir: true }, { method: 'PUT' });
        if (typeof y?.revizyon === 'number') revizyon = y.revizyon;
        if (y?.kaynak) {
          k.kullanimSayisi = y.kaynak.kullanimSayisi;
          k.sonKullanim = y.kaynak.sonKullanim;
          ciz();
        }
      } catch { /* Kullanım sayacı güncellenemese de ekleme gerçekleşti. */ }
      finally {
        ekleBtn.disabled = k.durum === 'yok';
      }
      durumGoster(`“${k.ad}” komut kutusuna eklendi.`, 'tamam');
    });
    eylemler.append(ekleBtn);

    if (k.durum === 'degisti') {
      const onaylaBtn = el('button', 'pano-dugme', 'Güncel say');
      onaylaBtn.type = 'button';
      onaylaBtn.addEventListener('click', async () => {
        onaylaBtn.disabled = true;
        try {
          const y = await istek('/api/kaynaklar/' + encodeURIComponent(k.id), { surumuGuncelle: true, beklenenRevizyon: revizyon }, { method: 'PUT' });
          revizyon = y.revizyon;
          await yukle(false);
          durumGoster(`“${k.ad}” yeni sürüm olarak onaylandı.`, 'tamam');
        } catch (err) {
          durumGoster(err.message || 'Güncellenemedi.', 'hata', err.status === 409 ? yenileDugmesi() : undefined);
        } finally {
          onaylaBtn.disabled = false;
        }
      });
      eylemler.append(onaylaBtn);
    }

    const menuBtn = el('button', 'pano-dugme kp-menu-tetik', '⋯');
    menuBtn.type = 'button';
    menuBtn.setAttribute('aria-label', `${k.ad} için diğer işlemler`);
    menuBtn.title = 'Diğer işlemler';
    let onayZaman;
    satirMenu.bagla(menuBtn, () => [
      {
        ad: 'Çıkar',
        ipucu: 'Kütüphaneden çıkar (diskteki dosya silinmez)',
        tehlike: true,
        tikla: (ogeBtn) => {
          if (ogeBtn.dataset.onay !== 'true') {
            ogeBtn.dataset.onay = 'true';
            ogeBtn.textContent = 'Çıkar (dosya silinmez)';
            clearTimeout(onayZaman);
            onayZaman = setTimeout(() => {
              delete ogeBtn.dataset.onay;
              ogeBtn.textContent = 'Çıkar';
            }, 4000);
            return 'acik-kal';
          }
          clearTimeout(onayZaman);
          ogeBtn.disabled = true;
          menuBtn.disabled = true;
          void (async () => {
            try {
              const y = await istek('/api/kaynaklar/' + encodeURIComponent(k.id) + '?revizyon=' + revizyon, undefined, { method: 'DELETE' });
              revizyon = y.revizyon;
              await yukle(false);
              const geri = el('button', 'pano-dugme', 'Geri al');
              geri.type = 'button';
              geri.addEventListener('click', async () => {
                geri.disabled = true;
                try {
                  const sonuc = await istek('/api/kaynaklar/geri-al', { geriAlId: y.geriAlId });
                  revizyon = sonuc.revizyon;
                  await yukle(false);
                  durumGoster(`“${sonuc.kaynak.ad}” geri alındı.`, 'tamam');
                } catch (err) {
                  geri.disabled = false;
                  durumGoster(err.message || 'Kaynak geri alınamadı.', 'hata', err.status === 404 ? undefined : geri);
                }
              });
              durumGoster(y.not || 'Kütüphaneden çıkarıldı. Diskteki dosya silinmedi.', 'tamam', y.geriAlId ? geri : undefined);
            } catch (err) {
              menuBtn.disabled = false;
              durumGoster(err.message || 'Çıkarılamadı.', 'hata', err.status === 409 ? yenileDugmesi() : undefined);
            }
          })();
        },
      },
    ]);
    eylemler.append(menuBtn);

    li.append(onizleme, bilgi, eylemler);
    return li;
  }

  function paketSatiri(ad, girdiler) {
    const li = el('li', 'kp-satir');
    const onizleme = el('div', 'kp-onizleme');
    onizleme.append(ikonSvg('paket'));

    const bilgi = el('div', 'kp-bilgi');
    const adSatir = el('div', 'kp-ad-satir');
    const bas = el('span', 'kp-ad', ad);
    bas.title = ad;
    const rozet = el('span', 'kp-rozet', 'Paket');
    adSatir.append(bas, rozet);
    const liste = Array.isArray(girdiler) ? girdiler : [];
    const meta = el('span', 'kp-meta', `${liste.length} öğe · Bağlam paketi`);
    const yol = el('span', 'kp-yol', liste.slice(0, 3).map((g) => kisaYol(g)).join(' · ') || 'Öğe yok');
    yol.title = liste.join('\n');
    bilgi.append(adSatir, meta, yol);

    const eylemler = el('div', 'kp-eylemler');
    const ekleBtn = el('button', 'pano-dugme', 'Bu işe ekle');
    ekleBtn.type = 'button';
    ekleBtn.addEventListener('click', () => {
      iseEkle?.({ tur: 'paket', ad, girdiler: liste });
      durumGoster(`“${ad}” paketi komut kutusuna eklendi.`, 'tamam');
    });

    const menuBtn = el('button', 'pano-dugme kp-menu-tetik', '⋯');
    menuBtn.type = 'button';
    menuBtn.setAttribute('aria-label', `${ad} paketi için diğer işlemler`);
    menuBtn.title = 'Diğer işlemler';
    let onayZaman;
    satirMenu.bagla(menuBtn, () => [
      {
        ad: 'Çıkar',
        ipucu: 'Paketi listeden kaldır (dosyalar silinmez)',
        tehlike: true,
        tikla: (ogeBtn) => {
          if (ogeBtn.dataset.onay !== 'true') {
            ogeBtn.dataset.onay = 'true';
            ogeBtn.textContent = 'Paketi çıkar';
            clearTimeout(onayZaman);
            onayZaman = setTimeout(() => {
              delete ogeBtn.dataset.onay;
              ogeBtn.textContent = 'Çıkar';
            }, 4000);
            return 'acik-kal';
          }
          clearTimeout(onayZaman);
          ogeBtn.disabled = true;
          void (async () => {
            try {
              await istek('/api/baglam-paketleri/' + encodeURIComponent(ad), undefined, { method: 'DELETE' });
              await yukle(false);
              durumGoster(`“${ad}” paketi çıkarıldı. Dosyalar silinmedi.`, 'tamam');
            } catch (err) {
              durumGoster(err.message || 'Paket çıkarılamadı.', 'hata');
            }
          })();
        },
      },
    ]);
    eylemler.append(ekleBtn, menuBtn);
    li.append(onizleme, bilgi, eylemler);
    return li;
  }

  function ciz() {
    const secili = seciliProjeOku?.() || '';
    kapsamDugme.textContent = yalnizSeciliProje && secili ? 'Proje: ' + klasor(secili) : 'Tüm projeler';
    kapsamDugme.setAttribute('aria-pressed', String(yalnizSeciliProje && Boolean(secili)));
    kapsamDugme.disabled = !secili;

    const kListe = suzulenKaynaklar();
    const pListe = suzulenPaketler();
    const toplamKaynak = kaynaklar.length;
    const toplamPaket = Object.keys(paketler).length;
    altBaslik.textContent = `${toplamKaynak} kaynak · ${toplamPaket} paket · Dosyalar kopyalanmaz, yolu tutulur`;

    if (yukleniyor && !toplamKaynak && !toplamPaket) {
      listeKutu.hidden = true;
      bosKutu.hidden = false;
      bosKutu.textContent = 'Kaynaklar yükleniyor…';
      return;
    }

    const satirlar = [
      ...kListe.map(kaynakSatiri),
      ...pListe.map(([ad, girdiler]) => paketSatiri(ad, girdiler)),
    ];
    listeKutu.replaceChildren(...satirlar);
    listeKutu.hidden = satirlar.length === 0;
    bosKutu.hidden = satirlar.length > 0;
    if (!satirlar.length) {
      bosKutu.textContent = arama.trim()
        ? 'Aramaya uyan kaynak veya paket bulunamadı.'
        : aktifSuzgec === 'paketler'
          ? 'Henüz bağlam paketi yok. "+ Paket" ile sık kullandığın dosya gruplarını kaydet.'
          : yalnizSeciliProje && secili && kaynaklar.length > 0
            ? 'Bu projede henüz kaynak yok. Üstteki proje düğmesiyle tüm projeleri görebilir veya "+ Ekle" ile ekleyebilirsin.'
            : 'Henüz kayıtlı kaynak yok. "+ Ekle" ile logo, belge, video, klasör veya bağlantı ekleyebilirsin.';
    }
  }

  async function yukle(bilgiTemizle = true) {
    const no = ++istekNo;
    yukleniyor = true;
    if (bilgiTemizle) durumGoster('');
    ciz();
    try {
      const [kYanit, pYanit] = await Promise.all([
        istek('/api/kaynaklar'),
        istek('/api/baglam-paketleri').catch(() => ({ paketler: {} })),
      ]);
      if (no !== istekNo) return;
      revizyon = typeof kYanit?.revizyon === 'number' ? kYanit.revizyon : 0;
      kaynaklar = Array.isArray(kYanit?.kaynaklar) ? kYanit.kaynaklar : [];
      paketler = pYanit?.paketler && typeof pYanit.paketler === 'object' ? pYanit.paketler : {};
      aramaOnbellek = { kaynaklar, paketler };
      aramaOnbellekZamani = Date.now();
      if (kYanit?.kurtarildi) {
        durumGoster('Bozuk kaynak dosyası yedeğe alındı ve temiz kütüphane açıldı.', 'uyari');
      }
    } catch (err) {
      if (no !== istekNo) return;
      durumGoster(err.message || 'Kaynaklar okunamadı.', 'hata', yenileDugmesi());
    } finally {
      if (no === istekNo) {
        yukleniyor = false;
        ciz();
      }
    }
  }

  ekleAc.addEventListener('click', () => formGoster('kaynak'));
  paketAc.addEventListener('click', () => formGoster('paket'));
  kaynakIptal.addEventListener('click', () => formGoster(null, true));
  paketIptal.addEventListener('click', () => formGoster(null, true));
  kapat.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (olay) => { if (olay.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    formGoster(null);
    onizlemeleriTemizle();
    if (sonTetik?.isConnected) sonTetik.focus({ preventScroll: true });
    sonTetik = null;
  });

  araInput.addEventListener('input', () => {
    arama = araInput.value;
    ciz();
  });
  kapsamDugme.addEventListener('click', () => {
    yalnizSeciliProje = !yalnizSeciliProje;
    ciz();
  });

  kaynakForm.addEventListener('submit', async (olay) => {
    olay.preventDefault();
    if (kaynakKaydet.disabled) return;
    const yol = yolInput.value.trim();
    if (!yol) { yolInput.focus(); return; }
    kaynakKaydet.disabled = true;
    kaynakKaydet.textContent = 'Kaydediliyor…';
    try {
      const govde = {
        yol,
        ...(adInput.value.trim() ? { ad: adInput.value.trim() } : {}),
        ...(turSelect.value ? { tur: turSelect.value } : {}),
        ...(projeSelect.value ? { proje: projeSelect.value } : {}),
        ...(notInput.value.trim() ? { not: notInput.value.trim() } : {}),
        beklenenRevizyon: revizyon,
      };
      const y = await istek('/api/kaynaklar', govde);
      revizyon = y.revizyon;
      aramaOnbelleginiTemizle();
      kaynakForm.reset();
      formGoster(null);
      await yukle(false);
      durumGoster(`“${y.kaynak.ad}” kütüphaneye eklendi.`, 'tamam');
    } catch (err) {
      durumGoster(err.message || 'Kaynak eklenemedi.', 'hata', err.status === 409 ? yenileDugmesi() : undefined);
    } finally {
      kaynakKaydet.disabled = false;
      kaynakKaydet.textContent = 'Kaynağı kaydet';
    }
  });

  paketForm.addEventListener('submit', async (olay) => {
    olay.preventDefault();
    if (paketKaydet.disabled) return;
    const ad = paketAdInput.value.trim();
    const girdiler = paketGirdilerInput.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (!ad || !girdiler.length) { paketAdInput.focus(); return; }
    paketKaydet.disabled = true;
    paketKaydet.textContent = 'Kaydediliyor…';
    try {
      await istek('/api/baglam-paketleri', { ad, girdiler });
      aramaOnbelleginiTemizle();
      paketForm.reset();
      formGoster(null);
      aktifSuzgec = 'paketler';
      for (const x of suzgecDugmeleri) x.setAttribute('aria-pressed', String(x.dataset.suzgec === aktifSuzgec));
      await yukle(false);
      durumGoster(`“${ad}” paketi kaydedildi.`, 'tamam');
    } catch (err) {
      durumGoster(err.message || 'Paket kaydedilemedi.', 'hata');
    } finally {
      paketKaydet.disabled = false;
      paketKaydet.textContent = 'Paketi kaydet';
    }
  });

  return {
    ac(tetik, { projeFiltre = false, suzgec, arama: ilkArama } = {}) {
      sonTetik = tetik || document.activeElement;
      yalnizSeciliProje = Boolean(projeFiltre && seciliProjeOku?.());
      if (suzgec && SUZGECLER.some(([kod]) => kod === suzgec)) {
        aktifSuzgec = suzgec;
        for (const x of suzgecDugmeleri) x.setAttribute('aria-pressed', String(x.dataset.suzgec === aktifSuzgec));
      }
      if (ilkArama !== undefined) {
        arama = String(ilkArama);
        araInput.value = arama;
      }
      projeSecenekleriniYaz();
      if (!dialog.open) {
        dialog.showModal();
        globalThis.__novaAcilis?.origin?.(dialog, tetik);
      }
      void yukle(true);
      kapat.focus({ preventScroll: true });
    },
    kapat() {
      if (dialog.open) dialog.close();
    },
    aramaVerisiOku: async () => {
      if (aramaOnbellek && Date.now() - aramaOnbellekZamani < 10_000) return aramaOnbellek;
      const [k, p] = await Promise.all([
        istek('/api/kaynaklar').catch(() => ({ kaynaklar: [] })),
        istek('/api/baglam-paketleri').catch(() => ({ paketler: {} })),
      ]);
      aramaOnbellek = {
        kaynaklar: Array.isArray(k?.kaynaklar) ? k.kaynaklar : [],
        paketler: p?.paketler && typeof p.paketler === 'object' ? p.paketler : {},
      };
      aramaOnbellekZamani = Date.now();
      return aramaOnbellek;
    },
    verileriOku: async () => {
      const [k, p] = await Promise.all([
        istek('/api/kaynaklar').catch(() => ({ kaynaklar: [] })),
        istek('/api/baglam-paketleri').catch(() => ({ paketler: {} })),
      ]);
      return {
        kaynaklar: Array.isArray(k?.kaynaklar) ? k.kaynaklar : [],
        paketler: p?.paketler && typeof p.paketler === 'object' ? p.paketler : {},
      };
    },
  };
}
