'use strict';
// Windows: electron kure-deneme.js --gercek-fare [--olcek100|--olcek125|--olcek150]
const { BrowserWindow, ipcMain, Menu, screen } = require('electron');
const { setTimeout: bekle } = require('node:timers/promises');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const koffi = require('koffi');
const { kureKur, KUTU } = require('./kure.js');

function windows() {
  const u = koffi.load('user32.dll');
  const send = u.func('uint32_t SendInput(uint32_t, void *, int)');
  const get = u.func('int GetCursorPos(void *)');
  const set = u.func('int SetCursorPos(int, int)');
  const metrik = u.func('int GetSystemMetrics(int)');
  const tus = u.func('int16_t GetAsyncKeyState(int)');
  const pencere = u.func('WindowFromPoint', 'uintptr_t', [koffi.struct({ x: 'int32_t', y: 'int32_t' })]);
  const kok = u.func('uintptr_t GetAncestor(uintptr_t, uint32_t)');
  const sahip = u.func('uint32_t GetWindowThreadProcessId(uintptr_t, void *)');
  const odak = u.func('uintptr_t GetForegroundWindow()');
  const konum = () => {
    const p = new Int32Array(2);
    assert.ok(get(p), 'İmleç okunamadı');
    return { x: p[0], y: p[1] };
  };
  const altinda = p => {
    const h = kok(pencere(p), 2);
    const pid = new Uint32Array(1);
    assert.ok(h && sahip(h, pid) && pid[0] === process.pid, 'İmleç deneme penceresinde değil');
    return Number(h);
  };
  // INPUT / MOUSEINPUT, x64. Pikselin ortasını sanal masaüstüne göre adresle.
  assert.equal(koffi.sizeof('uintptr_t'), 8);
  const gonder = (flags, p) => {
    const veri = Buffer.alloc(40);
    if (p) {
      veri.writeInt32LE(Math.ceil((p.x - metrik(76)) * 65535 / Math.max(1, metrik(78) - 1)), 8);
      veri.writeInt32LE(Math.ceil((p.y - metrik(77)) * 65535 / Math.max(1, metrik(79) - 1)), 12);
    }
    veri.writeUInt32LE(flags, 20);
    assert.equal(send(1, veri, veri.length), 1, 'SendInput engellendi');
  };
  return { konum, altinda, odak, gonder, geri: p => assert.ok(set(p.x, p.y)),
    mesgul: () => [1, 2, 4, 5, 6, 16, 17, 18, 91, 92].some(k => tus(k) & 0x8000) };
}

