#!/usr/bin/env node
// Demo panelin istenen hâlini çeker; arayüz değişikliği bununla gözden geçirilir.
// node scripts/goz-cek.mjs [sahne,sahne] [--boy 1440x900,390x844] [--kare] [--cikti klasör]
// --dil en: İngilizce arayüzü çeker.
// --olc dosya.js: sayfada verilen işlevi çalıştırıp sonucunu yazar.
// --dok: görünen her düğme ve alanın zemin, kenar, boy ve yazı rengini listeler (stili kaçan öğe böyle bulunur).
// --kare: açılışı (ve kapanışı olan sahnede kapanışı) 0/80/160/280/450 ms'de dondurup ayrı kare olarak çeker.
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { tarayiciBul } from './panel-goz.mjs';

const KOK = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DEMO = join(KOK, 'dist', 'demo');
const arg = (ad, yedek) => { const i = process.argv.indexOf(ad); return i > 0 ? process.argv[i + 1] : yedek; };
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
const tikla = (s) => `document.querySelector(${JSON.stringify(s)})?.click()`;
// [hazırlık, açan, kapatan]
const SAHNELER = {
  ana: ['', '', ''],
  isler: ['', tikla('#isler-ac'), tikla('#isler-ac')],
  'isler-simdi': [tikla('#isler-ac'), "document.querySelector('#simdi-baslik')?.scrollIntoView()", ''],
  'isler-teslim': [tikla('#isler-ac'), "document.querySelector('#teslimler-baslik')?.scrollIntoView()", ''],
  uyarilar: [tikla('#isler-ac'), tikla('#uyari-adet'), tikla('#uyari-adet')],
  ajanlar: ['', tikla('#sekme-ajanlar'), ''],
  projeler: ['', tikla('#sekme-projeler'), ''],
  analiz: ['', tikla('#sekme-analiz'), ''],
  sohbet: [`${tikla('#isler-ac')};setTimeout(()=>${tikla('.is .is-dugme')},500)`, '', ''],
  ayarlar: ['', tikla('[data-pano=ayarlar]'), tikla('[data-pano=ayarlar]')],
  'ayarlar-alt': [tikla('[data-pano=ayarlar]'), "document.querySelector('#ayarlar').scrollTop=99999", ''],
  sol: ['', tikla('[data-pano=sol]'), tikla('[data-pano=sol]')],
  'sol-oturum': [tikla('[data-pano=sol]'), tikla('#sol-oturum-ac'), tikla('#sol-ayrinti-kapat')],
  'sol-limit': [tikla('[data-pano=sol]'), tikla('#sol-limit-ac'), tikla('#sol-ayrinti-kapat')],
  merkez: [tikla('#isler-ac'), tikla('#merkez-ac'), tikla('#merkez-kapat')],
  hafiza: [tikla('#isler-ac'), tikla('#hafiza-ac'), ''],
  proje: ['', tikla('#proje'), tikla('#proje')],
  hedef: ['', "document.querySelector('#cekirdek').dataset.ses='dinliyor';document.querySelector('#merkez-alt').textContent='dinliyor';const h=document.querySelector('#alice-hedef');h.textContent='→ Devam et. · yeni iş';h.hidden=false", ''],
  kartlar: ['', "if(document.querySelector('#balon-liste').hidden)" + tikla('.balon-menu [aria-controls=balon-liste]'), ''],
  'sohbet-bos': ['', tikla('#sekme-sohbet'), ''],
  'sohbet-ust': [`${tikla('#isler-ac')};setTimeout(()=>${tikla('.is .is-dugme')},500)`, "document.querySelector('#sohbet-kaydir').scrollTop=0;const k=document.querySelector('#komut-metin');k.value='Ana sayfadaki fiyatları güncelle';k.dispatchEvent(new Event('input',{bubbles:true}))", ''],
  kurulum: [tikla('[data-pano=ayarlar]'), tikla('#kurulum-ac'), ''],
  asistan: [tikla('[data-pano=ayarlar]'), tikla('#asistan-ac'), ''],
  model: ['', tikla('[data-ayar=model]'), ''],
};

