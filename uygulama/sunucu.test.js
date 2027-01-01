'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { describe, it } = require('node:test');

const {
  calisanIsleriSay,
  donenLogOlustur,
  durumOku,
  esitleVbsYoluBul,
  eskiPidTemizle,
  kasaEsitleTetikle,
  komutSatiriSunucuMu,
  netstatDinleyenPidleriAyristir,
  nodeYoluBul,
  panelIsleriniListele,
  sunucuYoneticisiOlustur,
  surecAgaciOldurSenkron,
} = require('./sunucu.js');

function sahteAltSurec(pid = 42424) {
  const proc = new EventEmitter();
  proc.pid = pid;
  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();
  proc.unrefCagrildi = false;
  proc.unref = () => {
    proc.unrefCagrildi = true;
  };
  return proc;
}

function geciciKlasorOlustur(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkestra-uygulama-test-'));
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

async function sahteHttpSunucuBaslat(t, handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });
  return { server, port, koken: `http://127.0.0.1:${port}` };
}

describe('yardimci fonksiyonlar', () => {
  it('komutSatiriSunucuMu yalniz src/server/index.ts icerenleri kabul eder', () => {
    assert.equal(komutSatiriSunucuMu('node.exe C:\\Work\\nova\\node_modules\\tsx\\dist\\cli.mjs src/server/index.ts'), true);
    assert.equal(komutSatiriSunucuMu('node.exe src\\server\\index.ts'), true);
    assert.equal(komutSatiriSunucuMu('C:\\Windows\\System32\\notepad.exe'), false);
    assert.equal(komutSatiriSunucuMu('node.exe baska/index.ts'), false);
    assert.equal(komutSatiriSunucuMu(null), false);
  });

  it('nodeYoluBul where node ciktisinin ilk satirini windowsHide ile alir', () => {
    const cagrilar = [];
    const sonuc = nodeYoluBul({
      execFileSyncFn: (komut, arglar, sec) => {
        cagrilar.push({ komut, arglar, sec });
        return 'C:\\Program Files\\nodejs\\node.exe\r\nC:\\Diger\\node.exe\r\n';
      },
    });
    assert.equal(sonuc, 'C:\\Program Files\\nodejs\\node.exe');
    assert.equal(cagrilar.length, 1);
    assert.equal(cagrilar[0].komut, 'where');
    assert.deepEqual(cagrilar[0].arglar, ['node']);
    assert.equal(cagrilar[0].sec.windowsHide, true);
  });

  it('nodeYoluBul hata durumunda null doner', () => {
    const sonuc = nodeYoluBul({
      execFileSyncFn: () => {
        throw new Error('INFO: Could not find files');
      },
    });
    assert.equal(sonuc, null);
  });

  it('netstatDinleyenPidleriAyristir yalniz hedef portu dinleyen TCP PIDleri alir', () => {
    const ornek = [
      '  Proto  Local Address          Foreign Address        State           PID',
      '  TCP    127.0.0.1:4545         0.0.0.0:0              LISTENING       12408',
      '  TCP    127.0.0.1:4545         127.0.0.1:53210        ESTABLISHED     12408',
      '  TCP    127.0.0.1:45450        0.0.0.0:0              LISTENING       9999',
      '  TCP    [::1]:4545             [::]:0                 LISTENING       12409',
    ].join('\r\n');
    assert.deepEqual(netstatDinleyenPidleriAyristir(ornek, 4545), [12408, 12409]);
  });

  it('calisanIsleriSay oturum: haric calisan baskan ve seritleri sayar', () => {
    const durum = {
      isler: [
        { id: 'is-1', ajan: 'claude', durum: 'calisiyor' },
        { id: 'oturum:abc', ajan: 'claude', durum: 'calisiyor' },
        { id: 'is-2', ajan: 'claude', durum: 'bekliyor' },
        { id: 's-1', ajan: 'gpt', durum: 'calisiyor' },
        { id: 's-2', ajan: 'gemini', durum: 'calisiyor' },
        { id: 's-3', ajan: 'gemini', durum: 'tamam' },
      ],
    };
    assert.equal(calisanIsleriSay(durum), 3);
    assert.equal(calisanIsleriSay(null), 0);
  });

  it('donenLogOlustur sinir asilinca .1 dosyasina tasir', (t) => {
    const dir = geciciKlasorOlustur(t);
    const logYolu = path.join(dir, 'sunucu.log');
    const yazici = donenLogOlustur(logYolu, { limitBayt: 20 });

    yazici.yaz('1234567890');
    yazici.yaz('1234567890');
    assert.equal(fs.existsSync(`${logYolu}.1`), false);

    yazici.yaz('yeni-satir');
    yazici.kapat();

    assert.equal(fs.existsSync(`${logYolu}.1`), true);
    assert.equal(fs.readFileSync(`${logYolu}.1`, 'utf8'), '12345678901234567890');
    assert.equal(fs.readFileSync(logYolu, 'utf8'), 'yeni-satir');
  });
});

