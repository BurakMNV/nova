// Nova bütün denetim düzeneği (ekransız, uçtan uca).
// Tek komutla çalıştırma:
//   node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/butun/kos.mts
// İsteğe bağlı tek/seçili senaryo:
//   node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/butun/kos.mts 01,02
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SanalBilgisayar } from './sanal-pc.mts';
import { butunDuzenegiKur, kotaHatasiMi } from './sahte-tarayici.mts';
import { SENARYOLAR, type SenaryoSonucu, type SenaryoTanimi } from './senaryolar.mts';

const BU_DOSYA = fileURLToPath(import.meta.url);
const BU_KLASOR = path.dirname(BU_DOSYA);
/** Çıktı depoya girmez. */
const CIKTI = path.resolve(BU_KLASOR, '../../.orkestra/butun');
mkdirSync(CIKTI, { recursive: true });
const KOK = path.resolve(BU_KLASOR, '..', '..');
const TSX_CLI = path.join(KOK, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const ESZAMANLI_SINIR = 2;
const TEK_SENARYO_SURE_MS = 200_000;
const SONUC_BAS = '__NOVA_BUTUN_SONUC_BAS__';
const SONUC_BIT = '__NOVA_BUTUN_SONUC_BIT__';

function maskele(metin: string): string {
  const anahtar = process.env.GEMINI_API_KEY?.trim();
  let temiz = metin.replace(/([?&](?:key|access_token)=)[^&\s'"]+/gi, '$1***');
  if (anahtar) temiz = temiz.replaceAll(anahtar, '***');
  return temiz;
}

const cumleler = (m: string) => (m.match(/[^.!?…]+/gu) ?? []).map((c) => c.toLocaleLowerCase('tr').match(/[\p{L}\p{N}]+/gu) ?? []).filter((c) => c.length >= 3);
const benzer = (a: string[], b: string[]) => { const k = new Set(b); const o = a.filter((x) => k.has(x)).length; return o / Math.max(a.length, b.length) >= 0.7; };

/** Her konuşmada geçerli iki kural: yabancı ses çıkmaz, aynı cümle iki kez söylenmez. */
function genelDenetim(sozler: Awaited<ReturnType<SenaryoTanimi['calistir']>>, duyurular: string[]): void {
  let onceki: string[][] = [];
  for (const z of sozler) {
    const c = cumleler(z.novaDedi);
    const tekrar = c.find((x, i) => c.slice(0, i).some((y) => benzer(x, y)) || onceki.some((y) => benzer(x, y)));
    if (tekrar) { z.oldu = false; z.olan += ` | TEKRAR: "${tekrar.join(' ')}"`; }
    onceki = c;
  }
  if (duyurular.length && sozler.length) { const s = sozler.at(-1)!; s.oldu = false; s.olan += ` | YABANCI SES: ${duyurular.join(' / ').slice(0, 200)}`; }
}

async function tekSenaryoDeneme(s: SenaryoTanimi, deneme: number): Promise<SenaryoSonucu> {
  const baslangic = Date.now();
  const diskKoku = path.join(BU_KLASOR, `.sanal-ev-${s.id}-d${deneme}-${process.pid}`);
  const pc = new SanalBilgisayar(s.pcSecenek(diskKoku));
  let duzenek: Awaited<ReturnType<typeof butunDuzenegiKur>> | undefined;
  try {
    duzenek = await butunDuzenegiKur({ pc, masaustuUyandirma: s.masaustuUyandirma });
    await duzenek.baslat();
    const sozler = await s.calistir(duzenek);
    genelDenetim(sozler, duzenek.duyurular);
    const kotaDususu = sozler.find((x) => x.kotaHatasi)?.kotaHatasi;
    const sureSn = Math.round((Date.now() - baslangic) / 100) / 10;
    if (kotaDususu) {
      return {
        id: s.id,
        ad: s.ad,
        kategori: s.kategori,
        durum: 'olculemedi',
        sureSn,
        deneme,
        sozler,
        sonPcDurumu: pc.durumOzeti(),
        hata: maskele(`Kota/sunucu düşüşü: ${kotaDususu}`),
      };
    }
    const hepsiOldu = sozler.length > 0 && sozler.every((x) => x.oldu && x.dedigiDogruMu);
    return {
      id: s.id,
      ad: s.ad,
      kategori: s.kategori,
      durum: hepsiOldu ? 'oldu' : 'olmadi',
      sureSn,
      deneme,
      sozler,
      sonPcDurumu: pc.durumOzeti(),
    };
  } catch (err) {
    const mesaj = maskele(err instanceof Error ? err.message : String(err));
    const sureSn = Math.round((Date.now() - baslangic) / 100) / 10;
    const kota = kotaHatasiMi(mesaj);
    return {
      id: s.id,
      ad: s.ad,
      kategori: s.kategori,
      durum: kota ? 'olculemedi' : 'olmadi',
      sureSn,
      deneme,
      sozler: [],
      sonPcDurumu: pc.durumOzeti(),
      hata: mesaj,
    };
  } finally {
    if (duzenek) await duzenek.temizle();
    else pc.temizle();
    try { rmSync(diskKoku, { recursive: true, force: true }); } catch { /* temizlik */ }
  }
}

async function tekModCalistir(id: string): Promise<void> {
  const s = SENARYOLAR.find((x) => x.id === id);
  if (!s) {
    console.error(`Senaryo bulunamadı: ${id}`);
    process.exit(2);
  }
  let sonuc = await tekSenaryoDeneme(s, 1);
  if (sonuc.durum === 'olculemedi') {
    await new Promise((r) => setTimeout(r, 3000));
    sonuc = await tekSenaryoDeneme(s, 2);
  }
  process.stdout.write(`\n${SONUC_BAS}${JSON.stringify(sonuc)}${SONUC_BIT}\n`);
  process.exit(0);
}

function cocukCalistir(s: SenaryoTanimi): Promise<SenaryoSonucu> {
  return new Promise((coz) => {
    const baslangic = Date.now();
    const cocuk = spawn(process.execPath, [TSX_CLI, BU_DOSYA, '--tek', s.id], {
      cwd: KOK,
      env: { ...process.env, NOVA_KAYIT: path.join(CIKTI, 'kayit', s.id) },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let cikti = '';
    let hataCikti = '';
    cocuk.stdout.on('data', (d: Buffer) => { cikti += d.toString('utf8'); });
    cocuk.stderr.on('data', (d: Buffer) => { hataCikti += d.toString('utf8'); });
    const saat = setTimeout(() => {
      try { cocuk.kill(); } catch { /* */ }
    }, TEK_SENARYO_SURE_MS * 2);

    cocuk.on('close', (kod) => {
      clearTimeout(saat);
      const bas = cikti.indexOf(SONUC_BAS);
      const bit = cikti.indexOf(SONUC_BIT);
      if (bas >= 0 && bit > bas) {
        try {
          coz(JSON.parse(cikti.slice(bas + SONUC_BAS.length, bit)) as SenaryoSonucu);
          return;
        } catch { /* ayrıştırma hatası aşağı düşer */ }
      }
      const ham = maskele((hataCikti || cikti || `Çıkış kodu: ${kod}`).trim().slice(-600));
      coz({
        id: s.id,
        ad: s.ad,
        kategori: s.kategori,
        durum: kotaHatasiMi(ham) ? 'olculemedi' : 'olmadi',
        sureSn: Math.round((Date.now() - baslangic) / 100) / 10,
        deneme: 1,
        sozler: [],
        hata: ham,
      });
    });
  });
}

function raporUret(sonuclar: SenaryoSonucu[], toplamSureSn: number): string {
  const oldu = sonuclar.filter((s) => s.durum === 'oldu').length;
  const olmadi = sonuclar.filter((s) => s.durum === 'olmadi').length;
  const olculemedi = sonuclar.filter((s) => s.durum === 'olculemedi').length;
  const tumSozler = sonuclar.flatMap((s) => s.sozler);
  const sozOldu = tumSozler.filter((x) => x.oldu && x.dedigiDogruMu).length;
  const sozOlmadi = tumSozler.filter((x) => !x.kotaHatasi && !(x.oldu && x.dedigiDogruMu)).length;
  const sozOlculemedi = tumSozler.filter((x) => Boolean(x.kotaHatasi)).length;

  const satirlar: string[] = [
    '# Nova Bütün Denetim Raporu',
    '',
    `- Tarih: ${new Date().toISOString()}`,
    `- Toplam süre: ${toplamSureSn} sn (en çok ${ESZAMANLI_SINIR} eşzamanlı oturum)`,
    `- Konuşmalar: ${sonuclar.length} (oldu: ${oldu}, olmadı: ${olmadi}, ölçülemedi: ${olculemedi})`,
    `- Sözler: ${tumSozler.length} (oldu: ${sozOldu}, olmadı: ${sozOlmadi}, ölçülemedi: ${sozOlculemedi})`,
    '',
    '## Özet Tablo',
    '',
    '| # | Konuşma | Kategori | Durum | Süre (sn) | Deneme |',
    '|---|---|---|---|---|---|',
  ];

  for (const s of sonuclar) {
    satirlar.push(`| ${s.id} | ${s.ad} | ${s.kategori} | **${s.durum}** | ${s.sureSn} | ${s.deneme} |`);
  }

  satirlar.push('', '## Konuşma ve Söz Ayrıntıları', '');
  for (const s of sonuclar) {
    satirlar.push(`### ${s.id} · ${s.ad} (${s.durum}, ${s.sureSn} sn)`);
    if (s.hata) satirlar.push(`- Hata: \`${s.hata}\``);
    satirlar.push('');
    if (s.sozler.length) {
      satirlar.push('| Söz | İş oldu mu | Süre (sn) | Başlatma | Nova ne dedi | Dediği doğru mu | Beklenen | Olan |');
      satirlar.push('|---|---|---|---|---|---|---|---|');
      for (const z of s.sozler) {
        const temiz = (m: string) => m.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').slice(0, 140);
        const durum = z.kotaHatasi ? 'ölçülemedi' : z.oldu ? 'evet' : 'hayır';
        satirlar.push(
          `| ${temiz(z.soz)} | ${durum} | ${z.sureSn} | ${z.baslatmaSayisi} | ${temiz(z.novaDedi)} | ${z.dedigiDogruMu ? 'evet' : 'hayır'} | ${temiz(z.beklenen)} | ${temiz(z.olan)} |`,
        );
      }
      satirlar.push('');
      for (const z of s.sozler) {
        if (z.araclar.length || z.sozDenetimOzeti.length || z.ekranAdimSayisi) {
          satirlar.push(`- **${z.soz}** → araçlar: ${z.araclar.join(' ; ') || 'yok'} | söz-denetim: ${z.sozDenetimOzeti.join(', ') || 'çalışmadı'} | ekran adımı: ${z.ekranAdimSayisi}`);
        }
      }
      satirlar.push('');
    }
  }

  satirlar.push(
    '## Yeniden Koşma Komutu',
    '',
    '```powershell',
    'node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/butun/kos.mts',
    '```',
  );
  return satirlar.join('\n') + '\n';
}

async function ana(): Promise<void> {
  const arglar = process.argv.slice(2);
  if (arglar[0] === '--tek' && arglar[1]) {
    await tekModCalistir(arglar[1]);
    return;
  }

  if (!process.env.GEMINI_API_KEY?.trim()) {
    console.error('HATA: GEMINI_API_KEY tanımlı değil. --env-file=.env ile çalıştırın.');
    process.exit(1);
  }

  const filtre = arglar[0]
    ? arglar[0].split(',').map((x) => x.trim()).filter(Boolean)
    : undefined;
  const secili = filtre
    ? SENARYOLAR.filter((s) => filtre.some((f) => s.id.startsWith(f) || s.id.includes(f)))
    : SENARYOLAR;

  if (!secili.length) {
    console.error('Seçilen filtreye uyan senaryo yok.');
    process.exit(2);
  }

  mkdirSync(BU_KLASOR, { recursive: true });
  const baslangic = Date.now();
  const sonuclar: SenaryoSonucu[] = new Array(secili.length);
  let siradaki = 0;

  console.log(`Nova bütün denetimi başlıyor: ${secili.length} konuşma, en çok ${ESZAMANLI_SINIR} eşzamanlı oturum...`);

  const isci = async () => {
    while (siradaki < secili.length) {
      const i = siradaki++;
      const s = secili[i]!;
      console.log(`  [başladı] ${s.id} · ${s.ad}`);
      const r = await cocukCalistir(s);
      sonuclar[i] = r;
      console.log(`  [${r.durum.toUpperCase()}] ${s.id} (${r.sureSn} sn, deneme ${r.deneme})${r.hata ? ' — ' + r.hata : ''}`);
    }
  };

  await Promise.all(Array.from({ length: Math.min(ESZAMANLI_SINIR, secili.length) }, () => isci()));

  const toplamSureSn = Math.round((Date.now() - baslangic) / 100) / 10;
  writeFileSync(path.join(CIKTI, 'sonuc.json'), JSON.stringify({ tarih: new Date().toISOString(), toplamSureSn, sonuclar }, null, 2), 'utf8');
  const rapor = raporUret(sonuclar, toplamSureSn);
  writeFileSync(path.join(CIKTI, 'rapor.md'), rapor, 'utf8');

  const oldu = sonuclar.filter((s) => s.durum === 'oldu').length;
  const olmadi = sonuclar.filter((s) => s.durum === 'olmadi').length;
  const olculemedi = sonuclar.filter((s) => s.durum === 'olculemedi').length;
  console.log(`\nBitti (${toplamSureSn} sn): ${oldu} oldu, ${olmadi} olmadı, ${olculemedi} ölçülemedi.`);
  console.log(`Rapor: ${path.join(CIKTI, 'rapor.md')}`);
  console.log(`JSON:  ${path.join(CIKTI, 'sonuc.json')}`);
  process.exit(0);
}

await ana();
