'use strict';

// Etiket testleri Türkçe metni bekler; makinenin dilinden bağımsız olsun.
process.env.NOVA_DIL = 'tr';
const assert = require('node:assert/strict');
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

function geciciKlasor(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orchestra-kimlik-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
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
      ["Nova'yı aç", 'Dinleme açık · Hey Nova', 'Dinlemeyi yeniden dene', 'separator', "Nova'dan çık · Mikrofonu kapat"],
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
      ["Nova'yı aç", 'separator', "Nova'dan çık"],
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
  it('başka uygulamanın Electron kısayoluna dokunmaz', (t) => {
    assert.deepEqual(kur(t, { target: 'C:\\baska\\electron.exe' }), { sonuc: false, duruyor: true });
    assert.deepEqual(kur(t, { appUserModelId: 'Baska' }), { sonuc: false, duruyor: true });
    assert.deepEqual(kur(t, { nova: false }), { sonuc: false, duruyor: true });
  });
});

describe('görev çubuğu bilgisi', () => {
  const kimlik = { ad: 'Nova', appUserModelId: NOVA_AUMID };
  const ortak = { uygulamaDizini: 'C:\\N V\\resources\\app', ikonYolu: 'C:\\N V\\resources\\assets\\nova.ico', kimlik };
  it('kurulu sürümde yalnız kendi exe dosyasını açar', () => {
    assert.deepEqual(gorevCubuguBilgisi({ ...ortak, paketli: true, execPath: 'C:\\N V\\Nova.exe' }), {
      appId: NOVA_AUMID, appIconPath: ortak.ikonYolu, appIconIndex: 0,
      relaunchCommand: '"C:\\N V\\Nova.exe"', relaunchDisplayName: 'Nova',
    });
  });
  it('kaynaktan çalışırken uygulama klasörünü de verir', () => {
    assert.equal(gorevCubuguBilgisi({ ...ortak, execPath: 'C:\\e\\electron.exe' }).relaunchCommand,
      '"C:\\e\\electron.exe" "C:\\N V\\resources\\app"');
  });
  it('simge pakete girer ve main.js onu paketteki yerinden okur', () => {
    const { build } = require('./package.json');
    assert.equal(build.appId, NOVA_AUMID);
    assert.equal(build.asar, false);
    assert.ok(build.extraResources.some(({ to }) => to === 'assets'));
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'assets', 'nova.ico')));
    assert.match(fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8'), /IKON_YOL = path\.join\(__dirname, '\.\.', 'assets', 'nova\.ico'\)/);
  });
});
