// Nova Ctrl+F sohbet içi arama çubuğu.
// Yalnız sohbet açıkken etkinleşir; kapalıyken tarayıcının kendi Ctrl+F davranışına karışmaz.
// Kapalı/katlanmış adımlardaki (data-ic, <details>, tembel araç/rapor) eşleşmeleri bulup açar;
// akan yanıtlarda DOM'u bozmadan eşleşmeleri tazeler.

import { turkceSadelestir } from './arama.js';

const ATLA_ETIKETLER = new Set(['SCRIPT', 'STYLE', 'BUTTON', 'INPUT', 'TEXTAREA', 'SELECT', 'SVG', 'NOSCRIPT']);
const AKIS_BEKLEME_MS = 60;

/**
 * Türkçe harf ve büyük/küçük harf duyarsız, özgün UTF-16 konumlarını koruyan eşleştirici.
 * Örn. "isik" sorgusu "IŞIK" içinde { bas: 0, son: 4 } döndürür.
 */
export function metinEslestir(metin, sorgu) {
  const aranan = turkceSadelestir(sorgu);
  if (!aranan || !metin) return [];
  const kaynak = String(metin);
  const katli = [];
  const baslar = [];
  const bitisler = [];
  for (let i = 0; i < kaynak.length;) {
    const cp = kaynak.codePointAt(i);
    const boy = cp > 0xffff ? 2 : 1;
    const parca = kaynak.slice(i, i + boy);
    const sade = turkceSadelestir(parca);
    if (sade) {
      for (let k = 0; k < sade.length; k++) {
        katli.push(sade[k]);
        baslar.push(i);
        bitisler.push(i + boy);
      }
    } else if (bitisler.length) {
      bitisler[bitisler.length - 1] = i + boy;
    }
    i += boy;
  }
  const samanlik = katli.join('');
  if (samanlik.length < aranan.length) return [];
  const sonuclar = [];
  let konum = 0;
  while (konum <= samanlik.length - aranan.length) {
    const idx = samanlik.indexOf(aranan, konum);
    if (idx === -1) break;
    sonuclar.push({ bas: baslar[idx], son: bitisler[idx + aranan.length - 1] });
    konum = idx + aranan.length;
  }
  return sonuclar;
}

function tembelAracMetni(olay) {
  if (!olay) return '';
  const parcalar = [];
  if (olay.arac) {
    const { girdi, cikti } = olay.arac;
    if (girdi !== undefined && girdi !== '') {
      parcalar.push(typeof girdi === 'string' ? girdi : JSON.stringify(girdi));
    }
    if (cikti !== undefined && cikti !== '') {
      parcalar.push(typeof cikti === 'string' ? cikti : JSON.stringify(cikti));
    }
  }
  if (olay.fark) parcalar.push(String(olay.fark));
  return parcalar.join('\n');
}

function atlanacakDugumMu(dugum) {
  let cur = dugum;
  while (cur) {
    if (cur.nodeType === 1) {
      if (ATLA_ETIKETLER.has(cur.tagName)) return true;
      const cls = cur.className;
      if (typeof cls === 'string' && (
        cls.includes('sohbet-tur-alt') ||
        cls.includes('sohbet-kod-kopyala') ||
        cls.includes('sohbet-karar') ||
        cls.includes('sohbet-ara-cubuk')
      )) return true;
    }
    cur = cur.parentNode;
  }
  return false;
}

function metinDugumleriniTopla(kok, sonuc) {
  if (!kok || kok.hidden) return;
  const yigin = [kok];
  while (yigin.length) {
    const cur = yigin.pop();
    if (!cur) continue;
    if (cur.nodeType === 3) {
      if (cur.nodeValue && !atlanacakDugumMu(cur.parentNode)) sonuc.push(cur);
      continue;
    }
    if (cur.nodeType === 1) {
      if (ATLA_ETIKETLER.has(cur.tagName)) continue;
      if (cur.hidden) continue;
      const cls = typeof cur.className === 'string' ? cur.className : '';
      if (cls.includes('sohbet-tur-alt') || cls.includes('sohbet-kod-kopyala') || cls.includes('sohbet-karar') || cls.includes('sohbet-ara-cubuk')) {
        continue;
      }
      const cocuklar = cur.childNodes;
      if (cocuklar) {
        for (let i = cocuklar.length - 1; i >= 0; i--) {
          yigin.push(cocuklar[i]);
        }
      }
    }
  }
}

