const KAPALILAR = 'orkestra-kapalilari-goster';
const ALICE_HEDEF = 'orkestra-alice-hedef';
const KAPALI_SAYFA = 25;
const kaynakAdlari = { panel: 'Panel', alice: 'Nova', uygulama: 'Claude uygulaması', serit: 'Şerit' };
const kaynakAdi = (kaynak) => kaynakAdlari[kaynak] || '—';
const durumAdlari = { calisiyor: 'Çalışıyor', bekliyor: 'Karar bekliyor', bosta: 'Boşta', kapali: 'Kapalı' };
const kapaliDurumlar = new Set(['kapali', 'hata', 'closed', 'error', 'tamam', 'ihlal', 'yarida']);

function kararBekliyorMu(is, bekleyenIsIds) {
  if (!is) return false;
  if (is.soru?.sorular?.length) return true;
  if (Array.isArray(is.etkinlik) && is.etkinlik.some((o) => o?.plan?.durum === 'bekliyor' || o?.izin?.durum === 'bekliyor')) {
    return true;
  }
  return is.durum === 'bekliyor' && Boolean(bekleyenIsIds?.has(is.id));
}

function durumSinifi(durum, kararBekliyor = false) {
  if (kapaliDurumlar.has(durum)) return 'kapali';
  if (kararBekliyor) return 'bekliyor';
  return durum === 'calisiyor' || durum === 'running' ? 'calisiyor' : 'bosta';
}

export function oturumSayaclari(oturumlar) {
  const sayac = { acik: 0, calisan: 0, kapali: 0 };
  for (const { durum } of oturumlar) {
    const sinif = durumSinifi(durum);
    if (sinif === 'kapali') sayac.kapali++;
    else sayac.acik++;
    if (sinif === 'calisiyor') sayac.calisan++;
  }
  return sayac;
}

export function gecen(son, simdi) {
  const dk = Math.floor((simdi - Date.parse(son)) / 60_000);
  if (!Number.isFinite(dk)) return '—';
  if (dk < 1) return 'şimdi';
  return dk < 60 ? `${dk} dk önce` : `${Math.floor(dk / 60)} sa önce`;
}

function oku(depo, anahtar) {
  try { return window[depo].getItem(anahtar); } catch { return null; }
}

function yaz(depo, anahtar, deger) {
  try {
    if (deger === null) window[depo].removeItem(anahtar);
    else window[depo].setItem(anahtar, deger);
  } catch { /* Depolama isteğe bağlıdır. */ }
}

function dugum(etiket, sinif, yazi) {
  const el = document.createElement(etiket);
  if (sinif) el.className = sinif;
  if (yazi) el.textContent = yazi;
  return el;
}

