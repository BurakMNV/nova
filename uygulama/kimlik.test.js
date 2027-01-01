'use strict';

// Etiket testleri Türkçe metni bekler; makinenin dilinden bağımsız olsun.
process.env.NOVA_DIL = 'tr';
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { describe, it } = require('node:test');

const {
  ALICE_AUMID,
  NOVA_AUMID,
  ORCHESTRA_AUMID,
  kimlikBelirle,
  electronKisayolunuKaldir,
  gorevCubuguBilgisi,
  electronKisayolunuOnle,
  tepsiCikisEtiketi,
  tepsiSablonu,
  tepsiIpucu,
  sunucuKapatilsinMi,
  pidKaydet,
  pidTemizle,
  pidDosyasiniOku,
  kardesSurecCanliMi,
  surecKomutSatiriOkuSenkron,
} = require('./kimlik.js');
const { sunucuYoneticisiOlustur } = require('./sunucu.js');

function geciciKlasor(t, kok = os.tmpdir()) {
  const dir = fs.mkdtempSync(path.join(kok, 'orchestra-kimlik-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return dir;
}

function sahteSurec(pid = 51515) {
  const proc = new EventEmitter();
  proc.pid = pid;
  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();
  proc.unref = () => {};
  return proc;
}

describe('Nova kimlik ve kilit sözleşmesi', () => {
  it('kimlikBelirle Nova kimliği, Nova.Panel AppUserModelId, userData ve PID yollarını üretir', () => {
    const appData = 'C:\\Home\\test\\AppData\\Roaming';
    const varsayilan = path.join(appData, 'orkestra-uygulama');

    const varsayilanKimlik = kimlikBelirle(['electron.exe', '.'], { appDataYolu: appData, varsayilanUserData: varsayilan });
    const bayrakli = kimlikBelirle(['electron.exe', '.', '--orchestra'], { appDataYolu: appData, varsayilanUserData: varsayilan });

    for (const k of [varsayilanKimlik, bayrakli]) {
      assert.equal(k.orchestra, true);
      assert.equal(k.ad, 'Nova');
      assert.equal(k.slogan, 'Personal AI Assistant');
      assert.equal(k.pencereBaslik, 'Nova · Personal AI Assistant');
      assert.equal(k.appUserModelId, NOVA_AUMID);
      assert.equal(k.userDataYolu, path.join(appData, 'Nova'));
      assert.equal(k.kardesUserDataYolu, varsayilan);
      assert.equal(k.uyandirmaEtkin, true);
    }
    assert.equal(NOVA_AUMID, 'Nova.Panel');
    assert.equal(ORCHESTRA_AUMID, NOVA_AUMID);
    assert.equal(ALICE_AUMID, NOVA_AUMID);
  });

  it('Nova tepsi menüsü dinleme açıkken Hey Nova ve yeniden dene satırlarını gösterir', () => {
    const sablonAcik = tepsiSablonu({
      orchestra: true,
      uyandirmaAcik: true,
      ac: () => {},
      yenidenDene: () => {},
      cik: () => {},
    });
    assert.deepEqual(
      sablonAcik.map((o) => o.label || o.type),
      ["Nova'yı aç", 'Dinleme açık · Hey Nova', 'Dinlemeyi yeniden dene', 'separator', 'Tamamen çık'],
    );
    assert.equal(sablonAcik[1].enabled, false);

    const sablonKapali = tepsiSablonu({
      orchestra: true,
      uyandirmaAcik: false,
      ac: () => {},
      yenidenDene: () => {},
      cik: () => {},
    });
    assert.deepEqual(
      sablonKapali.map((o) => o.label || o.type),
      ["Nova'yı aç", 'separator', 'Tamamen çık'],
    );
    const sablonKureGizli = tepsiSablonu({
      orchestra: true,
      uyandirmaAcik: false,
      ac: () => {},
      kureGoster: () => {},
      yenidenDene: () => {},
      cik: () => {},
    });
    assert.deepEqual(
      sablonKureGizli.map((o) => o.label || o.type),
      ["Nova'yı aç", 'Küreyi göster', 'separator', 'Tamamen çık'],
    );
    assert.equal(tepsiIpucu({ orchestra: true, uyandirmaDurumu: 'off', tepsiMetni: { off: 'Kapalı' } }), 'Nova · Personal AI Assistant');
    assert.equal(tepsiIpucu({ orchestra: true, uyandirmaDurumu: 'listening', tepsiMetni: { listening: 'Hey Nova bekleniyor' } }), 'Nova · Hey Nova bekleniyor');

    const kapaliSablon = tepsiSablonu({
      uyandirmaAcik: false,
      ortak: false,
      ac: () => {},
      yenidenDene: () => {},
      cik: () => {},
    });
    assert.deepEqual(
      kapaliSablon.map((o) => o.label || o.type),
      ["Nova'yı aç", 'separator', 'Tamamen çık'],
    );

    assert.equal(tepsiCikisEtiketi({ uyandirmaAcik: false, ortak: false }), 'Tamamen çık');
    assert.equal(tepsiCikisEtiketi({ uyandirmaAcik: false, ortak: true }), 'Pencereden çık');
    assert.equal(tepsiCikisEtiketi({ uyandirmaAcik: true, ortak: true }), 'Pencereden çık · Mikrofonu kapat');
  });

  it('sunucuKapatilsinMi yalnız sunucuyu kendisi başlattıysa ve kardeş süreç kapalıysa true döner', () => {
    assert.equal(sunucuKapatilsinMi({ kendiBaslatti: true, ortak: false, kardesAcik: false }), true);
    assert.equal(sunucuKapatilsinMi({ kendiBaslatti: true, ortak: false, kardesAcik: true }), false);
    assert.equal(sunucuKapatilsinMi({ kendiBaslatti: false, ortak: true, kardesAcik: false }), false);
    assert.equal(sunucuKapatilsinMi({ kendiBaslatti: false, ortak: true, kardesAcik: true }), false);
    assert.equal(sunucuKapatilsinMi({ kendiBaslatti: false, ortak: false, kardesAcik: false }), false);
  });

  it('PID dosyası kaydedilir, yalnız kendi PID eşleşirse temizlenir ve kardeş süreç canlılığı doğrulanır', (t) => {
    const dir = geciciKlasor(t);
    const pidDosya = path.join(dir, 'Nova', 'uygulama.pid');

    assert.equal(pidKaydet(pidDosya, 4242, 'alice'), true);
    assert.deepEqual(pidDosyasiniOku(pidDosya), { pid: 4242, kimlik: 'alice' });

    // Baska PID temizleyemez
    assert.equal(pidTemizle(pidDosya, 9999), false);
    assert.equal(fs.existsSync(pidDosya), true);

    // Canli Nova sureci tespit edilir
    assert.equal(
      kardesSurecCanliMi(pidDosya, {
        beklenenOrchestra: false,
        kendiPid: 7777,
        processKill: () => true,
        komutSatiriOkuFn: () => 'C:\\app\\uygulama\\node_modules\\electron\\dist\\electron.exe C:\\work\\nova\\uygulama',
      }),
      true,
    );

    // PID yeniden kullanilip baska programa verildiyse false doner
    assert.equal(
      kardesSurecCanliMi(pidDosya, {
        beklenenOrchestra: false,
        kendiPid: 7777,
        processKill: () => true,
        komutSatiriOkuFn: () => 'C:\\Windows\\System32\\notepad.exe',
      }),
      false,
    );

    // Surec olu ise (ESRCH) komut satiri okumadan false doner
    let cmdOkundu = false;
    assert.equal(
      kardesSurecCanliMi(pidDosya, {
        beklenenOrchestra: false,
        kendiPid: 7777,
        processKill: () => {
          const err = new Error('no process');
          err.code = 'ESRCH';
          throw err;
        },
        komutSatiriOkuFn: () => {
          cmdOkundu = true;
          return null;
        },
      }),
      false,
    );
    assert.equal(cmdOkundu, false);

    // Kendi PID ile temizlenir
    assert.equal(pidTemizle(pidDosya, 4242), true);
    assert.equal(fs.existsSync(pidDosya), false);
  });

  it('surecKomutSatiriOkuSenkron PowerShell cagrilarinda windowsHide:true kullanir', () => {
    const cagrilar = [];
    const sonuc = surecKomutSatiriOkuSenkron(1234, {
      execFileSyncFn: (komut, arglar, sec) => {
        cagrilar.push({ komut, arglar, sec });
        return 'electron.exe uygulama --orchestra\r\n';
      },
    });
    assert.equal(sonuc, 'electron.exe uygulama --orchestra');
    assert.equal(cagrilar.length, 1);
    assert.equal(cagrilar[0].komut, 'powershell.exe');
    assert.equal(cagrilar[0].sec.windowsHide, true);
  });
});

describe('Paylaşılan 4545 sunucusu — iki yönlü kapanış kuralı', () => {
  it('Nova açıkken Orchestra başlatılırsa mevcut 4545 sunucusunu öldürmez ve kapanırken de durdurmaz', async (t) => {
    const dir = geciciKlasor(t);
    const dataDir = path.join(dir, 'data');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'server.pid'), '8800\n', 'utf8');

    const yonetici = sunucuYoneticisiOlustur({
      repoKok: dir,
      kardesAcikMiFn: () => true,
      hazirMiFn: async () => true,
      durumOkuFn: async () => ({ hazir: true }),
      surecOldurFn: async () => assert.fail('Nova sunucusu öldürülmemeli'),
      spawnFn: () => assert.fail('İkinci sunucu açılmamalı'),
    });

    const baslat = await yonetici.baslat();
    assert.equal(baslat.ok, true);
    assert.equal(baslat.ortak, true);
    assert.equal(baslat.kardes, true);
    assert.equal(yonetici.canliMi(), true);

    const kapat = await yonetici.kapat({ onayIste: async () => assert.fail('Paylaşılan sunucuda onay sorulmamalı') });
    assert.equal(kapat.iptal, false);
    assert.equal(kapat.yontem, 'merkez');
  });

  it('Orchestra sunucuyu kendisi başlatsa bile Nova açıkken kapatmaz (kapat ve acilTemizleSenkron)', async (t) => {
    const dir = geciciKlasor(t);
    const tsxYolu = path.join(dir, 'node_modules', 'tsx', 'dist', 'loader.mjs');
    fs.mkdirSync(path.dirname(tsxYolu), { recursive: true });
    fs.writeFileSync(tsxYolu, '', 'utf8');

    let aliceAcik = false;
    const sahteProc = sahteSurec(91001);
    const oldurulenler = [];

    const yonetici = sunucuYoneticisiOlustur({
      repoKok: dir,
      kardesAcikMiFn: () => aliceAcik,
      hazirMiFn: async () => false,
      nodeYoluBulFn: () => 'C:\\node\\node.exe',
      spawnFn: () => sahteProc,
      setPriorityFn: () => {},
      kapatIstegiFn: async () => assert.fail('Nova açıkken /api/kapat çağrılmamalı'),
      surecOldurFn: async (pid) => {
        oldurulenler.push(pid);
        return true;
      },
      surecOldurSenkronFn: (pid) => {
        oldurulenler.push(pid);
        return true;
      },
    });

    const baslat = await yonetici.baslat();
    assert.deepEqual(baslat, { ok: true, pid: 91001 });

    // Nova sonradan açıldı; şimdi Orchestra kapanıyor.
    aliceAcik = true;
    const kapat = await yonetici.kapat({ onayIste: async () => assert.fail('Kardeş açıkken onay sorulmamalı') });
    assert.equal(kapat.iptal, false);
    assert.equal(kapat.yontem, 'kardes');

    yonetici.acilTemizleSenkron();
    assert.deepEqual(oldurulenler, []);
  });

  it('Nova sunucuyu başlattıysa ve Orchestra açıkken acilTemizleSenkron çağrılırsa sunucuya dokunmaz', async (t) => {
    const dir = geciciKlasor(t);
    const tsxYolu = path.join(dir, 'node_modules', 'tsx', 'dist', 'loader.mjs');
    fs.mkdirSync(path.dirname(tsxYolu), { recursive: true });
    fs.writeFileSync(tsxYolu, '', 'utf8');

    const oldurulenler = [];
    const yonetici = sunucuYoneticisiOlustur({
      repoKok: dir,
      kardesAcikMiFn: () => true,
      hazirMiFn: async () => false,
      nodeYoluBulFn: () => 'C:\\node\\node.exe',
      spawnFn: () => sahteSurec(92002),
      setPriorityFn: () => {},
      surecOldurSenkronFn: (pid) => {
        oldurulenler.push(pid);
        return true;
      },
    });

    await yonetici.baslat();
    yonetici.acilTemizleSenkron();
    assert.deepEqual(oldurulenler, []);
  });
});

