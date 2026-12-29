#!/usr/bin/env node
// Nova NSIS kurulum sihirbazı için 2x yüksek DPI 24-bit BMP arka plan görsellerini üretir.
// Kullanım: node scripts/kurulum-gorsel.mjs
// Çıktılar: uygulama/kurulum/welcome.bmp, page.bmp, header.bmp (toplam < 6 MB).
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tarayiciBul } from './panel-goz.mjs';

const KOK = resolve(fileURLToPath(new URL('..', import.meta.url)));
const CIKTI_KLASOR = join(KOK, 'uygulama', 'kurulum');
const TOPLAM_SINIR_BAYT = 6 * 1024 * 1024;

// NSIS MUI2 modern.exe tam sayfa (1044: 331u x 193u -> ~497x314 px @ 96 DPI) için 2x boyut.
// Başlık çubuğu (1046: ~497x57 px @ 96 DPI) için 2x boyut.
export const GORSEL_BOYLARI = {
  welcome: { dosya: 'welcome.bmp', genislik: 994, yukseklik: 628 },
  page: { dosya: 'page.bmp', genislik: 994, yukseklik: 628 },
  header: { dosya: 'header.bmp', genislik: 994, yukseklik: 114 },
};

/**
 * RGBA piksel dizisini standart 24-bit sıkıştırmasız Windows BMP (BI_RGB) tamponuna çevirir.
 * NSIS LoadImage / NSD_SetStretchedImage ile %100 uyumludur (54 bayt başlık, alttan üste BGR).
 */
export function encodeBmp24(genislik, yukseklik, rgba) {
  if (!Number.isInteger(genislik) || genislik <= 0 || !Number.isInteger(yukseklik) || yukseklik <= 0) {
    throw new RangeError('Geçersiz BMP boyutları');
  }
  const beklenen = genislik * yukseklik * 4;
  if (rgba.length !== beklenen) {
    throw new RangeError(`RGBA uzunluğu uyuşmadı: beklenen ${beklenen}, gelen ${rgba.length}`);
  }
  const satirHam = genislik * 3;
  const satirAdim = (satirHam + 3) & ~3;
  const pikselBoyut = satirAdim * yukseklik;
  const dosyaBoyut = 54 + pikselBoyut;
  const buf = Buffer.alloc(dosyaBoyut);

  // BITMAPFILEHEADER (14 bayt)
  buf[0] = 0x42; // 'B'
  buf[1] = 0x4d; // 'M'
  buf.writeUInt32LE(dosyaBoyut, 2);
  buf.writeUInt32LE(54, 10);

  // BITMAPINFOHEADER (40 bayt)
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(genislik, 18);
  buf.writeInt32LE(yukseklik, 22); // pozitif = alttan üste (en uyumlu Windows BMP biçimi)
  buf.writeUInt16LE(1, 26); // renk düzlemi
  buf.writeUInt16LE(24, 28); // 24-bit BGR
  buf.writeUInt32LE(0, 30); // BI_RGB
  buf.writeUInt32LE(pikselBoyut, 34);
  buf.writeInt32LE(5669, 38); // ~144 DPI (2x)
  buf.writeInt32LE(5669, 42);

  for (let y = 0; y < yukseklik; y++) {
    const kaynakY = yukseklik - 1 - y;
    const dstSatir = 54 + y * satirAdim;
    const srcSatir = kaynakY * genislik * 4;
    for (let x = 0; x < genislik; x++) {
      const si = srcSatir + x * 4;
      const di = dstSatir + x * 3;
      buf[di] = rgba[si + 2];     // B
      buf[di + 1] = rgba[si + 1]; // G
      buf[di + 2] = rgba[si];     // R
    }
  }
  return buf;
}

function veriUri(yol, tur) {
  return `data:${tur};base64,${readFileSync(yol).toString('base64')}`;
}

