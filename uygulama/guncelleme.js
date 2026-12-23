'use strict';

// Yeni sürümü GitHub'daki yayınlardan bulur; kurulum dosyasını yalnız kullanıcı isteyince indirir ve özetini doğrular.
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DEPO = 'BurakMNV/nova';
const SON_YAYIN = `https://api.github.com/repos/${DEPO}/releases/latest`;

function dahaYeniMi(aday, mevcut) {
  const [a, b] = [aday, mevcut].map((s) => s.split('.').map(Number));
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i] > b[i];
}

/** Daha yeni ve kurulum dosyası hazır bir yayın varsa { surum, sayfa, adres, ozet }; yoksa null. */
async function guncellemeBul(mevcut, getir = fetch) {
  const yanit = await getir(SON_YAYIN, { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(20_000) });
  if (!yanit.ok) throw new Error(`GitHub ${yanit.status}`);
  const { tag_name: etiket, assets } = await yanit.json();
  const surum = /^v(\d+\.\d+\.\d+)$/.exec(etiket)?.[1];
  if (!surum || !dahaYeniMi(surum, mevcut)) return null;
  const adres = `https://github.com/${DEPO}/releases/download/v${surum}/Nova-Setup-${surum}.exe`;
  const ozet = /^sha256:([0-9a-f]{64})$/.exec(assets?.find((d) => d.browser_download_url === adres)?.digest)?.[1];
  return ozet ? { surum, sayfa: `https://github.com/${DEPO}/releases/tag/v${surum}`, adres, ozet } : null;
}

/** Kurulum dosyasını klasöre indirir, yolunu döndürür. Özeti uyuşmayan dosya silinir. */
async function kurulumuIndir({ surum, adres, ozet }, klasor, ilerleme = () => {}, getir = fetch) {
  fs.rmSync(klasor, { recursive: true, force: true });
  fs.mkdirSync(klasor, { recursive: true });
  try {
    const yanit = await getir(adres);
    if (!yanit.ok) throw new Error(`İndirme hatası ${yanit.status}`);
    const toplam = Number(yanit.headers.get('content-length')) || 0;
    const hesap = createHash('sha256');
    const yol = path.join(klasor, `Nova-Setup-${surum}.exe`);
    const dosya = await fs.promises.open(yol, 'wx');
    try {
      let inen = 0;
      for await (const parca of yanit.body) {
        hesap.update(parca);
        await dosya.writeFile(parca);
        inen += parca.length;
        if (toplam) ilerleme(Math.floor((inen / toplam) * 100));
      }
    } finally { await dosya.close(); }
    if (hesap.digest('hex') !== ozet) throw new Error('Kurulum dosyasının özeti uyuşmadı');
    return yol;
  } catch (hata) {
    fs.rmSync(klasor, { recursive: true, force: true });
    throw hata;
  }
}

/** Sessiz kurar ve biten kurulum Nova'yı yeniden açar; çağıran uygulama hemen kapanmalı. */
function kurulumuBaslat(yol) {
  spawn(yol, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
}

module.exports = { guncellemeBul, kurulumuIndir, kurulumuBaslat };
