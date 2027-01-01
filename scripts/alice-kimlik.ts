// Nova operatörlerini yönetir. Kod ekrana yazdırılmaz, dosyada yalnız scrypt özeti tutulur.
// Kullanım:
//   npm run kimlik -- liste
//   npm run kimlik -- ekle Alex sahip
//   npm run kimlik -- kod Alex         (kodu gizli sorar)
//   npm run kimlik -- sil Alex
//   npm run kimlik -- ses-sil Alex     (kayıtlı ses izini siler)
//   npm run kimlik -- anahtar          (şifreleme anahtarı yoksa üretip .env'e yazar; anahtar ekrana yazılmaz)
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, existsSync, readFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { ROOT, VERI_KOKU } from '../src/server/config.ts';
import { cleanEnv } from '../src/server/runner/env.ts';
import { KIMLIK_ANAHTAR_DOSYA_ADI, KimlikDeposu, KimlikHatasi, SES_MODELI, yerelKimlikAnahtariOku } from '../src/server/kimlik.ts';

const depo = new KimlikDeposu(path.join(VERI_KOKU, 'data', 'alice-operatorler.json'));
const [komut, ad, ...kalan] = process.argv.slice(2);
const korumaDosyasi = path.join(VERI_KOKU, 'data', 'wake-speaker-required');
const yerelAnahtarDosyasi = path.join(VERI_KOKU, 'data', KIMLIK_ANAHTAR_DOSYA_ADI);
const anahtarOku = () => {
  try { process.loadEnvFile(path.join(VERI_KOKU, '.env')); } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  return yerelKimlikAnahtariOku(yerelAnahtarDosyasi);
};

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
    case 'ses-kaydet': {
      if (!ad || !depo.liste().some((o) => o.ad === ad)) throw new KimlikHatasi(400, 'Kayıtlı operatör adı gerekli.');
      if (!kalan.includes('--acik-riza')) throw new KimlikHatasi(400, 'Ses izi kaydı için açık rıza gerekli: --acik-riza');
      const anahtar = anahtarOku();
      if (!anahtar) throw new KimlikHatasi(400, 'Önce npm run kimlik -- anahtar çalıştırın.');
      const sonuc = spawnSync(process.env.ORKESTRA_PYTHON || 'python', [path.join(ROOT, 'scripts', 'alice_ses_izi.py')], {
        cwd: ROOT, env: cleanEnv(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], timeout: 120_000,
        windowsHide: true, maxBuffer: 64_000,
      });
      if (sonuc.status !== 0) throw new KimlikHatasi(400, 'Yerel ses kaydı başarısız.');
      const vektor = JSON.parse(sonuc.stdout);
      depo.sesIziKaydet(ad, vektor, { anahtar, rizaTarihi: new Date().toISOString(), model: SES_MODELI });
      console.log('Ses izi şifreli kaydedildi.');
      break;
    }
    case 'ses-koruma': {
      if (ad === 'ac') {
        if (!anahtarOku() || !depo.sesModeliVar(SES_MODELI)) throw new KimlikHatasi(400, 'Önce ses izi kaydedin.');
        mkdirSync(path.dirname(korumaDosyasi), { recursive: true });
        writeFileSync(korumaDosyasi, 'required', { mode: 0o600 });
        console.log('Arka plan uyandırmada ses eşlemesi gerekli.');
      } else if (ad === 'kapat') {
        rmSync(korumaDosyasi, { force: true });
        console.log('Arka plan ses eşlemesi kapalı.');
      } else throw new KimlikHatasi(400, 'ses-koruma ac veya kapat');
      break;
    }
    case 'ses-sil':
      console.log(ad && depo.sesIziSil(ad) ? 'Ses izi silindi.' : 'Kayıtlı ses izi yok.');
      break;
    case 'anahtar': {
      const envDosyasi = path.join(VERI_KOKU, '.env');
      const mevcut = existsSync(envDosyasi) ? readFileSync(envDosyasi, 'utf8') : '';
      if (process.env.ALICE_KIMLIK_ANAHTARI || /^\s*ALICE_KIMLIK_ANAHTARI\s*=/m.test(mevcut) || existsSync(yerelAnahtarDosyasi)) {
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
      console.log('Komutlar: liste | ekle <ad> [rol] | kod <ad> | sil <ad> | ses-sil <ad> | ses-kaydet <ad> --acik-riza | ses-koruma ac/kapat | anahtar');
  }
} catch (hata) {
  console.error(hata instanceof Error ? hata.message : String(hata));
  process.exitCode = 1;
}