describe('eski PID temizligi', () => {
  it('data/server.pid komut satirinda src/server/index.ts varsa sureci kapatir', async (t) => {
    const dir = geciciKlasorOlustur(t);
    const pidDosyasi = path.join(dir, 'server.pid');
    fs.writeFileSync(pidDosyasi, '31337\n', 'utf8');

    const oldurulenler = [];
    const sonuc = await eskiPidTemizle({
      pidDosyasi,
      komutSatiriOkuFn: async (pid) => {
        assert.equal(pid, 31337);
        return 'C:\\Program Files\\nodejs\\node.exe C:\\Work\\nova\\node_modules\\tsx\\dist\\cli.mjs src/server/index.ts';
      },
      surecOldurFn: async (pid) => {
        oldurulenler.push(pid);
        return true;
      },
    });

    assert.equal(sonuc.temizlendi, true);
    assert.deepEqual(oldurulenler, [31337]);
  });

  it('data/server.pid baska bir surece aitse kesinlikle dokunmaz', async (t) => {
    const dir = geciciKlasorOlustur(t);
    const pidDosyasi = path.join(dir, 'server.pid');
    fs.writeFileSync(pidDosyasi, '55555', 'utf8');

    const oldurulenler = [];
    const sonuc = await eskiPidTemizle({
      pidDosyasi,
      komutSatiriOkuFn: async () => 'C:\\Windows\\System32\\notepad.exe C:\\not.txt',
      surecOldurFn: async (pid) => {
        oldurulenler.push(pid);
        return true;
      },
    });

    assert.equal(sonuc.temizlendi, false);
    assert.equal(sonuc.neden, 'eslesmedi');
    assert.deepEqual(oldurulenler, []);
  });
});

