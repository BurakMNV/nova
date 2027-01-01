'use strict';
// Yerel dikte ve "Hey Nova": whisper.cpp'yi (MIT) işlemcide çalıştırır; Python ve ekran kartı istemez.
// stdin/stdout satır başına JSON konuşur (src/server/dikte.ts). Ses bilgisayardan çıkmaz; ağ yalnız
// motor ve modelin ilk indirilişinde kullanılır, her dosya sabit sha256 özetiyle doğrulanır.
const { execFile, spawn } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');

const HF = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/';
const MOTOR = {
  adres: 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip',
  ozet: 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b',
};
const MODELLER = {
  'base-q5_1': '422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898',
  'small-q5_1': 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb',
  'large-v3-turbo-q5_0': '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2',
};
const VAD = {
  adres: 'https://huggingface.co/ggml-org/whisper-vad/resolve/9ffd54a1e1ee413ddf265af9913beaf518d1639b/ggml-silero-v6.2.0.bin',
  ozet: '2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987',
};
const UYANDIRMA_MODELI = 'base-q5_1';
const DIKTE_IPUCU = 'Claude, Codex, GPT, Gemini, Nova, Orkestra, commit, deploy, panel.';
const DLL_YOK = 0xC0000135;

/** Tek başına söylenen sözün yakın okumaları ("Pinova.", "İn Nova.") da uyandırmadır; "Yeni nova" değildir. */
function uyandirmaYaz(metin) {
  // Gerçek sözcükler ("Dur Nova", "Evet Nova") yanlış duyulmuş "Hey" değildir.
  return /^(?!(?:yeni|dur|sus|kapa|kap|çık|git|bak|evet|peki|hadi|olur|iyi|hop|yok|var|sen|ben|bu|şu|o|ve|ile|için|gel|aç|ne|canım|sağ)[ ,])(?!yeni)\p{L}{1,4}[ ,]*n?nova[.!?]*$/iu.test(metin) ? 'Hey Nova.' : metin;
}

async function indir({ adres, ozet }, hedef, ilerleme = () => {}) {
  if (fs.existsSync(hedef)) return;
  fs.mkdirSync(path.dirname(hedef), { recursive: true });
  for (const ad of fs.readdirSync(path.dirname(hedef))) { // yarıda kalan eski indirmeler
    const eski = path.join(path.dirname(hedef), ad);
    if (ad.startsWith(`${path.basename(hedef)}.`) && Date.now() - fs.statSync(eski).mtimeMs > 3_600_000) fs.rmSync(eski, { recursive: true, force: true });
  }
  const gecici = `${hedef}.${randomUUID()}`;
  try {
    const yanit = await fetch(adres);
    if (!yanit.ok) throw new Error(`Ses bileşeni indirilemedi (${yanit.status})`);
    const toplam = Number(yanit.headers.get('content-length')) || 0;
    const hash = createHash('sha256');
    const dosya = await fs.promises.open(gecici, 'wx');
    try {
      let inen = 0;
      for await (const parca of yanit.body) {
        hash.update(parca);
        await dosya.writeFile(parca);
        inen += parca.length;
        if (toplam) ilerleme(Math.floor(100 * inen / toplam));
      }
    } finally { await dosya.close(); }
    if (hash.digest('hex') !== ozet) throw new Error('Ses bileşeninin özeti uyuşmadı');
    fs.renameSync(gecici, hedef);
  } finally { fs.rmSync(gecici, { force: true }); }
}

async function motorHazirla(klasor) {
  // Windows dışında whisper.cpp paket yöneticisinden gelir (ör. brew install whisper-cpp).
  if (process.platform !== 'win32') return 'whisper-server';
  const hedef = path.join(klasor, 'motor-b5907');
  const exe = path.join(hedef, 'whisper-server.exe');
  if (fs.existsSync(exe)) return exe;
  const zip = path.join(klasor, 'motor.zip');
  const gecici = `${hedef}.${randomUUID()}`;
  await indir(MOTOR, zip);
  fs.mkdirSync(gecici, { recursive: true });
  try {
    await promisify(execFile)(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'),
      ['-xf', zip, '-C', gecici, '--strip-components=1', '*/whisper-server.exe', '*/whisper.dll', '*/ggml*.dll'], { windowsHide: true });
    fs.renameSync(gecici, hedef);
  } finally {
    fs.rmSync(gecici, { recursive: true, force: true });
    fs.rmSync(zip, { force: true });
  }
  return exe;
}

const bosPort = () => new Promise((coz, red) => {
  const s = net.createServer().once('error', red);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => coz(port)); });
});

const surecler = new Set();