function welcomeHtml(kureUri, astralUri) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 994px;
    height: 628px;
    overflow: hidden;
    background: #040c1d;
    position: relative;
  }
  .bg-base {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(ellipse 64% 72% at 22% 50%, #0d2552 0%, #06132b 52%, #040c1d 84%),
      linear-gradient(108deg, #06132c 0%, #040c1d 55%, #050f24 100%);
  }
  .bg-astral {
    position: absolute;
    inset: 0;
    background: url("${astralUri}") -60px center / cover no-repeat;
    opacity: 0.34;
    mask-image: linear-gradient(96deg, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.58) 38%, rgba(0,0,0,0.12) 66%, rgba(0,0,0,0) 88%);
    -webkit-mask-image: linear-gradient(96deg, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.58) 38%, rgba(0,0,0,0.12) 66%, rgba(0,0,0,0) 88%);
  }
  .bg-vignette {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(circle 310px at 22% 48%, rgba(79, 141, 255, 0.20) 0%, rgba(159, 212, 255, 0.06) 44%, transparent 74%),
      radial-gradient(circle 180px at 28% 62%, rgba(255, 217, 160, 0.11) 0%, transparent 72%),
      linear-gradient(180deg, rgba(4, 12, 29, 0.38) 0%, transparent 18%, transparent 80%, rgba(4, 12, 29, 0.72) 100%);
  }
  .tracks {
    position: absolute;
    inset: 0;
    width: 994px;
    height: 628px;
  }
  .orb-stage {
    position: absolute;
    left: 62px;
    top: 158px;
    width: 284px;
    height: 284px;
    display: grid;
    place-items: center;
  }
  .orb-glow {
    position: absolute;
    inset: -38px;
    border-radius: 50%;
    background: radial-gradient(circle at 46% 48%, rgba(79, 141, 255, 0.36) 0%, rgba(159, 212, 255, 0.16) 36%, rgba(255, 217, 160, 0.06) 56%, transparent 72%);
  }
  .ring {
    position: absolute;
    border-radius: 50%;
    border: 1.5px solid rgba(159, 212, 255, 0.20);
  }
  .ring-1 {
    inset: 4px;
    transform: rotate(-24deg) scaleY(0.49);
    border-top-color: rgba(255, 217, 160, 0.52);
  }
  .ring-2 {
    inset: -18px;
    transform: rotate(34deg) scaleY(0.72);
    border-right-color: rgba(159, 212, 255, 0.44);
  }
  .ring-3 {
    inset: -40px;
    transform: rotate(-16deg) scaleY(0.34);
    border-color: rgba(79, 141, 255, 0.18);
  }
  .orb-shell {
    position: relative;
    width: 214px;
    height: 214px;
    border-radius: 50%;
    overflow: hidden;
    box-shadow: 0 0 42px rgba(79, 141, 255, 0.34), 0 0 92px rgba(159, 212, 255, 0.14);
  }
  .orb-shell img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .divider-v {
    position: absolute;
    left: 388px;
    top: 66px;
    bottom: 66px;
    width: 1px;
    background: linear-gradient(180deg, transparent 0%, rgba(159, 212, 255, 0.18) 22%, rgba(159, 212, 255, 0.18) 78%, transparent 100%);
  }
  .bottom-line {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2px;
    background: linear-gradient(90deg, rgba(79, 141, 255, 0.08) 0%, rgba(159, 212, 255, 0.24) 50%, rgba(79, 141, 255, 0.08) 100%);
  }
</style>
</head>
<body>
  <div class="bg-base"></div>
  <div class="bg-astral"></div>
  <div class="bg-vignette"></div>
  <svg class="tracks" viewBox="0 0 994 628" fill="none">
    <defs>
      <linearGradient id="g1" x1="0" y1="628" x2="994" y2="0" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#4f8dff" stop-opacity="0"/>
        <stop offset="0.28" stop-color="#4f8dff" stop-opacity="0.28"/>
        <stop offset="0.54" stop-color="#9fd4ff" stop-opacity="0.24"/>
        <stop offset="0.78" stop-color="#ffd9a0" stop-opacity="0.16"/>
        <stop offset="1" stop-color="#4f8dff" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <path d="M-40 520 C180 510 310 410 470 340 S810 215 1040 85" stroke="url(#g1)" stroke-width="1.5"/>
    <path d="M-40 552 C195 535 335 445 495 370 S840 245 1055 115" stroke="url(#g1)" stroke-width="1" opacity="0.6"/>
  </svg>
  <div class="orb-stage">
    <div class="orb-glow"></div>
    <div class="ring ring-3"></div>
    <div class="ring ring-2"></div>
    <div class="ring ring-1"></div>
    <div class="orb-shell"><img src="${kureUri}" alt=""></div>
  </div>
  <div class="divider-v"></div>
  <div class="bottom-line"></div>
