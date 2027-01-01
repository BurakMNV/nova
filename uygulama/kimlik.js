'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { t } = require('./dil.js');

const NOVA_AUMID = 'Nova.Panel';
const ALICE_AUMID = NOVA_AUMID;
const ORCHESTRA_AUMID = NOVA_AUMID;
// Bildirime tıklanınca Windows'un Nova'yı bulduğu sabit kimlik; Nova.lnk de aynısını taşır.
const NOVA_BILDIRIM_CLSID = '{7B0E6C52-3F1D-4C1B-9A57-6E2C0F4D8A31}';
const PID_DOSYA_ADI = 'uygulama.pid';

function gecerliPid(pid) {
  return Number.isInteger(pid) && pid > 0;
}

function kimlikBelirle(argv = [], { appDataYolu = '', varsayilanUserData = '' } = {}) {
  const orchestra = true; // Açık kaynak sürüm yalnız Nova kimliğiyle açılır.
  const novaUserData = appDataYolu ? path.join(appDataYolu, 'Nova') : varsayilanUserData;
  const kardesUserDataYolu = varsayilanUserData && varsayilanUserData !== novaUserData
    ? varsayilanUserData
    : path.join(appDataYolu, 'orkestra-uygulama');

  return {
    id: 'nova',
    orchestra,
    gorunum: '',
    ad: 'Nova',
    slogan: 'Personal AI Assistant',
    pencereBaslik: 'Nova · Personal AI Assistant',
    appUserModelId: NOVA_AUMID,
    userDataYolu: novaUserData,
    kardesUserDataYolu,
    pidDosyasi: path.join(novaUserData, PID_DOSYA_ADI),
    kardesPidDosyasi: path.join(kardesUserDataYolu, PID_DOSYA_ADI),
    uyandirmaEtkin: true,
  };
}


function tepsiCikisEtiketi({ uyandirmaAcik = false, ortak = false } = {}) {
  const temel = ortak ? t('Pencereden çık', 'Close window') : t('Tamamen çık', 'Quit');
  return uyandirmaAcik ? `${temel} · ${t('Mikrofonu kapat', 'Turn off microphone')}` : temel;
}

function tepsiSablonu({ orchestra = false, uyandirmaAcik = false, ortak = false, ac, kureGoster, yenidenDene, cik }) {
  if (orchestra) {
    return [
      { label: t("Nova'yı aç", 'Open Nova'), click: ac },
      ...(kureGoster ? [{ label: t('Küreyi göster', 'Show orb'), click: kureGoster }] : []),
      ...(uyandirmaAcik ? [
        { label: t('Dinleme açık · Hey Nova', 'Listening · Hey Nova'), enabled: false },
        { label: t('Dinlemeyi yeniden dene', 'Retry listening'), click: yenidenDene },
      ] : []),
      { type: 'separator' },
      { label: t('Tamamen çık', 'Quit'), click: cik },
    ];
  }
  return [
    { label: t("Nova'yı aç", 'Open Nova'), click: ac },
    ...(kureGoster ? [{ label: t('Küreyi göster', 'Show orb'), click: kureGoster }] : []),
    ...(uyandirmaAcik ? [{ label: t('Dinlemeyi yeniden dene', 'Retry listening'), click: yenidenDene }] : []),
    { type: 'separator' },
    { label: tepsiCikisEtiketi({ uyandirmaAcik, ortak }), click: cik },
  ];
}

function tepsiIpucu({ orchestra = false, uyandirmaDurumu = 'off', tepsiMetni = {} } = {}) {
  if (orchestra) {
    if (uyandirmaDurumu && uyandirmaDurumu !== 'off' && tepsiMetni[uyandirmaDurumu]) {
      return 'Nova · ' + tepsiMetni[uyandirmaDurumu];
    }
    return 'Nova · Personal AI Assistant';
  }
  return 'Nova · Personal AI Assistant';
}

function sunucuKapatilsinMi({ kendiBaslatti = false, ortak = false, kardesAcik = false } = {}) {
  if (ortak || !kendiBaslatti) return false;
  if (kardesAcik) return false;
  return true;
}

function pidDosyasiniOku(pidDosyasi, { fsMod = fs } = {}) {
  if (!pidDosyasi) return null;
  try {
    if (!fsMod.existsSync(pidDosyasi)) return null;
    const ham = String(fsMod.readFileSync(pidDosyasi, 'utf8') || '').trim();
    if (!ham) return null;
    if (ham.startsWith('{')) {
      const veri = JSON.parse(ham);
      const pid = Number.parseInt(String(veri?.pid ?? ''), 10);
      if (!gecerliPid(pid)) return null;
      return { pid, kimlik: typeof veri?.kimlik === 'string' ? veri.kimlik : '' };
    }
    const pid = Number.parseInt(ham, 10);
    return gecerliPid(pid) ? { pid, kimlik: '' } : null;
  } catch {
    return null;
  }
}

