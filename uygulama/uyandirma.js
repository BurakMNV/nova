'use strict';
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const yalniz = ({ arka = false, oturum = false, mikrofon } = {}) => ({
  arka: arka === true, oturum: arka === true && oturum === true,
  ...(mikrofon === false ? { mikrofon: false } : {}),
});
function tercihOku(dosya) {
  try { return yalniz(JSON.parse(fs.readFileSync(dosya, 'utf8'))); }
  catch { return yalniz(); }
}
function tercihYaz(dosya, deger) {
  const tmp = dosya + '.' + randomUUID() + '.tmp';
  try { fs.writeFileSync(tmp, JSON.stringify(yalniz(deger)), { mode: 0o600, flag: 'wx' }); fs.renameSync(tmp, dosya); }
  finally { try { fs.unlinkSync(tmp); } catch {} }
}
// First launch keeps openAtLogin off until the operator explicitly enables it or confirms.
function ilkWindowsTercihiniKur(dosya, loginAyarla, { oturumOnayli = false } = {}) {
  try { return yalniz(JSON.parse(fs.readFileSync(dosya, 'utf8'))); }
  catch (err) { if (err?.code !== 'ENOENT') return yalniz(); }
  const varsayilan = { arka: false, oturum: false };
  if (oturumOnayli) {
    let loginKaydedildi = false;
    try {
      fs.mkdirSync(path.dirname(dosya), { recursive: true });
      loginAyarla(true);
      loginKaydedildi = true;
      const onayli = { arka: true, oturum: true };
      tercihYaz(dosya, onayli);
      return onayli;
    } catch {
      if (loginKaydedildi) { try { loginAyarla(false); } catch {} }
      return yalniz();
    }
  }
  try {
    fs.mkdirSync(path.dirname(dosya), { recursive: true });
    tercihYaz(dosya, varsayilan);
  } catch {}
  return varsayilan;
}

function komutDogrula(istek, simdi) {
  if (!istek || typeof istek !== 'object' || Array.isArray(istek) || Object.keys(istek).length !== 1)
    throw new Error('Geçersiz uyandırma ayarı');
  const [alan] = Object.keys(istek);
  if (!['arka','oturum'].includes(alan) || typeof istek[alan] !== 'boolean') throw new Error('Geçersiz uyandırma ayarı');
  if (alan === 'oturum' && istek.oturum && !simdi.arka) throw new Error('Önce arka planda uyandırmayı aç.');
  return yalniz({ ...simdi, ...istek });
}
function loginOgeleriOlustur({ orchestra = false, uygulamaDizini, execPath = process.execPath, openAtLogin = false } = {}) {
  return {
    openAtLogin: Boolean(openAtLogin),
    path: execPath,
    // Kurulu uygulamada (Nova.exe) klasör verilmez; electron.exe ise hangi uygulamayı açacağını bilmek ister.
    args: [uygulamaDizini, orchestra && '--orchestra', '--uyandirma-bekle'].filter(Boolean),
  };
}

function uyandirmaAyariniUygulaYordami({ istek, mevcut, dosya, loginAyarla, platform = process.platform, dumanModu = false, durum = 'off' }) {
  if (platform !== 'win32' || dumanModu) throw new Error('Arka plan dinleme yalnız Windows masaüstünde kullanılabilir.');
  const yeni = komutDogrula(istek, mevcut);
  const loginDegisti = yeni.oturum !== mevcut.oturum;
  if (loginDegisti) loginAyarla(yeni.oturum);
  try { tercihYaz(dosya, yeni); }
  catch (err) { if (loginDegisti) loginAyarla(mevcut.oturum); throw err; }
  return { tercih: yeni, yanit: { ...yeni, durum } };
}

module.exports = {
  ilkWindowsTercihiniKur,
  tercihOku,
  tercihYaz,
  komutDogrula,
  loginOgeleriOlustur,
  uyandirmaAyariniUygulaYordami,
};
