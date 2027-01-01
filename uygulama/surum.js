'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

/**
 * Sunucu kodunun parmak izi: src altındaki dosyaların adı ve içeriği ile package.json.
 * Kabuk, arkada kalan sunucunun güncel kodla mı çalıştığını bununla anlar. Okunamazsa ''.
 */
function kaynakSurumu(repoKok, fsMod = fs) {
  try {
    const ozet = createHash('sha1');
    const src = path.join(repoKok, 'src');
    const dosyalar = fsMod.readdirSync(src, { recursive: true, withFileTypes: true })
      .filter((d) => d.isFile())
      .map((d) => path.join(d.parentPath, d.name))
      .sort();
    for (const dosya of [...dosyalar, path.join(repoKok, 'package.json')]) {
      ozet.update(path.relative(repoKok, dosya)).update('\0').update(fsMod.readFileSync(dosya)).update('\0');
    }
    return ozet.digest('hex');
  } catch {
    return '';
  }
}

module.exports = { kaynakSurumu };
