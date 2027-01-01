import { MODEL_AJANLARI } from './ajanlar.js';

const AYARLAR = {
  model: { liste: 'modeller', etiket: 'Model', varsayilan: undefined },
  mod: { liste: 'modlar', etiket: 'Mod', varsayilan: 'plan' },
};
// Yalnız ne işe yaradığını bildiğimiz aileler; bilinmeyene açıklama uydurulmaz.
const MODEL_NOTLARI = { opus: 'Zor ve uzun işler', sonnet: 'Günlük işler', haiku: 'Hızlı, kısa işler', 'gpt sol': 'Günlük işler', 'gpt astra': 'Zor işler, limiti hızlı tüketir' };
const MOD_NOTLARI = {
  bypassPermissions: 'Hiç sormadan yapar',
  acceptEdits: 'Dosyayı sormadan düzenler, diğer adımlarda izin ister',
  plan: 'Önce plan yazar, onayını bekler',
};

// "Opus 5.6" → "opus", "GPT-6.2-Sol" → "gpt sol", "Gemini Neon (High)" → "gemini neon".
export function modelAilesi(ad) {
  return ad.replace(/\(.*?\)/g, '').replace(/\d+(?:\.\d+)*/g, '').replace(/[\s-]+/g, ' ').trim().toLowerCase();
}

// Her ailenin listede ilk (en yeni) modeli ve o an seçili olan; gerisi "Diğer modeller"in altında kalır.
export function oneCikanModeller(modeller, seciliId) {
  const aileler = new Set();
  return modeller.filter(({ id, ad, ajan = 'claude' }) => {
    const aile = ajan + ':' + modelAilesi(ad);
    const ilk = !aileler.has(aile);
    aileler.add(aile);
    return ilk || id === seciliId;
  });
}

const GORSEL_TURLERI = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
export const GORSEL_BOYUTU = 5 * 1024 * 1024;
const GORSEL_ADEDI = 6;

export function gorselSuz(dosyalar, mevcutSayi) {
  const kabul = [];
  let hata = '';
  for (const dosya of dosyalar) {
    if (!GORSEL_TURLERI.has(dosya.type)) hata ||= 'PNG, JPEG, WebP veya GIF görseli ekleyin.';
    else if (dosya.size > GORSEL_BOYUTU) hata ||= "Görsel 5 MB'tan büyük";
    else if (mevcutSayi + kabul.length >= GORSEL_ADEDI) hata ||= 'En çok 6 görsel';
    else kabul.push(dosya);
  }
  return { kabul, hata };
}

export function gorselOnizleme(el, { dosya, goz }, kaldir) {
  const img = document.createElement('img');
  img.src = goz;
  img.alt = dosya.name || 'Ekli görsel';
  const sil = document.createElement('button');
  sil.type = 'button';
  sil.textContent = '×';
  sil.setAttribute('aria-label', 'Görseli kaldır');
  sil.addEventListener('click', kaldir);
  el.append(img, sil);
  return el;
}

