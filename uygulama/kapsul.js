'use strict';
// Ekranda iş sürerken her pencerenin üstünde duran küçük kart. Odağı hiç almaz; ekran görüntüsünde görünmez.
const EN = 520;
const BOY = 96;

function kapsulYeri(alan) {
  const en = Math.min(EN, alan.width - 16);
  return { x: alan.x + Math.round((alan.width - en) / 2), y: alan.y + 12, width: en, height: BOY };
}

function kapsulOlustur({ BrowserWindow, screen, koken }) {
  let kapsul;
  return {
    ac() {
      if (kapsul && !kapsul.isDestroyed()) return;
      const w = new BrowserWindow({
        ...kapsulYeri(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea),
        show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
        skipTaskbar: true, focusable: false, alwaysOnTop: true, hasShadow: false, title: 'Nova',
        webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false },
      });
      kapsul = w;
      w.setAlwaysOnTop(true, 'screen-saver');
      w.setContentProtection(true);
      w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      w.webContents.on('will-navigate', (olay) => olay.preventDefault());
      w.once('ready-to-show', () => { if (!w.isDestroyed()) w.showInactive(); });
      w.once('closed', () => { if (kapsul === w) kapsul = undefined; });
      w.loadURL(`${koken}/kapsul`).catch(() => { if (!w.isDestroyed()) w.destroy(); });
    },
    kapat() {
      if (kapsul && !kapsul.isDestroyed()) kapsul.destroy();
    },
  };
}

module.exports = { kapsulOlustur, kapsulYeri };
