import path from 'node:path';
import { readFileSync } from 'node:fs';
import { VERI_KOKU } from '../src/server/config.ts';
import { KIMLIK_ANAHTAR_DOSYA_ADI, KimlikDeposu, SES_ESIK_VARSAYILAN, SES_MODELI, yerelKimlikAnahtariOku } from '../src/server/kimlik.ts';



try {
  try { process.loadEnvFile(path.join(VERI_KOKU, '.env')); } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  const anahtar = yerelKimlikAnahtariOku(path.join(VERI_KOKU, 'data', KIMLIK_ANAHTAR_DOSYA_ADI));
  const vektor: unknown = JSON.parse(readFileSync(0, 'utf8'));
  if (!anahtar || !Array.isArray(vektor) || vektor.length !== 256 ||
      !vektor.every((x) => typeof x === 'number' && Number.isFinite(x))) throw new Error('Invalid voice sample');
  const depo = new KimlikDeposu(path.join(VERI_KOKU, 'data', 'alice-operatorler.json'));
  const sonuc = depo.konusaniTani(vektor, anahtar, SES_ESIK_VARSAYILAN, SES_MODELI);
  process.stdout.write(sonuc.ad ? 'match' : 'no-match');
} catch {
  process.exitCode = 1;
}