export function kutuKur({ form, giris, istek, projeYolu, ayarDegistir, hataGoster, yeniIsGonder, onEkDegisti, modellerDegisti, ekYonlendir }) {
  const ust = form.querySelector('#kutu-ust');
  const cipler = form.querySelector('#kutu-cipler');
  const liste = form.querySelector('#kutu-liste');
  const ekler = form.querySelector('#kutu-gorseller');
  const baglamListesi = form.querySelector('#kutu-baglamlar');
  const gorselDosya = form.querySelector('#gorsel-dosya');
  const dugmeler = [...cipler.querySelectorAll('button[data-ayar]')];
  const taslakAyar = {};
  let yetenekler;
  let yetenekProjesi;
  let yetenekIstegi = 0;
  let isAyarlari;
  let ekli = [];
  let baglamli = [];
  let acik;
  let secili = 0;
  let arama = 0;
  let bekleme;

  function ustuYaz() {
    ust.hidden = cipler.hidden && ekler.hidden && (!baglamListesi || baglamListesi.hidden);
  }

  function secenekler(ayar) {
    const liste = yetenekler?.[AYARLAR[ayar].liste] || [];
    if (ayar !== 'model') return liste;
    return Object.keys(MODEL_AJANLARI).flatMap((grup) =>
      liste.filter(({ id, ajan = 'claude' }) => ajan === grup && !/^claude-fable(?:-|$)/i.test(id)));
  }

  function secim(ayar) {
    const bulunan = secenekler(ayar);
    const gecerli = isAyarlari?.[ayar] ?? taslakAyar[ayar] ?? AYARLAR[ayar].varsayilan;
    return bulunan.find(({ id }) => id === gecerli) || bulunan[0];
  }

  function cipleriYaz() {
    for (const dugme of dugmeler) {
      const ayar = dugme.dataset.ayar;
      const oge = secim(ayar);
      const sabit = ayar === 'model' && secenekler(ayar).length === 1;
      const ajan = ayar === 'model' && oge?.ajan;
      const ad = ajan && ajan !== 'claude' ? MODEL_AJANLARI[ajan] + ' · ' + oge.ad : oge?.ad;
      const etiket = ad || '';
      if (sabit && acik?.sahip === dugme) kapat();
      if (sabit) dugme.setAttribute('aria-disabled', 'true');
      else dugme.removeAttribute('aria-disabled');
      dugme.tabIndex = sabit ? -1 : 0;
      if (dugme.textContent !== etiket) dugme.textContent = etiket;
      dugme.hidden = !oge;
      if (oge) dugme.setAttribute('aria-label', AYARLAR[ayar].etiket + ': ' + ad);
    }
    cipler.hidden = dugmeler.every((dugme) => dugme.hidden);
    ustuYaz();
  }

  function kapat() {
    clearTimeout(bekleme);
    bekleme = undefined;
    arama++;
    if (!acik) return false;
    acik.sahip.removeAttribute('aria-activedescendant');
    if (acik.sahip === giris) giris.removeAttribute('aria-controls');
    else acik.sahip.setAttribute('aria-expanded', 'false');
    acik = undefined;
    // İçerik ve yer durur; menü sönerek kapanırken boşalmasın. Bir sonraki ac() ikisini de yeniler.
    liste.hidden = true;
    return true;
  }

  function vurgula(i, kaydir = true) {
    secili = i;
    const { secenekDugumleri } = acik;
    secenekDugumleri.forEach((el, sira) => el.setAttribute('aria-selected', String(sira === i)));
    const el = secenekDugumleri[i];
    acik.sahip.setAttribute('aria-activedescendant', el.id);
    if (!kaydir) return;
    if (el.offsetTop < liste.scrollTop) liste.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > liste.scrollTop + liste.clientHeight) {
      liste.scrollTop = el.offsetTop + el.offsetHeight - liste.clientHeight;
    }
  }

  function ac(sahip, tur, ogeler, uygula, ilk = 0) {
    kapat();
    if (!ogeler.length) return;
    liste.setAttribute('aria-label', tur === '/' ? 'Uzmanlar ve skiller' : tur === '@' ? 'Dosyalar' : AYARLAR[tur].etiket);
    const secenekDugumleri = ogeler.map(({ ad, aciklama, daha }, i) => {
      const el = document.createElement('li');
      el.id = 'kutu-secenek-' + i;
      el.setAttribute('role', 'option');
      if (daha) el.dataset.daha = '';
      else if (sahip !== giris && i === ilk) { el.dataset.secili = ''; el.setAttribute('aria-current', 'true'); }
      const baslik = document.createElement('span');
      baslik.className = 'kes';
      baslik.textContent = ad;
      el.append(baslik);
      el.title = aciklama ? ad + ' — ' + aciklama : ad;
      if (aciklama) {
        const detay = document.createElement('small');
        detay.textContent = aciklama;
        el.append(detay);
      }
      return el;
    });
    acik = { sahip, ogeler, uygula, secenekDugumleri };
    if (tur === 'model') {
      const gruplar = new Map(Object.keys(MODEL_AJANLARI).map((ajan) => [ajan, []]));
      ogeler.forEach(({ ajan = 'claude', daha }, i) => { if (!daha) gruplar.get(ajan).push(secenekDugumleri[i]); });
      liste.replaceChildren(...[...gruplar].flatMap(([ajan, dugumler]) => {
        if (!dugumler.length) return [];
        const baslik = document.createElement('li');
        baslik.setAttribute('role', 'presentation');
        baslik.dataset.grup = ajan;
        baslik.textContent = MODEL_AJANLARI[ajan];
        return [baslik, ...dugumler];
      }), ...secenekDugumleri.filter((_, i) => ogeler[i].daha));
    } else if (tur === '/') {
      // Menü sırası sunucudan gelir (uzman, hazır yetenek, diğer); burada yalnız başlık eklenir.
      let onceki;
      liste.replaceChildren(...ogeler.flatMap((oge, i) => {
        const grup = oge.kaynak !== 'nova' ? 'Skiller ve komutlar' : oge.tur === 'uzman' ? 'Uzmanlar' : 'Hazır yetenekler';
        if (grup === onceki) return [secenekDugumleri[i]];
        onceki = grup;
        const baslik = document.createElement('li');
        baslik.setAttribute('role', 'presentation');
        baslik.dataset.grup = 'yetenek';
        baslik.textContent = grup;
        return [baslik, secenekDugumleri[i]];
      }));
    } else liste.replaceChildren(...secenekDugumleri);
    sahip.setAttribute('aria-controls', liste.id);
    if (sahip !== giris) sahip.setAttribute('aria-expanded', 'true');
    liste.dataset.tur = tur;
    delete liste.dataset.yon;
    liste.style.left = '';
    liste.style.bottom = '';
    liste.style.width = '';
    liste.hidden = false;
    // Model ve Mod menülerini doğrudan tıklanan düğmenin 8 px üstüne ve kenarına sabitle.
    if (sahip !== giris && typeof form.getBoundingClientRect === 'function') {
      const fr = form.getBoundingClientRect();
      const br = sahip.getBoundingClientRect();
      if (fr.width > 0 && br.width > 0) {
        const hedefGenislik = tur === 'model' ? 284 : 320;
        const w = Math.min(hedefGenislik, Math.max(180, fr.width - 16));
        const hamSol = br.left - fr.left;
        const maxSol = fr.width - w - 8;
        const sol = Math.max(8, Math.min(hamSol, maxSol));
        const alt = Math.max(8, fr.bottom - br.top + 8);
        if (hamSol > maxSol) liste.dataset.yon = 'sag';
        liste.style.width = `${Math.round(w)}px`;
        liste.style.left = `${Math.round(sol)}px`;
        if (!form.hasAttribute('data-asagi')) liste.style.bottom = `${Math.round(alt)}px`;
      }
    }
    vurgula(ilk);
  }

  function uygula(i) {
    const { uygula: sec, ogeler } = acik;
    kapat();
    sec(ogeler[i]);
  }

  function listeTusu(olay, sahip) {
    if (acik?.sahip !== sahip) return false;
    if (olay.key === 'Escape') kapat();
    else if (olay.key === 'ArrowDown' || olay.key === 'ArrowUp') {
      const yon = olay.key === 'ArrowDown' ? 1 : -1;
      vurgula((secili + yon + acik.ogeler.length) % acik.ogeler.length);
    } else if (sahip !== giris && (olay.key === 'Home' || olay.key === 'End')) {
      vurgula(olay.key === 'Home' ? 0 : acik.ogeler.length - 1);
    } else if (sahip !== giris && /^[\p{L}\d]$/u.test(olay.key) && !olay.ctrlKey && !olay.metaKey && !olay.altKey) {
      // Harfe basınca o harfle başlayan sıradaki seçeneğe gider.
      const harf = olay.key.toLocaleLowerCase('tr-TR');
      const n = acik.ogeler.length;
      const sira = Array.from({ length: n }, (_, i) => (secili + 1 + i) % n)
        .find((i) => acik.ogeler[i].ad.toLocaleLowerCase('tr-TR').startsWith(harf));
      if (sira !== undefined) vurgula(sira);
    } else if ((olay.key === 'Enter' && !olay.shiftKey && !olay.ctrlKey) || (olay.key === 'Tab' && !olay.shiftKey)) {
      uygula(secili);
    } else return false;
    olay.preventDefault();
    return true;
  }

  function ifadeOku() {
    if (giris.selectionStart !== giris.selectionEnd) return;
    const son = giris.selectionStart;
    const eslesme = giris.value.slice(0, son).match(/(?:^|\s)([/@])([^\s]*)$/u);
    if (eslesme) return { tur: eslesme[1], q: eslesme[2], son, bas: son - eslesme[1].length - eslesme[2].length };
  }

  function oner() {
    kapat();
    const ifade = ifadeOku();
    if (!ifade) return;
    const { tur, q, bas, son } = ifade;
    function ekle({ ad }) {
      const metin = (tur === '/' ? '/' : '') + ad + (giris.value[son]?.match(/\s/) ? '' : ' ');
      giris.setRangeText(metin, bas, son, 'end');
      giris.focus();
    }
    if (tur === '/') {
      // "denetçi" yazan da /denetci'yi bulsun.
      const sade = (s) => s.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i');
      const sorgu = sade(q);
      const ogeler = (yetenekler?.skiller || []).filter(({ ad, aciklama, kaynak }) =>
        sade(ad).includes(sorgu) || (kaynak === 'nova' && sorgu.length > 2 && sade(aciklama || '').includes(sorgu)));
      ac(giris, tur, ogeler, ekle);
      return;
    }
    const proje = projeYolu();
    if (!proje) return;
    const numara = arama;
    bekleme = setTimeout(async () => {
      try {
        const { dosyalar } = await istek('/api/dosyalar?' + new URLSearchParams({ proje, q }));
        if (numara !== arama || document.activeElement !== giris || giris.selectionStart !== son || proje !== projeYolu()) return;
        ac(giris, tur, dosyalar.map((ad) => ({ ad })), ekle);
      } catch { /* Dosya araması henüz kullanılamıyor. */ }
      finally { if (numara === arama) bekleme = undefined; }
    }, 140);
  }

  function cipAc(dugme, hepsi = false) {
    const ayar = dugme.dataset.ayar;
    const tumu = secenekler(ayar);
    const seciliId = secim(ayar)?.id;
    const one = ayar === 'model' && !hepsi ? oneCikanModeller(tumu, seciliId) : tumu;
    const kalan = tumu.length - one.length;
    const ogeler = (kalan > 2 ? one : tumu).map((oge) => ({
      ...oge, aciklama: ayar === 'model' ? MODEL_NOTLARI[modelAilesi(oge.ad)] : MOD_NOTLARI[oge.id],
    }));
    if (kalan > 2) ogeler.push({ daha: true, ad: 'Diğer modeller (' + kalan + ')' });
    const ilk = Math.max(0, ogeler.findIndex(({ id }) => id === seciliId));
    ac(dugme, ayar, ogeler, async ({ id, daha }) => {
      if (daha) { cipAc(dugme, true); return; }
      if (id === secim(ayar)?.id) return;
      dugme.disabled = true;
      try {
        if (await ayarDegistir(ayar, id)) taslakAyar[ayar] = id;
        cipleriYaz();
      } finally {
        dugme.disabled = false;
        if (document.activeElement === document.body) dugme.focus();
      }
    }, ilk);
  }

  function ekleriYaz() {
    ekler.replaceChildren(...ekli.map((ek, i) =>
      gorselOnizleme(document.createElement('li'), ek, () => {
        ekleriSil([ek]);
        (ekler.children[i] || ekler.lastElementChild)?.querySelector('button').focus();
        if (!ekli.length) giris.focus();
      }),
    ));
    ekler.hidden = !ekli.length;
    ustuYaz();
  }

  function ekleriSil(silinecek) {
    for (const ek of silinecek) URL.revokeObjectURL(ek.goz);
    ekli = ekli.filter((ek) => !silinecek.includes(ek));
    ekleriYaz();
    onEkDegisti?.([...ekli]);
  }

  function ekleriAyarla(yeniListe) {
    ekli = [...(yeniListe || [])];
    ekleriYaz();
  }

  function baglamAnahtari(oge) {
    return oge.tur === 'paket' ? 'paket:' + oge.ad : 'kaynak:' + (oge.yol || oge.id || oge.ad);
  }

  function baglamlariYaz() {
    if (!baglamListesi) return;
    baglamListesi.replaceChildren(...baglamli.map((oge) => {
      const li = document.createElement('li');
      const ad = document.createElement('span');
      ad.textContent = oge.tur === 'paket' ? 'Paket · ' + oge.ad : oge.ad;
      ad.title = oge.yol || oge.ad;
      const sil = document.createElement('button');
      sil.type = 'button';
      sil.textContent = '×';
      sil.setAttribute('aria-label', (oge.ad || 'Bağlam') + ' kaldır');
      sil.addEventListener('click', () => {
        baglamli = baglamli.filter((x) => x !== oge);
        baglamlariYaz();
        onEkDegisti?.([...ekli]);
      });
      li.append(ad, sil);
      return li;
    }));
    baglamListesi.hidden = !baglamli.length;
    ustuYaz();
  }

  function baglamEkle(oge) {
    if (!oge) return;
    const anahtar = baglamAnahtari(oge);
    if (baglamli.some((x) => baglamAnahtari(x) === anahtar)) return;
    if (baglamli.length >= 20) return;
    baglamli.push({ ...oge });
    baglamlariYaz();
    onEkDegisti?.([...ekli]);
  }

  function baglamlariAyarla(yeniListe) {
    baglamli = Array.isArray(yeniListe) ? yeniListe.map((x) => ({ ...x })) : [];
    baglamlariYaz();
  }

  function gorselEkle(dosyalar) {
    if (!dosyalar.length) return;
    const { kabul, hata } = gorselSuz(dosyalar, ekli.length);
    hataGoster(hata);
    if (!kabul.length) return;
    ekli.push(...kabul.map((dosya) => ({ dosya, goz: URL.createObjectURL(dosya) })));
    ekleriYaz();
    onEkDegisti?.([...ekli]);
  }

  // Nova'yla sesli konuşma sürerken her tür dosya ona gider (ekYonlendir true döner); yoksa görsel iş ekidir.
  gorselDosya.addEventListener('change', () => {
    const dosyalar = [...gorselDosya.files];
    gorselDosya.value = '';
    if (dosyalar.length && ekYonlendir?.(dosyalar)) return;
    gorselEkle(dosyalar);
  });
  giris.addEventListener('input', oner);
  giris.addEventListener('compositionend', oner);
  giris.addEventListener('click', oner);
  giris.addEventListener('keydown', (olay) => {
    if (olay.isComposing || listeTusu(olay, giris)) return;
    if (olay.key === 'Escape' && bekleme) { olay.preventDefault(); kapat(); return; }
    if (olay.key === 'Enter' && olay.shiftKey && (olay.ctrlKey || olay.metaKey) && !olay.altKey && yeniIsGonder) {
      olay.preventDefault();
      if (!olay.repeat) yeniIsGonder();
      return;
    }
    if (olay.key === 'Enter' && (!olay.shiftKey || olay.ctrlKey)) {
      olay.preventDefault();
      if (!olay.repeat) form.requestSubmit();
    }
  });
  giris.addEventListener('paste', (olay) => {
    const tumu = [...olay.clipboardData.files];
    if (tumu.length && ekYonlendir?.(tumu)) { olay.preventDefault(); return; }
    const dosyalar = tumu.filter(({ type }) => type.startsWith('image/'));
    if (dosyalar.length) { olay.preventDefault(); gorselEkle(dosyalar); }
  });
  form.addEventListener('dragover', (olay) => {
    if (olay.dataTransfer.types.includes('Files')) olay.preventDefault();
  });
  form.addEventListener('drop', (olay) => {
    if (!olay.dataTransfer.files.length) return;
    olay.preventDefault();
    if (ekYonlendir?.([...olay.dataTransfer.files])) return;
    gorselEkle([...olay.dataTransfer.files]);
  });
  liste.addEventListener('pointerdown', (olay) => olay.preventDefault());
  // Fare ve klavye aynı tek vurguyu paylaşır.
  liste.addEventListener('pointermove', (olay) => {
    const i = acik?.secenekDugumleri.indexOf(olay.target.closest('[role="option"]')) ?? -1;
    if (i >= 0 && i !== secili) vurgula(i, false);
  });
  liste.addEventListener('click', (olay) => {
    const i = acik?.secenekDugumleri.indexOf(olay.target.closest('[role="option"]'));
    if (i >= 0) uygula(i);
  });
  document.addEventListener('focusin', (olay) => { if (acik && olay.target !== acik.sahip) kapat(); });
  document.addEventListener('pointerdown', (olay) => {
    if (acik && !liste.contains(olay.target) && !acik.sahip.contains(olay.target)) kapat();
  });
  for (const dugme of dugmeler) {
    dugme.addEventListener('click', () => {
      if (dugme.getAttribute('aria-disabled') === 'true') return;
      if (acik?.sahip === dugme) kapat();
      else cipAc(dugme);
    });
    dugme.addEventListener('keydown', (olay) => {
      if (dugme.getAttribute('aria-disabled') === 'true') return;
      if (!listeTusu(olay, dugme) && (olay.key === 'ArrowDown' || olay.key === 'ArrowUp')) {
        olay.preventDefault();
        cipAc(dugme);
      }
    });
  }

  return {
    kapat,
    async proje(yol, zorla = false) {
      if (!zorla && yol === yetenekProjesi) return;
      if (yol !== yetenekProjesi && yetenekler?.skiller) {
        yetenekler = { ...yetenekler, skiller: yetenekler.skiller.filter(({ kaynak }) => kaynak !== 'proje') };
      }
      yetenekProjesi = yol;
      kapat();
      const sira = ++yetenekIstegi;
      const oncekiModeller = JSON.stringify(yetenekler?.modeller);
      try {
        const sorgu = yol ? '?' + new URLSearchParams({ proje: yol }) : '';
        const veri = await istek('/api/yetenekler' + sorgu);
        if (sira === yetenekIstegi) yetenekler = veri;
      } catch {
        if (sira === yetenekIstegi) yetenekler = undefined;
      }
      if (sira !== yetenekIstegi) return;
      cipleriYaz();
      if (JSON.stringify(yetenekler?.modeller) !== oncekiModeller) modellerDegisti?.();
      if (document.activeElement === giris && ifadeOku()?.tur === '/') oner();
    },
    ayarlariYaz(ayarlar) { isAyarlari = ayarlar; cipleriYaz(); },
    modeller: () => secenekler('model'),
    ayarlar() {
      const sonuc = Object.fromEntries(Object.keys(AYARLAR).flatMap((ayar) => {
        const oge = secim(ayar);
        return oge ? [[ayar, oge.id]] : [];
      }));
      if (taslakAyar.efor) sonuc.efor = taslakAyar.efor;
      return sonuc;
    },
    ekler: () => [...ekli],
    ekleriSil,
    ekleriAyarla,
    baglamlar: () => baglamli.map((x) => ({ ...x })),
    baglamEkle,
    baglamlariAyarla,
    baglamlariTemizle: () => baglamlariAyarla([]),
    taslakAyarSec(ayar, deger) {
      if (deger) taslakAyar[ayar] = deger;
      else delete taslakAyar[ayar];
      cipleriYaz();
    },
    gorseller(ekler) { return Promise.all(ekler.map(({ dosya }) => dosyayiKodla(dosya))); },
  };
}

function dosyayiKodla(dosya) {
  return new Promise((sonuc, hata) => {
    const okuyucu = new FileReader();
    okuyucu.onload = () => sonuc({ tip: dosya.type, veri: okuyucu.result.split(',')[1] });
    okuyucu.onerror = () => hata(new Error('Görsel okunamadı.'));
    okuyucu.readAsDataURL(dosya);
  });
}