describe('baslatma, oncelik ve port devralma', () => {
  it('sunucuyu kabuktan bagimsiz (detached), penceresiz baslatir ve PRIORITY_BELOW_NORMAL uygular', async (t) => {
    const dir = geciciKlasorOlustur(t);
    const tsxYolu = path.join(dir, 'node_modules', 'tsx', 'dist', 'loader.mjs');
    fs.mkdirSync(path.dirname(tsxYolu), { recursive: true });
    fs.writeFileSync(tsxYolu, '', 'utf8');

    const spawnCagrilar = [];
    const oncelikCagrilar = [];
    const sahteProc = sahteAltSurec(8811);

    const yonetici = sunucuYoneticisiOlustur({
      repoKok: dir,
      hazirMiFn: async () => false,
      nodeYoluBulFn: () => 'C:\\node\\node.exe',
      spawnFn: (komut, arglar, sec) => {
        spawnCagrilar.push({ komut, arglar, sec });
        return sahteProc;
      },
      setPriorityFn: (pid, oncelik) => {
        oncelikCagrilar.push({ pid, oncelik });
      },
    });

    const sonuc = await yonetici.baslat();
    assert.deepEqual(sonuc, { ok: true, pid: 8811 });
    assert.equal(spawnCagrilar.length, 1);
    assert.equal(spawnCagrilar[0].komut, 'C:\\node\\node.exe');
    assert.deepEqual(spawnCagrilar[0].arglar, ['--import', pathToFileURL(tsxYolu).href, 'src/server/index.ts']);
    assert.equal(spawnCagrilar[0].sec.cwd, dir);
    assert.equal(spawnCagrilar[0].sec.windowsHide, true);
    assert.equal(spawnCagrilar[0].sec.detached, true);
    assert.deepEqual(spawnCagrilar[0].sec.stdio, ['ignore', 'pipe', 'pipe']);

    assert.deepEqual(oncelikCagrilar, [
      { pid: 8811, oncelik: os.constants.priority.PRIORITY_BELOW_NORMAL },
    ]);

    sahteProc.stdout.emit('data', Buffer.from('merhaba stdout\n'));
    sahteProc.stderr.emit('data', Buffer.from('merhaba stderr\n'));
    sahteProc.emit('exit', 0, null);

    assert.equal(fs.readFileSync(path.join(dir, 'data', 'sunucu.log'), 'utf8'), 'merhaba stdout\n');
    assert.equal(fs.readFileSync(path.join(dir, 'data', 'sunucu.err.log'), 'utf8'), 'merhaba stderr\n');
  });

  it('Node bulunamazsa node-yok hatasi doner ve spawn cagirmaz', async (t) => {
    const dir = geciciKlasorOlustur(t);
    let spawnSayisi = 0;

    const yonetici = sunucuYoneticisiOlustur({
      repoKok: dir,
      hazirMiFn: async () => false,
      nodeYoluBulFn: () => null,
      spawnFn: () => {
        spawnSayisi += 1;
        return sahteAltSurec();
      },
    });

    const sonuc = await yonetici.baslat();
    assert.equal(sonuc.ok, false);
    assert.equal(sonuc.neden, 'node-yok');
    assert.equal(spawnSayisi, 0);
  });

  it('4545 zaten elle acilmis sunucudaysa once onu kapatip kendi alt surecini baslatir', async (t) => {
    const dir = geciciKlasorOlustur(t);
    const tsxYolu = path.join(dir, 'node_modules', 'tsx', 'dist', 'loader.mjs');
    fs.mkdirSync(path.dirname(tsxYolu), { recursive: true });
    fs.writeFileSync(tsxYolu, '', 'utf8');

    let eskiAcik = true;
    const oldurulenler = [];
    const sahteProc = sahteAltSurec(9922);

    const yonetici = sunucuYoneticisiOlustur({
      repoKok: dir,
      hazirMiFn: async () => eskiAcik,
      durumOkuFn: async () => ({ isler: [] }),
      portPidBulFn: async () => [7700],
      komutSatiriOkuFn: async (pid) => (pid === 7700 ? 'node.exe tsx src/server/index.ts' : null),
      surecOldurFn: async (pid) => {
        oldurulenler.push(pid);
        eskiAcik = false;
        return true;
      },
      nodeYoluBulFn: () => 'C:\\node\\node.exe',
      spawnFn: () => sahteProc,
      setPriorityFn: () => {},
    });

    const sonuc = await yonetici.baslat();
    assert.deepEqual(oldurulenler, [7700]);
    assert.deepEqual(sonuc, { ok: true, pid: 9922 });
    sahteProc.emit('exit', 0, null);
  });
});