function pidKaydet(pidDosyasi, pid = process.pid, kimlik = '', { fsMod = fs } = {}) {
  if (!pidDosyasi || !gecerliPid(pid)) return false;
  try {
    fsMod.mkdirSync(path.dirname(pidDosyasi), { recursive: true });
    fsMod.writeFileSync(pidDosyasi, JSON.stringify({ pid, kimlik }), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function pidTemizle(pidDosyasi, pid = process.pid, { fsMod = fs } = {}) {
  if (!pidDosyasi) return false;
  try {
    const kayit = pidDosyasiniOku(pidDosyasi, { fsMod });
    if (kayit && kayit.pid !== pid) return false;
    if (fsMod.existsSync(pidDosyasi)) fsMod.rmSync(pidDosyasi, { force: true });
    return true;
  } catch {
    return false;
  }
}

function surecCanliMi(pid, { processKill = process.kill } = {}) {
  if (!gecerliPid(pid)) return false;
  try {
    processKill(pid, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

function surecKomutSatiriOkuSenkron(pid, { execFileSyncFn = execFileSync } = {}) {
  if (!gecerliPid(pid)) return null;
  try {
    const cikti = execFileSyncFn(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`,
      ],
      { windowsHide: true, timeout: 2500, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
    const temiz = String(cikti || '').trim();
    return temiz || null;
  } catch {
    return null;
  }
}

function komutSatiriKimlikEslesirMi(komutSatiri, beklenenOrchestra) {
  if (typeof komutSatiri !== 'string' || !komutSatiri.trim()) return true;
  const kucuk = komutSatiri.toLowerCase();
  if (!kucuk.includes('electron') && !kucuk.includes('uygulama')) return false;
  const orchestraArg = /(?:^|\s)--(?:orchestra|nova)(?:\s|$)/.test(kucuk);
  return beklenenOrchestra ? orchestraArg : !orchestraArg;
}

function kardesSurecCanliMi(
  kardesPidDosyasi,
  {
    beklenenOrchestra = false,
    kendiPid = process.pid,
    fsMod = fs,
    processKill = process.kill,
    komutSatiriOkuFn = surecKomutSatiriOkuSenkron,
  } = {},
) {
  const kayit = pidDosyasiniOku(kardesPidDosyasi, { fsMod });
  if (!kayit || kayit.pid === kendiPid) return false;
  if (!surecCanliMi(kayit.pid, { processKill })) return false;
  const komutSatiri = typeof komutSatiriOkuFn === 'function' ? komutSatiriOkuFn(kayit.pid) : null;
  return komutSatiriKimlikEslesirMi(komutSatiri, beklenenOrchestra);
}

/**
 * Electron ilk bildirimde Başlat menüsüne kendi adı ve simgesiyle bir kısayol ekler. Kimliği Nova'nınkiyle aynı
 * olduğu için Windows görev çubuğunda Nova'nın simgesi yerine onu gösterir. Yalnız bu kopyayı kaldırır:
 * hedefi bizim electron.exe, kimliği Nova ve yanında asıl Nova.lnk duruyorsa.
 */
function electronKisayolunuKaldir({ programlar, electronYolu, appUserModelId, shellMod, fsMod = fs } = {}) {
  try {
    const kopya = path.join(programlar, 'Electron.lnk');
    if (!fsMod.existsSync(kopya) || !fsMod.existsSync(path.join(programlar, 'Nova.lnk'))) return false;
    const { target = '', appUserModelId: kimlik = '' } = shellMod.readShortcutLink(kopya);
    if (kimlik !== appUserModelId || path.resolve(target).toLowerCase() !== path.resolve(electronYolu).toLowerCase()) return false;
    fsMod.rmSync(kopya);
    return true;
  } catch {
    return false;
  }
}

/**
 * Görev çubuğuna sabitlenen pencerenin kimliği, adı ve yeniden açma komutu.
 * Kurulu sürümde exe kendini açar; kaynaktan çalışırken electron.exe'ye uygulama klasörü verilir.
 */
function gorevCubuguBilgisi({ paketli = false, execPath, uygulamaDizini, kimlik }) {
  return {
    appId: kimlik.appUserModelId,
    relaunchCommand: paketli ? `"${execPath}"` : `"${execPath}" "${uygulamaDizini}"`,
    relaunchDisplayName: kimlik.ad,
  };
}

/**
 * Electron o kısayolu süreç başına bir kez, bildirim altyapısı kurulurken yazar. Altyapı pencereden önce kurdurulup
 * kopya hemen silinir; sonradan silmek yetmez, Windows açık düğmenin simgesini tazelemiyor.
 */
async function electronKisayolunuOnle({ bildirimiHazirla, beklemeMs = 1500, araMs = 20, ...ayar }) {
  electronKisayolunuKaldir(ayar);
  try { bildirimiHazirla(); } catch { return false; }
  const bitis = Date.now() + beklemeMs;
  while (Date.now() < bitis) {
    if (electronKisayolunuKaldir(ayar)) return true;
    await new Promise((coz) => setTimeout(coz, araMs));
  }
  return false;
}

module.exports = {
  electronKisayolunuOnle,
  NOVA_BILDIRIM_CLSID,
  electronKisayolunuKaldir,
  gorevCubuguBilgisi,
  ALICE_AUMID,
  NOVA_AUMID,
  ORCHESTRA_AUMID,
  PID_DOSYA_ADI,
  kimlikBelirle,
  tepsiCikisEtiketi,
  tepsiSablonu,
  tepsiIpucu,
  sunucuKapatilsinMi,
  pidDosyasiniOku,
  pidKaydet,
  pidTemizle,
  surecCanliMi,
  surecKomutSatiriOkuSenkron,
  komutSatiriKimlikEslesirMi,
  kardesSurecCanliMi,
};