export function oturumlarKur({ liste, bilgi, sayac, ara, istek, sec, klasor, modelAdi, sessizMi }) {
  let proje;
  let istekNo = 0;
  let gecmis = [];
  let gecmisBilgi = '';
  let isler = [];
  let bekleyenIsIds = new Set();
  let secili = {};
  let arama = '';
  let kapalilarAcik = oku('localStorage', KAPALILAR) === 'true';
  let kapaliLimit = KAPALI_SAYFA;
  let aliceHedef = oku('sessionStorage', ALICE_HEDEF);
  let aliceEtkin = false;
  let hedefGoruldu = false;
  let aktifTabAnahtari = '';
  const satirlar = new Map();

  const altKontroller = dugum('div', 'oturum-alt-kontroller');
  const kapalilar = dugum('button', 'ust-dugme');
  kapalilar.type = 'button';
  kapalilar.id = 'kapalilari-goster';
  kapalilar.title = 'Kapalı oturumları aç/kapat (K)';
  kapalilar.setAttribute('aria-keyshortcuts', 'K');
  kapalilar.setAttribute('aria-controls', liste.id);
  const dahaFazla = dugum('button', 'ust-dugme');
  dahaFazla.type = 'button';
  dahaFazla.id = 'kapalilari-daha-fazla';
  dahaFazla.hidden = true;
  altKontroller.append(kapalilar, dahaFazla);
  liste.after(altKontroller);
  liste.setAttribute('aria-label', 'Oturumlar');

  function satirOlustur() {
    const el = dugum('li');
    const dugme = dugum('button');
    dugme.type = 'button';
    dugme.tabIndex = -1;
    const durum = dugum('span', 'oturum-durum');
    const baslik = dugum('span', 'kes');
    const alice = dugum('span', 'alice-etiket', "Nova'nın son hedefi");
    const ust = dugum('span', 'oturum-satir-baslik');
    ust.append(durum, baslik, alice);

    const klasorAdi = dugum('span', 'kes');
    const kaynak = dugum('span');
    const sure = dugum('time', 'oturum-sure');
    const model = dugum('span', 'kes');
    const meta = dugum('span', 'oturum-meta');
    for (const parca of [klasorAdi, kaynak, model]) {
      if (meta.childElementCount) {
        const ayrac = dugum('span', '', '·');
        ayrac.setAttribute('aria-hidden', 'true');
        meta.append(ayrac);
      }
      meta.append(parca);
    }
    dugme.append(ust, meta, sure);
    el.append(dugme);
    const satir = { el, dugme, durum, baslik, alice, meta, klasorAdi, kaynak, sure, model, anahtar: '' };
    dugme.addEventListener('click', () => sec(satir.oturum));
    dugme.addEventListener('focus', () => {
      if (satir.anahtar) {
        aktifTabAnahtari = satir.anahtar;
        tabSirasiGuncelle();
      }
    });
    return satir;
  }

  function tabSirasiGuncelle() {
    const gorunenSatirlar = [...satirlar.values()].filter(({ el }) => !el.hidden);
    if (!gorunenSatirlar.length) return;
    let hedef = gorunenSatirlar.find((s) => s.anahtar === aktifTabAnahtari)
      || gorunenSatirlar.find((s) => s.dugme.dataset.secili === 'true')
      || gorunenSatirlar[0];
    aktifTabAnahtari = hedef.anahtar;
    for (const s of gorunenSatirlar) s.dugme.tabIndex = s === hedef ? 0 : -1;
  }

  function zamaniYaz(satir, simdi) {
    const { son } = satir.oturum;
    const sure = gecen(son, simdi);
    if (satir.sure.textContent !== sure) satir.sure.textContent = sure;
    satir.meta.title = [satir.klasorAdi.textContent, satir.kaynak.textContent, sure, satir.model.textContent].join(' · ');
  }

  function yamala(satir, oturum, simdi, anahtar) {
    satir.oturum = oturum;
    satir.anahtar = anahtar;
    const ad = oturum.baslik || 'Başlıksız oturum';
    const sinif = oturum.sinif ?? durumSinifi(oturum.durum, oturum.kararBekliyor);
    const aliceBurada = sinif !== 'kapali' && oturum.is?.id === aliceHedef;
    satir.baslik.textContent = ad;
    satir.baslik.title = ad;
    satir.durum.textContent = durumAdlari[sinif] || 'Boşta';
    satir.durum.dataset.durum = sinif;
    satir.klasorAdi.textContent = klasor(oturum.proje) || '—';
    satir.kaynak.textContent = kaynakAdi(oturum.kaynak);
    satir.model.textContent = modelAdi(oturum.model, oturum.is?.ajan ?? oturum.ajan) || '—';
    satir.sure.dateTime = oturum.son || '';
    zamaniYaz(satir, simdi);
    satir.alice.hidden = !aliceBurada;
    if (aliceBurada) {
      satir.alice.textContent = aliceEtkin ? 'NOVA BURADA' : "Nova'nın son hedefi";
      satir.alice.dataset.aktif = String(aliceEtkin);
    }
    satir.dugme.classList.toggle('alice-burada', aliceBurada && aliceEtkin);
    satir.dugme.classList.toggle('alice-son-hedef', aliceBurada && !aliceEtkin);
    satir.dugme.dataset.durum = sinif;
    const seciliMi = Boolean(secili.isId
      ? secili.isId === oturum.is?.id
      : secili.sessionId && secili.sessionId === oturum.sessionId);
    satir.dugme.dataset.secili = String(seciliMi);
    satir.dugme.setAttribute('aria-current', String(seciliMi));
  }

  function eslesirMi(oturum, sorgu) {
    if (!sorgu) return true;
    const alanlar = [oturum.baslik || '', klasor(oturum.proje || '') || '', oturum.proje || ''];
    return alanlar.some((alan) => alan.toLocaleLowerCase('tr-TR').includes(sorgu));
  }

  function listeyiYaz() {
    const oturumlar = new Map();
    for (const is of isler) {
      const sessionId = is.sessionId || (is.tur === 'oturum' ? is.id.replace(/^oturum:/, '') : undefined);
      const anahtar = sessionId ? `oturum:${sessionId}` : `is:${is.id}`;
      const kararBekliyor = kararBekliyorMu(is, bekleyenIsIds);
      const etkinDurum = sessizMi?.(is) ? 'bosta' : is.durum;
      const sinif = durumSinifi(etkinDurum, kararBekliyor);
      const mevcut = oturumlar.get(anahtar);
      if (mevcut && (mevcut.sinif !== 'kapali' || sinif === 'kapali')) continue;
      const kaynak = is.kaynak ?? (is.tur === 'serit' ? 'serit' : is.tur === 'oturum' ? 'uygulama' : 'panel');
      oturumlar.set(anahtar, {
        is, sessionId, proje: is.proje, baslik: is.gorev, kaynak, model: is.model,
        durum: etkinDurum, kararBekliyor, sinif,
        son: is.sonHareket || is.bitti || is.basladi,
      });
    }
    for (const oturum of gecmis) {
      const anahtar = `oturum:${oturum.sessionId}`;
      if (!oturumlar.has(anahtar)) {
        const durum = oturum.durum ?? 'kapali';
        oturumlar.set(anahtar, { ...oturum, proje, durum, sinif: durumSinifi(durum) });
      }
    }

    const { acik, calisan, kapali } = oturumSayaclari(oturumlar.values());
    const sayacMetni = `Açık: ${acik} · Çalışan: ${calisan}`;
    if (sayac.textContent !== sayacMetni) sayac.textContent = sayacMetni;
    kapalilar.textContent = kapalilarAcik ? 'Kapalıları gizle' : `Kapalıları göster (${kapali})`;
    kapalilar.setAttribute('aria-expanded', String(kapalilarAcik));

    const sorgu = arama.trim().toLocaleLowerCase('tr-TR');
    const tumu = [...oturumlar];
    const aciklar = tumu.filter(([, o]) => o.sinif !== 'kapali' && eslesirMi(o, sorgu));
    const kapalilarListe = tumu.filter(([, o]) => o.sinif === 'kapali' && eslesirMi(o, sorgu));
    const kapaliGoster = sorgu ? kapalilarListe : kapalilarAcik ? kapalilarListe.slice(0, kapaliLimit) : [];
    const gorunen = [...aciklar, ...kapaliGoster];
    const kalanKapali = !sorgu && kapalilarAcik ? Math.max(0, kapalilarListe.length - kapaliGoster.length) : 0;
    dahaFazla.hidden = !kalanKapali;
    if (kalanKapali) dahaFazla.textContent = `Daha fazla (+${Math.min(KAPALI_SAYFA, kalanKapali)})`;

    const gorunenAnahtarlar = new Set(gorunen.map(([anahtar]) => anahtar));
    const odak = document.activeElement;
    const listeOdakta = liste.contains(odak);
    for (const [anahtar, satir] of satirlar) {
      if (gorunenAnahtarlar.has(anahtar)) continue;
      satir.el.remove();
      satirlar.delete(anahtar);
    }
    const simdi = Date.now();
    for (const [sira, [anahtar, oturum]] of gorunen.entries()) {
      const satir = satirlar.get(anahtar) ?? satirOlustur();
      satirlar.set(anahtar, satir);
      yamala(satir, oturum, simdi, anahtar);
      const siradaki = liste.children[sira];
      if (satir.el !== siradaki) liste.insertBefore(satir.el, siradaki ?? null);
    }
    tabSirasiGuncelle();
    liste.hidden = !gorunen.length;
    const listeBilgi = gorunen.length ? ''
      : sorgu ? 'Eşleşen oturum yok.'
      : gecmisBilgi || (kapalilarAcik ? 'Oturum yok.' : 'Açık oturum yok.');
    if (bilgi.textContent !== listeBilgi) bilgi.textContent = listeBilgi;
    if (listeOdakta && document.activeElement !== odak) {
      (odak.isConnected ? odak : kapalilar).focus({ preventScroll: true });
    }
  }

  function kapalilariDegistir() {
    kapalilarAcik = !kapalilarAcik;
    if (!kapalilarAcik) kapaliLimit = KAPALI_SAYFA;
    yaz('localStorage', KAPALILAR, String(kapalilarAcik));
    listeyiYaz();
  }
  kapalilar.addEventListener('click', kapalilariDegistir);
  dahaFazla.addEventListener('click', () => {
    kapaliLimit += KAPALI_SAYFA;
    listeyiYaz();
  });

  if (ara) {
    ara.addEventListener('input', () => {
      arama = ara.value;
      listeyiYaz();
    });
    ara.addEventListener('keydown', (olay) => {
      if (olay.key === 'Escape' && ara.value) {
        olay.preventDefault();
        olay.stopPropagation();
        ara.value = '';
        arama = '';
        listeyiYaz();
      }
    });
  }

  liste.addEventListener('keydown', (olay) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(olay.key)) return;
    const dugmeler = [...satirlar.values()].map((s) => s.dugme);
    if (!dugmeler.length) return;
    const sira = dugmeler.indexOf(document.activeElement);
    if (sira < 0) return;
    olay.preventDefault();
    const sonraki = olay.key === 'Home' ? 0
      : olay.key === 'End' ? dugmeler.length - 1
      : (sira + (olay.key === 'ArrowDown' ? 1 : -1) + dugmeler.length) % dugmeler.length;
    dugmeler[sonraki]?.focus();
  });

  function aliceHedefiniDogrula() {
    if (!aliceHedef) return;
    const hedef = isler.find(({ id }) => id === aliceHedef);
    if (hedef) hedefGoruldu = true;
    if (hedefGoruldu && (!hedef || durumSinifi(hedef.durum) === 'kapali')) {
      aliceHedef = null;
      yaz('sessionStorage', ALICE_HEDEF, null);
    }
  }

  document.addEventListener('alice-hedef', ({ detail }) => {
    if (!detail?.isId) return;
    aliceHedef = detail.isId;
    if (typeof detail.etkin === 'boolean') aliceEtkin = detail.etkin;
    hedefGoruldu = false;
    yaz('sessionStorage', ALICE_HEDEF, aliceHedef);
    aliceHedefiniDogrula();
    listeyiYaz();
  });
  document.addEventListener('alice-durum', ({ detail }) => {
    const yeni = Boolean(detail?.etkin);
    if (aliceEtkin === yeni) return;
    aliceEtkin = yeni;
    listeyiYaz();
  });
  listeyiYaz();

  return {
    async proje(yol, yenile = false) {
      if (!yenile && yol === proje) return;
      if (yol !== proje) gecmis = [];
      proje = yol;
      const sira = ++istekNo;
      gecmisBilgi = yol && !gecmis.length ? 'Oturumlar yükleniyor…' : '';
      listeyiYaz();
      if (!yol) return;
      try {
        const veri = await istek('/api/oturumlar?' + new URLSearchParams({ proje: yol }));
        if (sira !== istekNo) return;
        gecmis = veri.oturumlar;
        gecmisBilgi = '';
      } catch (sorun) {
        if (sira !== istekNo) return;
        gecmisBilgi = [404, 501].includes(sorun.status) ? 'Oturumlar henüz yok.' : 'Oturumlar yüklenemedi.';
      }
      listeyiYaz();
    },
    durum(yeniIsler, secim, bekleyenler) {
      if (yeniIsler) isler = yeniIsler;
      if (bekleyenler) bekleyenIsIds = new Set(bekleyenler.map((b) => b?.isId).filter(Boolean));
      secili = secim ?? {};
      aliceHedefiniDogrula();
      listeyiYaz();
    },
    zaman(simdi) {
      for (const satir of satirlar.values()) zamaniYaz(satir, simdi);
    },
    kapalilariDegistir,
  };
}