</body>
</html>`;
}

function pageHtml(kureUri, astralUri) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 994px;
    height: 628px;
    overflow: hidden;
    background: #040c1d;
    position: relative;
  }
  .body-bg {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(ellipse 68% 42% at 86% 10%, rgba(25, 62, 130, 0.34) 0%, transparent 70%),
      radial-gradient(ellipse 52% 38% at 12% 96%, rgba(16, 44, 96, 0.28) 0%, transparent 72%),
      linear-gradient(180deg, #06132c 0%, #040c1d 22%, #040c1d 100%);
  }
  .header-band {
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    height: 114px;
    overflow: hidden;
    background: linear-gradient(100deg, #071633 0%, #0b2048 56%, #06132c 100%);
  }
  .header-astral {
    position: absolute;
    inset: 0;
    background: url("${astralUri}") right 62% / cover no-repeat;
    opacity: 0.28;
    mask-image: linear-gradient(90deg, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.45) 55%, rgba(0,0,0,0.92) 100%);
    -webkit-mask-image: linear-gradient(90deg, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.45) 55%, rgba(0,0,0,0.92) 100%);
  }
  .header-glow {
    position: absolute;
    right: 26px;
    top: -12px;
    width: 140px;
    height: 140px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(79, 141, 255, 0.30) 0%, rgba(159, 212, 255, 0.10) 45%, transparent 72%);
  }
  .header-orb {
    position: absolute;
    right: 44px;
    top: 23px;
    width: 68px;
    height: 68px;
    border-radius: 50%;
    overflow: hidden;
    box-shadow: 0 0 22px rgba(79, 141, 255, 0.36);
  }
  .header-orb img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .header-line {
    position: absolute;
    left: 0;
    right: 0;
    top: 114px;
    height: 2px;
    background: linear-gradient(90deg, rgba(79, 141, 255, 0.12) 0%, rgba(159, 212, 255, 0.32) 40%, rgba(255, 217, 160, 0.22) 84%, rgba(79, 141, 255, 0.08) 100%);
  }
  .bottom-line {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2px;
    background: linear-gradient(90deg, rgba(79, 141, 255, 0.08) 0%, rgba(159, 212, 255, 0.22) 50%, rgba(79, 141, 255, 0.08) 100%);
  }
</style>
</head>
<body>
  <div class="body-bg"></div>
  <div class="header-band">
    <div class="header-astral"></div>
    <div class="header-glow"></div>
    <div class="header-orb"><img src="${kureUri}" alt=""></div>
  </div>
  <div class="header-line"></div>
  <div class="bottom-line"></div>
</body>
</html>`;
}

function headerHtml(kureUri, astralUri) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 994px;
    height: 114px;
    overflow: hidden;
    background: linear-gradient(100deg, #071633 0%, #0b2048 56%, #06132c 100%);
    position: relative;
  }
  .header-astral {
    position: absolute;
    inset: 0;
    background: url("${astralUri}") right 62% / cover no-repeat;
    opacity: 0.28;
    mask-image: linear-gradient(90deg, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.45) 55%, rgba(0,0,0,0.92) 100%);
    -webkit-mask-image: linear-gradient(90deg, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.45) 55%, rgba(0,0,0,0.92) 100%);
  }
  .header-glow {
    position: absolute;
    right: 26px;
    top: -12px;
    width: 140px;
    height: 140px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(79, 141, 255, 0.30) 0%, rgba(159, 212, 255, 0.10) 45%, transparent 72%);
  }
  .header-orb {
    position: absolute;
    right: 44px;
    top: 23px;
    width: 68px;
    height: 68px;
    border-radius: 50%;
    overflow: hidden;
    box-shadow: 0 0 22px rgba(79, 141, 255, 0.36);
  }
  .header-orb img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .header-line {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2px;
    background: linear-gradient(90deg, rgba(79, 141, 255, 0.12) 0%, rgba(159, 212, 255, 0.32) 40%, rgba(255, 217, 160, 0.22) 84%, rgba(79, 141, 255, 0.08) 100%);
  }
