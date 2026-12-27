// Ekranda süren iş (bilgisayar → ekranda_yap): sunucu adım adım çalışır, panel ilerlemeyi gösterir,
// "dur" sözünü ya da Durdur düğmesini iletir ve sonucu söyler.
import { ekranKartiKur } from './ekran-karti.js';

const BITTI = new Set(['bitti', 'soru', 'durdu', 'hata']);

/** Onay uyarısı işte bir kez sesli söylenir, kartta her seferinde görünür. */
export function ekranGoreviKur({ istek, soyle, doc = globalThis.document, aralikMs = 800, kapsul = globalThis.novaKapsul }) {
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

  function kartiYaz(d) {
    if (kapsul || !doc?.createElement || !doc.body) return;
    if (!kart) {
      kart = ekranKartiKur({ istek, dur, doc });
      doc.body.append(kart.kart);
    }
    kart.yaz(d);
  }

  function bitir(mesaj) {
    clearTimeout(zamanlayici);
    gorevId = undefined;
    doc?.removeEventListener?.('keydown', escDinle, true);
    kart?.kart.remove();
    if (kapsul) void kapsul.kapat();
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
      kartiYaz(d);
      if (onay && !onaySoylendi) {
        onaySoylendi = true;
        soyle('Ekrandaki adım için onayını bekliyorum.');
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
      soyle('Durduramadım; iki kez Esc\'e bas.');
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
      if (kapsul) void kapsul.ac();
      kartiYaz({});
      void yokla(gorevId);
    },
    calisiyor: () => Boolean(gorevId),
    dur,
  };
}