/** Modeli bellekte tutan yerel sunucu; adresinde rastgele yol olduğundan web sayfaları istek atamaz. */
async function sunucuAc(klasor, model, ilerleme) {
  const [exe] = await Promise.all([
    motorHazirla(klasor),
    indir(VAD, path.join(klasor, 'vad.bin')),
    indir({ adres: `${HF}ggml-${model}.bin`, ozet: MODELLER[model] }, path.join(klasor, `${model}.bin`), ilerleme),
  ]);
  const port = await bosPort();
  const yol = `/${randomUUID()}`;
  // Modeller göreli adla verilir: whisper.cpp Windows'ta Türkçe karakterli klasörü açamayabilir.
  const surec = spawn(exe, ['-m', `${model}.bin`, '-vm', 'vad.bin', '--host', '127.0.0.1', '--port', String(port),
    '--request-path', yol, '-t', String(Math.max(2, Math.min(6, os.cpus().length >> 1))), '-ng', '-nt'],
  { cwd: klasor, windowsHide: true, stdio: 'ignore' });
  surecler.add(surec);
  let kapandi;
  surec.once('error', (err) => { kapandi = err.code === 'ENOENT' ? 'whisper-server bulunamadı' : err.message; });
  surec.once('exit', (kod) => {
    surecler.delete(surec);
    kapandi ??= kod === DLL_YOK
      ? 'Microsoft Visual C++ bileşeni eksik: https://aka.ms/vs/17/release/vc_redist.x64.exe'
      : `Ses motoru kapandı (${kod})`;
  });
  const adres = `http://127.0.0.1:${port}${yol}`;
  for (let i = 0; i < 300 && !kapandi; i++) {
    if (await fetch(`${adres}/health`).then((y) => y.ok, () => false)) {
      return { canliMi: () => !kapandi, coz: (ses, ayar) => sesiCoz(adres, ses, ayar) };
    }
    await new Promise((coz) => setTimeout(coz, 100));
  }
  surec.kill();
  throw new Error(kapandi || 'Ses motoru açılmadı');
}

async function sesiCoz(adres, ses, ayar) {
  // Pencere boyu ses kadar tutulunca kısa sözler tam 30 sn'lik okumadan 3 kat hızlı çözülür.
  const saniye = (ses.length - 44) / 32000;
  const form = new FormData();
  form.append('file', new Blob([ses]), 'ses.wav');
  const alanlar = { vad: true, audio_ctx: saniye > 27 ? 0 : Math.max(512, Math.ceil(saniye * 50) + 100), ...ayar };
  for (const [ad, deger] of Object.entries(alanlar)) form.append(ad, String(deger));
  const yanit = await (await fetch(`${adres}/inference`, { method: 'POST', body: form })).json();
  if (typeof yanit.text !== 'string') throw new Error('Ses çözülemedi');
  return yanit.text.replace(/\[[^\]]*\]/gu, ' ').replace(/\s+/gu, ' ').trim(); // [MÜZİK] gibi etiketler söz değildir
}

function isciKur({ klasor, dikteModeli = 'small-q5_1', sunucuFn = sunucuAc }) {
  const acik = new Map();
  /** Hazır sunucuyu verir; model iniyorsa beklemeden yüzdeyi döner. */
  async function sunucu(model, bekle = 1500) {
    let kayit = acik.get(model);
    if (!kayit || kayit.sunucu?.canliMi() === false) {
      kayit = { yuzde: 0 };
      acik.set(model, kayit);
      kayit.soz = sunucuFn(klasor, model, (yuzde) => { kayit.yuzde = yuzde; }).then(
        (s) => { kayit.sunucu = s; },
        (hata) => { acik.delete(model); throw hata; });
      kayit.soz.catch(() => {});
    }
    const iniyor = () => !fs.existsSync(path.join(klasor, `${model}.bin`));
    await Promise.race([kayit.soz, new Promise((coz) => setTimeout(coz, bekle))]);
    if (!kayit.sunucu && !iniyor()) await kayit.soz;
    return kayit;
  }
  async function coz({ sesB64, komut, dil }) {
    const ses = Buffer.from(sesB64, 'base64');
    if (ses.toString('latin1', 0, 4) !== 'RIFF') throw new Error('Ses WAV biçiminde değil');
    const language = dil === 'en' ? 'en' : 'tr';
    if (!komut) {
      const { sunucu: s, yuzde } = await sunucu(dikteModeli);
      if (!s) throw new Error(`Ses modeli indiriliyor (%${yuzde}). Bitince yeniden dene.`);
      return s.coz(ses, { language, prompt: DIKTE_IPUCU, beam_size: 5 });
    }
    const { sunucu: s } = await sunucu(UYANDIRMA_MODELI);
    if (!s) return '';
    // İpucu olmadan kısa söz "Einova", "Eynola" gibi yazılıyor; ipucuyla yakalama iki katına çıktı (30/71 → 61/71).
    const metin = await s.coz(ses, { language, temperature_inc: 0, prompt: komut === 'alice' ? 'Hey Alice.' : 'Hey Nova.' });
    return komut === 'nova' ? uyandirmaYaz(metin) : metin;
  }
  return { coz, isit: () => sunucu(UYANDIRMA_MODELI, 0) };
}

if (require.main === module) {
  const dikteModeli = process.env.ORKESTRA_DIKTE_MODEL || undefined;
  if (dikteModeli && !MODELLER[dikteModeli]) {
    process.stderr.write(`ORKESTRA_DIKTE_MODEL geçersiz; seçenekler: ${Object.keys(MODELLER).join(', ')}\n`);
    process.exit(1);
  }
  const isci = isciKur({ klasor: process.argv[2], dikteModeli });
  const kapat = () => { for (const surec of surecler) surec.kill(); };
  process.on('exit', kapat);
  isci.isit().catch((hata) => process.stderr.write(`dikte-isci: ${hata.message}\n`));
  const satirlar = require('node:readline').createInterface({ input: process.stdin });
  satirlar.on('line', async (satir) => {
    let istek;
    const t0 = performance.now();
    try {
      istek = JSON.parse(satir);
      const metin = await isci.coz(istek);
      process.stdout.write(`${JSON.stringify({ id: istek.id, metin, sure: Math.round(performance.now() - t0) / 1000 })}\n`);
    } catch (hata) {
      process.stdout.write(`${JSON.stringify({ id: istek?.id ?? null, hata: hata.message || 'çeviri hatası' })}\n`);
    }
  });
  satirlar.on('close', () => process.exit(0));
}

module.exports = { indir, isciKur, uyandirmaYaz };