function cubuguKur(cubuk, belge) {
  if (cubuk.querySelector('#sohbet-ara-giris')) return;
  cubuk.replaceChildren();

  const giris = belge.createElement('input');
  giris.id = 'sohbet-ara-giris';
  giris.className = 'sohbet-ara-giris';
  giris.type = 'search';
  giris.placeholder = 'Sohbette ara…';
  giris.setAttribute('aria-label', 'Sohbette ara');
  giris.autocomplete = 'off';
  giris.spellcheck = false;

  const sayac = belge.createElement('span');
  sayac.id = 'sohbet-ara-sayac';
  sayac.className = 'sohbet-ara-sayac';
  sayac.setAttribute('role', 'status');
  sayac.setAttribute('aria-live', 'polite');

  const dugmeOlustur = (id, sinif, etiket, ipucu, yolD) => {
    const d = belge.createElement('button');
    d.id = id;
    d.type = 'button';
    d.className = sinif;
    d.setAttribute('aria-label', etiket);
    d.title = ipucu;
    if (typeof belge.createElementNS === 'function') {
      const svg = belge.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 16 16');
      svg.setAttribute('aria-hidden', 'true');
      const yol = belge.createElementNS('http://www.w3.org/2000/svg', 'path');
      yol.setAttribute('d', yolD);
      svg.append(yol);
      d.append(svg);
    } else {
      d.textContent = etiket;
    }
    return d;
  };

  const onceki = dugmeOlustur('sohbet-ara-onceki', 'pano-dugme sohbet-ara-yon', 'Önceki eşleşme', 'Önceki (Shift+Enter)', 'M3.5 10 8 5.5 12.5 10');
  const sonraki = dugmeOlustur('sohbet-ara-sonraki', 'pano-dugme sohbet-ara-yon', 'Sonraki eşleşme', 'Sonraki (Enter)', 'M3.5 6 8 10.5 12.5 6');
  const kapat = dugmeOlustur('sohbet-ara-kapat', 'kapat sohbet-ara-kapat', 'Sohbet aramasını kapat', 'Kapat (Esc)', 'M4.5 4.5l7 7m0-7-7 7');

  cubuk.append(giris, sayac, onceki, sonraki, kapat);
}

/**
 * Açık sohbette Ctrl+F aramasını kurar.
 */
