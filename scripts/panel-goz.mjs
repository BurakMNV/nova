#!/usr/bin/env node
// Panel göz denetimi: demo derlemesini başsız tarayıcıda 5 ekran boyunda açar, ekran görüntüsü alır
// ve gözle görülen hataları arar (taşma, kesik yazı, üst üste binme, konsol hatası...).
// Çalıştır: npm run panel:goz   (derlemeyi atlamak için: npm run panel:goz -- --derleme-yok)
// Tarayıcı: kurulu Chrome ya da Edge kullanılır, indirme yapılmaz. Başka biri için PANEL_GOZ_TARAYICI=<yol>.
// Impeccable yerelde kuruluysa (node_modules/.bin/impeccable) canlı sayfa taraması da yapılır.
// Çıkış kodu: bulgu yoksa 0, varsa 1. Görüntüler .panel-goz/ klasörüne yazılır (git'e girmez).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, platform } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BOYLAR = [[1440, 900], [1280, 560], [1024, 640], [760, 600], [390, 844]];
const KOK = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DEMO = join(KOK, 'dist', 'demo');
const CIKTI = join(KOK, '.panel-goz');
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

export function tarayiciBul(ortam = process.env, var_mi = existsSync) {
  const aday = [ortam.PANEL_GOZ_TARAYICI, ortam.PUPPETEER_EXECUTABLE_PATH];
  if (platform() === 'win32') {
    for (const kok of [ortam.PROGRAMFILES, ortam['PROGRAMFILES(X86)'], ortam.LOCALAPPDATA]) {
      if (!kok) continue;
      aday.push(join(kok, 'Google', 'Chrome', 'Application', 'chrome.exe'), join(kok, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
    }
  } else if (platform() === 'darwin') {
    aday.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge');
  } else {
    aday.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge');
    const onbellek = join(homedir(), '.cache', 'puppeteer', 'chrome');
    if (var_mi(onbellek)) {
      try {
        for (const s of spawnSync('ls', [onbellek], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).reverse())
          aday.push(join(onbellek, s, 'chrome-linux64', 'chrome'));
      } catch { /* yoksa geç */ }
    }
  }
  return aday.find((y) => y && var_mi(y)) || null;
}

const TURLER = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

function sunucuAc() {
  const sunucu = createServer((istek, yanit) => {
    let yol = normalize(decodeURIComponent((istek.url || '/').split('?')[0])).replace(/^([\\/])+/, '');
    let dosya = join(DEMO, yol);
    if (!dosya.startsWith(DEMO)) { yanit.writeHead(403); return yanit.end(); }
    if (existsSync(dosya) && statSync(dosya).isDirectory()) dosya = join(dosya, 'index.html');
    if (!existsSync(dosya)) { yanit.writeHead(404); return yanit.end(); }
    yanit.writeHead(200, { 'content-type': TURLER[extname(dosya)] || 'application/octet-stream' });
    yanit.end(readFileSync(dosya));
  });
  return new Promise((r) => sunucu.listen(0, '127.0.0.1', () => r(sunucu)));
}

// Sayfada çalışır: görünür hataları toplar.
function sayfaDenetle() {
  const W = innerWidth, H = innerHeight, out = [];
  const gorunur = (e) => { const s = getComputedStyle(e), b = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.05 && b.width > 0 && b.height > 0; };
  const kutu = (e) => e.getBoundingClientRect();
  const kesisir = (a, c, pay = 3) => Math.min(a.right, c.right) - Math.max(a.left, c.left) > pay && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > pay;
  for (const id of ['ayarlar', 'balonlar', 'balon-serbest', 'komut']) {
    const e = document.getElementById(id);
    if (!e || !gorunur(e)) continue;
    const b = kutu(e);
    if (b.right > W + 1 || b.left < -1 || b.bottom > H + 1 || b.top < -1) out.push(`taşma: #${id} ekrandan çıkıyor`);
  }
  for (const e of document.querySelectorAll('button,output')) {
    if (!gorunur(e)) continue;
    const s = getComputedStyle(e);
    if (s.overflow !== 'visible' && s.textOverflow !== 'ellipsis' && (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 2))
      out.push(`kesik yazı: "${e.textContent.trim().slice(0, 30)}"`);
  }
  const ay = document.getElementById('ayarlar');
  if (ay && gorunur(ay)) {
    const ilk = [...ay.children].find(gorunur);
    if (ilk && kutu(ilk).top < kutu(ay).top - 1 - ay.scrollTop) out.push('ayarlar: üst kısım tepsinin dışında');
    const o = [...ay.querySelectorAll('button,select,label,h2,output')].filter(gorunur);
    for (let i = 0; i < o.length; i++) for (let j = i + 1; j < o.length; j++) {
      if (o[i].contains(o[j]) || o[j].contains(o[i])) continue;
      if (kesisir(kutu(o[i]), kutu(o[j]))) out.push(`ayarlarda binme: "${o[i].textContent.trim().slice(0, 18)}" × "${o[j].textContent.trim().slice(0, 18)}"`);
    }
  }
  const sohbet = document.getElementById('sohbet'), yigin = document.getElementById('balonlar');
  if (sohbet && yigin && gorunur(sohbet) && gorunur(yigin)) {
    const kartlar = [...yigin.querySelectorAll('article,.balon-menu')].filter(gorunur);
    if (kartlar.some((k) => kesisir(kutu(k), kutu(sohbet), 8))) out.push('kart yığını sohbetin üstüne biniyor');
  }
  const serbestKartlar = [...document.querySelectorAll('#balon-serbest .balon:not([data-tasiniyor])')].filter(gorunur);
  const korunanlar = [...document.querySelectorAll('#balonlar:not([hidden]),#komut,#sohbet:not([hidden]),.uygulama > .ust')].filter(gorunur);
  for (const [i,k] of serbestKartlar.entries()) {
    const b = kutu(k);
    if ([...korunanlar,...serbestKartlar.slice(0,i)].some(e=>kesisir(b,kutu(e),2)))
      out.push('serbest görev kartı başka bir kartı veya kontrolü kapatıyor');
  }
  const kumandalar=[...document.querySelectorAll('#gorsel-ekle,#komut-mikrofon,#komut-yeni-is,#komut-gonder')].filter(gorunur);
  if (kumandalar.some((b,i)=>kumandalar.slice(0,i).some(a=>kesisir(kutu(a),kutu(b),1))))
    out.push('komut düğmeleri üst üste biniyor');
  const kart = document.querySelector('.profil[aria-expanded=true] .profil-kart');
  if (kart && gorunur(kart)) {
    const b = kutu(kart);
    for (const [x, y] of [[0.5, 0.5], [0.9, 0.2], [0.9, 0.8], [0.1, 0.2], [0.1, 0.8]]) {
      const ust = document.elementFromPoint(b.left + b.width * x, b.top + b.height * y);
      if (ust && !kart.contains(ust) && !ust.closest('.profil')) { out.push('yörünge kartı başka bir öğenin altında kalıyor'); break; }
    }
  }
  if (document.documentElement.scrollWidth > W + 1) out.push('sayfa yatay taşıyor');
  return [...new Set(out)];
}

async function main() {
  if (!process.argv.includes('--derleme-yok') || !existsSync(join(DEMO, 'index.html'))) {
    const d = spawnSync(process.execPath, [join(KOK, 'scripts', 'build-demo.mjs')], { stdio: 'inherit' });
    if (d.status !== 0) { console.error('Demo derlenemedi.'); process.exit(2); }
  }
  const yol = tarayiciBul();
  if (!yol) { console.error('Chrome ya da Edge bulunamadı. Yolunu PANEL_GOZ_TARAYICI ile ver.'); process.exit(2); }
  const { default: puppeteer } = await import('puppeteer-core');
  mkdirSync(CIKTI, { recursive: true });
  const sunucu = await sunucuAc();
  const URL = `http://127.0.0.1:${sunucu.address().port}/`;
  const kokMu = typeof process.getuid === 'function' && process.getuid() === 0;
  const tarayici = await puppeteer.launch({ executablePath: yol, headless: true, args: kokMu ? ['--no-sandbox'] : [] });
  const bulgular = [];
  try {
    for (const [w, h] of BOYLAR) {
      const ad = `${w}x${h}`, sayfa = await tarayici.newPage(), hatalar = [];
      sayfa.on('pageerror', (e) => hatalar.push('sayfa hatası: ' + e.message));
      sayfa.on('console', (m) => { if (m.type() === 'error') hatalar.push('konsol: ' + m.text()); });
      const yaz = async (adim) => {
        await sayfa.screenshot({ path: join(CIKTI, `${ad}-${adim}.png`) });
        for (const b of await sayfa.evaluate(sayfaDenetle)) bulgular.push(`${ad} ${adim}: ${b}`);
      };
      await sayfa.setViewport({ width: w, height: h });
      await sayfa.goto(URL, { waitUntil: 'networkidle0' });
      await bekle(1500);
      await yaz('ana');
      if (await sayfa.$('[data-pano="ayarlar"]')) {
        await sayfa.click('[data-pano="ayarlar"]'); await bekle(600);
        await yaz('ayarlar');
        await sayfa.$eval('#ayarlar', (e) => { e.scrollTop = e.scrollHeight; }); await bekle(200);
        await yaz('ayarlar-alt');
        await sayfa.$eval('#ayarlar', (e) => { e.scrollTop = 0; });
        await sayfa.keyboard.press('Escape'); await bekle(500);
        if (await sayfa.$eval('.uygulama', (e) => e.dataset.acik === 'ayarlar')) bulgular.push(`${ad}: Escape ayarları kapatmadı`);
      } else bulgular.push(`${ad}: ayarlar düğmesi yok`);
      const nokta = await sayfa.$('#cekirdek-etiketler .profil:not(.behind)');
      if (nokta) { await nokta.hover(); await bekle(500); await yaz('yorunge'); await sayfa.mouse.move(5, 5); }
      if (w === 1440) {
        // Birbirinin üzerine iki gerçek fare bırakışı, ardından dar pencere ve sıfırlama.
        const yigin = '#balon-liste .balon header';
        for (let i=0;i<2;i++) {
          const baslik = await sayfa.$(yigin);
          const b = await baslik?.boundingBox();
          if (!b) { bulgular.push(ad + ': sürüklemek için kart yok'); break; }
          await sayfa.mouse.move(b.x+42,b.y+b.height/2);
          await sayfa.mouse.down();
          await sayfa.mouse.move(304,226,{steps:14});
          await sayfa.mouse.up();
          await bekle(380);
        }
        const adet = await sayfa.$$eval('#balon-serbest .balon', es=>es.length);
        if (adet!==2) bulgular.push(ad+': iki kart serbest alana taşınmadı ('+adet+')');
        await yaz('kart-yerlesim');
        await sayfa.setViewport({width:390,height:600}); await bekle(350); await yaz('kart-dar');
        await sayfa.setViewport({width:w,height:h}); await bekle(400); await yaz('kart-genis');
        const geri = await sayfa.$('#balon-serbest .balon-geri');
        if (geri) {
          await geri.click(); await bekle(350);
          const kalan = await sayfa.$$eval('#balon-serbest .balon', es=>es.length);
          if (kalan!==1) bulgular.push(ad+': varsayılan yerine dönüş çalışmadı');
        } else bulgular.push(ad+': varsayılan yere dönüş düğmesi yok');
      }
      const kutu = await sayfa.$('#komut-metin');
      if (kutu) {
        await sayfa.click('#proje'); await bekle(300);
        const sec = await sayfa.$('#proje-panel [role=option]');
        if (sec) await sec.click(); else bulgular.push(`${ad}: proje seçeneği yok`);
        await bekle(300);
        await kutu.click(); await kutu.type('selam'); await sayfa.keyboard.press('Enter'); await bekle(2500);
        await yaz('sohbet');
      }
      for (const e of hatalar.slice(0, 8)) bulgular.push(`${ad}: ${e}`);
      await sayfa.close();
    }
  } finally {
    await tarayici.close();
  }
  const imp = join(KOK, 'node_modules', '.bin', platform() === 'win32' ? 'impeccable.cmd' : 'impeccable');
  if (existsSync(imp)) {
    // spawnSync kullanılmaz: sunucu bu süreçte, olay döngüsü kilitlenirse Impeccable sayfayı açamaz.
    const r = await new Promise((tamam) => {
      const c = spawn(imp, ['detect', '--json', URL], { shell: platform() === 'win32', env: { ...process.env, IMPECCABLE_BROWSER: process.env.IMPECCABLE_BROWSER || yol } });
      let stdout = '', stderr = '';
      c.stdout.on('data', (d) => { stdout += d; });
      c.stderr.on('data', (d) => { stderr += d; });
      c.on('close', () => tamam({ stdout, stderr }));
      c.on('error', (e) => tamam({ stdout, stderr: String(e) }));
    });
    try {
      const veri = JSON.parse(r.stdout);
      const liste = Array.isArray(veri) ? veri : veri.findings || [];
      console.log(`Impeccable: ${liste.length} bulgu`);
      for (const b of liste) console.log(`  - ${b.antipattern || b.id}: ${b.name || ''}`);
    } catch { console.log('Impeccable çalıştı ama sonucu okunamadı:', (r.stderr || r.stdout || '').trim().slice(0, 300)); }
  } else console.log('Impeccable kurulu değil; yalnız göz denetimi yapıldı.');
  sunucu.close();
  console.log(`Ekran görüntüleri: ${CIKTI}`);
  if (bulgular.length) { console.log(`${bulgular.length} bulgu:`); for (const b of bulgular) console.log('  - ' + b); process.exit(1); }
  console.log('5 boyda bulgu yok.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
