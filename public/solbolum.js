
/** Single native details dialog. This bridge changes visibility, never data. */
const SVG_NS = 'http://www.w3.org/2000/svg';

function ikonSvg(doc, yollar) {
  const svg = doc.createElementNS?.(SVG_NS, 'svg');
  if (!svg) return null;
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const [etiket, ozellik] of yollar) {
    const parca = doc.createElementNS(SVG_NS, etiket);
    for (const [k, v] of Object.entries(ozellik)) parca.setAttribute(k, v);
    svg.append(parca);
  }
  return svg;
}

const SOL_IKONLAR = {
  oturumlar: [
    ['rect', { x: '3', y: '4', width: '18', height: '14', rx: '3.5' }],
    ['path', { d: 'M7 9.5h10M7 13.5h6' }],
  ],
  ajanlar: [
    ['circle', { cx: '12', cy: '6.5', r: '2.5' }],
    ['circle', { cx: '6.5', cy: '16.5', r: '2.5' }],
    ['circle', { cx: '17.5', cy: '16.5', r: '2.5' }],
    ['path', { d: 'M10.6 8.7 7.9 14.3M13.4 8.7l2.7 5.6M9 16.5h6' }],
  ],
  limitler: [
    ['path', { d: 'M5 18v-5M10 18V8M15 18v-8M20 18v-3' }],
  ],
};

function solIkonlariEkle(doc, bolumler) {
  for (const [key, { dugme }] of bolumler) {
    if (!SOL_IKONLAR[key] || dugme.querySelector('.sol-bolum-ikon')) continue;
    const svg = ikonSvg(doc, SOL_IKONLAR[key]);
    if (!svg) continue;
    const kutu = doc.createElement('span');
    kutu.className = 'sol-bolum-ikon';
    kutu.dataset.bolum = key;
    kutu.setAttribute('aria-hidden', 'true');
    kutu.append(svg);
    dugme.prepend(kutu);
  }
}

// Seçili dilde yazılır: Türkçesi yazılsaydı çeviri onu değiştirir, gözlemci geri yazar ve sayfa donardı.
export function limitYuzdeYazisi(yuzde) {
  if (yuzde === null) return '—';
  const yazi = `%${yuzde}`;
  return globalThis.novaDil?.cevir?.(yazi) ?? yazi;
}

function limitCubuklariniEsitle(dialog, canlandir = false) {
  const doc = dialog.ownerDocument;
  const liste = dialog.querySelector('#limit-listesi');
  if (!liste) return;
  const hareketsiz = doc.documentElement?.dataset?.hareket === 'az';
  let sira = 0;
  for (const kart of liste.querySelectorAll('.limit')) {
    const olcumler = [...kart.querySelectorAll('.limit-olcum')];
    const satirlar = [...kart.querySelectorAll('.limit-pencere-ayrinti > div')];
    satirlar.forEach((satir, idx) => {
      const dd = satir.querySelector('dd');
      const dt = satir.querySelector('dt');
      const olcum = olcumler[idx];
      if (!dd || !dt) return;
      const ham = Number(olcum?.getAttribute('aria-valuenow'));
      const degerMetni = dd.querySelector('span')?.textContent || '';
      const esles = /%(\d+)|(\d+)%/.exec(degerMetni);
      const yuzde = Number.isFinite(ham) && olcum && !olcum.hidden
        ? Math.round(Math.max(0, Math.min(100, ham)))
        : (esles ? Number(esles[1] ?? esles[2]) : null);
      const seviye = yuzde === null ? 'normal' : yuzde >= 95 ? 'hata' : yuzde >= 80 ? 'uyari' : 'normal';

      let yuzdeEl = satir.querySelector('.nova-limit-yuzde');
      if (!yuzdeEl) {
        yuzdeEl = doc.createElement('span');
        yuzdeEl.className = 'nova-limit-yuzde';
        dt.after(yuzdeEl);
      }
      const hedefYuzde = limitYuzdeYazisi(yuzde);
      if (yuzdeEl.textContent !== hedefYuzde) yuzdeEl.textContent = hedefYuzde;
      if (yuzdeEl.dataset.seviye !== seviye) yuzdeEl.dataset.seviye = seviye;

      let cubuk = satir.querySelector('.nova-limit-cubuk');
      if (!cubuk) {
        cubuk = doc.createElement('div');
        cubuk.className = 'nova-limit-cubuk';
        cubuk.setAttribute('aria-hidden', 'true');
        const dolgu = doc.createElement('i');
        dolgu.className = 'nova-limit-dolgu';
        cubuk.append(dolgu);
        dd.before(cubuk);
      }
      const dolgu = cubuk.querySelector('.nova-limit-dolgu');
      const oran = yuzde === null ? 0 : yuzde / 100;
      if (dolgu.dataset.seviye !== seviye) dolgu.dataset.seviye = seviye;
      const oranYazi = String(oran);
      if (dolgu.style.getPropertyValue('--oran') !== oranYazi) dolgu.style.setProperty('--oran', oranYazi);
      if (canlandir && !hareketsiz && dolgu.animate) {
        dolgu.animate(
          [{ transform: 'scaleX(0)' }, { transform: `scaleX(${oran})` }],
          { duration: 540, delay: 60 + sira * 55, fill: 'backwards', easing: 'cubic-bezier(.32,.72,0,1)' },
        );
      }
      sira++;
    });
  }
}

