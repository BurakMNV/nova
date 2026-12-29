'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { describe, it } = require('node:test');

const KOK = path.resolve(__dirname, '..');
const UYGULAMA = __dirname;
const KURULUM_DIR = path.join(UYGULAMA, 'kurulum');

/**
 * ek.nsh içindeki NovaCompareVersions algoritmasının birebir sayısal eşleniği:
 * baştaki v/V ve sondaki -/+ ön/sonekleri temizlenir, her noktalı parça sayısal karşılaştırılır.
 * Dönüş: 0 (eşit), 1 (a > b), 2 (a < b).
 */
function surumKarsilastir(a, b) {
  const temizle = (s) => String(s || '')
    .replace(/^[vV]/, '')
    .replace(/[-+].*$/, '');
  const parcaA = temizle(a).split('.');
  const parcaB = temizle(b).split('.');
  const uzunluk = Math.max(parcaA.length, parcaB.length);
  for (let i = 0; i < uzunluk; i++) {
    const na = Number.parseInt((parcaA[i] || '0').replace(/^0+/, '') || '0', 10) || 0;
    const nb = Number.parseInt((parcaB[i] || '0').replace(/^0+/, '') || '0', 10) || 0;
    if (na > nb) return 1;
    if (na < nb) return 2;
  }
  return 0;
}

/**
 * ek.nsh içindeki kurulum durumu ve sessiz mod kararının eşleniği.
 */
function kurulumDurumuBelirle({ kurulumSurumu, kuruluSurum = '', exeVar = false, kaldiriciVar = false }) {
  if (!kuruluSurum) {
    return exeVar ? 'partial' : 'fresh';
  }
  if (exeVar && !kaldiriciVar) {
    return 'partial';
  }
  const k = surumKarsilastir(kurulumSurumu, kuruluSurum);
  if (k === 1) return 'upgrade';
  if (k === 0) return 'same';
  return 'downgrade';
}

function sessizKurulumIzinliMi(durum, argumanlar = []) {
  if (durum !== 'downgrade') return true;
  return argumanlar.some((a) => String(a).toLowerCase() === '--allow-downgrade');
}

describe('sürüm karşılaştırma ve kurulum durumu', () => {
  it('sayısal karşılaştırma 1.10.0 > 1.9.0 ve tüm sınır durumlarını doğru çözer', () => {
    assert.equal(surumKarsilastir('1.10.0', '1.9.0'), 1);
    assert.equal(surumKarsilastir('1.9.0', '1.10.0'), 2);
    assert.equal(surumKarsilastir('1.2.1', '1.2.1'), 0);
    assert.equal(surumKarsilastir('1.2', '1.2.0'), 0);
    assert.equal(surumKarsilastir('1.08.0', '1.8.0'), 0);
    assert.equal(surumKarsilastir('v1.4.0', '1.3.0'), 1);
    assert.equal(surumKarsilastir('1.3.0', '1.4.0'), 2);
    assert.equal(surumKarsilastir('2.0.0', '1.99.99'), 1);
    assert.equal(surumKarsilastir('1.2.1', '99.0.0'), 2);
    assert.equal(surumKarsilastir('1.3.0-rc.1', '1.3.0'), 0);
  });

  it('kurulum durumlarını (taze, güncelleme, aynı, eski, yarım) doğru sınıflandırır', () => {
    assert.equal(kurulumDurumuBelirle({ kurulumSurumu: '1.3.0' }), 'fresh');
    assert.equal(kurulumDurumuBelirle({ kurulumSurumu: '1.3.0', kuruluSurum: '1.2.1', exeVar: true, kaldiriciVar: true }), 'upgrade');
    assert.equal(kurulumDurumuBelirle({ kurulumSurumu: '1.10.0', kuruluSurum: '1.9.0', exeVar: true, kaldiriciVar: true }), 'upgrade');
    assert.equal(kurulumDurumuBelirle({ kurulumSurumu: '1.3.0', kuruluSurum: '1.3.0', exeVar: true, kaldiriciVar: true }), 'same');
    assert.equal(kurulumDurumuBelirle({ kurulumSurumu: '1.3.0', kuruluSurum: '1.4.0', exeVar: true, kaldiriciVar: true }), 'downgrade');
    assert.equal(kurulumDurumuBelirle({ kurulumSurumu: '1.3.0', kuruluSurum: '', exeVar: true, kaldiriciVar: false }), 'partial');
    assert.equal(kurulumDurumuBelirle({ kurulumSurumu: '1.3.0', kuruluSurum: '1.2.1', exeVar: true, kaldiriciVar: false }), 'partial');
  });

  it('sessiz modda daha yeni sürüm üstüne --allow-downgrade olmadan kurulumu reddeder', () => {
    assert.equal(sessizKurulumIzinliMi('fresh', ['/S']), true);
    assert.equal(sessizKurulumIzinliMi('upgrade', ['/S']), true);
    assert.equal(sessizKurulumIzinliMi('same', ['/S']), true);
    assert.equal(sessizKurulumIzinliMi('downgrade', ['/S']), false);
    assert.equal(sessizKurulumIzinliMi('downgrade', ['/S', '--updated', '--force-run']), false);
    assert.equal(sessizKurulumIzinliMi('downgrade', ['/S', '--allow-downgrade']), true);
  });
});