describe('kapanis sirasi (sahte uc + sahte surec)', () => {
  it('calisan is varken onay ister; vazgecilirse kapatmaz, onaylaninca /api/kapat + esitle calisir', async (t) => {
    const dir = geciciKlasorOlustur(t);
    const dataDir = path.join(dir, 'data');
    const tsxYolu = path.join(dir, 'node_modules', 'tsx', 'dist', 'loader.mjs');
    const vbsYolu = path.join(dir, 'esitle-gizli.vbs');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(path.dirname(tsxYolu), { recursive: true });
    fs.writeFileSync(tsxYolu, '', 'utf8');
    fs.writeFileSync(path.join(dataDir, 'token'), 'gizli-test-token-12345678901234567890', 'utf8');
    fs.writeFileSync(vbsYolu, "' sahte vbs\n", 'utf8');

    const kapatIstekleri = [];
    const durdurulanlar = new Set();
    const sahteProc = sahteAltSurec(61001);

    const { port, koken } = await sahteHttpSunucuBaslat(t, (req, res) => {
      if (req.method === 'GET' && req.url === '/api/durum') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({
          isler: durdurulanlar.size >= 2 ? [] : [
            { id: 'baskan-1', ajan: 'claude', durum: 'calisiyor', kaynak: 'panel' },
            { id: 'oturum:harici', ajan: 'claude', durum: 'calisiyor', tur: 'oturum' },
            { id: 'serit-1', ajan: 'gemini', durum: 'calisiyor', tur: 'serit', kaynak: 'defter' },
          ],
        }));
        return;
      }
      if (req.method === 'POST' && (req.url === '/api/is/baskan-1/durdur' || req.url === '/api/serit/serit-1/durdur')) {
        durdurulanlar.add(req.url);
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      if (req.method === 'POST' && req.url === '/api/kapat') {
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          kapatIstekleri.push({
            token: req.headers['x-orkestra-token'],
            origin: req.headers.origin,
            govde: JSON.parse(Buffer.concat(chunks).toString('utf8')),
          });
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
          setTimeout(() => sahteProc.emit('exit', 0, null), 20);
        });
        return;
      }
      res.writeHead(404).end();
    });

    const spawnCagrilar = [];
    const oldurulenler = [];

    const yonetici = sunucuYoneticisiOlustur({
      repoKok: dir,
      port,
      koken,
      vbsYolu,
      kapatBeklemeMs: 1000,
      hazirMiFn: async () => false,
      nodeYoluBulFn: () => 'C:\\node\\node.exe',
      spawnFn: (komut, arglar, sec) => {
        spawnCagrilar.push({ komut, arglar, sec });
        if (komut === 'wscript.exe') {
          return sahteAltSurec(70001);
        }
        return sahteProc;
      },
      setPriorityFn: () => {},
      surecOldurFn: async (pid) => {
        oldurulenler.push(pid);
        return true;
      },
    });

    await yonetici.baslat();

    // Ilk deneme: Vazgec
    const sorulanSayilar = [];
    const ilk = await yonetici.kapat({
      onayIste: async (n) => {
        sorulanSayilar.push(n);
        return false;
      },
    });
    assert.deepEqual(sorulanSayilar, [2]);
    assert.equal(ilk.iptal, true);
    assert.equal(kapatIstekleri.length, 0);
    assert.equal(oldurulenler.length, 0);
    assert.equal(spawnCagrilar.filter((c) => c.komut === 'wscript.exe').length, 0);

    // Ikinci deneme: Kapat ve durdur
    const ikinci = await yonetici.kapat({
      onayIste: async (n) => {
        sorulanSayilar.push(n);
        return true;
      },
    });
    assert.deepEqual(sorulanSayilar, [2, 2]);
    assert.equal(ikinci.iptal, false);
    assert.equal(ikinci.yontem, 'api');
    assert.equal(ikinci.esitle, true);
    assert.equal(oldurulenler.length, 0);

    assert.equal(kapatIstekleri.length, 1);
    assert.equal(kapatIstekleri[0].token, 'gizli-test-token-12345678901234567890');
    assert.equal(kapatIstekleri[0].origin, koken);
    assert.deepEqual(kapatIstekleri[0].govde, { zorla: true });

    const wscript = spawnCagrilar.filter((c) => c.komut === 'wscript.exe');
    assert.equal(wscript.length, 1);
    assert.deepEqual(wscript[0].arglar, ['//B', '//NoLogo', vbsYolu]);
    assert.equal(wscript[0].sec.detached, true);
    assert.equal(wscript[0].sec.stdio, 'ignore');
    assert.equal(wscript[0].sec.windowsHide, true);
  });

  it('POST /api/kapat 404 donerse dogrudan kendi PID icin taskkill cagirir', async (t) => {
    const dir = geciciKlasorOlustur(t);
    const tsxYolu = path.join(dir, 'node_modules', 'tsx', 'dist', 'loader.mjs');
    fs.mkdirSync(path.dirname(tsxYolu), { recursive: true });
    fs.writeFileSync(tsxYolu, '', 'utf8');

    const { port, koken } = await sahteHttpSunucuBaslat(t, (req, res) => {
      if (req.method === 'GET' && req.url === '/api/durum') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ isler: [] }));
        return;
      }
      res.writeHead(404).end();
    });

    const sahteProc = sahteAltSurec(62002);
    const oldurulenler = [];

    const yonetici = sunucuYoneticisiOlustur({
      repoKok: dir,
      port,
      koken,
      vbsYolu: path.join(dir, 'yok.vbs'),
      kapatBeklemeMs: 5000,
      hazirMiFn: async () => false,
      nodeYoluBulFn: () => 'C:\\node\\node.exe',
      spawnFn: () => sahteProc,
      setPriorityFn: () => {},
      surecOldurFn: async (pid) => {
        oldurulenler.push(pid);
        sahteProc.emit('exit', 1, null);
        return true;
      },
    });

    await yonetici.baslat();
    const baslangic = Date.now();
    const sonuc = await yonetici.kapat();
    const gecenMs = Date.now() - baslangic;

    assert.equal(sonuc.yontem, '404-taskkill');
    assert.equal(sonuc.esitle, false);
    assert.deepEqual(oldurulenler, [62002]);
    assert.ok(gecenMs < 2000, `404 sonrasi beklenmeden taskkill yapilmaliydi (${gecenMs}ms)`);
  });

  it('POST /api/kapat 200 donup surec zaman asiminda cikmazsa taskkill cagirir', async (t) => {
    const dir = geciciKlasorOlustur(t);
    const tsxYolu = path.join(dir, 'node_modules', 'tsx', 'dist', 'loader.mjs');
    fs.mkdirSync(path.dirname(tsxYolu), { recursive: true });
    fs.writeFileSync(tsxYolu, '', 'utf8');

    const { port, koken } = await sahteHttpSunucuBaslat(t, (req, res) => {
      if (req.method === 'GET' && req.url === '/api/durum') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ isler: [] }));
        return;
      }
      if (req.method === 'POST' && req.url === '/api/kapat') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      res.writeHead(404).end();
    });

    const sahteProc = sahteAltSurec(63003);
    const oldurulenler = [];

    const yonetici = sunucuYoneticisiOlustur({
      repoKok: dir,
      port,
      koken,
      vbsYolu: path.join(dir, 'yok.vbs'),
      kapatBeklemeMs: 60,
      hazirMiFn: async () => false,
      nodeYoluBulFn: () => 'C:\\node\\node.exe',
      spawnFn: () => sahteProc,
      setPriorityFn: () => {},
      surecOldurFn: async (pid) => {
        oldurulenler.push(pid);
        sahteProc.emit('exit', 1, null);
        return true;
      },
    });

    await yonetici.baslat();
    const sonuc = await yonetici.kapat();

    assert.equal(sonuc.yontem, 'zaman-asimi-taskkill');
    assert.deepEqual(oldurulenler, [63003]);
  });

  it('acilTemizleSenkron yalniz kendi PID icin senkron taskkill /PID /T /F cagirir', async (t) => {
    const dir = geciciKlasorOlustur(t);
    const tsxYolu = path.join(dir, 'node_modules', 'tsx', 'dist', 'loader.mjs');
    fs.mkdirSync(path.dirname(tsxYolu), { recursive: true });
    fs.writeFileSync(tsxYolu, '', 'utf8');

    const sahteProc = sahteAltSurec(64004);
    const senkronCagrilar = [];

    const yonetici = sunucuYoneticisiOlustur({
      repoKok: dir,
      hazirMiFn: async () => false,
      nodeYoluBulFn: () => 'C:\\node\\node.exe',
      spawnFn: () => sahteProc,
      setPriorityFn: () => {},
      execFileSyncFn: (komut, arglar, sec) => {
        senkronCagrilar.push({ komut, arglar, sec });
      },
    });

    await yonetici.baslat();
    yonetici.acilTemizleSenkron();
    yonetici.acilTemizleSenkron();

    assert.equal(senkronCagrilar.length, 1);
    assert.equal(senkronCagrilar[0].komut, 'taskkill.exe');
    assert.deepEqual(senkronCagrilar[0].arglar, ['/PID', '64004', '/T', '/F']);
    assert.equal(senkronCagrilar[0].sec.windowsHide, true);

    // Kendi process.pid asla oldurulmez
    let dokunuldu = false;
    assert.equal(
      surecAgaciOldurSenkron(process.pid, {
        execFileSyncFn: () => {
          dokunuldu = true;
        },
      }),
      false,
    );
    assert.equal(dokunuldu, false);
  });

  it('kasaEsitleTetikle vbs yoksa atlar, varsa unref eder', (t) => {
    const dir = geciciKlasorOlustur(t);
    const yokVbs = path.join(dir, 'yok.vbs');
    const varVbs = path.join(dir, 'esitle-gizli.vbs');
    fs.writeFileSync(varVbs, '', 'utf8');

    assert.equal(kasaEsitleTetikle({ vbsYolu: yokVbs }), false);

    const sahte = sahteAltSurec(777);
    const ok = kasaEsitleTetikle({
      vbsYolu: varVbs,
      spawnFn: () => sahte,
    });
    assert.equal(ok, true);
    assert.equal(sahte.unrefCagrildi, true);
  });
});

