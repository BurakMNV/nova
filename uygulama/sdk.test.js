'use strict';
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { it } = require('node:test');
const { PAKETLER, eksikPaketler, sdkHazirla } = require('./sdk.js');

function ortam(t) {
  const kok = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-sdk-'));
  t.after(() => fs.rmSync(kok, { recursive: true, force: true }));
  fs.mkdirSync(path.join(kok, 'package'));
  fs.writeFileSync(path.join(kok, 'package', 'package.json'), '{"version":"1.2.3"}');
  execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-czf', 'ornek.tgz', 'package'], { cwd: kok });
  const arsiv = fs.readFileSync(path.join(kok, 'ornek.tgz'));
  const kilitYaz = (integrity) => fs.writeFileSync(path.join(kok, 'package-lock.json'), JSON.stringify({
    packages: Object.fromEntries(PAKETLER.map((ad) => [`node_modules/${ad}`, { version: '1.2.3', resolved: `https://registry.npmjs.org/${ad}.tgz`, integrity }])),
  }));
  return { kok, kilitYaz, ozet: `sha512-${createHash('sha512').update(arsiv).digest('base64')}`, getir: async () => new Response(arsiv) };
}
const secenek = { skip: process.platform !== 'win32' };

it('eksik SDK paketlerini indirir, ikinci açılışta indirmez', secenek, async (t) => {
  const { kok, kilitYaz, ozet, getir } = ortam(t);
  kilitYaz(ozet);
  assert.equal(eksikPaketler(kok).length, 2);
  await sdkHazirla(kok, undefined, getir);
  assert.equal(eksikPaketler(kok).length, 0);
  await sdkHazirla(kok, undefined, () => assert.fail('yeniden indirmemeli'));
});

it('özeti uyuşmayan paketi kurmaz ve artık bırakmaz', secenek, async (t) => {
  const { kok, kilitYaz, getir } = ortam(t);
  kilitYaz('sha512-yanlis');
  await assert.rejects(sdkHazirla(kok, undefined, getir), /özeti uyuşmadı/);
  assert.equal(eksikPaketler(kok).length, 2);
  assert.deepEqual(fs.readdirSync(path.join(kok, 'node_modules', '@anthropic-ai')), []);
});
