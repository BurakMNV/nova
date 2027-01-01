// Panelin mevcut açılır menü (.apple-sec-menu / .apple-sec-oge) bileşeni için ortak denetleyici.
// Klavyeyle açılır/gezilir, Esc kapatır ve odağı tetik düğmeye döndürür. Kullanıcı metni yalnız textContent ile yazılır.

let acikMenu = null;

export function acikMenuyuKapat(odakDondur = false) {
  if (acikMenu) acikMenu.kapat(odakDondur);
}

export function acilirMenuKur({ kapsayici, id, etiket = 'İşlemler' }) {
  const kok = kapsayici || document.body;
  const menu = document.createElement('div');
  menu.className = 'apple-sec-menu';
  menu.id = id;
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', etiket);
  menu.hidden = true;
  kok.append(menu);

  let aktifTetik = null;
  let dugmeler = [];
  let temizlikler = [];

  function temizle() {
    for (const fn of temizlikler.splice(0)) fn();
  }

  function konumla(tetik) {
    const tr = tetik.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const sinir = kok.tagName === 'DIALOG'
      ? kok.getBoundingClientRect()
      : { left: 0, top: 0, right: vw, bottom: vh, width: vw, height: vh };
    const minW = Math.max(180, Math.min(260, sinir.width - 24));
    menu.style.minWidth = minW + 'px';
    menu.style.maxWidth = Math.max(180, sinir.width - 24) + 'px';
    // Açılış dönüşümü menünün görünen kenarını oynatır. Konumu aynı kapsamdaki sabit başlangıçtan ölç.
    const isaret = document.createElement('span');
    Object.assign(isaret.style, { position: getComputedStyle(menu).position, top: '0', left: '0', visibility: 'hidden' });
    kok.append(isaret);
    const temel = isaret.getBoundingClientRect();
    isaret.remove();
    const mw = menu.offsetWidth || minW;
    const mh = menu.offsetHeight || Math.max(56, dugmeler.length * 46 + 12);
    const alttaYer = sinir.bottom - tr.bottom - 12;
    const ustte = alttaYer < mh && (tr.top - sinir.top) > mh + 12;
    const hedefTop = ustte
      ? Math.max(sinir.top + 10, tr.top - mh - 6)
      : Math.min(sinir.bottom - mh - 10, tr.bottom + 6);
    const hedefLeft = Math.max(sinir.left + 12, Math.min(sinir.right - mw - 12, tr.right - mw));
    menu.style.top = Math.round(hedefTop - temel.top) + 'px';
    menu.style.left = Math.round(hedefLeft - temel.left) + 'px';
    menu.style.right = 'auto';
    const yatay = (tr.left + tr.right) / 2 < hedefLeft + mw / 2 ? 'left' : 'right';
    menu.style.transformOrigin = `${ustte ? 'bottom' : 'top'} ${yatay}`;
  }

  function etkinDugmeler() {
    return dugmeler.filter((b) => !b.disabled && !b.hidden);
  }

  function kapat(odakDondur = false) {
    if (menu.hidden) return;
    temizle();
    menu.hidden = true;
    const onceki = aktifTetik;
    aktifTetik = null;
    if (acikMenu === api) acikMenu = null;
    if (onceki) {
      onceki.setAttribute('aria-expanded', 'false');
      if (odakDondur && onceki.isConnected) onceki.focus({ preventScroll: true });
    }
  }

  function ac(tetik, ogeler, { sonOdak = false } = {}) {
    if (acikMenu && acikMenu !== api) acikMenu.kapat(false);
    if (!menu.hidden && aktifTetik === tetik) {
      kapat(true);
      return;
    }
    temizle();
    aktifTetik = tetik;
    menu.replaceChildren();
    dugmeler = [];

    for (const oge of ogeler) {
      if (!oge) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'apple-sec-oge';
      btn.setAttribute('role', 'menuitem');
      btn.textContent = oge.ad;
      if (oge.ipucu) btn.title = oge.ipucu;
      if (oge.tehlike) btn.dataset.tehlike = 'true';
      if (oge.onay) btn.dataset.onay = 'true';
      if (oge.pasif) btn.disabled = true;
      btn.addEventListener('click', (olay) => {
        olay.stopPropagation();
        const sonuc = oge.tikla?.(btn, api);
        if (sonuc !== 'acik-kal') kapat(sonuc === 'odak-dondur');
      });
      menu.append(btn);
      dugmeler.push(btn);
    }

    if (!dugmeler.length) {
      aktifTetik = null;
      return;
    }

    tetik.setAttribute('aria-controls', menu.id);
    tetik.setAttribute('aria-expanded', 'true');
    menu.hidden = false;
    acikMenu = api;
    konumla(tetik);

    const etkin = etkinDugmeler();
    (sonOdak ? etkin.at(-1) : etkin[0])?.focus({ preventScroll: true });

    const disTikla = (olay) => {
      if (!menu.contains(olay.target) && !tetik.contains(olay.target)) kapat(false);
    };
    const boyutDegisti = () => kapat(false);
    const kaydir = (olay) => {
      if (olay.target !== menu && !menu.contains(olay.target)) kapat(false);
    };
    document.addEventListener('pointerdown', disTikla, true);
    window.addEventListener('resize', boyutDegisti);
    kok.addEventListener('scroll', kaydir, true);
    temizlikler.push(
      () => document.removeEventListener('pointerdown', disTikla, true),
      () => window.removeEventListener('resize', boyutDegisti),
      () => kok.removeEventListener('scroll', kaydir, true),
    );
  }

  menu.addEventListener('keydown', (olay) => {
    const etkin = etkinDugmeler();
    const idx = etkin.indexOf(document.activeElement);
    if (olay.key === 'Escape') {
      olay.preventDefault();
      olay.stopPropagation();
      kapat(true);
    } else if (olay.key === 'ArrowDown' && etkin.length) {
      olay.preventDefault();
      etkin[(idx + 1) % etkin.length]?.focus();
    } else if (olay.key === 'ArrowUp' && etkin.length) {
      olay.preventDefault();
      etkin[(idx - 1 + etkin.length) % etkin.length]?.focus();
    } else if (olay.key === 'Home' && etkin.length) {
      olay.preventDefault();
      etkin[0]?.focus();
    } else if (olay.key === 'End' && etkin.length) {
      olay.preventDefault();
      etkin.at(-1)?.focus();
    } else if (olay.key === 'Tab') {
      kapat(false);
    }
  });

  if (kok.tagName === 'DIALOG') {
    kok.addEventListener('cancel', (olay) => {
      if (!menu.hidden) {
        olay.preventDefault();
        kapat(true);
      }
    });
    kok.addEventListener('close', () => kapat(false));
  }

  function bagla(tetik, ogelerAl) {
    tetik.setAttribute('aria-haspopup', 'menu');
    tetik.setAttribute('aria-expanded', 'false');
    tetik.setAttribute('aria-controls', menu.id);
    tetik.addEventListener('click', (olay) => {
      olay.stopPropagation();
      ac(tetik, ogelerAl());
    });
    tetik.addEventListener('keydown', (olay) => {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(olay.key)) {
        olay.preventDefault();
        olay.stopPropagation();
        ac(tetik, ogelerAl(), { sonOdak: olay.key === 'ArrowUp' });
      }
    });
  }

  const api = {
    el: menu,
    ac,
    kapat,
    bagla,
    acikMi: () => !menu.hidden,
  };
  return api;
}
