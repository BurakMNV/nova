import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';

it('demo temiz kurulur, eski dosyayı korur ve başarısız derleme yayını bozmaz', () => {
  const kok = mkdtempSync(path.join(os.tmpdir(), 'demo-'));
  try {
    const yol = (...parca: string[]) => path.join(kok, ...parca);
    const derle = () => execFileSync(process.execPath, [yol('scripts/build-demo.mjs')], { stdio: 'pipe' });
    for (const ad of ['scripts', 'public', 'dist/demo/s']) mkdirSync(yol(ad), { recursive: true });
    copyFileSync('scripts/build-demo.mjs', yol('scripts/build-demo.mjs'));
    writeFileSync(yol('dist/demo/s/astral.js'), 'eski');
    writeFileSync(yol('public/index.html'), '<html lang="tr"><head>__ORKESTRA_TOKEN__');
    writeFileSync(yol('public/app.js'), 'yeni');
    writeFileSync(yol('public/gizli.json'), 'özel');
    derle();
    derle();
    const eski = readdirSync(yol('dist'), { recursive: true }).find(a => String(a).endsWith('astral.js'));
    expect(readFileSync(yol('dist', String(eski)), 'utf8')).toBe('eski');
    expect(readdirSync(yol('dist/demo/s'))).toEqual(['app.js']);
    const html = readFileSync(yol('dist/demo/index.html'), 'utf8');
    expect(html).toContain("connect-src 'none'");
    expect(html).not.toContain('__ORKESTRA_TOKEN__');
    writeFileSync(yol('public/index.html'), 'bozuk');
    expect(derle).toThrow();
    expect(readFileSync(yol('dist/demo/index.html'), 'utf8')).toBe(html);
  } finally { rmSync(kok, { recursive: true, force: true, maxRetries: 5 }); }
});
