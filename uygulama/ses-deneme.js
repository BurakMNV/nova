'use strict';
// kure-deneme.js --ses: gerçek AudioWorklet'e osilatör verir. Dikte ve Live yanıtı sabit.
const { app, BrowserWindow, Tray } = require('electron');
const { setTimeout: bekle } = require('node:timers/promises');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

async function yapaySes() {
  const { aliceKur } = await import('/s/alice.js');
  const ses = new AudioContext();
  const kaynak = ses.createMediaStreamDestination();
  const $ = id => document.getElementById(id);
  window.izler = [];
  navigator.mediaDevices.getUserMedia = async () => {
    const akis = kaynak.stream.clone();
    window.izler.push(...akis.getTracks());
    return akis;
  };
  window.WebSocket = class extends EventTarget {
    static OPEN = 1;
    static CLOSING = 2;
    readyState = 1;
    constructor() {
      super();
      queueMicrotask(() => {
        this.dispatchEvent(new Event('open'));
        this.dispatchEvent(new MessageEvent('message', { data: '{"setupComplete":{}}' }));
      });
    }
    send() {}
    close() { this.readyState = 3; }
  };
  let metin;
  window.sesVer = (soz, kopuk) => {
    metin = soz;
    window.kopuk = kopuk;
    const ton = ses.createOscillator();
    ton.connect(kaynak);
    ton.start();
    ton.stop(ses.currentTime + .4);
  };
  window.deneme = aliceKur({
    $, demo: false, hedefAl: () => ({}), panelDurumu: () => ({}), mikrofonuBirak() {},
    bekleyenPlanId() {}, soruBul() {}, baskanaIlet() {},
    istek: async yol => {
      if (yol.startsWith('/api/dikte?')) {
        if (window.kopuk) { window.kopuk = false; throw new TypeError('uykuda'); }
        return { metin };
      }
      if (yol === '/api/alice/oturum') return {
        belirtec: 'auth_tokens/deneme', model: 'deneme', bitis: new Date(Date.now() + 60000).toISOString(),
      };
      return {};
    },
  });
}

