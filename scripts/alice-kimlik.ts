// Nova operatörlerini yönetir. Kod ekrana yazdırılmaz, dosyada yalnız scrypt özeti tutulur.
// Kullanım:
//   npm run kimlik -- liste
//   npm run kimlik -- ekle Alex sahip
//   npm run kimlik -- kod Alex         (kodu gizli sorar)
//   npm run kimlik -- sil Alex
//   npm run kimlik -- ses-sil Alex     (kayıtlı ses izini siler)
//   npm run kimlik -- anahtar          (şifreleme anahtarı yoksa üretip .env'e yazar; anahtar ekrana yazılmaz)
import { randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { ROOT } from '../src/server/config.ts';
import { KimlikDeposu, KimlikHatasi } from '../src/server/kimlik.ts';

const depo = new KimlikDeposu(path.join(ROOT, 'data', 'alice-operatorler.json'));
const [komut, ad, ...kalan] = process.argv.slice(2);

function gizliSor(soru: string): Promise<string> {
  return new Promise((coz) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const yaz = (rl as unknown as { _writeToOutput?: (s: string) => void });
    rl.question(soru, (cevap) => { rl.close(); process.stdout.write('\n'); coz(cevap.trim()); });
    yaz._writeToOutput = () => {};
  });
}

try {
  switch (komut) {
    case 'liste':
      for (const o of depo.liste()) console.log(`${o.ad} · ${o.rol} · kod ${o.kodVar ? 'var' : 'yok'} · ses izi ${o.sesIziVar ? 'var' : 'yok'}`);
      break;
    case 'ekle':
      if (!ad) throw new KimlikHatasi(400, 'Ad gerekli.');
      depo.operatorEkle(ad, kalan.join(' ') || 'ekip');
      console.log(`${ad} eklendi.`);
      break;
    case 'kod': {
      if (!ad) throw new KimlikHatasi(400, 'Ad gerekli.');
      const kod = await gizliSor(`${ad} için gizli kod (4-12 rakam): `);
      const tekrar = await gizliSor('Tekrar: ');
      if (kod !== tekrar) throw new KimlikHatasi(400, 'Kodlar aynı değil.');
      depo.kodBelirle(ad, kod);
      console.log('Kod kaydedildi.');
      break;
    }
    case 'sil':
      console.log(ad && depo.operatorSil(ad) ? `${ad} silindi.` : 'Operatör bulunamadı.');
      break;
    case 'ses-sil':
      console.log(ad && depo.sesIziSil(ad) ? 'Ses izi silindi.' : 'Kayıtlı ses izi yok.');
      break;
    case 'anahtar': {
      const envDosyasi = path.join(ROOT, '.env');
      const mevcut = existsSync(envDosyasi) ? readFileSync(envDosyasi, 'utf8') : '';
      if (process.env.ALICE_KIMLIK_ANAHTARI || /^\s*ALICE_KIMLIK_ANAHTARI\s*=/m.test(mevcut)) {
        console.log('Anahtar zaten var; değiştirilmedi. Değiştirirsen eski şifreli kayıtlar açılmaz.');
        break;
      }
      const satir = `${mevcut && !mevcut.endsWith('\n') ? '\n' : ''}ALICE_KIMLIK_ANAHTARI=${randomBytes(32).toString('hex')}\n`;
      appendFileSync(envDosyasi, satir, { encoding: 'utf8', mode: 0o600 });
      try { chmodSync(envDosyasi, 0o600); } catch { /* Windows'ta izin biti yok sayılır */ }
      console.log('Anahtar .env dosyasına yazıldı. Yedeğini güvenli bir yerde tut; kaybolursa şifreli kayıtlar açılmaz.');
      break;
    }
    default:
      console.log('Komutlar: liste | ekle <ad> [rol] | kod <ad> | sil <ad> | ses-sil <ad> | anahtar');
  }
} catch (hata) {
  console.error(hata instanceof Error ? hata.message : String(hata));
  process.exitCode = 1;
}
