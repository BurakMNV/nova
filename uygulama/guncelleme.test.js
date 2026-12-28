'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { it } = require('node:test');
const { guncellemeBul, kurulumuIndir, kurulumuDogrula, kurulumuBaslat, guncellemeKarari } = require('./guncelleme.js');

const ozet = createHash('sha256').update('kurulum').digest('hex');

it('11 · duran indirmeyi keser, yavaş ama ilerleyen indirme tamamlanır', async t => {
  const klasor = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-akis-'));
  t.after(() => fs.rmSync(klasor, { recursive: true, force: true }));
  const bilgi = { surum: '1.2.0', adres: 'yerel', ozet };
  await assert.rejects(kurulumuIndir(bilgi, klasor, undefined, async (_, { signal }) =>
    new Promise((_, red) => signal.addEventListener('abort', () => red(signal.reason))), 30), /zaman aşımı/);
  const yavas = async () => new Response(new ReadableStream({
    async start(akis) {
      for (const harf of 'kurulum') {
        await new Promise(coz => setTimeout(coz, 35));
        akis.enqueue(Buffer.from(harf));
      }
      akis.close();
    },
  }));
  const yol = await kurulumuIndir(bilgi, klasor, undefined, yavas, 180);
  assert.equal(fs.readFileSync(yol, 'utf8'), 'kurulum');
});

it('11 · değişen önbellek çalışmaz, tepside onay penceresiz sorulur', async t => {
  const klasor = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-onay-'));
  t.after(() => fs.rmSync(klasor, { recursive: true, force: true }));
  const yol = path.join(klasor, 'sahte.txt');
  fs.writeFileSync(yol, 'kurulum');
  kurulumuDogrula(yol, ozet);
  const goster = t.mock.fn(async () => ({ response: 1 }));
  const karar = await guncellemeKarari({ showMessageBox: goster }, { isDestroyed: () => true }, { cancelId: 1 });
  assert.equal(karar, 'vazgec');
  assert.deepEqual(goster.mock.calls[0].arguments, [{ cancelId: 1 }]);
  fs.writeFileSync(yol, 'değişti');
  const baslat = t.mock.fn();
  assert.throws(() => kurulumuBaslat(yol, ozet, baslat), /özeti uyuşmadı/);
  assert.equal(baslat.mock.callCount(), 0);
});
const yayin = (surum, ek = {}) => async () => Response.json({
  tag_name: `v${surum}`,
  assets: [{ browser_download_url: `https://github.com/BurakMNV/nova/releases/download/v${surum}/Nova-Setup-${surum}.exe`, digest: `sha256:${ozet}`, ...ek }],
});

it('yalnız daha yeni, kurulum dosyası ve özeti olan sürümü önerir', async () => {
  assert.equal((await guncellemeBul('1.9.9', yayin('1.10.0'))).surum, '1.10.0');
  assert.equal((await guncellemeBul('1.9.9', yayin('2.0.0'))).surum, '2.0.0');
  assert.equal(await guncellemeBul('1.2.0', yayin('1.2.0')), null);
  assert.equal(await guncellemeBul('2.0.0', yayin('1.9.9')), null);
  assert.equal(await guncellemeBul('1.0.0', yayin('1.2.0-beta')), null);
  assert.equal(await guncellemeBul('1.0.0', yayin('1.2.0', { digest: null })), null);
  assert.equal(await guncellemeBul('1.0.0', yayin('1.2.0', { browser_download_url: 'https://example.com/Nova-Setup-1.2.0.exe' })), null);
  await assert.rejects(guncellemeBul('1.0.0', async () => new Response('', { status: 403 })), /403/);
});

it('özeti doğru dosyayı indirir, uyuşmayanı siler', async (t) => {
  const klasor = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nova-gun-')), 'guncelleme');
  t.after(() => fs.rmSync(path.dirname(klasor), { recursive: true, force: true }));
  const bilgi = await guncellemeBul('1.0.0', yayin('1.2.0'));
  const yol = await kurulumuIndir(bilgi, klasor, undefined, async () => new Response('kurulum'));
  assert.equal(fs.readFileSync(yol, 'utf8'), 'kurulum');
  await assert.rejects(kurulumuIndir(bilgi, klasor, undefined, async () => new Response('bozuk')), /özeti uyuşmadı/);
  assert.equal(fs.existsSync(klasor), false);
});