describe('main.js Orchestra izolasyon sözleşmesi', () => {
  const mainJs = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
  it('userData ve AppUserModelId requestSingleInstanceLock çağrılmadan önce ayarlanır', () => {
    const userDataIdx = mainJs.indexOf("app.setPath('userData'");
    const aumidIdx = mainJs.indexOf('app.setAppUserModelId(');
    const lockIdx = mainJs.indexOf('app.requestSingleInstanceLock()');
    assert.ok(userDataIdx > 0, 'userData yolu ayarlanmalı');
    assert.ok(aumidIdx > 0, 'AppUserModelId ayarlanmalı');
    assert.ok(lockIdx > 0, 'requestSingleInstanceLock çağrılmalı');
    assert.ok(userDataIdx < lockIdx, 'userData kilitten önce ayarlanmalı');
    assert.ok(aumidIdx < lockIdx, 'AppUserModelId kilitten önce ayarlanmalı');
  });

  it('second-instance görünüm değiştirmez ve hem Nova hem Nova uyandırma modunu kendi kimliğiyle kurar', () => {
    assert.equal(mainJs.includes('if (yeni !== gorunum)'), false, 'second-instance görünüm değiştirmemeli');
    assert.match(mainJs, /const BEKLE_MODU = process\.argv\.includes\('--uyandirma-bekle'\)/);
    assert.equal(mainJs.includes('Arka plan dinleme yalnız Nova uygulamasında kullanılabilir'), false);
    assert.match(mainJs, /loginOgeleriOlustur\(\{[\s\S]{0,120}orchestra: kimlik\.orchestra/);
  });
});

describe('Electron kısayol kopyası', () => {
  const kur = (t, { target = 'C:\\e\\electron.exe', appUserModelId = NOVA_AUMID, nova = true } = {}) => {
    const programlar = geciciKlasor(t);
    fs.writeFileSync(path.join(programlar, 'Electron.lnk'), '');
    if (nova) fs.writeFileSync(path.join(programlar, 'Nova.lnk'), '');
    const sonuc = electronKisayolunuKaldir({
      programlar, electronYolu: 'C:\\e\\electron.exe', appUserModelId: NOVA_AUMID,
      shellMod: { readShortcutLink: () => ({ target, appUserModelId }) },
    });
    return { sonuc, duruyor: fs.existsSync(path.join(programlar, 'Electron.lnk')) };
  };
  it('Nova kimlikli kopyayı kaldırır', (t) => assert.deepEqual(kur(t), { sonuc: true, duruyor: false }));
  it('Electron bildirim altyapısı kurulurken geç yazdığı kopya pencere açılmadan silinir', async (t) => {
    const programlar = geciciKlasor(t);
    fs.writeFileSync(path.join(programlar, 'Nova.lnk'), '');
    const kopya = path.join(programlar, 'Electron.lnk');
    const ayar = { programlar, electronYolu: 'C:\\e\\electron.exe', appUserModelId: NOVA_AUMID,
      shellMod: { readShortcutLink: () => ({ target: 'C:\\e\\electron.exe', appUserModelId: NOVA_AUMID }) } };
    assert.equal(await electronKisayolunuOnle({ ...ayar, bildirimiHazirla: () => setTimeout(() => fs.writeFileSync(kopya, ''), 60) }), true);
    assert.equal(fs.existsSync(kopya), false);
    assert.equal(await electronKisayolunuOnle({ ...ayar, beklemeMs: 50, bildirimiHazirla() {} }), false);
    assert.equal(await electronKisayolunuOnle({ ...ayar, bildirimiHazirla() { throw new Error('yok'); } }), false);
  });
  it('başka uygulamanın Electron kısayoluna dokunmaz', (t) => {
    assert.deepEqual(kur(t, { target: 'C:\\baska\\electron.exe' }), { sonuc: false, duruyor: true });
    assert.deepEqual(kur(t, { appUserModelId: 'Baska' }), { sonuc: false, duruyor: true });
    assert.deepEqual(kur(t, { nova: false }), { sonuc: false, duruyor: true });
  });
});

describe('görev çubuğu bilgisi', () => {
  const kimlik = { ad: 'Nova', appUserModelId: NOVA_AUMID };
  const ortak = { uygulamaDizini: 'C:\\N V\\resources\\app', kimlik };
  it('paketli ve paketsiz sürümlerde simge yolu ve indeksi döndürmez', () => {
    for (const paketli of [true, false]) {
      const bilgi = gorevCubuguBilgisi({ ...ortak, paketli, execPath: 'C:\\N V\\Nova.exe' });
      assert.equal(Object.hasOwn(bilgi, 'appIconPath'), false, 'appIconPath dönmemeli');
      assert.equal(Object.hasOwn(bilgi, 'appIconIndex'), false, 'appIconIndex dönmemeli');
    }
  });
  it('kurulu sürümde yalnız kendi exe dosyasını açar', () => {
    assert.deepEqual(gorevCubuguBilgisi({ ...ortak, paketli: true, execPath: 'C:\\N V\\Nova.exe' }), {
      appId: NOVA_AUMID,
      relaunchCommand: '"C:\\N V\\Nova.exe"', relaunchDisplayName: 'Nova',
    });
  });
  it('kaynaktan çalışırken uygulama klasörünü de verir', () => {
    assert.deepEqual(gorevCubuguBilgisi({ ...ortak, execPath: 'C:\\e\\electron.exe' }), {
      appId: NOVA_AUMID,
      relaunchCommand: '"C:\\e\\electron.exe" "C:\\N V\\resources\\app"', relaunchDisplayName: 'Nova',
    });
  });
  it('paketli Electron, BrowserWindow için nova.ico dosyasını boş olmayan bir simge olarak yükler', {
    skip: process.platform !== 'win32',
  }, (t) => {
    const { build } = require('./package.json');
    assert.equal(build.appId, NOVA_AUMID);
    assert.equal(build.asar, false);
    assert.ok(build.extraResources.some(({ from, to }) => from === '../dist/paket/assets' && to === 'assets'));

    const electronYolu = [
      path.join(__dirname, 'node_modules', 'electron', 'dist', 'electron.exe'),
      path.join(__dirname, '..', 'dist', 'kurulum', 'win-unpacked', 'Nova.exe'),
    ].find((yol) => fs.existsSync(yol));
    assert.ok(electronYolu, 'Electron kurulmalı veya win-unpacked paketi hazır olmalı');

    // Nova.exe, dağıtılan uygulama gibi resources/app dizininden açılır.
    const kok = geciciKlasor(t, __dirname);
    const electronDizini = path.dirname(electronYolu);
    for (const dosya of fs.readdirSync(electronDizini, { withFileTypes: true })) {
      if (!dosya.isFile()) continue;
      const ad = dosya.name === path.basename(electronYolu) ? 'Nova.exe' : dosya.name;
      fs.linkSync(path.join(electronDizini, dosya.name), path.join(kok, ad));
    }
    fs.cpSync(path.join(electronDizini, 'locales'), path.join(kok, 'locales'), { recursive: true });
    const uygulamaDizini = path.join(kok, 'resources', 'app');
    const ikonYolu = path.join(kok, 'resources', 'assets', 'nova.ico');
    fs.mkdirSync(uygulamaDizini, { recursive: true });
    fs.mkdirSync(path.dirname(ikonYolu), { recursive: true });
    fs.copyFileSync(path.join(__dirname, '..', 'assets', 'nova.ico'), ikonYolu);
    fs.writeFileSync(path.join(uygulamaDizini, 'package.json'), JSON.stringify({ name: 'nova-simge-testi', main: 'denetim.cjs' }));
    fs.writeFileSync(path.join(uygulamaDizini, 'denetim.cjs'), `
      const assert = require('node:assert/strict');
      const fs = require('node:fs');
      const { createRequire } = require('node:module');
      const { compileFunction } = require('node:vm');
      const electron = require('electron');
      const { app, nativeImage } = electron;
      process.on('unhandledRejection', (err) => { console.error(err); app.exit(1); });
      const denetlenenElectron = Object.create(electron, {
        BrowserWindow: { value: class extends electron.BrowserWindow {
          constructor(secenekler) {
            assert.equal(app.isPackaged, true);
            const beklenen = nativeImage.createFromPath(${JSON.stringify(ikonYolu)});
            assert.equal(beklenen.isEmpty(), false, 'Paketli nova.ico boş');
            assert.equal(secenekler.icon.isEmpty(), false, 'Pencere simgesi boş');
            assert.deepEqual(secenekler.icon.toPNG(), beklenen.toPNG());
            super(secenekler);
            process.stdout.write('Nova simgesi yüklendi\\n', () => app.exit(0));
          }
        } },
      });
      const mainYolu = ${JSON.stringify(path.join(__dirname, 'main.js'))};
      const novaRequire = createRequire(mainYolu);
      const novaMain = compileFunction(fs.readFileSync(mainYolu, 'utf8'), ['require', '__dirname'], { filename: mainYolu });
      novaMain((ad) => ad === 'electron' ? denetlenenElectron : novaRequire(ad), __dirname);
    `);
    const sonuc = spawnSync(path.join(kok, 'Nova.exe'), ['--duman'], {
      cwd: kok,
      env: { ...process.env, NOVA_APPDATA: kok, APPDATA: kok, LOCALAPPDATA: kok, TEMP: kok, TMP: kok },
      encoding: 'utf8',
      timeout: 20_000,
      windowsHide: true,
    });
    assert.ifError(sonuc.error);
    assert.equal(sonuc.status, 0, sonuc.stderr || sonuc.stdout);
    assert.match(sonuc.stdout, /Nova simgesi yüklendi/);
  });
});