module.exports = async ({ koken, profil, kanit }) => {
  assert.ok(profil.startsWith(path.join(kanit, 'tmp') + path.sep));
  const kimlik = require('./kimlik.js');
  const oz = kimlik.kimlikBelirle([], { appDataYolu: profil });
  kimlik.kimlikBelirle = () => ({ ...oz, ad: 'NovaSesDeneme', appUserModelId: 'Deneme.Nova.Ses.' + process.pid });
  kimlik.electronKisayolunuOnle = async () => {};
  fs.mkdirSync(oz.userDataYolu);
  fs.writeFileSync(path.join(oz.userDataYolu, 'uyandirma-tercihi.json'), '{"arka":true,"oturum":false}');
  fs.writeFileSync(path.join(oz.userDataYolu, 'ekran-tercihi.json'), '{"mode":"1024x640"}');
  const servis = require('./sunucu.js');
  let uyku = false, donus = 0;
  servis.HEDEF_KOKEN = koken;
  servis.sunucuYoneticisiOlustur = () => ({
    hazirMi: async () => !uyku,
    baslat: async () => { if (uyku) donus++; uyku = false; return { ok: true, ortak: true }; },
    kapat: async () => ({}),
    acilTemizleSenkron() {},
  });
  const sonuc = { pid: process.pid, koken, gecti: [] };
  let cik;
  const menuKur = Tray.prototype.setContextMenu;
  Tray.prototype.setContextMenu = function(menu) {
    cik = menu.items.find(i => i.label === 'Tamamen çık');
    return menuKur.call(this, menu);
  };
  let panel;
  const js = kod => panel.webContents.executeJavaScript(kod);
  async function bekleKosul(ad, denetle) {
    for (let i = 0; i < 65; i++) { if (await denetle()) return; await bekle(100); }
    throw new Error(ad);
  }
  app.on('browser-window-created', (_e, win) => {
    win.webContents.on('console-message', e => { if (e.level === 'error') console.log(e.message, e.lineNumber); });
    win.webContents.on('did-finish-load', () => {
      if (win.webContents.getURL() !== koken + '/') return;
      panel = win;
      js('(' + yapaySes.toString() + ')().catch(e=>console.error(e.stack))').catch(console.error);
    });
  });
  // Test sunucusu kurulduğunda Electron hazır. Üretimdeki hazır-öncesi GPU çağrısını atla.
  app.disableDomainBlockingFor3DAPIs = undefined;
  require('./main.js');
  const hazir = () => bekleKosul('Mikrofon bekleniyor', () => panel && !panel.isDestroyed() &&
    js('window.deneme && orkestraUyandirma.oku().then(a=>a.durum==="listening")'));
  await hazir();
  const diger = new BrowserWindow({ width: 360, height: 160, show: false });
  await diger.loadURL('data:text/html,<input autofocus>');
  const canli = () => js('deneme.canliMi() && document.getElementById("merkez-alt").textContent==="dinliyor"');
  const hey = async () => {
    const once = { gorunur: panel.isVisible(), kucuk: panel.isMinimized(), odak: panel.isFocused() };
    await js('sesVer("Hey Nova",' + uyku + ')');
    await bekleKosul('Konuşma başlamadı', canli);
    const kureWin = () => BrowserWindow.getAllWindows().find(w => w !== panel && w !== diger && !w.isDestroyed() && w.webContents.getURL().endsWith('/kure'));
    if (!once.gorunur || once.kucuk || !once.odak) {
      await bekleKosul('Top uyanmadı', () => Boolean(kureWin()?.isVisible()));
      assert.equal(panel.isVisible(), once.gorunur, 'Hey Nova gizli ana pencereyi açmamalı');
      assert.equal(panel.isMinimized(), once.kucuk, 'Hey Nova küçültülmüş ana pencereyi büyütmemeli');
    }
    return { once, gorunur: panel.isVisible(), odak: panel.isFocused(), topGorunur: Boolean(kureWin()?.isVisible()), dinliyor: await canli() };
  };
  try {
    await hey();
    for (const hal of ['hemen', 'tepsi', 'küçük', 'arkada', 'yok edilmiş', 'sunucu']) {
      await js('sesVer("Nova kapan")');
      await bekleKosul('Gizlenmedi', () => !panel.isVisible());
      await hazir();
      if (hal === 'tepsi') await bekle(700);
      if (hal === 'küçük' || hal === 'arkada') {
        app.emit('second-instance', {}, []);
        if (hal === 'küçük') panel.minimize();
        else { diger.show(); diger.focus(); }
        await bekle(350);
        assert.ok(hal === 'küçük' ? panel.isMinimized() : !panel.isFocused());
      }
      if (hal === 'yok edilmiş') {
        const eski = panel;
        panel = undefined;
        eski.destroy();
        await hazir();
        assert.ok(!panel.isVisible());
      }
      if (hal === 'sunucu') uyku = true;
      const olcum = await hey();
      if (hal === 'sunucu') assert.equal(donus, 1);
      sonuc.gecti.push({ hal, ...olcum });
      console.log('Geçti', hal);
    }
    await js('sesVer("Nova kapan")');
    await bekleKosul('Tepsiye inmedi', () => !panel.isVisible());
    await hazir();
    await js('document.getElementById("alice-uyandirma").click()');
    await bekleKosul('Sustur uygulanmadı', () => js('orkestraUyandirma.oku().then(a=>!a.mikrofon && izler.every(i=>i.readyState==="ended"))'));
    const once = await js('izler.length');
    panel.webContents.send('orkestra:resume');
    panel.webContents.send('orkestra:tepside', true);
    await bekle(1100);
    assert.equal(await js('izler.length'), once);
    sonuc.sustur = true;
    sonuc.pidler = app.getAppMetrics().map(m => m.pid);
    assert.ok(cik);
    process.once('exit', () => {
      sonuc.cikis = cik.label;
      fs.writeFileSync(path.join(kanit, 'ses.json'), JSON.stringify(sonuc, null, 2));
    });
    cik.click();
    await bekle(2500);
    throw new Error('Tamamen çık uygulamayı kapatmadı');
  } finally {
    fs.writeFileSync(path.join(kanit, 'ses.json'), JSON.stringify(sonuc, null, 2));
  }
};