describe('uygulama/package.json NSIS ayarları ve dosya bilgileri', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(UYGULAMA, 'package.json'), 'utf8'));

  it('çok adımlı, yönetici izni istemeyen ve veri koruyan NSIS yapılandırmasına sahiptir', () => {
    assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
    assert.equal(pkg.author, 'BurakMNV');
    assert.equal(pkg.build.productName, 'Nova');
    assert.match(pkg.build.copyright, /BurakMNV/);
    assert.ok(pkg.description && pkg.description.includes('Nova'));
    assert.equal(pkg.build.win.publisherName, undefined, 'imzasız pakette sahte yayıncı/imza alanı olmamalı');

    const nsis = pkg.build.nsis;
    assert.equal(nsis.oneClick, false);
    assert.equal(nsis.perMachine, false);
    assert.equal(nsis.allowElevation, false);
    assert.equal(nsis.unicode, true);
    assert.equal(nsis.createDesktopShortcut, false);
    assert.equal(nsis.createStartMenuShortcut, false);
    assert.equal(nsis.deleteAppDataOnUninstall, false);
    assert.equal(nsis.displayLanguageSelector, false);
    assert.deepEqual(nsis.installerLanguages, ['en_US', 'tr_TR']);
    assert.equal(nsis.include, 'kurulum/ek.nsh');
  });
});

