'use strict';

const { execFile, execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { sunucuKapatilsinMi } = require('./kimlik.js');

const PORT = 4545;
const HEDEF_KOKEN = `http://127.0.0.1:${PORT}`;
const DURUM_URL = `${HEDEF_KOKEN}/api/durum`;
const KAPAT_URL = `${HEDEF_KOKEN}/api/kapat`;
const LOG_LIMIT_BAYT = 5 * 1024 * 1024;
const KAPAT_BEKLEME_MS = 6000;
const DURDURMA_BEKLEME_MS = 8000;
const PORT_BOSALMA_BEKLEME_MS = 4000;
const SUNUCU_IMZA = 'src/server/index.ts';
const ESITLE_VBS_YOL = '';

function esitleVbsYoluBul({ repoKok = path.resolve(__dirname, '..'), env = process.env, fsMod = fs } = {}) {
  if (typeof env?.ORKESTRA_ESITLE_VBS === 'string' && env.ORKESTRA_ESITLE_VBS.trim()) {
    return env.ORKESTRA_ESITLE_VBS.trim();
  }
  try {
    const cfgYol = path.join(repoKok, 'config.json');
    if (fsMod.existsSync(cfgYol)) {
      const cfg = JSON.parse(fsMod.readFileSync(cfgYol, 'utf8'));
      if (typeof cfg?.esitleVbsYolu === 'string' && cfg.esitleVbsYolu.trim()) {
        return cfg.esitleVbsYolu.trim();
      }
    }
  } catch {
    // config.json yoksa veya okunamadiysa esitleme atlanir.
  }
  return '';
}

function bekle(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function gecerliPid(pid) {
  return Number.isInteger(pid) && pid > 0;
}

function komutSatiriSunucuMu(komutSatiri) {
  if (typeof komutSatiri !== 'string' || !komutSatiri) return false;
  if (komutSatiri.includes('--merkez')) return false;
  return komutSatiri.replace(/\\/g, '/').includes(SUNUCU_IMZA);
}

function nodeYoluBul({ execFileSyncFn = execFileSync } = {}) {
  try {
    const cikti = execFileSyncFn('where', ['node'], {
      windowsHide: true,
      encoding: 'utf8',
    });
    const ilk = String(cikti || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean);
    return ilk || null;
  } catch {
    return null;
  }
}

function donenLogOlustur(dosyaYolu, { limitBayt = LOG_LIMIT_BAYT, fsMod = fs } = {}) {
  const yedekYol = `${dosyaYolu}.1`;
  let fd = null;
  let boyut = 0;

  function klasorHazirla() {
    try {
      fsMod.mkdirSync(path.dirname(dosyaYolu), { recursive: true });
    } catch {
      // Klasor zaten varsa veya olusturulamazsa yazma asamasinda yakalanir.
    }
  }

  function kapat() {
    if (fd !== null) {
      try {
        fsMod.closeSync(fd);
      } catch {
        // Kapatma hatasi yoksayilir.
      }
      fd = null;
    }
  }

  function dondur() {
    kapat();
    try {
      if (fsMod.existsSync(yedekYol)) {
        fsMod.rmSync(yedekYol, { force: true });
      }
      if (fsMod.existsSync(dosyaYolu)) {
        fsMod.renameSync(dosyaYolu, yedekYol);
      }
    } catch {
      // Tasima hatasi olursa yeni yazma denemesi devam eder.
    }
    boyut = 0;
  }

  function baslangicDurumuOku() {
    klasorHazirla();
    try {
      if (fsMod.existsSync(dosyaYolu)) {
        const bilgi = fsMod.statSync(dosyaYolu);
        boyut = bilgi.size;
        if (boyut >= limitBayt) {
          dondur();
        }
      }
    } catch {
      boyut = 0;
    }
  }

  baslangicDurumuOku();

  function yaz(veri) {
    const buf = Buffer.isBuffer(veri) ? veri : Buffer.from(String(veri), 'utf8');
    if (buf.length === 0) return;

    try {
      if (boyut > 0 && boyut + buf.length > limitBayt) {
        dondur();
      }
      if (fd === null) {
        klasorHazirla();
        fd = fsMod.openSync(dosyaYolu, 'a');
      }
      fsMod.writeSync(fd, buf);
      boyut += buf.length;
      if (boyut > limitBayt) {
        dondur();
      }
    } catch {
      kapat();
    }
  }

  return { yaz, kapat };
}

function execFileAsync(execFileFn, komut, argumanlar, secenekler) {
  return new Promise((resolve) => {
    try {
      execFileFn(komut, argumanlar, secenekler, (err, stdout) => {
        if (err) {
          resolve({ ok: false, stdout: String(stdout || ''), hata: err });
          return;
        }
        resolve({ ok: true, stdout: String(stdout || '') });
      });
    } catch (err) {
      resolve({ ok: false, stdout: '', hata: err });
    }
  });
}

async function surecKomutSatiriOku(pid, { execFileFn = execFile } = {}) {
  if (!gecerliPid(pid)) return null;
  const sonuc = await execFileAsync(
    execFileFn,
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`,
    ],
    { windowsHide: true, timeout: 4000, encoding: 'utf8' },
  );
  if (!sonuc.ok) return null;
  const temiz = sonuc.stdout.trim();
  return temiz || null;
}

function netstatDinleyenPidleriAyristir(cikti, port) {
  const pidler = new Set();
  const portSonu = `:${port}`;
  for (const satir of String(cikti || '').split(/\r?\n/)) {
    const parcalar = satir.trim().split(/\s+/);
    if (parcalar.length < 5) continue;
    if (parcalar[0].toUpperCase() !== 'TCP') continue;
    const yerel = parcalar[1];
    const durum = parcalar[3].toUpperCase();
    const pid = Number.parseInt(parcalar[4], 10);
    if (!yerel.endsWith(portSonu)) continue;
    if (durum !== 'LISTENING' && durum !== 'LISTEN' && !durum.startsWith('D')) continue;
    if (gecerliPid(pid)) pidler.add(pid);
  }
  return [...pidler];
}

async function portDinleyenPidleriBul(port = PORT, { execFileFn = execFile } = {}) {
  const sonuc = await execFileAsync(
    execFileFn,
    'netstat.exe',
    ['-ano', '-p', 'tcp'],
    { windowsHide: true, timeout: 4000, encoding: 'utf8' },
  );
  if (!sonuc.ok) return [];
  return netstatDinleyenPidleriAyristir(sonuc.stdout, port);
}

function surecAgaciOldurSenkron(pid, { execFileSyncFn = execFileSync } = {}) {
  if (!gecerliPid(pid) || pid === process.pid) return false;
  try {
    execFileSyncFn('taskkill.exe', ['/PID', String(pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

async function surecAgaciOldur(pid, { execFileFn = execFile } = {}) {
  if (!gecerliPid(pid) || pid === process.pid) return false;
  const sonuc = await execFileAsync(
    execFileFn,
    'taskkill.exe',
    ['/PID', String(pid), '/T', '/F'],
    { windowsHide: true, timeout: 5000, encoding: 'utf8' },
  );
  return sonuc.ok;
}

function sunucuHazirMi(durumUrl = DURUM_URL, zamanAsimiMs = 2000, httpMod = http) {
  return new Promise((resolve) => {
    let bitti = false;
    const tamamla = (sonuc) => {
      if (bitti) return;
      bitti = true;
      resolve(sonuc);
    };

    const req = httpMod.get(durumUrl, { timeout: zamanAsimiMs }, (res) => {
      const ok = typeof res.statusCode === 'number' && res.statusCode >= 200 && res.statusCode < 300;
      res.resume();
      tamamla(ok);
    });

    req.on('timeout', () => {
      req.destroy();
      tamamla(false);
    });

    req.on('error', () => {
      tamamla(false);
    });
  });
}

function durumOku(durumUrl = DURUM_URL, zamanAsimiMs = 2000, httpMod = http, token = '') {
  return new Promise((resolve) => {
    let bitti = false;
    const tamamla = (sonuc) => {
      if (bitti) return;
      bitti = true;
      resolve(sonuc);
    };

    // /api/durum tokensiz yalnız { hazir: true } döner; iş listesi ve merkezPid için token gerekir.
    const secenek = { timeout: zamanAsimiMs };
    if (token) secenek.headers = { 'x-orkestra-token': token };
    const req = httpMod.get(durumUrl, secenek, (res) => {
      if (typeof res.statusCode !== 'number' || res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        tamamla(null);
        return;
      }
      const parcalar = [];
      res.on('data', (parca) => parcalar.push(parca));
      res.on('end', () => {
        try {
          const metin = Buffer.concat(parcalar).toString('utf8');
          tamamla(JSON.parse(metin));
        } catch {
          tamamla(null);
        }
      });
      res.on('error', () => tamamla(null));
    });

    req.on('timeout', () => {
      req.destroy();
      tamamla(null);
    });

    req.on('error', () => {
      tamamla(null);
    });
  });
}

/**
 * Yalnız panelin başlattığı ve durdurabildiği işleri döndürür (§6).
 * Dış Claude/Codex masaüstü oturumları (oturum:*, tur:'oturum', kaynak:'oturum'|'harici', mesajAlir:false) sayılmaz.
 */
function panelIsleriniListele(durum) {
  if (!durum || !Array.isArray(durum.isler)) return [];
  const liste = [];
  for (const is of durum.isler) {
    if (!is || is.durum !== 'calisiyor') continue;
    const id = typeof is.id === 'string' ? is.id.trim() : '';
    if (!id || id.startsWith('oturum:')) continue;
    if (is.tur === 'oturum' || is.kaynak === 'oturum' || is.kaynak === 'harici' || is.harici === true) continue;
    const serit = is.tur === 'serit' || is.kaynak === 'defter' || is.ajan === 'gpt' || is.ajan === 'gemini';
    const kaynakPanel = is.kaynak === 'panel' || is.kaynak === 'defter';
    const baskan = is.tur === 'baskan' || is.mesajAlir === true || (is.ajan === 'claude' && is.mesajAlir !== false);
    if (!kaynakPanel && !serit && !baskan) continue;
    const ad = String(is.gorev || is.baslik || id).trim().slice(0, 120) || id;
    liste.push({ id, ad, serit });
  }
  return liste;
}

function calisanIsleriSay(durum) {
  return panelIsleriniListele(durum).length;
}

function isDurdurIstegiGonder({
  koken = HEDEF_KOKEN,
  id,
  serit = false,
  tokenDosyasi,
  zamanAsimiMs = 4000,
  httpMod = http,
  fsMod = fs,
}) {
  return new Promise((resolve) => {
    let bitti = false;
    const tamamla = (sonuc) => {
      if (bitti) return;
      bitti = true;
      resolve(sonuc);
    };
    const yol = (serit ? '/api/serit/' : '/api/is/') + encodeURIComponent(id) + '/durdur';
    let url;
    try {
      url = new URL(yol, koken);
    } catch (err) {
      tamamla({ ok: false, status: 0, hata: String(err) });
      return;
    }
    const govde = '{}';
    const token = tokenDosyasi ? tokenOku(tokenDosyasi, fsMod) : '';
    const basliklar = {
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(govde),
      origin: koken,
    };
    if (token) basliklar['x-orkestra-token'] = token;
    const req = httpMod.request(
      {
        hostname: url.hostname,
        port: url.port || 80,
        path: `${url.pathname}${url.search}`,
        method: 'POST',
        headers: basliklar,
        timeout: zamanAsimiMs,
      },
      (res) => {
        const status = typeof res.statusCode === 'number' ? res.statusCode : 0;
        res.resume();
        tamamla({ ok: status >= 200 && status < 300, status });
      },
    );
    req.on('timeout', () => { req.destroy(); tamamla({ ok: false, status: 0, hata: 'zaman asimi' }); });
    req.on('error', (err) => tamamla({ ok: false, status: 0, hata: err?.message ? err.message : String(err) }));
    req.write(govde);
    req.end();
  });
}

function tokenOku(tokenDosyasi, fsMod = fs) {
  try {
    return fsMod.readFileSync(tokenDosyasi, 'utf8').trim();
  } catch {
    return '';
  }
}

function kapatIstegiGonder({
  kapatUrl = KAPAT_URL,
  tokenDosyasi,
  koken = HEDEF_KOKEN,
  zorla = false,
  zamanAsimiMs = 4000,
  httpMod = http,
  fsMod = fs,
}) {
  return new Promise((resolve) => {
    let bitti = false;
    const tamamla = (sonuc) => {
      if (bitti) return;
      bitti = true;
      resolve(sonuc);
    };

    let url;
    try {
      url = new URL(kapatUrl);
    } catch (err) {
      tamamla({ ok: false, status: 0, hata: String(err) });
      return;
    }

    const govde = JSON.stringify({ zorla: Boolean(zorla) });
    const token = tokenDosyasi ? tokenOku(tokenDosyasi, fsMod) : '';
    const basliklar = {
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(govde),
      origin: koken,
    };
    if (token) {
      basliklar['x-orkestra-token'] = token;
    }

    const req = httpMod.request(
      {
        hostname: url.hostname,
        port: url.port || 80,
        path: `${url.pathname}${url.search}`,
        method: 'POST',
        headers: basliklar,
        timeout: zamanAsimiMs,
      },
      (res) => {
        const status = typeof res.statusCode === 'number' ? res.statusCode : 0;
        res.resume();
        tamamla({ ok: status >= 200 && status < 300, status });
      },
    );

    req.on('timeout', () => {
      req.destroy();
      tamamla({ ok: false, status: 0, hata: 'zaman asimi' });
    });

    req.on('error', (err) => {
      tamamla({ ok: false, status: 0, hata: err && err.message ? err.message : String(err) });
    });

    req.write(govde);
    req.end();
  });
}

function kasaEsitleTetikle({
  vbsYolu = ESITLE_VBS_YOL,
  spawnFn = spawn,
  fsMod = fs,
} = {}) {
  try {
    if (!vbsYolu || !fsMod.existsSync(vbsYolu)) return false;
    const cocuk = spawnFn('wscript.exe', ['//B', '//NoLogo', vbsYolu], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    if (cocuk && typeof cocuk.unref === 'function') {
      cocuk.unref();
    }
    return true;
  } catch {
    return false;
  }
}

async function eskiPidTemizle({
  pidDosyasi,
  komutSatiriOkuFn = surecKomutSatiriOku,
  surecOldurFn = surecAgaciOldur,
  fsMod = fs,
}) {
  if (!pidDosyasi || !fsMod.existsSync(pidDosyasi)) {
    return { temizlendi: false, neden: 'dosya-yok' };
  }

  let pid;
  try {
    const ham = fsMod.readFileSync(pidDosyasi, 'utf8').trim();
    pid = Number.parseInt(ham, 10);
  } catch {
    return { temizlendi: false, neden: 'okunamadi' };
  }

  if (!gecerliPid(pid) || pid === process.pid) {
    return { temizlendi: false, neden: 'gecersiz-pid' };
  }

  const komutSatiri = await komutSatiriOkuFn(pid);
  if (!komutSatiriSunucuMu(komutSatiri)) {
    return { temizlendi: false, pid, neden: 'eslesmedi' };
  }

  await surecOldurFn(pid);
  return { temizlendi: true, pid };
}

function sunucuYoneticisiOlustur(secenekler = {}) {
  const repoKok = secenekler.repoKok || path.resolve(__dirname, '..');
  const dataDir = secenekler.dataDir || path.join(repoKok, 'data');
  const pidDosyasi = secenekler.pidDosyasi || path.join(dataDir, 'server.pid');
  const tokenDosyasi = secenekler.tokenDosyasi || path.join(dataDir, 'token');
  const logDosyasi = secenekler.logDosyasi || path.join(dataDir, 'sunucu.log');
  const errLogDosyasi = secenekler.errLogDosyasi || path.join(dataDir, 'sunucu.err.log');
  const tsxYukleyiciYolu = secenekler.tsxYukleyiciYolu || path.join(repoKok, 'node_modules', 'tsx', 'dist', 'loader.mjs');
  const port = secenekler.port || PORT;
  const koken = secenekler.koken || `http://127.0.0.1:${port}`;
  const durumUrl = secenekler.durumUrl || `${koken}/api/durum`;
  const kapatUrl = secenekler.kapatUrl || `${koken}/api/kapat`;
  const kapatBeklemeMs = secenekler.kapatBeklemeMs ?? KAPAT_BEKLEME_MS;
  const durdurmaBeklemeMs = secenekler.durdurmaBeklemeMs ?? DURDURMA_BEKLEME_MS;
  const durdurmaYoklamaMs = secenekler.durdurmaYoklamaMs ?? 250;
  const portBosalmaBeklemeMs = secenekler.portBosalmaBeklemeMs ?? PORT_BOSALMA_BEKLEME_MS;
  const logLimitBayt = secenekler.logLimitBayt ?? LOG_LIMIT_BAYT;
  const fsMod = secenekler.fsMod || fs;
  const vbsYolu = secenekler.vbsYolu ?? esitleVbsYoluBul({ repoKok, fsMod });
  const httpMod = secenekler.httpMod || http;
  const spawnFn = secenekler.spawnFn || spawn;
  const execFileFn = secenekler.execFileFn || execFile;
  const execFileSyncFn = secenekler.execFileSyncFn || execFileSync;
  const setPriorityFn = secenekler.setPriorityFn || os.setPriority;
  const onBeklenmedikCikis = secenekler.onBeklenmedikCikis || null;

  const nodeYoluBulFn = secenekler.nodeYoluBulFn || (() => nodeYoluBul({ execFileSyncFn }));
  const komutSatiriOkuFn = secenekler.komutSatiriOkuFn || ((pid) => surecKomutSatiriOku(pid, { execFileFn }));
  const portPidBulFn = secenekler.portPidBulFn || ((p) => portDinleyenPidleriBul(p, { execFileFn }));
  const surecOldurFn = secenekler.surecOldurFn || ((pid) => surecAgaciOldur(pid, { execFileFn }));
  const surecOldurSenkronFn = secenekler.surecOldurSenkronFn || ((pid) => surecAgaciOldurSenkron(pid, { execFileSyncFn }));
  const hazirMiFn = secenekler.hazirMiFn || ((z) => sunucuHazirMi(durumUrl, z, httpMod));
  const durumOkuFn = secenekler.durumOkuFn || ((z) => durumOku(durumUrl, z, httpMod, tokenOku(tokenDosyasi, fsMod)));
  const kapatIstegiFn = secenekler.kapatIstegiFn || ((zorla) => kapatIstegiGonder({
    kapatUrl,
    tokenDosyasi,
    koken,
    zorla,
    httpMod,
    fsMod,
  }));
  const isDurdurFn = secenekler.isDurdurFn || ((is) => isDurdurIstegiGonder({
    koken,
    id: is.id,
    serit: is.serit,
    tokenDosyasi,
    httpMod,
    fsMod,
  }));
  const kasaEsitleFn = secenekler.kasaEsitleFn || (() => kasaEsitleTetikle({ vbsYolu, spawnFn, fsMod }));
  const kardesAcikMiFn = typeof secenekler.kardesAcikMiFn === 'function' ? secenekler.kardesAcikMiFn : () => false;

  let cocuk = null;
  let kendiPid = null;
  let cikisPromise = null;
  let outLog = null;
  let errLog = null;
  let kapatiliyor = false;
  let kapatildi = false;
  let kapatmaIsi = null;
  let esitleTetiklendi = false;

  function loglariKapat() {
    if (outLog) {
      outLog.kapat();
      outLog = null;
    }
    if (errLog) {
      errLog.kapat();
      errLog = null;
    }
  }

  function esitleBirKez() {
    if (esitleTetiklendi) return false;
    esitleTetiklendi = true;
    return kasaEsitleFn();
  }

  async function portBosalmasiniBekle() {
    const bitis = Date.now() + portBosalmaBeklemeMs;
    while (Date.now() < bitis) {
      if (!(await hazirMiFn(500))) return true;
      await bekle(150);
    }
    return !(await hazirMiFn(500));
  }

  async function porttakiEskiSunucuyuTemizle() {
    if (!(await hazirMiFn(1500))) return { ok: true, temizlendi: false };

    const adayPidler = new Set(await portPidBulFn(port));
    try {
      if (fsMod.existsSync(pidDosyasi)) {
        const dosyaPid = Number.parseInt(fsMod.readFileSync(pidDosyasi, 'utf8').trim(), 10);
        if (gecerliPid(dosyaPid)) adayPidler.add(dosyaPid);
      }
    } catch {
      // Yoksayilir.
    }

    let oldurulen = 0;
    for (const pid of adayPidler) {
      if (pid === process.pid) continue;
      const komutSatiri = await komutSatiriOkuFn(pid);
      if (komutSatiriSunucuMu(komutSatiri)) {
        await surecOldurFn(pid);
        oldurulen += 1;
      }
    }

    if (oldurulen > 0) {
      const bosaldi = await portBosalmasiniBekle();
      if (bosaldi) return { ok: true, temizlendi: true };
    }

    if (await hazirMiFn(1000)) {
      return { ok: false, neden: 'port-dolu' };
    }
    return { ok: true, temizlendi: oldurulen > 0 };
  }

  let ortak = false;
  async function baslat() {
    if (cocuk && kendiPid) {
      return { ok: true, pid: kendiPid };
    }

    kapatiliyor = false;
    kapatildi = false;

    ortak = false;
    if (fsMod.existsSync(pidDosyasi)) {
      try {
        const pid = Number(fsMod.readFileSync(pidDosyasi, 'utf8').trim());
        if (gecerliPid(pid) && (await durumOkuFn(1200))?.merkezPid === pid) {
          ortak = true;
          return {ok:true, pid, ortak:true};
        }
      } catch { /* hazır bir merkez yoksa normal başlatıcıya geç */ }
    }
    if (kardesAcikMiFn() && (await hazirMiFn(1500))) {
      let dosyaPid = null;
      try {
        if (fsMod.existsSync(pidDosyasi)) {
          const p = Number.parseInt(fsMod.readFileSync(pidDosyasi, 'utf8').trim(), 10);
          if (gecerliPid(p)) dosyaPid = p;
        }
      } catch { /* Yoksayilir. */ }
      ortak = true;
      return { ok: true, pid: dosyaPid, ortak: true, kardes: true };
    }
    const eskiPidSonuc = await eskiPidTemizle({
      pidDosyasi,
      komutSatiriOkuFn,
      surecOldurFn,
      fsMod,
    });
    if (eskiPidSonuc.temizlendi) {
      await portBosalmasiniBekle();
    }

    const portSonuc = await porttakiEskiSunucuyuTemizle();
    if (!portSonuc.ok) {
      return { ok: false, neden: portSonuc.neden || 'port-dolu' };
    }

    const nodeYolu = nodeYoluBulFn();
    if (!nodeYolu) {
      return { ok: false, neden: 'node-yok', hata: 'Node bulunamadı' };
    }

    if (!fsMod.existsSync(tsxYukleyiciYolu)) {
      return { ok: false, neden: 'tsx-yok', hata: 'tsx başlatıcısı bulunamadı' };
    }

    outLog = donenLogOlustur(logDosyasi, { limitBayt: logLimitBayt, fsMod });
    errLog = donenLogOlustur(errLogDosyasi, { limitBayt: logLimitBayt, fsMod });

    let altSurec;
    try {
      // tsx CLI, Windows'ta konsolu gizlemeden ikinci bir Node süreci başlatır.
      // Yükleyiciyi doğrudan ekle: tek süreç, tek PID ve gizli konsol.
      altSurec = spawnFn(nodeYolu, ['--import', pathToFileURL(tsxYukleyiciYolu).href, SUNUCU_IMZA], {
        cwd: repoKok,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      loglariKapat();
      return {
        ok: false,
        neden: 'baslatma-hatasi',
        hata: err && err.message ? err.message : String(err),
      };
    }

    cocuk = altSurec;
    kendiPid = gecerliPid(altSurec.pid) ? altSurec.pid : null;

    if (kendiPid) {
      try {
        setPriorityFn(kendiPid, os.constants.priority.PRIORITY_BELOW_NORMAL);
      } catch {
        // Oncelik dusurulemezse sunucu calismaya devam eder.
      }
    }

    if (altSurec.stdout && typeof altSurec.stdout.on === 'function') {
      altSurec.stdout.on('data', (parca) => {
        if (outLog) outLog.yaz(parca);
      });
    }
    if (altSurec.stderr && typeof altSurec.stderr.on === 'function') {
      altSurec.stderr.on('data', (parca) => {
        if (errLog) errLog.yaz(parca);
      });
    }

    cikisPromise = new Promise((resolve) => {
      let bitti = false;
      const temizle = (kod, sinyal) => {
        if (bitti) return;
        bitti = true;
        if (cocuk === altSurec) {
          cocuk = null;
          kendiPid = null;
        }
        loglariKapat();
        resolve({ kod, sinyal });
        if (!kapatiliyor && !kapatildi && typeof onBeklenmedikCikis === 'function') {
          onBeklenmedikCikis({ kod, sinyal });
        }
      };

      altSurec.once('exit', (kod, sinyal) => temizle(kod, sinyal));
      altSurec.once('error', () => temizle(-1, null));
    });

    return { ok: true, pid: kendiPid };
  }

  async function cikisiBekle(sureMs) {
    if (!cikisPromise || !cocuk) return true;
    let zamanlayici = null;
    try {
      const sonuc = await Promise.race([
        cikisPromise.then(() => true),
        new Promise((resolve) => {
          zamanlayici = setTimeout(() => resolve(false), sureMs);
        }),
      ]);
      return sonuc;
    } finally {
      if (zamanlayici) clearTimeout(zamanlayici);
    }
  }

  async function panelIsleriniDurdur(panelIsleri) {
    if (!panelIsleri.length) return [];
    await Promise.allSettled(panelIsleri.map((is) => isDurdurFn(is)));
    const hedefler = new Map(panelIsleri.map((is) => [is.id, is]));
    const bitis = Date.now() + durdurmaBeklemeMs;
    while (true) {
      const guncel = await durumOkuFn(1200);
      if (guncel && Array.isArray(guncel.isler)) {
        const kalanIds = new Set(panelIsleriniListele(guncel).map((is) => is.id));
        const kalanlar = [...hedefler.values()].filter((is) => kalanIds.has(is.id));
        if (kalanlar.length === 0) return [];
        if (Date.now() >= bitis) return kalanlar;
      } else {
        // Sunucu zaten kapandiysa veya erisilemiyorsa isler durmustur.
        return [];
      }
      await bekle(Math.min(durdurmaYoklamaMs, Math.max(20, bitis - Date.now())));
    }
  }

  async function kapat({ onayIste, durmayanBildir } = {}) {
    if (kapatildi) {
      return { iptal: false, zatenKapali: true };
    }
    if (kapatmaIsi) {
      return kapatmaIsi;
    }

    kapatmaIsi = (async () => {
      const kardesAcik = Boolean(kardesAcikMiFn());
      const sunucuBizim = sunucuKapatilsinMi({
        kendiBaslatti: Boolean(cocuk && kendiPid),
        ortak,
        kardesAcik,
      });

      const durum = await durumOkuFn(1500);
      const panelIsleri = panelIsleriniListele(durum);
      const calisan = panelIsleri.length;

      let secim = 'durdur';
      if (calisan > 0 && typeof onayIste === 'function') {
        const ham = await onayIste(calisan, panelIsleri);
        if (ham === false || ham === 'vazgec') {
          return { iptal: true, calisan, secim: 'vazgec' };
        }
        secim = ham === 'arka-plan' ? 'arka-plan' : 'durdur';
      }

      if (calisan > 0 && secim === 'arka-plan') {
        // Pencere/uygulama kapanır; sunucu ve çalışan işler arka planda kesintisiz sürer.
        cocuk = null;
        kendiPid = null;
        loglariKapat();
        kapatildi = true;
        return { iptal: false, calisan, yontem: 'arka-plan', secim: 'arka-plan' };
      }

      let durmayanlar = [];
      if (calisan > 0 && secim === 'durdur') {
        durmayanlar = await panelIsleriniDurdur(panelIsleri);
        if (durmayanlar.length > 0 && typeof durmayanBildir === 'function') {
          await durmayanBildir(durmayanlar);
        }
      }

      if (!sunucuBizim) {
        if (ortak) {
          loglariKapat();
          kapatildi = true;
          return { iptal: false, calisan, yontem: 'merkez', secim, durmayanlar };
        }
        if (kardesAcik) {
          cocuk = null;
          kendiPid = null;
          loglariKapat();
          kapatildi = true;
          return { iptal: false, calisan, yontem: 'kardes', secim, durmayanlar };
        }
        loglariKapat();
        kapatildi = true;
        return { iptal: false, calisan, yontem: 'yok', secim, durmayanlar };
      }

      kapatiliyor = true;
      let yontem = 'yok';
      const hedefPid = kendiPid;

      if (hedefPid && cocuk) {
        const yanit = await kapatIstegiFn(calisan > 0);
        if (yanit.status === 404 || !yanit.ok) {
          yontem = yanit.status === 404 ? '404-taskkill' : 'hata-taskkill';
          if (kendiPid === hedefPid && cocuk) {
            await surecOldurFn(hedefPid);
          }
        } else {
          const cikti = await cikisiBekle(kapatBeklemeMs);
          if (cikti) {
            yontem = 'api';
          } else {
            yontem = 'zaman-asimi-taskkill';
            if (kendiPid === hedefPid && cocuk) {
              await surecOldurFn(hedefPid);
            }
          }
        }
      }

      loglariKapat();
      const esitle = esitleBirKez();
      kapatildi = true;
      kapatiliyor = false;
      return { iptal: false, calisan, yontem, secim, durmayanlar, esitle };
    })();

    try {
      return await kapatmaIsi;
    } finally {
      kapatmaIsi = null;
    }
  }

  function acilTemizleSenkron() {
    kapatiliyor = true;
    const hedefPid = kendiPid;
    const kapat = sunucuKapatilsinMi({
      kendiBaslatti: Boolean(cocuk && hedefPid),
      ortak,
      kardesAcik: Boolean(kardesAcikMiFn()),
    });
    kendiPid = null;
    cocuk = null;
    if (kapat && hedefPid) {
      surecOldurSenkronFn(hedefPid);
    }
    loglariKapat();
  }

  return {
    baslat,
    kapat,
    acilTemizleSenkron,
    hazirMi: hazirMiFn,
    durumOku: durumOkuFn,
    pidOku: () => kendiPid,
    ortakMi: () => ortak,
    canliMi: () => ortak || Boolean(cocuk && kendiPid),
  };
}

module.exports = {
  PORT,
  HEDEF_KOKEN,
  DURUM_URL,
  KAPAT_URL,
  LOG_LIMIT_BAYT,
  KAPAT_BEKLEME_MS,
  DURDURMA_BEKLEME_MS,
  SUNUCU_IMZA,
  ESITLE_VBS_YOL,
  esitleVbsYoluBul,
  komutSatiriSunucuMu,
  nodeYoluBul,
  donenLogOlustur,
  surecKomutSatiriOku,
  netstatDinleyenPidleriAyristir,
  portDinleyenPidleriBul,
  surecAgaciOldur,
  surecAgaciOldurSenkron,
  sunucuHazirMi,
  durumOku,
  panelIsleriniListele,
  calisanIsleriSay,
  isDurdurIstegiGonder,
  kapatIstegiGonder,
  kasaEsitleTetikle,
  eskiPidTemizle,
  sunucuYoneticisiOlustur,
};