export function sohbetAraKur({
  panel,
  kaydir,
  icerik,
  serit,
  gunluk,
  todo,
  cubuk,
  tetik,
  acikMi = () => Boolean(panel && !panel.hidden),
  belge = typeof document !== 'undefined' ? document : undefined,
} = {}) {
  if (!panel || !icerik || !cubuk || !belge) {
    return { ac() {}, kapat() {}, acikMi: () => false, yenile() {}, yik() {} };
  }

  cubuguKur(cubuk, belge);
  const giris = cubuk.querySelector('#sohbet-ara-giris');
  const sayac = cubuk.querySelector('#sohbet-ara-sayac');
  const oncekiDugme = cubuk.querySelector('#sohbet-ara-onceki');
  const sonrakiDugme = cubuk.querySelector('#sohbet-ara-sonraki');
  const kapatDugme = cubuk.querySelector('#sohbet-ara-kapat');

  let cubukAcik = false;
  let aktifSira = -1;
  let eslesmeler = [];
  let yenileZamanlayici;
  const otomatikAcilanSatirlar = new Set();
  const otomatikAcilanDetaylar = new Set();

  const seritKoku = () => serit || kaydir?.querySelector?.('.sohbet-serit') || null;

  function izleriTemizle() {
    const ebeveynler = new Set();
    for (const kok of [icerik, seritKoku(), gunluk, todo]) {
      if (!kok?.querySelectorAll) continue;
      const izler = [...kok.querySelectorAll('mark.sohbet-ara-iz')];
      for (const iz of izler) {
        const ust = iz.parentNode;
        if (!ust) continue;
        ust.replaceChild(belge.createTextNode(iz.textContent || ''), iz);
        ebeveynler.add(ust);
      }
    }
    for (const ust of ebeveynler) {
      ust.normalize?.();
    }
    eslesmeler = [];
  }

  function acilanlariGeriKapat(korunacakSatirlar, korunacakDetaylar) {
    for (const satir of [...otomatikAcilanSatirlar]) {
      if (!korunacakSatirlar?.has(satir)) {
        satir.removeAttribute?.('data-arama-acik');
        otomatikAcilanSatirlar.delete(satir);
      }
    }
    for (const detay of [...otomatikAcilanDetaylar]) {
      if (!korunacakDetaylar?.has(detay)) {
        detay.open = false;
        otomatikAcilanDetaylar.delete(detay);
      }
    }
  }

  function tembelDetaylariHazirla(sorgu) {
    const temiz = turkceSadelestir(sorgu);
    if (!temiz) return;
    for (const kok of [icerik, seritKoku()]) {
      if (!kok?.querySelectorAll) continue;
      const detaylar = kok.querySelectorAll('details');
      for (const detay of detaylar) {
        if (detay.open) continue;
        let eslesti = false;
        const satir = detay.closest?.('.sohbet-olay');
        if (detay.className?.includes('sohbet-arac') && satir?.olay) {
          eslesti = turkceSadelestir(tembelAracMetni(satir.olay)).includes(temiz);
        } else if (typeof detay.__aramaIcerik === 'string') {
          eslesti = turkceSadelestir(detay.__aramaIcerik).includes(temiz);
        }
        if (eslesti) {
          otomatikAcilanDetaylar.add(detay);
          detay.open = true;
          // Tembel gövdeyi aynı adımda oluştur ki tarama hemen eşleşmeleri bulsun.
          detay.dispatchEvent?.(new Event('toggle'));
        }
      }
    }
  }

  function katlanmisUstleriAc(dugum, satirKumesi, detayKumesi) {
    let cur = dugum?.parentNode;
    let ozetIcinde = false;
    while (cur && cur !== panel) {
      if (cur.nodeType === 1) {
        if (cur.tagName === 'SUMMARY') {
          ozetIcinde = true;
        } else if (cur.tagName === 'DETAILS') {
          if (!ozetIcinde) {
            if (!cur.open) {
              otomatikAcilanDetaylar.add(cur);
              cur.open = true;
              cur.dispatchEvent?.(new Event('toggle'));
            }
            if (otomatikAcilanDetaylar.has(cur)) detayKumesi.add(cur);
          }
          ozetIcinde = false;
        }
        if (cur.className?.includes?.('sohbet-olay') && cur.hasAttribute?.('data-ic')) {
          const ayrintiAcik = panel.hasAttribute?.('data-ayrinti');
          const turAcik = cur.hasAttribute?.('data-tur-acik');
          if (!ayrintiAcik && !turAcik) {
            cur.setAttribute('data-arama-acik', '');
            otomatikAcilanSatirlar.add(cur);
            satirKumesi.add(cur);
          } else if (otomatikAcilanSatirlar.has(cur)) {
            satirKumesi.add(cur);
          }
        }
      }
      cur = cur.parentNode;
    }
  }

  function sayaciYaz(sorgu) {
    const bosSorgu = !String(sorgu || '').trim();
    if (bosSorgu) {
      sayac.textContent = '';
      delete sayac.dataset.bos;
      oncekiDugme.disabled = true;
      sonrakiDugme.disabled = true;
      return;
    }
    const toplam = eslesmeler.length;
    if (!toplam) {
      sayac.textContent = '0/0';
      sayac.dataset.bos = 'true';
      oncekiDugme.disabled = true;
      sonrakiDugme.disabled = true;
      return;
    }
    delete sayac.dataset.bos;
    sayac.textContent = `${aktifSira + 1}/${toplam}`;
    oncekiDugme.disabled = false;
    sonrakiDugme.disabled = false;
  }

  function etkinIsaretle(yeniSira, { kaydirilsin = true } = {}) {
    if (!eslesmeler.length) {
      aktifSira = -1;
      return;
    }
    if (aktifSira >= 0 && eslesmeler[aktifSira]) {
      delete eslesmeler[aktifSira].dataset.etkin;
    }
    aktifSira = ((yeniSira % eslesmeler.length) + eslesmeler.length) % eslesmeler.length;
    const hedef = eslesmeler[aktifSira];
    hedef.dataset.etkin = 'true';

    // Kullanıcı arama sürerken bir adımı elle kapattıysa geçerken tekrar aç.
    let cur = hedef.parentNode;
    while (cur && cur !== panel) {
      if (cur.nodeType === 1) {
        if (cur.tagName === 'DETAILS' && !cur.open) {
          otomatikAcilanDetaylar.add(cur);
          cur.open = true;
        }
        if (cur.className?.includes?.('sohbet-olay') && cur.hasAttribute?.('data-ic') && !panel.hasAttribute?.('data-ayrinti') && !cur.hasAttribute?.('data-tur-acik')) {
          cur.setAttribute('data-arama-acik', '');
          otomatikAcilanSatirlar.add(cur);
        }
      }
      cur = cur.parentNode;
    }

    if (kaydirilsin && typeof hedef.scrollIntoView === 'function') {
      const hareketAz = belge.documentElement?.dataset?.hareket === 'az';
      hedef.scrollIntoView({ block: 'center', behavior: hareketAz ? 'instant' : 'smooth' });
    }
  }

  function tara(sorgu, { siraKoru = false, kaydirilsin = true } = {}) {
    const oncekiSira = aktifSira;
    izleriTemizle();

    const temiz = String(sorgu || '').trim();
    if (!temiz) {
      acilanlariGeriKapat();
      aktifSira = -1;
      sayaciYaz('');
      return 0;
    }

    tembelDetaylariHazirla(temiz);

    const dugumler = [];
    metinDugumleriniTopla(todo && !todo.closest?.('[hidden]') ? todo : null, dugumler);
    metinDugumleriniTopla(seritKoku(), dugumler);
    metinDugumleriniTopla(gunluk, dugumler);
    metinDugumleriniTopla(icerik, dugumler);

    const satirKumesi = new Set();
    const detayKumesi = new Set();

    for (const metinDugumu of dugumler) {
      const yazi = metinDugumu.nodeValue || '';
      const araliklar = metinEslestir(yazi, temiz);
      if (!araliklar.length) continue;

      katlanmisUstleriAc(metinDugumu, satirKumesi, detayKumesi);

      const parca = belge.createDocumentFragment();
      let son = 0;
      for (const { bas, son: bitis } of araliklar) {
        if (bas > son) parca.append(belge.createTextNode(yazi.slice(son, bas)));
        const mark = belge.createElement('mark');
        mark.className = 'sohbet-ara-iz';
        mark.textContent = yazi.slice(bas, bitis);
        eslesmeler.push(mark);
        parca.append(mark);
        son = bitis;
      }
      if (son < yazi.length) parca.append(belge.createTextNode(yazi.slice(son)));
      metinDugumu.parentNode?.replaceChild(parca, metinDugumu);
    }

    acilanlariGeriKapat(satirKumesi, detayKumesi);

    if (!eslesmeler.length) {
      aktifSira = -1;
      sayaciYaz(temiz);
      return 0;
    }

    const hedefSira = siraKoru && oncekiSira >= 0
      ? Math.min(oncekiSira, eslesmeler.length - 1)
      : 0;
    etkinIsaretle(hedefSira, { kaydirilsin });
    sayaciYaz(temiz);
    return eslesmeler.length;
  }

  function git(adim) {
    if (!eslesmeler.length) return;
    etkinIsaretle(aktifSira + adim, { kaydirilsin: true });
    sayaciYaz(giris.value);
  }

  function ac(baslangicMetni) {
    if (!acikMi()) return false;
    cubukAcik = true;
    cubuk.hidden = false;
    if (typeof baslangicMetni === 'string') {
      giris.value = baslangicMetni;
    }
    giris.focus({ preventScroll: true });
    giris.select?.();
    tara(giris.value, { siraKoru: false, kaydirilsin: true });
    return true;
  }

  function kapat({ odakla = true } = {}) {
    clearTimeout(yenileZamanlayici);
    yenileZamanlayici = undefined;
    if (!cubukAcik && cubuk.hidden) return false;
    cubukAcik = false;
    cubuk.hidden = true;
    izleriTemizle();
    acilanlariGeriKapat();
    aktifSira = -1;
    sayaciYaz('');
    if (odakla && acikMi()) {
      kaydir?.focus?.({ preventScroll: true });
    }
    return true;
  }

  function yenile({ akis = false } = {}) {
    if (!cubukAcik || !acikMi()) return;
    if (!String(giris.value || '').trim()) return;
    if (yenileZamanlayici) return;
    const calistir = () => {
      yenileZamanlayici = undefined;
      if (!cubukAcik || !acikMi()) return;
      tara(giris.value, { siraKoru: true, kaydirilsin: false });
    };
    if (akis) {
      yenileZamanlayici = setTimeout(calistir, AKIS_BEKLEME_MS);
    } else {
      calistir();
    }
  }

  function onInput(olay) {
    if (olay?.isComposing) return;
    tara(giris.value, { siraKoru: false, kaydirilsin: true });
  }

  function onGirisKeydown(olay) {
    if (olay.isComposing) return;
    if (olay.key === 'Enter') {
      olay.preventDefault();
      olay.stopPropagation();
      git(olay.shiftKey ? -1 : 1);
    } else if (olay.key === 'Escape') {
      olay.preventDefault();
      olay.stopPropagation();
      kapat({ odakla: true });
    }
  }

  function onGlobalKeydown(olay) {
    if (olay.defaultPrevented || olay.isComposing) return;
    const fTusu = olay.key?.toLowerCase() === 'f';
    if (fTusu && (olay.ctrlKey || olay.metaKey) && !olay.altKey && !olay.shiftKey) {
      // Sohbet açık değilse tarayıcının kendi Ctrl+F davranışına kesinlikle karışma.
      if (!acikMi()) return;
      // Üstte açık bir modal diyalog varsa sohbet aramasını açma.
      if (belge.querySelector?.('dialog[open]')) return;
      olay.preventDefault();
      olay.stopPropagation();
      ac();
      return;
    }
    if (olay.key === 'Escape' && cubukAcik) {
      olay.preventDefault();
      olay.stopPropagation();
      kapat({ odakla: true });
    }
  }

  function onSohbetGuncellendi(olay) {
    if (!cubukAcik) return;
    yenile({ akis: Boolean(olay?.detail?.akis) });
  }

  function onOncekiClick() { git(-1); giris.focus({ preventScroll: true }); }
  function onSonrakiClick() { git(1); giris.focus({ preventScroll: true }); }
  function onKapatClick() { kapat({ odakla: true }); }
  function onTetikClick() { ac(); }

  giris.addEventListener('input', onInput);
  giris.addEventListener('keydown', onGirisKeydown);
  oncekiDugme.addEventListener('click', onOncekiClick);
  sonrakiDugme.addEventListener('click', onSonrakiClick);
  kapatDugme.addEventListener('click', onKapatClick);
  tetik?.addEventListener('click', onTetikClick);
  panel.addEventListener('sohbet:guncellendi', onSohbetGuncellendi);
  belge.addEventListener('keydown', onGlobalKeydown);

  return {
    ac,
    kapat,
    acikMi: () => cubukAcik && !cubuk.hidden,
    git,
    tara,
    yenile,
    durum: () => ({
      acik: cubukAcik,
      toplam: eslesmeler.length,
      sira: aktifSira,
      sayac: sayac.textContent || '',
    }),
    yik() {
      kapat({ odakla: false });
      giris.removeEventListener('input', onInput);
      giris.removeEventListener('keydown', onGirisKeydown);
      oncekiDugme.removeEventListener('click', onOncekiClick);
      sonrakiDugme.removeEventListener('click', onSonrakiClick);
      kapatDugme.removeEventListener('click', onKapatClick);
      tetik?.removeEventListener('click', onTetikClick);
      panel.removeEventListener('sohbet:guncellendi', onSohbetGuncellendi);
      belge.removeEventListener('keydown', onGlobalKeydown);
    },
  };
}