const d = spawnSync(process.execPath, [join(KOK, 'scripts', 'build-demo.mjs')], { stdio: 'inherit' });
if (d.status !== 0) process.exit(2);
const TUR = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.webmanifest': 'application/json' };
const sunucu = createServer((q, y) => {
  const yol = normalize(decodeURIComponent((q.url || '/').split('?')[0])).replace(/^([\\/])+/, '') || 'index.html';
  // Demo derlemesine girmeyen resim ve yazı tipleri doğrudan public'ten gelir; yoksa sahne boş görünür.
  const dosya = [join(DEMO, yol), join(KOK, 'public', yol.replace(/^s[\\/]/, ''))].find((f) => f.startsWith(KOK) && existsSync(f) && extname(f));
  if (!dosya) { y.writeHead(404); return y.end(); }
  y.writeHead(200, { 'content-type': TUR[extname(dosya)] || 'application/octet-stream' });
  y.end(readFileSync(dosya));
});
await new Promise((r) => sunucu.listen(0, '127.0.0.1', r));
const cikti = resolve(arg('--cikti', join(KOK, '.panel-goz', 'cek')));
mkdirSync(cikti, { recursive: true });
const ilk = process.argv[2];
const secilen = ilk && !ilk.startsWith('--') ? ilk.split(',') : Object.keys(SAHNELER);
const isler = arg('--boy', '1440x900').split(',').flatMap((boy) => secilen.map((ad) => ({ boy, ad })));
let hata = 0;

// Sayfada çalışır.
function kontrolDok() {
  return [...new Set([...document.querySelectorAll('button,input:not([type=hidden]),textarea,select,[role=switch]')].filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 2).map((e) => {
    const c = getComputedStyle(e), b = e.getBoundingClientRect(), h = getComputedStyle(e, '::before'), a = getComputedStyle(e, '::after');
    const ad = e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + [...e.classList].map((x) => '.' + x).join('');
    const ust = e.parentElement.closest('[id]')?.id || '';
    return `${ust} > ${ad} "${(e.textContent || e.placeholder || '').trim().slice(0, 16)}" ${Math.round(b.width)}x${Math.round(b.height)} r${c.borderRadius} img:${c.backgroundImage === 'none' ? '-' : 'var'} bg:${c.backgroundColor} b:${c.borderTopWidth} ::b=${h.content !== 'none' ? 1 : 0}${a.content !== 'none' ? 1 : 0} renk:${c.color}`;
  }))];
}

async function sahneCek(tarayici, { boy, ad }) {
  if (!SAHNELER[ad]) { console.error('Bilinmeyen sahne: ' + ad + ' · var olanlar: ' + Object.keys(SAHNELER).join(' ')); hata = 1; return; }
  const [width, height] = boy.split('x').map(Number);
  const [hazir, ac, kapat] = SAHNELER[ad];
  const kareli = process.argv.includes('--kare');
  const s = await tarayici.newPage();
  s.on('pageerror', (e) => { hata = 1; console.log(`${boy} ${ad} sayfa hatası: ${e.message}`); });
  await s.setViewport({ width, height });
  await s.evaluateOnNewDocument((d) => localStorage.setItem('nova-dil', d), arg('--dil', 'tr'));
  await s.goto(`http://127.0.0.1:${sunucu.address().port}/`, { waitUntil: 'load' });
  await bekle(1800);
  if (ad !== 'kurulum') await s.evaluate(() => document.querySelector('#kurulum[open]')?.close());
  if (hazir) { await s.evaluate(hazir); await bekle(1100); }
  const cek = async (ek = '') => { const f = join(cikti, `${ad}-${boy}${ek}.png`); await s.screenshot({ path: f }); console.log(f); };
  const dondur = async (is, ek) => {
    await s.evaluate(`(async()=>{const o=new Set(document.getAnimations());${is};await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));window.__a=document.getAnimations().filter(a=>!o.has(a));__a.forEach(a=>a.pause())})()`);
    for (const t of [0, 80, 160, 280, 450]) { await s.evaluate((z) => window.__a.forEach((a) => { a.currentTime = z; }), t); await cek(`-${ek}${t}`); }
    await s.evaluate(() => window.__a.forEach((a) => { try { a.finish(); } catch { a.play(); } }));
    await bekle(400);
  };
  if (ac) { if (kareli) await dondur(ac, 'ac'); else { await s.evaluate(ac); await bekle(900); } }
  await cek();
  if (process.argv.includes('--olc')) console.log(`OLC ${boy} ${ad} ` + JSON.stringify(await s.evaluate(`(${readFileSync(arg('--olc'), 'utf8')})()`)));
  if (process.argv.includes('--dok')) for (const satir of await s.evaluate(kontrolDok)) console.log(`DOK ${ad} ${satir}`);
  if (kapat && kareli) { await dondur(kapat, 'kapat'); await cek('-kapali'); }
  await s.close();
}

// İki ayrı tarayıcı sırayı paylaşır: arka sekmede çizim yavaşladığı için aynı tarayıcıda sekme açılmaz.
await Promise.all(Array.from({ length: Math.min(2, isler.length) }, async () => {
  const tarayici = await puppeteer.launch({ executablePath: tarayiciBul(), headless: true });
  try { for (let is = isler.shift(); is; is = isler.shift()) await sahneCek(tarayici, is); }
  finally { await tarayici.close(); }
}));
sunucu.close();
process.exit(hata);
