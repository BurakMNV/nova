// README kapağı (1600×640) ve sosyal önizleme (1280×640): node scripts/kapak-uret.mjs [chrome-yolu]
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import { writeFileSync, rmSync } from 'node:fs';

const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const puppeteer = createRequire(import.meta.url)('puppeteer-core');
const chrome = process.argv[2] ?? (process.platform === 'win32'
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/usr/bin/google-chrome');
const url = (p) => pathToFileURL(path.join(kok, p)).href;

const sayfa = (w, h) => `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:J;src:url(${url('public/pearl/PlusJakartaSans.woff2')}) format("woff2");font-weight:200 800}
*{margin:0;box-sizing:border-box}
body{width:${w}px;height:${h}px;overflow:hidden;font-family:J,sans-serif;color:#f4f6fb;
 background:radial-gradient(60% 90% at 78% 50%,#16255a 0%,transparent 60%),radial-gradient(40% 60% at 10% 100%,#2a1a3a55,transparent 70%),#050814}
.isik{position:absolute;inset:0;background:radial-gradient(30% 40% at 90% 10%,#e8a45a22,transparent 70%),radial-gradient(35% 50% at 70% 100%,#3a6cff22,transparent 70%)}
.kure{position:absolute;right:${Math.round(w * 0.08)}px;top:50%;height:${Math.round(h * 0.74)}px;transform:translateY(-50%);filter:drop-shadow(0 0 60px #4a6cff55)}
.yazi{position:absolute;left:${Math.round(w * 0.07)}px;top:50%;transform:translateY(-50%)}
h1{font-weight:200;font-size:${Math.round(h * 0.27)}px;letter-spacing:-.02em;line-height:1}
.alt{margin-top:${Math.round(h * 0.03)}px;color:#e2c07e;font-weight:600;font-size:${Math.round(h * 0.042)}px;letter-spacing:.14em}
p{margin-top:${Math.round(h * 0.05)}px;color:#b9c3dc;font-weight:300;font-size:${Math.round(h * 0.05)}px;line-height:1.45}
</style><div class="isik"></div><img class="kure" src="${url('docs/assets/nova-orb.png')}">
<div class="yazi"><h1>Nova</h1><div class="alt">PERSONAL AI ASSISTANT</div><p>Whichever AI you connect<br>becomes one team.</p></div>`;

const tarayici = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--allow-file-access-from-files'] });
const s = await tarayici.newPage();
for (const [w, h, ad] of [[1600, 640, 'cover.png'], [1280, 640, 'social-preview.png']]) {
  await s.setViewport({ width: w, height: h });
  const gecici = path.join(kok, 'docs', 'assets', '.kapak.html');
  writeFileSync(gecici, sayfa(w, h));
  await s.goto(url('docs/assets/.kapak.html'), { waitUntil: 'load' });
  rmSync(gecici);
  await s.evaluate(() => document.fonts.ready);
  await s.screenshot({ path: path.join(kok, 'docs', 'assets', ad) });
}
await tarayici.close();
console.log('kapak üretildi');
