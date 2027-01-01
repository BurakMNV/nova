import { mkdir, mkdtemp, readFile, writeFile, readdir, lstat, rename } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = path.join(root, 'dist/demo');
const files = new Map([['index.html', 'index.html']]);
for (const name of await readdir(path.join(root, 'public'), { recursive: true })) {
  const rel = name.replaceAll('\\', '/');
  if (/^(?:kobalt\/(?:astral|nova)-v2\.(?:webp|png)|fonts\/nova-sans\.woff2|pearl\/(?:PlusJakartaSans\.ttf|OFL\.txt))$/.test(rel) || /^(?:[a-z0-9]+(?:-[a-z0-9]+)*\.(?:js|css)|ikon\.svg|nova\.(?:svg|png)|manifest\.webmanifest|vendor\/[\w./-]+(?:\.js|LICENSE))$/.test(rel)) {
    files.set('s/' + rel, rel);
  }
}
await mkdir(path.dirname(target), { recursive: true });
const out = await mkdtemp(target + '-new-');
for (const [dest, rel] of files) {
  const source = path.join(root, 'public', rel);
  if (!(await lstat(source)).isFile()) throw new Error('Invalid asset: ' + rel);
  if (rel.startsWith('pearl/') || rel.startsWith('kobalt/') || rel.startsWith('fonts/') || rel.endsWith('.png')) {
    await mkdir(path.dirname(path.join(out, dest)), { recursive: true });
    await writeFile(path.join(out, dest), await readFile(source));
    continue;
  }
  let text = await readFile(source, 'utf8');
  if (rel === 'index.html') {
    text = text.replace('<html ', '<html data-demo ')
      .replace('__ORKESTRA_TOKEN__', '')
      .replace('<title>Nova · Personal AI Assistant</title>', '<title>Nova · Demo</title>')
      .replace('<head>', `<head>
  <meta http-equiv="Content-Security-Policy" content="connect-src 'none'; form-action 'none'; object-src 'none'; base-uri 'none'">`);
    if (!text.includes('<html data-demo ') || !text.includes("connect-src 'none'")) throw new Error('Demo isolation failed');
  }
  if (rel === 'manifest.webmanifest') text = text.replace('"start_url": "/"', '"start_url": "../"');
  const file = path.join(out, dest);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text.replaceAll('/s/', './s/'));
}
for (const entry of await readdir(out, { recursive: true, withFileTypes: true })) {
  const rel = path.relative(out, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/');
  if (entry.isSymbolicLink() || (!entry.isDirectory() && (!entry.isFile() || !files.has(rel)))) {
    throw new Error('Unexpected demo file, inspect before publishing: ' + rel);
  }
}
const backup = target + '-old-' + path.basename(out).slice(-6);
let moved = false;
try {
  await rename(target, backup);
  moved = true;
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
try {
  await rename(out, target);
} catch (error) {
  if (moved) await rename(backup, target);
  throw error;
}
console.log('Static demo: dist/demo (' + files.size + ' files)');

