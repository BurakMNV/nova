'use strict';

// Hide window to tray by default so state/scroll/composer survive; fall back to destroy when memory limit is exceeded or hide is unavailable.
const TEPSI_BELLEK_SINIRI_KB = 450 * 1024;

// Hatırlatmayı sayfa gösterir: bekleyen varsa ya da sayfa yanıt vermezse pencere gizli yaşar.
async function bekleyenYoksaKapat(pencere) {
  try {
    const bekleyen = await pencere.webContents.executeJavaScript('window.novaBekleyenVarMi?.()');
    if (bekleyen === false && !pencere.isDestroyed() && !pencere.isVisible()) pencere.destroy();
  } catch { /* yanıt yoksa kapatma */ }
}

function pencereyiTepsiyeGonder(pencere, tepsiyiHazirla, { bellekKb = 0, sinirKb = TEPSI_BELLEK_SINIRI_KB } = {}) {
  if (!pencere || pencere.isDestroyed() || !tepsiyiHazirla()) return false;
  if (typeof pencere.hide === 'function' && (!bellekKb || bellekKb <= sinirKb)) {
    pencere.hide();
  } else if (typeof pencere.destroy === 'function') {
    if (typeof pencere.hide === 'function' && typeof pencere.webContents?.executeJavaScript === 'function') {
      pencere.hide();
      void bekleyenYoksaKapat(pencere);
    } else {
      pencere.destroy();
    }
  }
  return true;
}

module.exports = { TEPSI_BELLEK_SINIRI_KB, pencereyiTepsiyeGonder };