export function solBolumleriKur(root, options = {}) {
  const doc = root?.ownerDocument;
  const dialog = doc?.getElementById('sol-ayrinti');
  if (!root || !dialog?.showModal) return { kapat: () => false };
  const baslik = dialog.querySelector('#sol-ayrinti-baslik');
  const x = dialog.querySelector('#sol-ayrinti-kapat');
  const ust = dialog.querySelector('.sol-ayrinti-ust');
  const geri = dialog.querySelector('.sol-ayrinti-geri');
  if (ust && geri) {
    geri.textContent = '‹ Geri';
    ust.prepend(geri);
  }
  const bolumler = new Map();
  const panolar = [...dialog.querySelectorAll('[data-sol-icerik]')];
  for (const dugme of root.querySelectorAll('.sol-bolum-dugme[data-sol-bolum]')) {
    const key = dugme.dataset.solBolum;
    const panel = panolar.find(el => el.dataset.solIcerik === key);
    const ad = doc.getElementById(dugme.getAttribute('aria-labelledby'))?.textContent;
    if (panel && ad) bolumler.set(key, {dugme,panel,ad});
  }
  solIkonlariEkle(doc, bolumler);
  const limitListe = dialog.querySelector('#limit-listesi');
  let limitGozlemci = null;
  const limitGozlemAyar = { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-valuenow', 'hidden'] };
  const limitleriEsitle = (canlandir = false) => {
    limitGozlemci?.disconnect();
    try { limitCubuklariniEsitle(dialog, canlandir); }
    finally { if (limitListe) limitGozlemci?.observe(limitListe, limitGozlemAyar); }
  };
  if (limitListe && typeof MutationObserver !== 'undefined') {
    limitGozlemci = new MutationObserver(() => limitleriEsitle(false));
    limitGozlemci.observe(limitListe, limitGozlemAyar);
  }
  let aktif = null;
  let oncekiOdak = null;
  const yaz = (key) => {
    for (const [ad, {dugme,panel}] of bolumler) {
      const acik = ad === key;
      dugme.setAttribute('aria-expanded', String(acik));
      panel.hidden = !acik;
    }
  };
  const gecerliOdak = (el) => el?.isConnected && !el.closest('[hidden], [inert]') && el.getClientRects().length;
  const kapat = (geriDon = true) => {
    if (!dialog.open) return false;
    const odak = oncekiOdak;
    aktif = null;
    oncekiOdak = null;
    for (const { dugme } of bolumler.values()) dugme.setAttribute('aria-expanded', 'false');
    dialog.close();
    if (geriDon && gecerliOdak(odak)) odak.focus({preventScroll:true});
    return true;
  };
  const ac = (key, onceki = doc.activeElement) => {
    const secim = bolumler.get(key);
    if (!secim) return false;
    if (!dialog.open && doc.querySelector('dialog[open]:not(#sol-ayrinti)')) return false;
    if (!dialog.open) oncekiOdak = onceki;
    aktif = key;
    yaz(key);
    baslik.textContent = secim.ad;
    const yeniAcildi = !dialog.open;
    if (yeniAcildi) dialog.showModal();
    globalThis.__novaAcilis?.origin?.(dialog, secim.dugme);
    dialog.querySelector('.sol-ayrinti-ici').scrollTop = 0;
    if (key === 'limitler') limitleriEsitle(true);
    if (key === 'ajanlar') {
      for (const adEl of secim.panel.querySelectorAll('.ajan-ad')) {
        if (adEl.textContent === 'CLAUDE') adEl.textContent = 'Claude';
        else if (adEl.textContent === 'GEMINI') adEl.textContent = 'Gemini';
      }
    }
    globalThis.__novaAcilis?.basamak?.(secim.panel, key === 'oturumlar' ? '.oturumlar-liste > li' : key === 'limitler' ? '.limit' : '.ajan-kart');
    x?.focus({preventScroll:true});
    return true;
  };
  for (const [key, {dugme}] of bolumler) dugme.addEventListener('click', () => ac(key, dugme));
  dialog.querySelectorAll('[data-sol-kapat]').forEach((el) => el.addEventListener('click', () => kapat()));
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); kapat(); });
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return;
    const kutu = dialog.getBoundingClientRect();
    if (e.clientX < kutu.left || e.clientX > kutu.right || e.clientY < kutu.top || e.clientY > kutu.bottom) kapat();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    aktif = null;
    oncekiOdak = null;
    for (const { dugme } of bolumler.values()) dugme.setAttribute('aria-expanded', 'false');
  });

  doc.addEventListener('alice-panel-gorunum', (olay) => {
    const d = olay.detail;
    if (!d || !['ac','kapat','oku'].includes(d.eylem)) return;
    if (d.bolum === 'sohbet' && options.sohbet) {
      if (d.eylem === 'ac') {
        if (options.sohbet.mumkun()) { kapat(false); options.sohbet.ac(); }
      }
      if (d.eylem === 'kapat') options.sohbet.kapat();
      d.acik = options.sohbet.acik();
      d.uygulandi = true;
      return;
    }
    if (!bolumler.has(d.bolum)) return;
    if (d.eylem === 'ac') ac(d.bolum);
    if (d.eylem === 'kapat' && aktif === d.bolum) kapat();
    d.acik = Boolean(dialog.open && aktif === d.bolum);
    d.uygulandi = true;
  });
  return { kapat };
}
