'use strict';
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { describe, it } = require('node:test');
const { portOku, surenIsler, sunucuYoneticisiOlustur } = require('./sunucu.js');

const KOMUT = 'node.exe --import file:///x/loader.mjs src/server/index.ts';
const IS = { id: 'is-1', ajan: 'claude', tur: 'baskan', kaynak: 'panel', durum: 'calisiyor', gorev: 'Menü' };

function depo(t) {
  const kok = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-baglan-'));
  t.after(() => fs.rmSync(kok, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  for (const [ad, metin] of [['src/server/index.ts', 'v1'], ['package.json', '{}'], ['node_modules/tsx/dist/loader.mjs', ''], ['data/token', 'x'.repeat(40)]]) {
    fs.mkdirSync(path.dirname(path.join(kok, ad)), { recursive: true });
    fs.writeFileSync(path.join(kok, ad), metin);
  }
  return kok;
}

// Süreçler gerçek değildir: `makine` portu, süreçleri ve işleri tutar; her kabuk ayrı bir yöneticidir.
function kur(t) {
  const kok = depo(t);
  const makine = { canli: new Map(), port: 0, isler: [], ek: {}, oldurulen: [], sorulan: [], istek: [], sira: 100, cevap: 'surdur' };
  const ol = (pid) => { const p = makine.canli.get(pid); makine.canli.delete(pid); if (makine.port === pid) makine.port = 0; p?.emit('exit', 0, null); };
  const kabuk = (ek = {}) => sunucuYoneticisiOlustur({
    repoKok: kok, kardesAcikMiFn: () => false, kasaEsitleFn: () => true, setPriorityFn() {}, nodeYoluBulFn: () => 'node.exe',
    portBosalmaBeklemeMs: 200, saglikBeklemeMs: 200, kapatBeklemeMs: 200, durdurmaYoklamaMs: 5,
    hazirMiFn: async () => Boolean(makine.port) && !makine.yavas,
    durumOkuFn: async () => (makine.port ? { isler: makine.isler, ...makine.ek } : null),
    portPidBulFn: async () => (makine.port ? [makine.port] : []),
    komutSatiriOkuFn: async (pid) => (makine.canli.has(pid) ? makine.komut || KOMUT : null),
    surecOldurFn: async (pid) => { makine.oldurulen.push(pid); ol(pid); return true; },
    surecOldurSenkronFn: (pid) => { makine.oldurulen.push(pid); ol(pid); },
    kapatIstegiFn: async (zorla) => { makine.istek.push(['kapat', zorla]); setImmediate(ol, makine.port); return { ok: true, status: 200 }; },
    isDurdurFn: async (is) => { makine.istek.push(['durdur', is.id]); makine.isler = makine.isler.filter((i) => i.id !== is.id); if (is.ekran) makine.ek = {}; return { ok: true }; },
    eskiSurumSorFn: async (isler) => { makine.sorulan.push(isler && isler.map((i) => i.id)); return makine.cevap; },
    spawnFn: () => {
      const p = Object.assign(new EventEmitter(), { pid: ++makine.sira, stdout: new EventEmitter(), stderr: new EventEmitter() });
      makine.canli.set(p.pid, p); makine.port = p.pid;
      fs.writeFileSync(path.join(kok, 'data', 'server.pid'), String(p.pid));
      return p;
    },
    ...ek,
  });
  const arkadaBirak = async () => {
    const k = kabuk();
    const { pid } = await k.baslat();
    makine.isler = [IS];
    assert.equal((await k.kapat({ onayIste: async () => 'arka-plan' })).yontem, 'arka-plan');
    k.acilTemizleSenkron();
    return pid;
  };
  return { kok, makine, kabuk, arkadaBirak, guncelle: () => fs.writeFileSync(path.join(kok, 'src/server/index.ts'), 'v2') };
}

describe('1: arkada bırakılan sunucuya yeniden bağlanma', () => {
  it('ayar değişince canlı PID kendi portunda kalır, iş ve kayıt korunur', async (t) => {
    const d = kur(t);
    const { pid } = await d.kabuk({ port: 5711 }).baslat();
    d.makine.isler = [IS];
    const s = await d.kabuk({
      port: 5712,
      portPidBulFn: async p => p === 5711 ? [pid] : [],
      spawnFn() { throw Error('ikinci sunucu'); },
    }).baslat();
    assert.deepEqual(d.makine.oldurulen, []);
    assert.equal(s.pid, pid);
    assert.equal(s.koken, 'http://127.0.0.1:5711');
    assert.equal(JSON.parse(fs.readFileSync(path.join(d.kok, 'data/sunucu-surum.json'))).port, 5711);
    assert.deepEqual(d.makine.isler, [IS]);
    assert.deepEqual(d.makine.istek, []);
  });

  it('eski port doğrulanamazsa süreci öldürmez ve kaydı ezmez', async (t) => {
    const d = kur(t);
    const { pid } = await d.kabuk({ port: 5711 }).baslat();
    const s = await d.kabuk({ port: 5712, portPidBulFn: async () => [999] }).baslat();
    assert.equal(s.ok, false);
    assert.deepEqual(d.makine.oldurulen, []);
    assert.equal(d.makine.port, pid);
  });

  it('G12 · eski port sağlık veya merkez doğrulamasında kalırsa hedef yeni porta geri döner', async (t) => {
    const d = kur(t);
    const { pid } = await d.kabuk({ port: 5711 }).baslat();
    d.makine.komut = KOMUT + ' --merkez';
    const yoklanan = [];
    const k = d.kabuk({
      port: 5712,
      httpMod: {
        get(url, _opts, cb) {
          yoklanan.push(url);
          const req = new EventEmitter();
          req.destroy = () => {};
          setImmediate(() => cb({ statusCode: 200, resume() {}, on(o, fn) { if (o === 'end') fn(); } }));
          return req;
        },
      },
      hazirMiFn: undefined,
      durumOkuFn: async () => ({ merkezPid: pid + 1 }),
    });
    const s = await k.baslat();
    assert.equal(s.ok, false);
    yoklanan.length = 0;
    await k.hazirMi(200);
    assert.deepEqual(yoklanan, ['http://127.0.0.1:5712/api/durum']);
  });
  it('eski kayıtta port yoksa yeni portta görünmeyen canlı işi temizlemez', async (t) => {
    const d = kur(t);
    const pid = await d.arkadaBirak();
    fs.writeFileSync(path.join(d.kok, 'data/sunucu-surum.json'), JSON.stringify({ pid, surum: 'eski' }));
    const s = await d.kabuk({ port: 5712, portPidBulFn: async () => [], hazirMiFn: async () => false }).baslat();
    assert.deepEqual([s.ok, d.makine.oldurulen, d.makine.port], [false, [], pid]);
  });

  it('eski porttaki sürekli merkez paylaşımlı kalır', async (t) => {
    const d = kur(t);
    const { pid } = await d.kabuk({ port: 5711 }).baslat();
    d.makine.komut = KOMUT + ' --merkez';
    const k = d.kabuk({ port: 5712, durumOkuFn: async () => ({ merkezPid: pid }) });
    const s = await k.baslat();
    assert.deepEqual([s.koken, k.ortakMi(), d.makine.oldurulen], ['http://127.0.0.1:5711', true, []]);
  });

  it('aynı sürüm: işi kesmeden, sormadan bağlanır', async (t) => {
    const d = kur(t);
    const pid = await d.arkadaBirak();
    const k = d.kabuk();
    const s = await k.baslat();
    assert.deepEqual([s.ok, s.pid, s.hazir], [true, pid, true]);
    assert.equal(k.canliMi(), true);
    assert.equal(k.ortakMi(), false);
    assert.deepEqual([d.makine.oldurulen, d.makine.sorulan, d.makine.isler.length], [[], [], 1]);
  });

  it('eski sürüm ve süren iş: sorar; "iş sürsün" denirse eski sunucuda kalır', async (t) => {
    const d = kur(t);
    const pid = await d.arkadaBirak();
    d.guncelle();
    assert.equal((await d.kabuk().baslat()).pid, pid);
    assert.deepEqual([d.makine.sorulan, d.makine.oldurulen], [[['is-1']], []]);
  });

  it('eski sürüm ve süren iş: "durdur ve yenile" denirse iş durdurulur, yeni sunucu açılır', async (t) => {
    const d = kur(t);
    const pid = await d.arkadaBirak();
    d.guncelle();
    d.makine.cevap = 'yenile';
    const s = await d.kabuk().baslat();
    assert.notEqual(s.pid, pid);
    assert.deepEqual(d.makine.istek, [['durdur', 'is-1'], ['kapat', true]]);
  });

  it('eski sürüm, süren iş yok: sormadan yeniler', async (t) => {
    const d = kur(t);
    const pid = await d.arkadaBirak();
    d.makine.isler = [];
    d.guncelle();
    assert.notEqual((await d.kabuk().baslat()).pid, pid);
    assert.deepEqual(d.makine.sorulan, []);
  });

  it('iş listesi okunamıyorsa iş yok sayılmaz, sorulur', async (t) => {
    const d = kur(t);
    const pid = await d.arkadaBirak();
    d.guncelle();
    const s = await d.kabuk({ durumOkuFn: async () => ({ hazir: true }) }).baslat();
    assert.deepEqual([s.pid, d.makine.sorulan], [pid, [null]]);
  });

  it('kaydı olmayan (elle açılmış) sunucu eski sayılır; işi varken kesilmez', async (t) => {
    const d = kur(t);
    const pid = await d.arkadaBirak();
    fs.rmSync(path.join(d.kok, 'data', 'sunucu-surum.json'));
    assert.equal((await d.kabuk().baslat()).pid, pid);
    assert.equal(d.makine.sorulan.length, 1);
  });

  it('bir an yanıt vermeyen sunucu öldürülmez; hiç toparlanmazsa yenilenir', async (t) => {
    const d = kur(t);
    const pid = await d.arkadaBirak();
    d.makine.yavas = true;
    setTimeout(() => { d.makine.yavas = false; }, 60);
    assert.equal((await d.kabuk({ saglikBeklemeMs: 2000 }).baslat()).pid, pid);
    assert.deepEqual(d.makine.oldurulen, []);
    d.makine.yavas = true;
    const s = d.kabuk().baslat();
    setTimeout(() => { if (d.makine.oldurulen.length) d.makine.yavas = false; }, 400);
    await s;
    assert.deepEqual(d.makine.oldurulen, [pid]);
  });

  it('PID başka programa geçmişse ona bağlanmaz ve dokunmaz', async (t) => {
    const d = kur(t);
    await d.arkadaBirak();
    d.makine.komut = 'notepad.exe';
    assert.equal((await d.kabuk().baslat()).neden, 'port-dolu');
    assert.deepEqual(d.makine.oldurulen, []);
  });

  it('bağlanılan sunucu Tamamen çık ile kapanır; acil çıkış ona dokunmaz', async (t) => {
    const d = kur(t);
    const pid = await d.arkadaBirak();
    const acil = d.kabuk();
    await acil.baslat();
    acil.acilTemizleSenkron();
    assert.equal(d.makine.port, pid);
    const k = d.kabuk();
    await k.baslat();
    const sonuc = await k.kapat({ onayIste: async () => 'durdur' });
    assert.equal(sonuc.yontem, 'api');
    assert.equal(d.makine.port, 0);
    assert.deepEqual(d.makine.oldurulen, []);
  });
});

describe('gerçek süreç: "Arka planda sürsün"', () => {
  it('kabuk kapanınca sunucu, konsola yazsa da yaşar', { skip: process.platform !== 'win32', timeout: 30_000 }, async (t) => {
    const kok = depo(t);
    // Kabuk gidince günlük borusu kırılır; sunucunun bunu karşılayan satırı gerçek dosyadan alınır.
    const koruma = fs.readFileSync(path.join(__dirname, '..', 'src', 'server', 'index.ts'), 'utf8').split('\n').find((s) => s.includes("akis.on('error'")) || '';
    fs.writeFileSync(path.join(kok, 'package.json'), '{"type":"module"}');
    fs.writeFileSync(path.join(kok, 'src/server/index.ts'),
      `${koruma}\nsetInterval(() => { console.log('x'); console.error('y'); }, 20); setTimeout(() => process.exit(0), 20000);`);
    const kabuk = path.join(kok, 'kabuk.cjs');
    fs.writeFileSync(kabuk, `const { sunucuYoneticisiOlustur } = require(${JSON.stringify(path.join(__dirname, 'sunucu.js'))});
      const k = sunucuYoneticisiOlustur({ repoKok: ${JSON.stringify(kok)}, hazirMiFn: async () => false, nodeYoluBulFn: () => process.execPath,
        durumOkuFn: async () => ({ isler: [${JSON.stringify(IS)}] }) });
      k.baslat().then(async (s) => { await new Promise((r) => setTimeout(r, 500)); await k.kapat({ onayIste: async () => 'arka-plan' }); process.stdout.write(String(s.pid), () => process.exit(0)); });`);
    const pid = Number(execFileSync(process.execPath, [kabuk], { encoding: 'utf8', windowsHide: true }));
    assert.ok(pid > 0);
    t.after(() => { try { process.kill(pid); } catch { /* zaten kapanmış */ } });
    await new Promise((r) => setTimeout(r, 700));
    assert.doesNotThrow(() => process.kill(pid, 0), 'sunucu kabukla birlikte öldü');
    process.kill(pid);
    await new Promise((r) => setTimeout(r, 200));
  });
});

describe('5: çıkışta süren ekran işi', () => {
  it('sayaca girer ve açıkça durdurulur', async (t) => {
    const d = kur(t);
    const k = d.kabuk();
    await k.baslat();
    d.makine.ek = { ekranGorevi: { id: 'e1', ad: 'Formu doldur' } };
    let sorulan;
    const s = await k.kapat({ onayIste: async (n, isler) => { sorulan = [n, isler]; return 'durdur'; } });
    assert.deepEqual(sorulan, [1, [{ id: 'e1', ad: 'Formu doldur', serit: false, ekran: true }]]);
    assert.equal(s.calisan, 1);
    assert.deepEqual(d.makine.istek[0], ['durdur', 'e1']);
  });

  it('arka plan seçilse de ekran işi sürüyormuş gibi bırakılmaz', async (t) => {
    const d = kur(t);
    const k = d.kabuk();
    await k.baslat();
    d.makine.isler = [IS];
    d.makine.ek = { ekranGorevi: { id: 'e1', ad: 'Formu doldur' } };
    assert.equal((await k.kapat({ onayIste: async () => 'arka-plan' })).yontem, 'arka-plan');
    assert.deepEqual(d.makine.istek, [['durdur', 'e1']]);
    assert.equal(d.makine.isler.length, 1);
  });

  it('kararını bekleyen iş de süren iştir; cevap verip duran sohbet değildir', () => {
    const bekleyen = { ...IS, id: 'b', durum: 'bekliyor' };
    const durum = { isler: [bekleyen, { ...bekleyen, id: 'sohbet' }], bekleyenler: [{ isId: 'b', tur: 'izin' }, { isId: 'x', tur: 'harici' }] };
    assert.deepEqual(surenIsler(durum).map((i) => i.id), ['b']);
  });
});

describe('6: üst üste açılış', () => {
  it('iki çağrı aynı başlatmayı bekler; tek sunucu açılır', async (t) => {
    const d = kur(t);
    const k = d.kabuk();
    const [a, b] = await Promise.all([k.baslat(), k.baslat()]);
    assert.equal(a.pid, b.pid);
    assert.equal(d.makine.canli.size, 1);
  });

  it('başlatma sürerken çıkılırsa arkada sahipsiz sunucu kalmaz', async (t) => {
    const d = kur(t);
    const k = d.kabuk();
    const acilis = k.baslat();
    await k.kapat();
    await acilis;
    assert.equal(d.makine.port, 0);
  });
});

describe('paylaşılan sunucu', () => {
  it('sorulmadan kapanan pencere öbür pencerenin işini durdurmaz; açıkça durdur denirse durur', async (t) => {
    const d = kur(t);
    await d.kabuk().baslat();
    d.makine.isler = [IS];
    d.makine.ek = { merkezPid: d.makine.port };
    const ikinci = d.kabuk();
    assert.equal((await ikinci.baslat()).ortak, true);
    await ikinci.kapat();
    assert.deepEqual(d.makine.istek, []);
    const ucuncu = d.kabuk();
    await ucuncu.baslat();
    await ucuncu.kapat({ onayIste: async () => 'durdur' });
    assert.deepEqual(d.makine.istek, [['durdur', 'is-1']]);
  });
});

describe('9: bağlantı noktası ayardan', () => {
  it('config.json, yoksa örnek; geçersizse 4545', (t) => {
    const kok = depo(t);
    assert.equal(portOku(kok), 4545);
    fs.writeFileSync(path.join(kok, 'config.example.json'), '{"port":4600}');
    assert.equal(portOku(kok), 4600);
    for (const [ham, beklenen] of [['{"port":5123}', 5123], ['{"port":80}', 4545], ['{"port":"5123"}', 4545], ['bozuk', 4545]]) {
      fs.writeFileSync(path.join(kok, 'config.json'), ham);
      assert.equal(portOku(kok), beklenen, ham);
    }
  });
});
