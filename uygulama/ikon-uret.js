'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const BOYUTLAR = [16, 24, 32, 48, 64, 128, 256];
const PNG_IMZA = Buffer.from('89504e470d0a1a0a', 'hex');
const SVG_YOL = path.resolve(__dirname, '..', 'public', 'ikon.svg');
const PNG_CIKTI = path.join(__dirname, 'ikon.png');
const ICO_CIKTI = path.join(__dirname, 'ikon.ico');

function svgHazirla(hamSvg, boyut) {
  let cikti = hamSvg.replace(
    /<svg\b([^>]*)>/i,
    `<svg$1 width="${boyut}" height="${boyut}">`
  );
  if (boyut === 16) {
    cikti = cikti
      .replace(/stroke-width="3"/, 'stroke-width="4.25"')
      .replace(/r="3\.5"/, 'r="4.25"');
  }
  return cikti;
}

function icoPaketle(gorseller) {
  const baslik = Buffer.alloc(6 + 16 * gorseller.length);
  baslik.writeUInt16LE(1, 2); // ICO turu
  baslik.writeUInt16LE(gorseller.length, 4);

  let ofset = baslik.length;
  for (let i = 0; i < gorseller.length; i += 1) {
    const png = gorseller[i];
    const boyut = BOYUTLAR[i];
    const giris = 6 + i * 16;
    baslik[giris] = boyut === 256 ? 0 : boyut;
    baslik[giris + 1] = boyut === 256 ? 0 : boyut;
    baslik.writeUInt16LE(1, giris + 4);
    baslik.writeUInt16LE(32, giris + 6);
    baslik.writeUInt32LE(png.length, giris + 8);
    baslik.writeUInt32LE(ofset, giris + 12);
    ofset += png.length;
  }

  return Buffer.concat([baslik, ...gorseller]);
}

async function uret() {
  const hamSvg = fs.readFileSync(SVG_YOL, 'utf8');
  const kaynaklar = BOYUTLAR.map((boyut) => ({
    boyut,
    veriUrl: `data:image/svg+xml;base64,${Buffer.from(svgHazirla(hamSvg, boyut), 'utf8').toString('base64')}`,
  }));

  const pencere = new BrowserWindow({
    show: false,
    width: 256,
    height: 256,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
    },
  });

  await pencere.loadURL('data:text/html;charset=utf-8,<!doctype html><html><body></body></html>');

  const pngVerileri = await pencere.webContents.executeJavaScript(`
    (async () => {
      const kaynaklar = ${JSON.stringify(kaynaklar)};
      const sonuclar = [];
      for (const { boyut, veriUrl } of kaynaklar) {
        const img = new Image();
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = () => reject(new Error('SVG yuklenemedi: ' + boyut));
          img.src = veriUrl;
        });
        const tuval = document.createElement('canvas');
        tuval.width = boyut;
        tuval.height = boyut;
        const ctx = tuval.getContext('2d');
        ctx.clearRect(0, 0, boyut, boyut);
        ctx.drawImage(img, 0, 0, boyut, boyut);
        sonuclar.push(tuval.toDataURL('image/png').replace(/^data:image\\/png;base64,/, ''));
      }
      return sonuclar;
    })();
  `);

  const pngler = pngVerileri.map((b64, idx) => {
    const boyut = BOYUTLAR[idx];
    const buf = Buffer.from(b64, 'base64');
    if (
      !buf.subarray(0, 8).equals(PNG_IMZA) ||
      buf.readUInt32BE(16) !== boyut ||
      buf.readUInt32BE(20) !== boyut
    ) {
      throw new Error(`Gecersiz PNG ciktisi (${boyut}px)`);
    }
    return buf;
  });

  fs.writeFileSync(PNG_CIKTI, pngler[pngler.length - 1]);
  fs.writeFileSync(ICO_CIKTI, icoPaketle(pngler));
  process.stdout.write(`Ikonlar uretildi: ikon.png (256x256), ikon.ico (${BOYUTLAR.join(', ')} px)\n`);
}

app.whenReady()
  .then(uret)
  .then(() => app.exit(0))
  .catch((err) => {
    process.stderr.write(`${err && err.stack ? err.stack : String(err)}\n`);
    app.exit(1);
  });