</style>
</head>
<body>
  <div class="header-astral"></div>
  <div class="header-glow"></div>
  <div class="header-orb"><img src="${kureUri}" alt=""></div>
  <div class="header-line"></div>
</body>
</html>`;
}

async function htmlToBmp(tarayici, html, genislik, yukseklik, hedefYol) {
  const sayfa = await tarayici.newPage();
  try {
    await sayfa.setViewport({ width: genislik, height: yukseklik, deviceScaleFactor: 1 });
    await sayfa.setContent(html, { waitUntil: 'load' });
    await sayfa.evaluate(async () => {
      await Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((r) => { img.onload = r; img.onerror = r; }))));
    });
    const pngBase64 = await sayfa.screenshot({ type: 'png', encoding: 'base64' });
    const rgbaBase64 = await sayfa.evaluate(async (b64, w, h) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      const { data } = ctx.getImageData(0, 0, w, h);
      // Base64'e parça parça çevir (stack overflow önlenir)
      const parca = 0x8000;
      let ikili = '';
      for (let i = 0; i < data.length; i += parca) {
        ikili += String.fromCharCode(...data.subarray(i, i + parca));
      }
      return btoa(ikili);
    }, pngBase64, genislik, yukseklik);
    const rgba = Buffer.from(rgbaBase64, 'base64');
    const bmp = encodeBmp24(genislik, yukseklik, rgba);
    writeFileSync(hedefYol, bmp);
    return bmp.length;
  } finally {
    await sayfa.close();
  }
}

export async function gorselleriUret(ciktiKlasor = CIKTI_KLASOR) {
  const kureYol = join(KOK, 'public', 'kobalt', 'nova-v2.png');
  const astralYol = join(KOK, 'public', 'kobalt', 'astral-v3.webp');
  if (!existsSync(kureYol) || !existsSync(astralYol)) {
    throw new Error('Gerekli kaynak görseller eksik (public/kobalt/nova-v2.png, astral-v3.webp)');
  }
  const tarayiciYolu = tarayiciBul();
  if (!tarayiciYolu) {
    throw new Error('Kurulu Chrome veya Edge bulunamadı. PUPPETEER_EXECUTABLE_PATH ile verilebilir.');
  }
  mkdirSync(ciktiKlasor, { recursive: true });
  const kureUri = veriUri(kureYol, 'image/png');
  const astralUri = veriUri(astralYol, 'image/webp');
  const { default: puppeteer } = await import('puppeteer-core');
  const tarayici = await puppeteer.launch({
    executablePath: tarayiciYolu,
    headless: true,
    args: ['--disable-gpu', '--no-first-run'],
  });
  try {
    let toplam = 0;
    const isler = [
      { ...GORSEL_BOYLARI.welcome, html: welcomeHtml(kureUri, astralUri) },
      { ...GORSEL_BOYLARI.page, html: pageHtml(kureUri, astralUri) },
      { ...GORSEL_BOYLARI.header, html: headerHtml(kureUri, astralUri) },
    ];
    for (const is of isler) {
      const yol = join(ciktiKlasor, is.dosya);
      const boyut = await htmlToBmp(tarayici, is.html, is.genislik, is.yukseklik, yol);
      toplam += boyut;
      console.log(`ok  ${is.dosya} (${is.genislik}x${is.yukseklik}, ${(boyut / (1024 * 1024)).toFixed(2)} MB)`);
    }
    if (toplam >= TOPLAM_SINIR_BAYT) {
      throw new Error(`BMP toplam boyutu sınırı aştı: ${(toplam / (1024 * 1024)).toFixed(2)} MB >= 6 MB`);
    }
    console.log(`Toplam: ${(toplam / (1024 * 1024)).toFixed(2)} MB (sınır: 6.00 MB)`);
    return toplam;
  } finally {
    await tarayici.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await gorselleriUret();
}
