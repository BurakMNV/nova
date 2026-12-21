'use strict';

// Claude Agent SDK Anthropic'in kendi lisansıyla gelir; kurulum dosyasıyla dağıtılmaz. Kurulu uygulama onu ilk
// açılışta npm'in resmî adresinden indirir. Sürüm ve sha512 özeti package-lock.json'dan gelir.
const { execFile } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');

const SDK = '@anthropic-ai/claude-agent-sdk';
const PAKETLER = [`${SDK}-win32-x64`, SDK];
const TAR = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');

function eksikPaketler(kok) {
  const kilit = JSON.parse(fs.readFileSync(path.join(kok, 'package-lock.json'), 'utf8')).packages;
  return PAKETLER.map((ad) => ({ ...kilit[`node_modules/${ad}`], hedef: path.join(kok, 'node_modules', ad) }))
    .filter(({ hedef, version }) => {
      try { return JSON.parse(fs.readFileSync(path.join(hedef, 'package.json'), 'utf8')).version !== version; }
      catch { return true; }
    });
}

async function paketIndir({ resolved, integrity, hedef }, ilerleme, getir) {
  if (!resolved?.startsWith('https://registry.npmjs.org/') || !integrity?.startsWith('sha512-')) throw new Error('Paket kaydı geçersiz');
  const gecici = `${hedef}.${randomUUID()}`;
  fs.mkdirSync(gecici, { recursive: true });
  try {
    const yanit = await getir(resolved);
    if (!yanit.ok) throw new Error(`İndirme hatası ${yanit.status}`);
    const toplam = Number(yanit.headers.get('content-length')) || 0;
    const arsiv = path.join(gecici, 'paket.tgz');
    const ozet = createHash('sha512');
    const dosya = await fs.promises.open(arsiv, 'wx');
    try {
      let inen = 0;
      for await (const parca of yanit.body) {
        ozet.update(parca);
        await dosya.writeFile(parca);
        inen += parca.length;
        if (toplam) ilerleme(inen / toplam);
      }
    } finally { await dosya.close(); }
    if (`sha512-${ozet.digest('base64')}` !== integrity) throw new Error('Paket özeti uyuşmadı');
    await promisify(execFile)(TAR, ['-xzf', 'paket.tgz'], { cwd: gecici, windowsHide: true });
    fs.rmSync(hedef, { recursive: true, force: true });
    fs.renameSync(path.join(gecici, 'package'), hedef);
  } finally {
    fs.rmSync(gecici, { recursive: true, force: true });
  }
}

let suren = null;
/** Eksik paketleri indirir; aynı anda ikinci çağrı süren indirmeyi bekler. */
function sdkHazirla(kok, ilerleme = () => {}, getir = fetch) {
  suren ??= (async () => {
    let son = -1;
    // Yüzde, işin neredeyse tamamı olan ilk (büyük) pakete göre yazılır.
    for (const paket of eksikPaketler(kok)) {
      await paketIndir(paket, (oran) => {
        const yuzde = Math.floor(oran * 100);
        if (yuzde > son) ilerleme(son = yuzde);
      }, getir);
    }
  })().finally(() => { suren = null; });
  return suren;
}

module.exports = { PAKETLER, eksikPaketler, sdkHazirla };
