
/** Single native details dialog. This bridge changes visibility, never data. */
export function solBolumleriKur(root, options = {}) {
  const doc = root?.ownerDocument;
  const dialog = doc?.getElementById('sol-ayrinti');
  if (!root || !dialog?.showModal) return { kapat: () => false };
  const baslik = dialog.querySelector('#sol-ayrinti-baslik');
  const x = dialog.querySelector('#sol-ayrinti-kapat');
  const bolumler = new Map();
  const panolar = [...dialog.querySelectorAll('[data-sol-icerik]')];
  for (const dugme of root.querySelectorAll('.sol-bolum-dugme[data-sol-bolum]')) {
    const key = dugme.dataset.solBolum;
    const panel = panolar.find(el => el.dataset.solIcerik === key);
    const ad = doc.getElementById(dugme.getAttribute('aria-labelledby'))?.textContent;
    if (panel && ad) bolumler.set(key, {dugme,panel,ad});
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
    yaz(null);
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
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('.sol-ayrinti-ici').scrollTop = 0;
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
    yaz(null);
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