describe('main.js ve yukleniyor.html sozlesme kontrolleri', () => {
  it('main.js schtasks icermez; acilisi ilk boya sonra gosterir ve yalniz acik geri donuste odak alir', () => {
    const kaynak = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
    assert.equal(/schtasks/i.test(kaynak), false, 'schtasks tamamen kaldirilmali');
    assert.equal(/backgroundThrottling:\s*false/.test(kaynak), true, 'backgroundThrottling false olmali (arka planda kisilma yok)');
    assert.equal(kaynak.match(/moveTop\s*\(/g)?.length, 1);
    assert.match(kaynak, /anaPencere\.focus\(\);[\s\S]{0,150}if \(!anaPencere\.isFocused\(\)\) \{\s*anaPencere\.moveTop\(/);
    assert.equal(/flashFrame\s*\(/.test(kaynak), false, 'flashFrame kullanilmamali');

    const focusEslesmeler = kaynak.match(/\.focus\s*\(/g) || [];
    const showEslesmeler = kaynak.match(/(?<!bildirim)\.show\s*\(/g) || [];
    assert.equal(focusEslesmeler.length, 1, 'focus() yalniz kullanici veya sesle geri acilista olmali');
    assert.equal(showEslesmeler.length, 2, 'show() ilk boya veya acik geri donus disinda olmamali');
    assert.match(kaynak, /once\('ready-to-show',[\s\S]{0,100}pencere\.show/);
  });

  it('yukleniyor.html Node bulunamadi hata mesajini destekler', () => {
    const html = fs.readFileSync(path.join(__dirname, 'yukleniyor.html'), 'utf8');
    const script = fs.readFileSync(path.join(__dirname, 'yukleniyor.js'), 'utf8');
    assert.match(html, /<script\s+src="yukleniyor\.js"\s+defer>/);
    assert.match(script, /\['node-yok',\s*t\('Node\.js bulunamadı[^']*', 'Node\.js not found/);
  });
});

it('sürekli Nova merkezini açılışta veya çıkışta durdurmaz',async()=>{
  const yonetici=sunucuYoneticisiOlustur({
    fsMod:{existsSync:()=>true,readFileSync:()=> '10101'},
    durumOkuFn:async()=>({merkezPid:10101}),
    surecOldurFn:async()=>assert.fail('merkeze dokunma'),
    spawnFn:()=>assert.fail('ikinci sunucu açma')
  });
  assert.equal((await yonetici.baslat()).ortak,true);
  assert.equal((await yonetici.kapat()).yontem,'merkez');
  assert.equal(komutSatiriSunucuMu('node src/server/index.ts --merkez'),false);
});

it('durumOku token dosyasındaki tokeni başlıkla gönderir; adrese koymaz', async (t) => {
  const gelen = [];
  const { koken } = await sahteHttpSunucuBaslat(t, (req, res) => {
    gelen.push({ url: req.url, token: req.headers['x-orkestra-token'] });
    res.setHeader('content-type', 'application/json');
    res.end(req.headers['x-orkestra-token'] === 'gizli' ? '{"merkezPid":42}' : '{"hazir":true}');
  });
  assert.deepEqual(await durumOku(`${koken}/api/durum`, 1000, http, 'gizli'), { merkezPid: 42 });
  assert.deepEqual(await durumOku(`${koken}/api/durum`, 1000, http), { hazir: true });
  assert.deepEqual(gelen, [{ url: '/api/durum', token: 'gizli' }, { url: '/api/durum', token: undefined }]);
});

describe('§6 kapatma sorusu gerçeği: üç yol, dış oturum hariç ve durmayan iş bildirimi', () => {
  it('dış Claude/Codex oturumlarını saymaz; yalnız panel işleri 0 ise soru sormaz', async (t) => {
    const dir = geciciKlasorOlustur(t);
    const tsxYolu = path.join(dir, 'node_modules', 'tsx', 'dist', 'loader.mjs');
    fs.mkdirSync(path.dirname(tsxYolu), { recursive: true });
    fs.writeFileSync(tsxYolu, '', 'utf8');

    const durum = {
      isler: [
        { id: 'oturum:claude-1', ajan: 'claude', durum: 'calisiyor', tur: 'oturum', mesajAlir: false },
        { id: 'codex-ext', ajan: 'gpt', durum: 'calisiyor', tur: 'oturum', kaynak: 'harici', mesajAlir: false },
        { id: 'harici-3', ajan: 'claude', durum: 'calisiyor', harici: true },
      ],
    };
    assert.deepEqual(panelIsleriniListele(durum), []);
    assert.equal(calisanIsleriSay(durum), 0);

    const sahteProc = sahteAltSurec(71001);
    let soruldu = false;
    const yonetici = sunucuYoneticisiOlustur({
      repoKok: dir,
      hazirMiFn: async () => false,
      durumOkuFn: async () => durum,
      nodeYoluBulFn: () => 'C:\\node\\node.exe',
      spawnFn: () => sahteProc,
      setPriorityFn: () => {},
      kapatIstegiFn: async () => {
        setTimeout(() => sahteProc.emit('exit', 0, null), 10);
        return { ok: true, status: 200 };
      },
    });
    await yonetici.baslat();
    const sonuc = await yonetici.kapat({ onayIste: async () => { soruldu = true; return 'vazgec'; } });
    assert.equal(soruldu, false);
    assert.equal(sonuc.iptal, false);
  });

  it('Arka planda sürsün seçilince sunucu ve işlere dokunmadan kapanır', async (t) => {
    const dir = geciciKlasorOlustur(t);
    const tsxYolu = path.join(dir, 'node_modules', 'tsx', 'dist', 'loader.mjs');
    fs.mkdirSync(path.dirname(tsxYolu), { recursive: true });
    fs.writeFileSync(tsxYolu, '', 'utf8');

    const sahteProc = sahteAltSurec(71002);
    let durdurCagrildi = 0;
    let kapatCagrildi = 0;
    const yonetici = sunucuYoneticisiOlustur({
      repoKok: dir,
      hazirMiFn: async () => false,
      durumOkuFn: async () => ({
        isler: [{ id: 'panel-1', ajan: 'claude', durum: 'calisiyor', kaynak: 'panel', gorev: 'Rapor hazırla' }],
      }),
      nodeYoluBulFn: () => 'C:\\node\\node.exe',
      spawnFn: () => sahteProc,
      setPriorityFn: () => {},
      isDurdurFn: async () => { durdurCagrildi += 1; return { ok: true, status: 200 }; },
      kapatIstegiFn: async () => { kapatCagrildi += 1; return { ok: true, status: 200 }; },
      surecOldurFn: async () => assert.fail('Arka planda sürsün sunucuyu öldürmemeli'),
    });
    await yonetici.baslat();
    const sonuc = await yonetici.kapat({ onayIste: async (n) => { assert.equal(n, 1); return 'arka-plan'; } });
    assert.equal(sonuc.iptal, false);
    assert.equal(sonuc.yontem, 'arka-plan');
    assert.equal(durdurCagrildi, 0);
    assert.equal(kapatCagrildi, 0);
  });

  it('İşleri durdur ve kapat her panel işini iptal uç noktasıyla durdurur; durmayan işi adıyla bildirir', async (t) => {
    const dir = geciciKlasorOlustur(t);
    const tsxYolu = path.join(dir, 'node_modules', 'tsx', 'dist', 'loader.mjs');
    fs.mkdirSync(path.dirname(tsxYolu), { recursive: true });
    fs.writeFileSync(tsxYolu, '', 'utf8');

    const sahteProc = sahteAltSurec(71003);
    const durdurIstekleri = [];
    const bildirilenler = [];
    let aktifIsler = [
      { id: 'p-ok', ajan: 'claude', durum: 'calisiyor', kaynak: 'panel', gorev: 'Duran iş' },
      { id: 's-takili', ajan: 'gemini', durum: 'calisiyor', tur: 'serit', kaynak: 'defter', gorev: 'Takılan şerit' },
    ];
    const yonetici = sunucuYoneticisiOlustur({
      repoKok: dir,
      durdurmaBeklemeMs: 120,
      durdurmaYoklamaMs: 30,
      hazirMiFn: async () => false,
      durumOkuFn: async () => ({ isler: aktifIsler }),
      nodeYoluBulFn: () => 'C:\\node\\node.exe',
      spawnFn: () => sahteProc,
      setPriorityFn: () => {},
      isDurdurFn: async (is) => {
        durdurIstekleri.push(is);
        if (is.id === 'p-ok') aktifIsler = aktifIsler.filter((x) => x.id !== 'p-ok');
        return { ok: true, status: 200 };
      },
      kapatIstegiFn: async () => {
        setTimeout(() => sahteProc.emit('exit', 0, null), 10);
        return { ok: true, status: 200 };
      },
    });
    await yonetici.baslat();
    const sonuc = await yonetici.kapat({
      onayIste: async () => 'durdur',
      durmayanBildir: async (liste) => { bildirilenler.push(...liste); },
    });
    assert.equal(sonuc.iptal, false);
    assert.deepEqual(durdurIstekleri.map((x) => [x.id, x.serit]), [['p-ok', false], ['s-takili', true]]);
    assert.deepEqual(bildirilenler.map((x) => x.ad), ['Takılan şerit']);
    assert.deepEqual(sonuc.durmayanlar.map((x) => x.id), ['s-takili']);
  });

  it('esitleVbsYoluBul sabit geliştirici yolu içermez, env ve config.json kullanır', (t) => {
    const dir = geciciKlasorOlustur(t);
    assert.equal(esitleVbsYoluBul({ repoKok: dir, env: {} }), '');
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ esitleVbsYolu: 'C:\\custom\\esitle.vbs' }), 'utf8');
    assert.equal(esitleVbsYoluBul({ repoKok: dir, env: {} }), 'C:\\custom\\esitle.vbs');
    assert.equal(esitleVbsYoluBul({ repoKok: dir, env: { ORKESTRA_ESITLE_VBS: 'C:\\env\\esitle.vbs' } }), 'C:\\env\\esitle.vbs');
  });
});
