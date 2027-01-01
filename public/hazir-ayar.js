// Hazır ayarlar (preset) yardımcı penceresi.
// Ad, başkan model + efor, çalışma modu, yönerge, kaynak/paket listesi, proje (sabit / her seferinde sor).
// Kullanma öncesi canlı önizleme (model yok / limit dolu + yenilenme saati / kayıp kaynak) gösterir;
// "Kutuya koy" komut kutusunu doldurur, işi KENDİ BAŞLATMAZ.
// Kullanıcı metni yalnız textContent ile yazılır.

import { acilirMenuKur } from './acilir-menu.js';

const CALISMA_MODU_AD = {
  otomatik: 'Otomatik',
  ekonomik: 'Ekonomik',
  kalite: 'Maksimum kalite',
  manuel: 'Manuel',
};

const EFOR_AD = {
  '': 'Varsayılan',
  low: 'Düşük',
  medium: 'Orta',
  high: 'Yüksek',
  xhigh: 'Çok yüksek',
  max: 'En yüksek',
};

const IZIN_MODU_AD = {
  plan: 'Plan (önce onay)',
  acceptEdits: 'Düzenlemeleri onayla',
};

function el(etiket, sinif, metin) {
  const d = document.createElement(etiket);
  if (sinif) d.className = sinif;
  if (metin !== undefined) d.textContent = metin;
  return d;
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

export function hazirAyarKur({ istek, modellerOku, projelerOku, calismaModuOku, kaynakVerileriOku, kutuyaKoy, klasor }) {
  let dialog = document.getElementById('hazir-ayar-pencere');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'hazir-ayar-pencere';
    dialog.setAttribute('closedby', 'any');
    dialog.setAttribute('aria-labelledby', 'hazir-ayar-baslik');
    document.body.append(dialog);
  }
  let sonTetik = null;

  let revizyon = 0;
  let ayarlar = [];
  let arama = '';
  let yukleniyor = false;
  let duzenlenenId = null;
  let istekNo = 0;
  let mevcutKaynaklar = [];
  let mevcutPaketler = {};
  let aktifOnizleme = null;
  let aramaOnbellek = null;
  let aramaOnbellekZamani = 0;
  let durumZamanlayici;

  function aramaOnbelleginiTemizle() {
    aramaOnbellek = null;
    aramaOnbellekZamani = 0;
  }

  // Başlık
  const ust = el('header', 'kp-ust');
  const baslikKutu = el('div', 'kp-baslik-kutu');
  const baslik = el('h2', '', 'Hazır ayarlar');
  baslik.id = 'hazir-ayar-baslik';
  const altBaslik = el('p', 'kp-alt-baslik', 'Tekrar kullandığın düzenler · Kutuya koyar, işi kendi başlatmaz');
  baslikKutu.append(baslik, altBaslik);

  const ustEylem = el('div', 'kp-ust-eylem');
  const yeniAc = el('button', 'pano-dugme kurulum-birincil', '+ Yeni ayar');
  yeniAc.type = 'button';
  yeniAc.id = 'hazir-ayar-yeni-ac';
  const kapat = el('button', 'kurulum-kapat');
  kapat.type = 'button';
  kapat.id = 'hazir-ayar-kapat';
  kapat.setAttribute('aria-label', 'Hazır ayarlar penceresini kapat');
  kapat.append(kapatSvg());
  ustEylem.append(yeniAc, kapat);
  ust.append(baslikKutu, ustEylem);

  const govde = el('div', 'kp-govde');
  const durumKutusu = el('div', 'kp-durum');
  durumKutusu.setAttribute('role', 'status');
  durumKutusu.setAttribute('aria-live', 'polite');
  durumKutusu.hidden = true;

  // Oluşturma / Düzenleme formu
  const form = el('form', 'kp-form');
  form.hidden = true;
  const formBaslik = el('h3', 'kp-form-baslik', 'Yeni hazır ayar');
  const formNot = el('p', 'kp-not', 'Yalnız tekrar kullanılabilir ayarlar saklanır; konuşma geçmişi, izinler ve onaylar taşınmaz.');
  const izgara = el('div', 'kp-form-izgara');

  const adAlan = el('label', 'kp-alan kp-alan-tam', 'Ad');
  const adInput = el('input');
  adInput.name = 'ad';
  adInput.type = 'text';
  adInput.maxLength = 80;
  adInput.required = true;
  adInput.placeholder = 'Ör. Web sitesi incelemesi';
  adAlan.append(adInput);

  const modelAlan = el('label', 'kp-alan', 'Başkan model');
  const modelSelect = el('select');
  modelSelect.name = 'model';
  modelAlan.append(modelSelect);

  const eforAlan = el('label', 'kp-alan', 'Efor');
  const eforSelect = el('select');
  eforSelect.name = 'efor';
  for (const [k, v] of Object.entries(EFOR_AD)) {
    const o = el('option', '', v);
    o.value = k;
    eforSelect.append(o);
  }
  eforAlan.append(eforSelect);

  const calismaAlan = el('label', 'kp-alan', 'Çalışma modu');
  const calismaSelect = el('select');
  calismaSelect.name = 'calismaModu';
  for (const [k, v] of Object.entries(CALISMA_MODU_AD)) {
    const o = el('option', '', v);
    o.value = k;
    calismaSelect.append(o);
  }
  calismaAlan.append(calismaSelect);

  const izinAlan = el('label', 'kp-alan', 'İzin biçimi');
  const izinSelect = el('select');
  izinSelect.name = 'izinModu';
  for (const [k, v] of Object.entries(IZIN_MODU_AD)) {
    const o = el('option', '', v);
    o.value = k;
    izinSelect.append(o);
  }
  izinAlan.append(izinSelect);

  const projeSecimAlan = el('label', 'kp-alan', 'Proje seçimi');
  const projeSecimSelect = el('select');
  projeSecimSelect.name = 'projeSecimi';
  for (const [k, v] of [['sor', 'Her seferinde sor'], ['sabit', 'Sabit proje']]) {
    const o = el('option', '', v);
    o.value = k;
    projeSecimSelect.append(o);
  }
  projeSecimAlan.append(projeSecimSelect);

  const sabitProjeAlan = el('label', 'kp-alan', 'Sabit proje');
  const sabitProjeSelect = el('select');
  sabitProjeSelect.name = 'proje';
  sabitProjeAlan.append(sabitProjeSelect);
  sabitProjeAlan.hidden = true;

  const yonergeAlan = el('label', 'kp-alan kp-alan-tam', 'Yönerge metni (isteğe bağlı)');
  const yonergeInput = el('textarea');
  yonergeInput.name = 'yonerge';
  yonergeInput.maxLength = 4000;
  yonergeInput.placeholder = 'Komut kutusuna hazır gelsin istediğin talimat…';
  yonergeAlan.append(yonergeInput);

  const kaynakSecAlan = el('div', 'kp-alan kp-alan-tam');
  kaynakSecAlan.append(el('span', '', 'Kaynaklar ve paketler (isteğe bağlı)'));
  const kaynakSecListe = el('div', 'kp-secim-listesi');
  kaynakSecAlan.append(kaynakSecListe);

  izgara.append(adAlan, modelAlan, eforAlan, calismaAlan, izinAlan, projeSecimAlan, sabitProjeAlan, yonergeAlan, kaynakSecAlan);
  const formAlt = el('div', 'kp-form-alt');
  const formIptal = el('button', 'pano-dugme', 'Vazgeç');
  formIptal.type = 'button';
  const formKaydet = el('button', 'pano-dugme kurulum-birincil', 'Kaydet');
  formKaydet.type = 'submit';
  formAlt.append(formIptal, formKaydet);
  form.append(formBaslik, formNot, izgara, formAlt);

  // Önizleme paneli
  const onizlemePanel = el('section', 'kp-onizleme-panel');
  onizlemePanel.hidden = true;
  onizlemePanel.setAttribute('aria-label', 'Hazır ayar önizlemesi');

  // Liste & arama alanı
  const listeAlan = el('div', 'kp-arac');
  const araInput = el('input', 'kp-ara');
  araInput.type = 'search';
  araInput.placeholder = 'Hazır ayarlarda ara…';
  araInput.setAttribute('aria-label', 'Hazır ayarlarda ara');
  araInput.autocomplete = 'off';
  listeAlan.append(araInput);

  const listeKutu = el('ul', 'kp-liste');
  listeKutu.setAttribute('aria-label', 'Hazır ayarlar listesi');
  const bosKutu = el('p', 'kp-bos');
  bosKutu.hidden = true;

  govde.append(durumKutusu, form, onizlemePanel, listeAlan, listeKutu, bosKutu);
  dialog.replaceChildren(ust, govde);
  const satirMenu = acilirMenuKur({ kapsayici: dialog, id: 'hazir-ayar-satir-menu', etiket: 'Hazır ayar işlemleri' });

  function durumGoster(metin, tur = 'bilgi', ekDugme) {
    clearTimeout(durumZamanlayici);
    if (!metin) {
      durumKutusu.hidden = true;
      durumKutusu.replaceChildren();
      return;
    }
    durumKutusu.dataset.tur = tur;
    durumKutusu.setAttribute('role', tur === 'hata' ? 'alert' : 'status');
    durumKutusu.replaceChildren(el('span', '', metin));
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

  function gorunumuGuncelle(mod) {
    // mod: 'liste' | 'form' | 'onizleme'
    form.hidden = mod !== 'form';
    onizlemePanel.hidden = mod !== 'onizleme';
    listeAlan.hidden = mod !== 'liste';
    listeKutu.hidden = mod !== 'liste' || listeKutu.children.length === 0;
    bosKutu.hidden = mod !== 'liste' || listeKutu.children.length > 0;
    yeniAc.hidden = mod !== 'liste';
  }

  function secenekleriDoldur(seciliModel = 'en-uygun', seciliProje = '', seciliKaynakIds = [], seciliPaketAdlari = []) {
    const modeller = modellerOku?.() || [];
    const modelSecenekleri = [el('option', '', 'En uygun (otomatik)')];
    modelSecenekleri[0].value = 'en-uygun';
    const gorulen = new Set(['en-uygun']);
    for (const m of modeller) {
      if (!m?.id || gorulen.has(m.id)) continue;
      gorulen.add(m.id);
      const etiket = m.ajan && m.ajan !== 'claude'
        ? `${{ gpt: 'GPT', gemini: 'Gemini' }[m.ajan] || m.ajan} · ${m.ad}`
        : m.ad;
      const o = el('option', '', etiket);
      o.value = m.id;
      modelSecenekleri.push(o);
    }
    if (seciliModel && !gorulen.has(seciliModel)) {
      const o = el('option', '', `${seciliModel} (katalogda yok)`);
      o.value = seciliModel;
      modelSecenekleri.push(o);
    }
    modelSelect.replaceChildren(...modelSecenekleri);
    modelSelect.value = seciliModel || 'en-uygun';

    const projeler = projelerOku?.() || [];
    const projeSecenekleri = [el('option', '', 'Proje seç…')];
    projeSecenekleri[0].value = '';
    for (const p of projeler) {
      const o = el('option', '', p.ad || klasor(p.yol));
      o.value = p.yol;
      projeSecenekleri.push(o);
    }
    if (seciliProje && !projeler.some((p) => p.yol === seciliProje)) {
      const o = el('option', '', klasor(seciliProje));
      o.value = seciliProje;
      projeSecenekleri.push(o);
    }
    sabitProjeSelect.replaceChildren(...projeSecenekleri);
    sabitProjeSelect.value = seciliProje || '';

    const kSet = new Set(seciliKaynakIds);
    const pSet = new Set(seciliPaketAdlari);
    const satirlar = [];
    for (const k of mevcutKaynaklar) {
      const lbl = el('label', 'kp-secim-satir');
      const cb = el('input');
      cb.type = 'checkbox';
      cb.name = 'kaynakId';
      cb.value = k.id;
      cb.checked = kSet.has(k.id);
      const yazi = el('span', '', `${k.ad}${k.proje ? ' · ' + klasor(k.proje) : ''}`);
      lbl.append(cb, yazi);
      satirlar.push(lbl);
    }
    for (const [ad, girdiler] of Object.entries(mevcutPaketler)) {
      const lbl = el('label', 'kp-secim-satir');
      const cb = el('input');
      cb.type = 'checkbox';
      cb.name = 'paketAd';
      cb.value = ad;
      cb.checked = pSet.has(ad);
      const yazi = el('span', '', `Paket: ${ad} (${Array.isArray(girdiler) ? girdiler.length : 0} öğe)`);
      lbl.append(cb, yazi);
      satirlar.push(lbl);
    }
    if (!satirlar.length) {
      kaynakSecListe.replaceChildren(el('p', 'kp-not', 'Henüz kayıtlı kaynak veya paket yok.'));
    } else {
      kaynakSecListe.replaceChildren(...satirlar);
    }
  }

  function formAc(taslak = null, duzenleId = null) {
    duzenlenenId = duzenleId;
    formBaslik.textContent = duzenleId ? 'Hazır ayarı düzenle' : taslak?.isten ? 'Bu düzenden hazır ayar oluştur' : 'Yeni hazır ayar';
    formNot.textContent = taslak?.isten
      ? 'İşin gerçek ayarlarından dolduruldu. Konuşma geçmişi, izin kararları ve onaylar taşınmaz.'
      : 'Yalnız tekrar kullanılabilir ayarlar saklanır; konuşma geçmişi, izinler ve onaylar taşınmaz.';
    adInput.value = taslak?.ad || '';
    eforSelect.value = taslak?.efor || '';
    calismaSelect.value = taslak?.calismaModu || calismaModuOku?.() || 'otomatik';
    izinSelect.value = taslak?.izinModu === 'acceptEdits' ? 'acceptEdits' : 'plan';
    projeSecimSelect.value = taslak?.projeSecimi === 'sabit' ? 'sabit' : 'sor';
    sabitProjeAlan.hidden = projeSecimSelect.value !== 'sabit';
    yonergeInput.value = taslak?.yonerge || '';
    secenekleriDoldur(
      taslak?.model || 'en-uygun',
      taslak?.proje || '',
      taslak?.kaynakIds || [],
      taslak?.paketAdlari || [],
    );
    gorunumuGuncelle('form');
    adInput.focus();
  }

  function onizlemeyiCiz(veri) {
    aktifOnizleme = veri;
    const { ayar, model, kaynaklar, paketler, proje, uyarilar } = veri;
    onizlemePanel.replaceChildren();

    const ustSatir = el('div', 'kp-arac-ust');
    const geri = el('button', 'pano-dugme', '← Listeye dön');
    geri.type = 'button';
    geri.addEventListener('click', () => {
      aktifOnizleme = null;
      gorunumuGuncelle('liste');
      araInput.focus({ preventScroll: true });
    });
    const bas = el('h3', 'kp-form-baslik', ayar.ad);
    ustSatir.append(geri, bas);
    onizlemePanel.append(ustSatir);

    if (uyarilar.length) {
      const uyariKutu = el('div', 'kp-durum');
      uyariKutu.dataset.tur = 'uyari';
      uyariKutu.setAttribute('role', 'status');
      uyariKutu.textContent = uyarilar.join(' · ');
      onizlemePanel.append(uyariKutu);
    }

    const dl = el('dl', 'kp-ozet-liste');
    const satirEkle = (etiket, icerik, rozetMetin, rozetDurum) => {
      const kap = el('div', 'kp-ozet-satir');
      const dt = el('dt', '', etiket);
      const dd = el('dd');
      dd.append(document.createTextNode(icerik));
      if (rozetMetin) {
        const r = el('span', 'kp-rozet', rozetMetin);
        r.dataset.durum = rozetDurum;
        dd.append(r);
      }
      kap.append(dt, dd);
      dl.append(kap);
    };

    const modelEtiket = model.durum === 'limit-dolu' ? 'Limit dolu'
      : model.durum === 'yok' ? 'Bugün yok'
      : model.durum === 'dar' ? 'Dar kota'
      : model.durum === 'en-uygun' ? 'En uygun'
      : 'Hazır';
    satirEkle('Başkan model', model.mesaj, modelEtiket, model.durum);
    satirEkle('Efor ve mod', `${EFOR_AD[ayar.efor || ''] || ayar.efor} · ${CALISMA_MODU_AD[ayar.calismaModu] || ayar.calismaModu} · ${IZIN_MODU_AD[ayar.izinModu || 'plan'] || 'Plan'}`);
    satirEkle('Proje', proje.mesaj, proje.durum === 'yok' ? 'Klasör yok' : undefined, proje.durum);
    if (ayar.yonerge) satirEkle('Yönerge', ayar.yonerge);

    if (kaynaklar.length) {
      const kMetin = kaynaklar.map((k) => `${k.ad} (${k.mesaj})`).join(', ');
      const kSorun = kaynaklar.some((k) => k.durum === 'yok' || k.durum === 'kayip');
      satirEkle('Kaynaklar', kMetin, kSorun ? 'Kayıp kaynak var' : `${kaynaklar.length} hazır`, kSorun ? 'yok' : 'hazir');
    }
    if (paketler.length) {
      const pMetin = paketler.map((p) => `${p.ad} (${p.mesaj})`).join(', ');
      const pSorun = paketler.some((p) => p.durum !== 'hazir');
      satirEkle('Paketler', pMetin, pSorun ? 'Eksik' : `${paketler.length} paket`, pSorun ? 'eksik' : 'hazir');
    }
    onizlemePanel.append(dl);

    const not = el('p', 'kp-not', '“Kutuya koy” yalnız komut kutusunu doldurur; işi sen göndermeden başlatmaz. Çalışma modu yalnız o işte geçerlidir.');
    const alt = el('div', 'kp-form-alt');
    const duzenle = el('button', 'pano-dugme', 'Düzenle');
    duzenle.type = 'button';
    duzenle.addEventListener('click', () => formAc(ayar, ayar.id));
    const uygula = el('button', 'pano-dugme kurulum-birincil', 'Kutuya koy');
    uygula.type = 'button';
    uygula.id = 'hazir-ayar-kutuya-koy';
    uygula.addEventListener('click', () => {
      sonTetik = null;
      dialog.close();
      kutuyaKoy?.(veri);
    });
    alt.append(duzenle, uygula);
    onizlemePanel.append(not, alt);

    gorunumuGuncelle('onizleme');
    uygula.focus({ preventScroll: true });
  }

  async function onizleAc(ayar, dugme) {
    if (dugme) {
      dugme.disabled = true;
      dugme.setAttribute('aria-busy', 'true');
    }
    durumGoster('');
    try {
      const veri = await istek('/api/hazir-ayarlar/' + encodeURIComponent(ayar.id) + '/onizle', {});
      onizlemeyiCiz(veri);
    } catch (err) {
      durumGoster(err.message || 'Önizleme hazırlanamadı.', 'hata');
    } finally {
      if (dugme) {
        dugme.disabled = false;
        dugme.removeAttribute('aria-busy');
      }
    }
  }

  function satirCiz(a) {
    const li = el('li', 'kp-satir kp-satir-presets');
    const acBtn = el('button', 'kp-satir-ac');
    acBtn.type = 'button';
    acBtn.setAttribute('aria-label', `${a.ad} önizle`);
    acBtn.addEventListener('click', () => void onizleAc(a, acBtn));

    const bilgi = el('div', 'kp-bilgi');
    const adSatir = el('div', 'kp-ad-satir');
    const ad = el('span', 'kp-ad', a.ad);
    ad.title = a.ad;
    adSatir.append(ad);
    if (a.ornek) adSatir.append(el('span', 'kp-rozet', 'Örnek'));

    const modelAd = !a.model || a.model === 'en-uygun'
      ? 'En uygun'
      : (modellerOku?.().find((m) => m.id === a.model)?.ad || a.model);
    const parcalar = [CALISMA_MODU_AD[a.calismaModu] || a.calismaModu, modelAd];
    if (a.efor) parcalar.push(EFOR_AD[a.efor] || a.efor);
    parcalar.push(a.projeSecimi === 'sabit' && a.proje ? 'Proje: ' + klasor(a.proje) : 'Proje her seferinde sorulur');
    const ekSayi = (a.kaynakIds?.length || 0) + (a.paketAdlari?.length || 0);
    if (ekSayi > 0) parcalar.push(`${ekSayi} kaynak/paket`);

    const meta = el('span', 'kp-meta', parcalar.join(' · '));
    const alt = el('span', 'kp-yol', a.aciklama || a.yonerge || 'Yönerge metni yok');
    alt.title = a.yonerge || a.aciklama || '';
    bilgi.append(adSatir, meta, alt);
    acBtn.append(bilgi);

    const eylemler = el('div', 'kp-eylemler');
    const menuBtn = el('button', 'pano-dugme kp-menu-tetik', '⋯');
    menuBtn.type = 'button';
    menuBtn.setAttribute('aria-label', `${a.ad} için diğer işlemler`);
    menuBtn.title = 'Diğer işlemler';

    satirMenu.bagla(menuBtn, () => [
      {
        ad: 'Düzenle',
        tikla: () => { formAc(a, a.id); },
      },
      {
        ad: 'Çoğalt',
        tikla: async () => {
          menuBtn.disabled = true;
          try {
            const y = await istek('/api/hazir-ayarlar/' + encodeURIComponent(a.id) + '/cogalt', { beklenenRevizyon: revizyon });
            revizyon = y.revizyon;
            await yukle(false);
            durumGoster(`“${y.ayar.ad}” oluşturuldu.`, 'tamam');
          } catch (err) {
            durumGoster(err.message || 'Çoğaltılamadı.', 'hata', err.status === 409 ? yenileDugmesi() : undefined);
          } finally {
            menuBtn.disabled = false;
          }
        },
      },
      {
        ad: 'Sil',
        tehlike: true,
        tikla: async () => {
          menuBtn.disabled = true;
          try {
            const y = await istek('/api/hazir-ayarlar/' + encodeURIComponent(a.id) + '?revizyon=' + revizyon, undefined, { method: 'DELETE' });
            revizyon = y.revizyon;
            await yukle(false);
            const geriBtn = el('button', 'pano-dugme', 'Geri al');
            geriBtn.type = 'button';
            geriBtn.addEventListener('click', async () => {
              geriBtn.disabled = true;
              try {
                const g = await istek('/api/hazir-ayarlar/geri-al', { geriAlId: y.geriAlId });
                revizyon = g.revizyon;
                await yukle(false);
                durumGoster(`“${g.ayar.ad}” geri alındı.`, 'tamam');
              } catch (err) {
                durumGoster(err.message || 'Geri alınamadı.', 'hata');
              }
            });
            durumGoster(`“${a.ad}” silindi.`, 'bilgi', geriBtn);
          } catch (err) {
            menuBtn.disabled = false;
            durumGoster(err.message || 'Silinemedi.', 'hata', err.status === 409 ? yenileDugmesi() : undefined);
          }
        },
      },
    ]);

    eylemler.append(menuBtn);
    li.append(acBtn, eylemler);
    return li;
  }

  function ciz() {
    altBaslik.textContent = `${ayarlar.length} hazır ayar · Önce önizler, kutuya koyar, işi kendi başlatmaz`;
    const q = arama.trim().toLocaleLowerCase('tr-TR');
    const suzulen = ayarlar.filter((a) => !q || [a.ad, a.aciklama, a.yonerge, a.model].some((s) => String(s || '').toLocaleLowerCase('tr-TR').includes(q)));

    if (yukleniyor && !ayarlar.length) {
      listeKutu.replaceChildren();
      bosKutu.textContent = 'Hazır ayarlar yükleniyor…';
      if (form.hidden && onizlemePanel.hidden) gorunumuGuncelle('liste');
      return;
    }

    listeKutu.replaceChildren(...suzulen.map(satirCiz));
    bosKutu.textContent = arama.trim()
      ? 'Aramaya uyan hazır ayar bulunamadı.'
      : 'Henüz hazır ayar yok. "+ Yeni ayar" ile sık kullandığın düzeni kaydedebilirsin.';
    if (form.hidden && onizlemePanel.hidden) gorunumuGuncelle('liste');
  }

  async function yukle(bilgiTemizle = true) {
    const no = ++istekNo;
    yukleniyor = true;
    if (bilgiTemizle) durumGoster('');
    ciz();
    try {
      const [hYanit, kv] = await Promise.all([
        istek('/api/hazir-ayarlar'),
        kaynakVerileriOku ? kaynakVerileriOku() : Promise.resolve({ kaynaklar: [], paketler: {} }),
      ]);
      if (no !== istekNo) return;
      revizyon = typeof hYanit?.revizyon === 'number' ? hYanit.revizyon : 0;
      ayarlar = Array.isArray(hYanit?.ayarlar) ? hYanit.ayarlar : [];
      aramaOnbellek = ayarlar;
      aramaOnbellekZamani = Date.now();
      mevcutKaynaklar = kv.kaynaklar || [];
      mevcutPaketler = kv.paketler || {};
      if (hYanit?.kurtarildi) {
        durumGoster('Bozuk hazır ayar dosyası yedeğe alındı ve temiz liste açıldı.', 'uyari');
      }
    } catch (err) {
      if (no !== istekNo) return;
      durumGoster(err.message || 'Hazır ayarlar okunamadı.', 'hata', yenileDugmesi());
    } finally {
      if (no === istekNo) {
        yukleniyor = false;
        ciz();
      }
    }
  }

  yeniAc.addEventListener('click', () => formAc(null, null));
  formIptal.addEventListener('click', () => {
    duzenlenenId = null;
    gorunumuGuncelle('liste');
    yeniAc.focus({ preventScroll: true });
  });
  projeSecimSelect.addEventListener('change', () => {
    sabitProjeAlan.hidden = projeSecimSelect.value !== 'sabit';
  });
  araInput.addEventListener('input', () => {
    arama = araInput.value;
    ciz();
  });
  kapat.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (olay) => { if (olay.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    duzenlenenId = null;
    aktifOnizleme = null;
    gorunumuGuncelle('liste');
    if (sonTetik?.isConnected) sonTetik.focus({ preventScroll: true });
    sonTetik = null;
  });

  form.addEventListener('submit', async (olay) => {
    olay.preventDefault();
    if (formKaydet.disabled) return;
    const ad = adInput.value.trim();
    if (!ad) { adInput.focus(); return; }
    const projeSecimi = projeSecimSelect.value === 'sabit' ? 'sabit' : 'sor';
    const proje = projeSecimi === 'sabit' ? sabitProjeSelect.value : '';
    if (projeSecimi === 'sabit' && !proje) {
      durumGoster('Sabit proje seçildiğinde bir proje seçmelisin.', 'hata');
      sabitProjeSelect.focus();
      return;
    }
    const kaynakIds = [...kaynakSecListe.querySelectorAll('input[name="kaynakId"]:checked')].map((i) => i.value);
    const paketAdlari = [...kaynakSecListe.querySelectorAll('input[name="paketAd"]:checked')].map((i) => i.value);
    const govde = {
      ad,
      model: modelSelect.value || 'en-uygun',
      efor: eforSelect.value || '',
      calismaModu: calismaSelect.value || 'otomatik',
      izinModu: izinSelect.value === 'acceptEdits' ? 'acceptEdits' : 'plan',
      yonerge: yonergeInput.value.trim(),
      kaynakIds,
      paketAdlari,
      projeSecimi,
      ...(proje ? { proje } : {}),
      beklenenRevizyon: revizyon,
    };
    formKaydet.disabled = true;
    formKaydet.textContent = 'Kaydediliyor…';
    try {
      const y = duzenlenenId
        ? await istek('/api/hazir-ayarlar/' + encodeURIComponent(duzenlenenId), govde, { method: 'PUT' })
        : await istek('/api/hazir-ayarlar', govde);
      revizyon = y.revizyon;
      aramaOnbelleginiTemizle();
      duzenlenenId = null;
      gorunumuGuncelle('liste');
      await yukle(false);
      durumGoster(`“${y.ayar.ad}” kaydedildi.`, 'tamam');
    } catch (err) {
      durumGoster(err.message || 'Hazır ayar kaydedilemedi.', 'hata', err.status === 409 ? yenileDugmesi() : undefined);
    } finally {
      formKaydet.disabled = false;
      formKaydet.textContent = 'Kaydet';
    }
  });

  return {
    async ac(tetik) {
      sonTetik = tetik || document.activeElement;
      gorunumuGuncelle('liste');
      if (!dialog.open) {
        dialog.showModal();
        globalThis.__novaAcilis?.origin?.(dialog, tetik);
      }
      await yukle(true);
      kapat.focus({ preventScroll: true });
    },
    async istenAc(is, tetik) {
      sonTetik = tetik || document.activeElement;
      if (!dialog.open) {
        dialog.showModal();
        globalThis.__novaAcilis?.origin?.(dialog, tetik);
      }
      await yukle(true);
      const hamAd = String(is?.gorev || '').split(/\r?\n/)[0].trim().slice(0, 80) || 'Kayıtlı düzen';
      formAc({
        isten: true,
        ad: hamAd,
        model: is?.model || 'en-uygun',
        efor: ['low', 'medium', 'high', 'xhigh', 'max'].includes(is?.efor) ? is.efor : '',
        calismaModu: calismaModuOku?.() || 'otomatik',
        izinModu: is?.mod === 'acceptEdits' ? 'acceptEdits' : 'plan',
        projeSecimi: 'sor',
        proje: is?.proje || '',
        yonerge: '',
        kaynakIds: [],
        paketAdlari: [],
      }, null);
    },
    async onizleIdAc(id, tetik) {
      sonTetik = tetik || document.activeElement;
      gorunumuGuncelle('liste');
      if (!dialog.open) {
        dialog.showModal();
        globalThis.__novaAcilis?.origin?.(dialog, tetik);
      }
      await yukle(true);
      try {
        const veri = await istek('/api/hazir-ayarlar/' + encodeURIComponent(id) + '/onizle', {});
        onizlemeyiCiz(veri);
      } catch (err) {
        durumGoster(err.message || 'Önizleme hazırlanamadı.', 'hata');
        kapat.focus({ preventScroll: true });
      }
    },
    aramaVerisiOku: async () => {
      if (aramaOnbellek && Date.now() - aramaOnbellekZamani < 10_000) return aramaOnbellek;
      const y = await istek('/api/hazir-ayarlar').catch(() => ({ ayarlar: [] }));
      aramaOnbellek = Array.isArray(y?.ayarlar) ? y.ayarlar : [];
      aramaOnbellekZamani = Date.now();
      return aramaOnbellek;
    },
    kapat() {
      if (dialog.open) dialog.close();
    },
  };
}
