// Ekranda süren iş (bilgisayar → ekranda_yap): sunucu adım adım çalışır, panel ilerlemeyi gösterir,
// "dur" sözünü ya da Durdur düğmesini iletir ve sonucu söyler.
const BITTI = new Set(['bitti', 'soru', 'durdu', 'hata']);

/** Skydive onayı her tıklamada istenir; sesli uyarı işte bir kez, kartta her seferinde. */
export function ekranGoreviKur({ istek, soyle, doc = globalThis.document, aralikMs = 800 }) {
  let gorevId;
  let kart;
  let zamanlayici;
  let onaySoylendi = false;
  let kopuk = 0;
  let sonEsc = -Infinity;

  // Nova öndeyken iki kez Esc, diğer ekran adımlarındaki gibi durdurur.
  function escDinle(olay) {
    if (olay.key !== 'Escape' || olay.repeat) return;
    if (olay.timeStamp - sonEsc <= 1200) void dur();
    sonEsc = olay.timeStamp;
  }

  function kartiYaz(metin) {
    if (!doc?.createElement || !doc.body) return;
    if (!kart) {
      kart = doc.createElement('div');
      kart.className = 'alice-hatirlatma alice-ekran-gorevi';
      kart.setAttribute('role', 'status');
      const yazi = doc.createElement('strong');
      const durdur = doc.createElement('button');
      durdur.type = 'button';
      durdur.textContent = 'Durdur';
      durdur.addEventListener('click', () => void dur());
      kart.replaceChildren(yazi, durdur);
      doc.body.append(kart);
    }
    kart.firstChild.textContent = metin;
  }

  function bitir(mesaj) {
    clearTimeout(zamanlayici);
    gorevId = undefined;
    doc?.removeEventListener?.('keydown', escDinle, true);
    kart?.remove();
    kart = undefined;
    if (mesaj) soyle(mesaj);
  }

  async function yokla(id) {
    if (gorevId !== id) return;
    let d;
    try {
      d = await istek('/api/alice/bilgisayar', { eylem: 'ekranda_yap', islem: 'durum' });
      kopuk = 0;
    } catch {
      if (gorevId === id && ++kopuk >= 5) return bitir('Ekrandaki işin durumunu okuyamıyorum.');
    }
    if (gorevId !== id) return;
    if (d) {
      if (d.gorevId !== id) return bitir();
      if (BITTI.has(d.durum)) return bitir(d.mesaj);
      const onay = d.durum === 'onay_bekliyor';
      kartiYaz(onay ? `Skydive onayını bekliyor: ${d.mesaj}` : `Ekranda çalışıyorum: ${d.mesaj}`);
      if (onay && !onaySoylendi) {
        onaySoylendi = true;
        soyle('Skydive onayını bekliyorum.');
      }
    }
    zamanlayici = setTimeout(() => void yokla(id), aralikMs);
  }

  async function dur() {
    const id = gorevId;
    if (!id) return;
    try {
      const d = await istek('/api/alice/bilgisayar', { eylem: 'ekranda_yap', islem: 'dur' });
      if (gorevId === id) bitir(d?.mesaj || 'Durdurdum.');
    } catch {
      soyle('Durduramadım; Skydive\'da Esc\'e bas.');
    }
  }

  return {
    basladi(sonuc) {
      if (!sonuc?.gorevId || sonuc.durum !== 'calisiyor') return;
      clearTimeout(zamanlayici);
      gorevId = sonuc.gorevId;
      onaySoylendi = false;
      kopuk = 0;
      sonEsc = -Infinity;
      doc?.addEventListener?.('keydown', escDinle, true);
      kartiYaz('Ekranda çalışıyorum');
      void yokla(gorevId);
    },
    calisiyor: () => Boolean(gorevId),
    dur,
  };
}
