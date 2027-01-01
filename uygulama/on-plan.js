'use strict';

// Aynı fiziksel piksel uzayında karşılaştır. Dış çerçeve büyütülmüş
// pencerelerde de monitörü örttüğü için yalnız istemci alanına bakılır.
function denetimKur() {
  const user = require('koffi').load('user32.dll');
  const on = user.func('uintptr_t GetForegroundWindow()');
  const sinif = user.func('int GetClassNameW(uintptr_t, void *, int)');
  const alan = user.func('int GetClientRect(uintptr_t, void *)');
  const konum = user.func('int ClientToScreen(uintptr_t, void *)');
  const monitor = user.func('uintptr_t MonitorFromWindow(uintptr_t, uint32_t)');
  const bilgi = user.func('int GetMonitorInfoW(uintptr_t, void *)');
  const ad = Buffer.alloc(256), r = new Int32Array(4), m = new Int32Array(10);
  m[0] = m.byteLength;
  return (h = on()) => {
    if (!h || !alan(h, r) || !konum(h, r) || !bilgi(monitor(h, 0), m)) return false;
    if (r[0] > m[1] || r[1] > m[2] || r[0] + r[2] < m[3] || r[1] + r[3] < m[4]) return false;
    const n = sinif(h, ad, 128);
    return !['Progman', 'WorkerW', 'Shell_TrayWnd'].includes(ad.toString('utf16le', 0, n * 2));
  };
}

let denetle;
function tamEkranMi(pencere) {
  if (process.platform !== 'win32') return false;
  try { denetle ??= denetimKur(); return denetle(pencere); }
  catch { denetle = () => false; return false; }
}

// Yakalama kaybolduğunda pointerup gelmeyebilir. Yalnız sürüklerken bakılır.
let tus, birincil;
function fareBasiliMi() {
  if (process.platform !== 'win32') return true;
  try {
    if (!tus) {
      const user = require('koffi').load('user32.dll');
      birincil = user.func('int GetSystemMetrics(int)')(23) ? 2 : 1; // SM_SWAPBUTTON
      tus = user.func('int16_t GetAsyncKeyState(int)');
    }
    return Boolean(tus(birincil) & 0x8000);
  } catch { return false; }
}

module.exports = { tamEkranMi, fareBasiliMi };
