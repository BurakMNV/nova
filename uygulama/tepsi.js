'use strict';

// Hide window to tray by default so state/scroll/composer survive; fall back to destroy when memory limit is exceeded or hide is unavailable.
const TEPSI_BELLEK_SINIRI_KB = 450 * 1024;

function pencereyiTepsiyeGonder(pencere, tepsiyiHazirla, { bellekKb = 0, sinirKb = TEPSI_BELLEK_SINIRI_KB } = {}) {
  if (!pencere || pencere.isDestroyed() || !tepsiyiHazirla()) return false;
  if (typeof pencere.hide === 'function' && (!bellekKb || bellekKb <= sinirKb)) {
    pencere.hide();
  } else if (typeof pencere.destroy === 'function') {
    pencere.destroy();
  }
  return true;
}

module.exports = { TEPSI_BELLEK_SINIRI_KB, pencereyiTepsiyeGonder };
