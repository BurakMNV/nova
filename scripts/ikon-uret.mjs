import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const assets = resolve(root, 'assets');
const sizes = [16, 24, 32, 48, 64, 128, 256];
const novaSizes = [16, 24, 32, 48, 64, 256];
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex');
// This opt-in is for rendering the repository's local SVG in restricted CI.
const chromeCompatibility = process.argv.includes('--yerel-ci') ? ['--no-sandbox'] : [];
const novaModu = process.argv.includes('--nova');

function findChrome() {
  for (const hive of ['HKCU', 'HKLM']) {
    const key = `${hive}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\chrome.exe`;
    const { stdout } = spawnSync('reg.exe', ['query', key, '/ve'], { encoding: 'utf8', windowsHide: true });
    const registeredPath = stdout?.match(/REG_(?:EXPAND_)?SZ\s+(.+)$/m)?.[1].trim();
    if (registeredPath && existsSync(registeredPath)) return registeredPath;
  }
  const fallback = join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe');
  if (existsSync(fallback)) return fallback;
  throw new Error('Google Chrome bulunamadi.');
}

function render(chrome, scratch, svg, size) {
  const html = join(scratch, 'ikon.html');
  const screenshot = join(scratch, `ikon-${size}.png`);
  const smallIcon = size === 16 ? 'svg g { stroke-width: 4.25; } svg circle { r: 4.25px; }' : '';
  writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>
    html, body { margin: 0; background: transparent; }
    svg { display: block; width: ${size}px; height: ${size}px; }
    ${smallIcon}
  </style>${svg}`, 'utf8');

  const result = spawnSync(chrome, [
    '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-gpu',
    '--disable-background-networking', '--disable-extensions', '--host-resolver-rules=MAP * ~NOTFOUND',
    ...chromeCompatibility,
    `--user-data-dir=${join(scratch, `chrome-${size}`)}`,
    // Fullscreen prevents Windows Chrome from clipping the small viewport to make room for its toolbar.
    '--force-device-scale-factor=1', '--default-background-color=00000000', '--start-fullscreen', '--hide-scrollbars',
    `--window-size=${size},${size}`, `--screenshot=${screenshot}`, pathToFileURL(html).href,
  ], { encoding: 'utf8', timeout: 20_000, windowsHide: true });
  if (result.error) throw new Error(`Chrome (${size}px): ${result.error.message}\n${result.stderr}`);
  if (result.status !== 0) throw new Error(`Chrome (${size}px): ${result.stderr}`);

  const png = readFileSync(screenshot);
  if (!png.subarray(0, 8).equals(pngSignature) || png.readUInt32BE(16) !== size || png.readUInt32BE(20) !== size) {
    throw new Error(`Gecersiz PNG boyutu: ${size}px`);
  }
  return png;
}

function packIcon(images, targetSizes = sizes) {
  const directory = Buffer.alloc(6 + 16 * images.length);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(images.length, 4);
  let offset = directory.length;
  for (const [index, png] of images.entries()) {
    const size = targetSizes[index];
    const entry = 6 + index * 16;
    directory[entry] = directory[entry + 1] = size === 256 ? 0 : size;
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(png.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  }
  return Buffer.concat([directory, ...images]);
}

function renderNova(chrome, scratch, orbHref, size) {
  const html = join(scratch, `nova-${size}.html`);
  const screenshot = join(scratch, `nova-${size}.png`);
  writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>
    html, body { margin: 0; background: transparent; overflow: hidden; }
    img { display: block; width: ${size}px; height: ${size}px; border-radius: 50%; object-fit: cover; }
  </style><img src="${orbHref}" alt="">`, 'utf8');

  const result = spawnSync(chrome, [
    '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-gpu',
    '--disable-background-networking', '--disable-extensions', '--host-resolver-rules=MAP * ~NOTFOUND',
    ...chromeCompatibility,
    `--user-data-dir=${join(scratch, `chrome-nova-${size}`)}`,
    '--force-device-scale-factor=1', '--default-background-color=00000000', '--start-fullscreen', '--hide-scrollbars',
    `--window-size=${size},${size}`, `--screenshot=${screenshot}`, pathToFileURL(html).href,
  ], { encoding: 'utf8', timeout: 20_000, windowsHide: true });
  if (result.error) throw new Error(`Chrome Nova (${size}px): ${result.error.message}\n${result.stderr}`);
  if (result.status !== 0) throw new Error(`Chrome Nova (${size}px): ${result.stderr}`);
  const png = readFileSync(screenshot);
  if (!png.subarray(0, 8).equals(pngSignature) || png.readUInt32BE(16) !== size || png.readUInt32BE(20) !== size) {
    throw new Error(`Gecersiz Nova PNG boyutu: ${size}px`);
  }
  return png;
}

const chrome = findChrome();
mkdirSync(assets, { recursive: true });
const scratch = mkdtempSync(join(assets, '.ikon-'));
try {
  if (novaModu) {
    const orbHref = pathToFileURL(join(root, 'public', 'kobalt', 'nova-v2.png')).href;
    const images = novaSizes.map(size => renderNova(chrome, scratch, orbHref, size));
    writeFileSync(join(assets, 'nova.ico'), packIcon(images, novaSizes));
    writeFileSync(join(assets, 'nova-256.png'), images.at(-1));
    writeFileSync(join(root, 'public', 'nova.png'), images[novaSizes.indexOf(64)]);
    console.log(`Nova ICO: ${novaSizes.join(', ')} px`);
  } else {
    const svg = readFileSync(join(root, 'public', 'ikon.svg'), 'utf8');
    const images = sizes.map(size => render(chrome, scratch, svg, size));
    writeFileSync(join(assets, 'orkestra.ico'), packIcon(images, sizes));
    writeFileSync(join(assets, 'orkestra-256.png'), images.at(-1));
    console.log(`Orkestra ICO: ${sizes.join(', ')} px`);
  }
} finally {
  if (dirname(resolve(scratch)) === assets) rmSync(scratch, { recursive: true, maxRetries: 5 });
}