describe('uygulama/kurulum/ek.nsh şablon ve güvenlik denetimi', () => {
  const raw = fs.readFileSync(path.join(KURULUM_DIR, 'ek.nsh'));
  const text = raw.toString('utf8');

  it('UTF-8 (BOMsuz) kodludur ve sabit sürüm gömmez', () => {
    assert.notEqual(raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf, true, 'UTF-8 BOM olmamalı');
    assert.match(text, /\$\{VERSION\}/);
    assert.doesNotMatch(text, /"[^"]*\b1\.2\.1\b[^"]*"/, 'sürüm metinleri ${VERSION} ile gelmeli');
  });

  it('gerekli tüm electron-builder makrolarını ve 5 sihirbaz sayfasını içerir', () => {
    for (const makro of [
      'customHeader',
      'customInstallMode',
      'preInit',
      'customInit',
      'customWelcomePage',
      'customPageAfterChangeDir',
      'customFinishPage',
      'customInstall',
      'customUnInstall',
    ]) {
      assert.match(text, new RegExp(`!macro\\s+${makro}\\b`), `${makro} makrosu eksik`);
    }
    assert.match(text, /ManifestDPIAware\s+true/);
    assert.match(text, /NovaWelcomeCreate/);
    assert.match(text, /NovaStatusCreate/);
    assert.match(text, /NovaOptionsCreate/);
    assert.match(text, /NovaInstFilesShow/);
    assert.match(text, /NovaFinishCreate/);
  });

  it('sürüm koruması, kısayol koruması, uygulama içi güncelleme ve temiz vazgeçmeyi içerir', () => {
    assert.match(text, /UNINSTALL_REGISTRY_KEY/);
    assert.match(text, /DisplayVersion/);
    assert.match(text, /InstallLocation/);
    assert.match(text, /NovaCompareVersions/);
    assert.match(text, /--allow-downgrade/);
    assert.match(text, /SetErrorLevel\s+2/);
    assert.match(text, /StdUtils\.ExecShellAsUser/);
    assert.match(text, /isUpdated/);
    assert.match(text, /nsProcess::_FindProcess/);
    assert.match(text, /novaKisayol/);
    assert.match(text, /novaKisayolSil/);
    assert.match(text, /NovaCleanupHalfInstall/);
    assert.match(text, /Nova'yı aç/);
    assert.match(text, /Launch Nova/);
    assert.doesNotMatch(text, /RMDir\s+\/r\s+"\$APPDATA\\Nova"/i, 'kullanıcı verisi asla silinmemeli');
  });
});

describe('kurulum BMP görselleri ve üretici betik', () => {
  it('welcome.bmp, page.bmp ve header.bmp geçerli 24-bit 2x BMP ve toplam < 6 MB', () => {
    const beklenen = [
      ['welcome.bmp', 994, 628],
      ['page.bmp', 994, 628],
      ['header.bmp', 994, 114],
    ];
    let toplam = 0;
    for (const [ad, w, h] of beklenen) {
      const yol = path.join(KURULUM_DIR, ad);
      assert.ok(fs.existsSync(yol), `${ad} bulunamadı`);
      const buf = fs.readFileSync(yol);
      toplam += buf.length;
      assert.equal(buf.subarray(0, 2).toString('ascii'), 'BM', `${ad} BMP başlığı geçersiz`);
      assert.equal(buf.readInt32LE(18), w, `${ad} genişlik`);
      assert.equal(buf.readInt32LE(22), h, `${ad} yükseklik`);
      assert.equal(buf.readUInt16LE(28), 24, `${ad} 24-bit olmalı`);
      assert.equal(buf.readUInt32LE(30), 0, `${ad} BI_RGB olmalı`);
    }
    assert.ok(toplam < 6 * 1024 * 1024, `toplam BMP boyutu 6 MB altında olmalı (${toplam} bayt)`);
  });

  it('kurulum-gorsel.mjs encodeBmp24 doğru 24-bit BGR BMP üretir', async () => {
    const { encodeBmp24 } = await import(new URL('../scripts/kurulum-gorsel.mjs', `file://${__filename.replace(/\\/g, '/')}`));
    const rgba = Buffer.from([
      0x11, 0x22, 0x33, 0xff, // (0,0) üst-sol: R=11 G=22 B=33
      0x44, 0x55, 0x66, 0xff, // (1,0) üst-sağ
      0xaa, 0xbb, 0xcc, 0xff, // (0,1) alt-sol
      0xdd, 0xee, 0xff, 0xff, // (1,1) alt-sağ
    ]);
    const bmp = encodeBmp24(2, 2, rgba);
    assert.equal(bmp.subarray(0, 2).toString('ascii'), 'BM');
    assert.equal(bmp.readInt32LE(18), 2);
    assert.equal(bmp.readInt32LE(22), 2);
    assert.equal(bmp.readUInt16LE(28), 24);
    // İlk satır alttan üste olduğu için (0,1) alt-sol: BGR = cc bb aa
    assert.deepEqual([...bmp.subarray(54, 57)], [0xcc, 0xbb, 0xaa]);
  });
});

describe('scripts/kurulum-dene.ps1 denetim kapsamı', () => {
  const ps1 = fs.readFileSync(path.join(KOK, 'scripts', 'kurulum-dene.ps1'), 'utf8');

  it('eski sürüm reddi (99.0.0), --allow-downgrade ve mevcut denetimleri korur', () => {
    assert.match(ps1, /99\.0\.0/);
    assert.match(ps1, /--allow-downgrade/);
    assert.match(ps1, /--updated/);
    assert.match(ps1, /--force-run/);
    assert.match(ps1, /DisplayVersion/);
    assert.match(ps1, /Uninstall Nova\.exe/);
  });
});

describe('dolu klasör koruması', () => {
  const betik = fs.readFileSync(path.join(KURULUM_DIR, 'ek.nsh'), 'utf8');
  const ayril = betik.slice(betik.indexOf('Function NovaOptionsLeave'));

  it('$INSTDIR yalnız yabancı dosya denetiminden sonra yazılır (kaldırıcı klasörü tümden siler)', () => {
    const denetim = ayril.indexOf('Call NovaFolderIsForeign');
    const yazma = ayril.indexOf('StrCpy $INSTDIR "$0"');
    assert.ok(denetim > 0 && yazma > denetim);
    assert.match(ayril, /StrCpy \$0 "\$0\\Nova"/);
  });

  it('yarım kurulum temizliği varsayılan olarak kapalıdır', () => {
    assert.ok(betik.indexOf('StrCpy $NovaDirExistedBefore "1"') < betik.indexOf('StrCpy $NovaDirExistedBefore "0"'));
  });
});
