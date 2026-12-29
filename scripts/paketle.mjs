// Nova-Setup.exe üretir (Windows): dist/kurulum/Nova-Setup-<sürüm>.exe
// Kullanım: npm run paketle   (önce uygulama/ içinde de `npm ci`)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const NODE_SURUM = 'v24.24.0'; // kurulumla gelen Node.js
const kok = path.resolve(import.meta.dirname, '..');
const paket = path.join(kok, 'dist', 'paket');
const onbellek = path.join(kok, 'dist', 'onbellek');
const calistir = (komut, cwd) => execFileSync(komut, { cwd, stdio: 'inherit', shell: true });

for (const bmp of ['welcome.bmp', 'page.bmp', 'header.bmp']) {
  if (!existsSync(path.join(kok, 'uygulama', 'kurulum', bmp))) {
    throw new Error(`Eksik kurulum görseli: uygulama/kurulum/${bmp} (önce 'node scripts/kurulum-gorsel.mjs' çalıştırın).`);
  }
}

rmSync(paket, { recursive: true, force: true });
mkdirSync(paket, { recursive: true });
mkdirSync(onbellek, { recursive: true });

for (const ad of ['src', 'public', 'scripts', 'assets', 'package.json', 'package-lock.json', 'config.example.json', 'LICENSE']) {
  cpSync(path.join(kok, ad), path.join(paket, ad), { recursive: true });
}
// Kapalı lisanslı Claude SDK dağıtılmaz; uygulama ilk açılışta indirir (uygulama/sdk.js). Kaldırınca yalnız onun
// istediği eş paketler de gider: SDK onları içinde taşır, çalışırken yalnız zod'u yükler.
calistir('npm ci --omit=dev --no-audit --no-fund', paket);
calistir('npm uninstall @anthropic-ai/claude-agent-sdk --omit=dev --no-audit --no-fund', paket);
for (const ad of ['package.json', 'package-lock.json']) cpSync(path.join(kok, ad), path.join(paket, ad)); // sdk.js sürümü buradan okur
if (existsSync(path.join(paket, 'node_modules', '@anthropic-ai', 'claude-agent-sdk'))) throw new Error('Claude SDK pakette kaldı.');
// Çalışırken gerekmeyen binlerce küçük dosya kurulumu dakikalarca yavaşlatır.
for (const dosya of readdirSync(path.join(paket, 'node_modules'), { recursive: true })) {
  if (/\.(?:map|md|ya?ml|[cm]?ts)$/i.test(dosya) && !/licen[cs]e|notice/i.test(path.basename(dosya))) {
    rmSync(path.join(paket, 'node_modules', dosya), { recursive: true, force: true });
  }
}

const zipAdi = `node-${NODE_SURUM}-win-x64.zip`;
const zip = path.join(onbellek, zipAdi);
const adres = `https://nodejs.org/dist/${NODE_SURUM}/`;
const indir = async (ad) => {
  const yanit = await fetch(adres + ad);
  if (!yanit.ok) throw new Error(`${ad} indirilemedi: ${yanit.status}`);
  return Buffer.from(await yanit.arrayBuffer());
};
const ozet = (await indir('SHASUMS256.txt')).toString().split('\n').find((s) => s.endsWith(`  ${zipAdi}`))?.split(' ')[0];
if (!existsSync(zip)) writeFileSync(zip, await indir(zipAdi));
if (!ozet || createHash('sha256').update(readFileSync(zip)).digest('hex') !== ozet) {
  rmSync(zip, { force: true });
  throw new Error('Node.js arşivinin özeti uyuşmadı.');
}
const node = path.join(paket, 'node');
mkdirSync(node);
const ic = zipAdi.replace('.zip', '');
execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', zip, '-C', node, '--strip-components=1', `${ic}/node.exe`, `${ic}/LICENSE`]);

const uygulamaDir = path.join(kok, 'uygulama');
let electronBayrak = '';
if (!existsSync(path.join(uygulamaDir, 'node_modules', 'electron', 'package.json'))) {
  const kilit = JSON.parse(readFileSync(path.join(uygulamaDir, 'package-lock.json'), 'utf8'));
  const electronSurum = kilit?.packages?.['node_modules/electron']?.version;
  if (electronSurum) electronBayrak = ` -c.electronVersion=${electronSurum}`;
}
calistir(`npx --yes electron-builder@26.18.0 --win nsis --x64 --publish never${electronBayrak}`, uygulamaDir);