module.exports = async function dene({ koken, profil, rapor, olcek }) {
  const os = windows();
  const ekran = screen.getPrimaryDisplay(), a = ekran.workArea;
  const x = a.x + Math.round((a.width - KUTU) / 2);
  const y = a.y + Math.round((a.height - KUTU) / 2);
  fs.writeFileSync(path.join(profil, 'kure.json'), JSON.stringify({
    ekranId: ekran.id, yerler: { [ekran.id]: { x: .5, y: .5 } },
  }));
  const alt = new BrowserWindow({ x: x - 100, y: y - 40, width: KUTU + 200, height: KUTU + 80,
    frame: false, show: false, focusable: false, skipTaskbar: true, alwaysOnTop: true,
    webPreferences: { sandbox: true, backgroundThrottling: false } });
  await alt.loadURL('data:text/html,<body style="background:%23252d39;color:white">Nova fare denemesi</body>');
  const altta = kod => alt.webContents.executeJavaScript(kod);
  await altta('window.say = 0; window.onclick = () => ++say; void 0');
  alt.showInactive();
  const id = w => w.getNativeWindowHandle().readUInt32LE();
  const sonuc = rapor.sonuc = {};
  let ses = 0, ac = 0;
  const panel = { isDestroyed: () => false, isFocused: () => false,
    webContents: { getURL: () => koken + '/', send: (_, ad) => { if (ad === 'konus') ses++; } } };
  const k = kureKur({ BrowserWindow, screen, ipcMain, Menu, koken, dizin: profil,
    panel: () => panel, ac: () => ac++, tamEkran: () => false });
  k.durum('dinliyor', true);
  const w = BrowserWindow.getAllWindows().find(p => p !== alt);
  const js = kod => w.webContents.executeJavaScript(kod);
  for (let i = 0; i < 100 && !w.isVisible(); i++) await bekle(50);
  assert.ok(w.isVisible());
  rapor.olcek = await js('devicePixelRatio');
  if (olcek) assert.equal(rapor.olcek, olcek / 100);
  const gizleBoyut = await js('(() => { const r = document.querySelector("#gizle").getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })()');
  assert.ok(gizleBoyut.w >= 28 && gizleBoyut.h >= 28, '× isabet alanı 28px altında');
  rapor.gizleBoyut = gizleBoyut;
  const ust = () => js('document.querySelector("#kure").hasAttribute("data-ustunde")');
  await js(`window.iz = [];
    for(const n of ['mouseleave','pointerdown','pointerup','lostpointercapture','click'])
      document.documentElement.addEventListener(n, e => {
        if(n !== 'mouseleave' || e.target === document.documentElement) iz.push(n + ':' + e.target.id);
      }, true);
    new MutationObserver(() => iz.push(document.querySelector('#kure').hasAttribute('data-ustunde') ? '+' : '-'))
      .observe(document.querySelector('#kure'), { attributes:true, attributeFilter:['data-ustunde'] });
    void 0`);
  const komut = [];
  ipcMain.on('nova:kure', (_, ad) => { if (ad !== 'isabet') komut.push(ad); });
  const say = (ad, ok) => {
    const s = sonuc[ad] ??= { basari: 0, deneme: 0 };
    s.deneme++;
    if (ok) s.basari++;
  };
  for (let i = 0; i < (process.argv.includes('--tek') ? 1 : 10); i++) {
    k.uyandir();
    k.durum('dinliyor', true);
    await bekle(250);
    const ilk = w.getBounds(), yon = ilk.x > x - 25 ? -1 : 1;
    const hedef = (dx, dy) => screen.dipToScreenPoint({ x: ilk.x + dx, y: ilk.y + dy });
    const once = os.odak(), eski = os.konum();
    let son = eski, basili = false, bitti = false;
    const bitir = () => {
      if (bitti) return;
      bitti = true;
      try { if (basili) os.gonder(4); } finally { os.geri(eski); }
    };
    const sure = setTimeout(bitir, 4600);
    const denetle = () => {
      assert.ok(!bitti && (basili || !os.mesgul()), 'Deneme durduruldu');
      assert.deepEqual(os.konum(), son, 'Fare hareketi algılandı veya SendInput ulaşmadı');
    };
    const git = async (dx, dy, ms = 16) => {
      denetle();
      son = hedef(dx, dy);
      os.gonder(0xc001, son);
      await bekle(ms);
      denetle();
    };
    const tus = down => {
      denetle();
      const h = os.altinda(son);
      assert.ok(h === id(w) || h === id(alt));
      os.gonder(down ? 2 : 4);
      basili = down;
      return h === id(w);
    };
    const tik = async () => { const tuttu = tus(true); await bekle(32); tus(false); await bekle(50); return tuttu; };
    try {
      // Gerçek 125Hz fare gibi dışarıdan akıcı yaklaşıp duraksamadan tut ve sürükle (>220ms)
      for (const [dx, dy] of [[24,74],[36,74],[48,74],[58,74],[66,74],[72,74],[74,74]]) {
        await git(dx, dy, 8);
      }
      await bekle(24);
      say('merkez', await ust() && os.altinda(son) === id(w));
      const s = ses, n = ac;
      await git(76, 74, 8);
      await git(78, 74, 8);
      const tuttu = tus(true);
      await bekle(36);
      for (let j = 1; j <= 8; j++) await git(78 + yon * 8 * j, 74, 24);
      await bekle(50);
      const takip = () => Math.abs(w.getBounds().x - ilk.x - yon * 64) <= 2;
      say('sürükleme', tuttu && takip());
      tus(false);
      await bekle(280);
      const kayit = JSON.parse(fs.readFileSync(path.join(profil, 'kure.json'))).yerler[ekran.id];
      say('bırakma ve kayıt', takip() && Math.abs(a.x + kayit.x * (a.width - KUTU) - w.getBounds().x) <= 2);
      say('sürüklemede sessiz', ses === s && ac === n);
      const d = w.getBounds().x - ilk.x;
      await git(d + 74, 74, 40);
      const tek = ses;
      await tik();
      await bekle(350);
      say('tek tık', ses === tek + 1);
      await tik();
      await tik();
      await bekle(350);
      say('çift tık', ac === n + 1 && ses === tek + 1);
      // Küreden × düğmesine gerçek 125Hz kayış (hafif kavisli + üstünde 2px oynama)
      await git(d + 74, 74, 40);
      let yol = await ust();
      for (const [dx, dy] of [[80,62],[86,52],[92,42],[98,35],[104,30],[108,25],[110,23],[112,24],[110,23]]) {
        await git(d + dx, dy, 8);
        if (!await ust()) yol = false;
      }
      say('× yolu', yol);
      // Ayrılınca >=400ms açık kalır ama saydam köşe anında tıklamayı altta bırakır
      await git(d + 6, 6, 330);
      say('ayrılma payı', await ust());
      const adet = await altta('say');
      await tik();
      say('saydam', await altta('say') === adet + 1);
      await bekle(260);
      say('ayrılınca gizli', !await ust());
      // Küreden × düğmesine 125Hz kayıp 28px alan içinde farklı noktalardan tek tıkla kapat
      const ox = i % 2 ? 9 : -9, oy = (i % 3 - 1) * 5;
      for (const [dx, dy] of [[74,74],[82,60],[90,48],[98,36],[104,28],[108,24],[110 + ox, 23 + oy],[111 + ox, 23 + oy]]) {
        await git(d + dx, dy, 8);
      }
      const aldi = await tik();
      say('× tek tık', aldi && !w.isVisible());
      const simdiOdak = os.odak();
      const odakOk = once === simdiOdak && !w.isFocused() && Number(simdiOdak) !== id(w) && Number(simdiOdak) !== id(alt);
      if (!odakOk) console.log('odak-fark', { once: Number(once), simdi: Number(simdiOdak), w: id(w), alt: id(alt), wFocus: w.isFocused() });
      say('odak', odakOk);
    } finally {
      clearTimeout(sure);
      bitir();
    }
    const iz = await js('iz.splice(0)');
    console.log('Tur', i + 1, iz.join(' '), komut.splice(0).join(' '));
  }
  // Yeniden açılınca kayıtlı konumu hatırlama ve renderer donunca tıklamayı çalmama kontrolü
  const beklenen = w.getBounds();
  k.durum('uyku', false);
  w.destroy();
  await bekle(120);
  const k2 = kureKur({ BrowserWindow, screen, ipcMain, Menu, koken, dizin: profil,
    panel: () => panel, ac: () => ac++, tamEkran: () => false });
  k2.durum('dinliyor', true);
  const w2 = BrowserWindow.getAllWindows().find(p => p !== alt);
  for (let i = 0; i < 100 && !w2.isVisible(); i++) await bekle(50);
  assert.ok(w2.isVisible());
  const yeniYer = w2.getBounds();
  say('yeniden açılış konumu', Math.abs(yeniYer.x - beklenen.x) <= 2 && Math.abs(yeniYer.y - beklenen.y) <= 2);
  {
    const hedef = (dx, dy) => screen.dipToScreenPoint({ x: yeniYer.x + dx, y: yeniYer.y + dy });
    const eski = os.konum();
    let son = eski, basili = false, bitti = false;
    const bitir = () => {
      if (bitti) return;
      bitti = true;
      try { if (basili) os.gonder(4); } finally { os.geri(eski); }
    };
    const sure = setTimeout(bitir, 4600);
    try {
      son = hedef(74, 74);
      os.gonder(0xc001, son);
      await bekle(120);
      const onceUst = os.altinda(son) === id(w2);
      const don = w2.webContents.executeJavaScript('void (function(){const s=performance.now()+750;while(performance.now()<s){}})()');
      await bekle(450);
      const adet = await altta('say');
      const h = os.altinda(son);
      os.gonder(2); basili = true;
      await bekle(30);
      os.gonder(4); basili = false;
      await bekle(50);
      const gecti = h === id(alt) && await altta('say') === adet + 1;
      if (!onceUst || !gecti) console.log('donma-fark', { onceUst, h, w2: id(w2), alt: id(alt), gecti });
      await don;
      say('donma geçirgen', onceUst && gecti);
    } finally {
      clearTimeout(sure);
      bitir();
    }
  }
  for (const [ad, s] of Object.entries(sonuc)) console.log('%' + rapor.olcek * 100, ad, s.basari + '/' + s.deneme);
  assert.ok(Object.values(sonuc).every(s => s.basari === s.deneme), 'Gerçek fare denemesi başarısız');
};
