import type { Stats } from 'node:fs';
import path from 'node:path';
import { setImmediate as araVer } from 'node:timers/promises';
import { parentPort, workerData } from 'node:worker_threads';

import { aralik, aralikAdlari, kapsamNotlari, ozetle } from './hesap.ts';
import type { AralikAdi, Tarama, TuketimOzeti } from './hesap.ts';
import { atomikYaz, degismedi, diskSekli, imza, jsonlBul, onbellekOku, oturumOku, tekillestir, yolKimligi, yok } from './okuma.ts';
import type { DosyaDurumu, Kayit } from './okuma.ts';
import { SeritTuketimi } from './serit.ts';

export interface TuketimKaynaklari {
  claudeProjeleri: string;
  gptOturumlari: string;
  defter: string;
  geminiProjeleri: readonly string[];
  geminiProjeKokleri?: readonly string[];
  veriKlasoru: string;
  simdi?: number;
}

export type TarayiciMesaji = { tur: 'ilerleme'; tarama: Tarama }
  | { tur: 'sonuc'; tarama: Tarama; ozetler: Record<AralikAdi, TuketimOzeti> }
  | { tur: 'hata' };

interface OturumOnbellegi {
  yuklendi: boolean;
  diskteVar: boolean;
  dosyalar: Record<string, DosyaDurumu>;
}

async function tara(kaynak: TuketimKaynaklari, seritler: SeritTuketimi, onbellek: OturumOnbellegi,
  bildir: (mesaj: TarayiciMesaji) => void) {
  const simdi = kaynak.simdi ?? Date.now();
  const bas = Date.parse(aralik('30', simdi).bas);
  const dosya = path.join(kaynak.veriKlasoru, 'tuketim-oturumlar.json');
  if (!onbellek.yuklendi) {
    const disk = onbellekOku(dosya, diskSekli);
    onbellek.diskteVar = Boolean(disk);
    onbellek.dosyalar = disk?.dosyalar ?? {};
    onbellek.yuklendi = true;
  }
  const eski = onbellek.dosyalar;
  const yeni: Record<string, DosyaDurumu> = {};
  const bulunan: { yol: string; st: Stats; saglayici: DosyaDurumu['saglayici'] }[] = [];
  let okunamayan = 0;
  const okunamadi = () => { okunamayan++; };
  jsonlBul(kaynak.claudeProjeleri, (yol, st) => bulunan.push({ yol, st, saglayici: 'claude' }), okunamadi);
  jsonlBul(kaynak.gptOturumlari, (yol, st) => bulunan.push({ yol, st, saglayici: 'gpt' }), okunamadi);
  const guncel = bulunan.filter(d => d.st.mtimeMs >= bas).sort((a, b) => b.st.mtimeMs - a.st.mtimeMs);
  const tarama: Tarama = { durum: 'taraniyor', islenen: 0, toplam: guncel.length };
  bildir({ tur: 'ilerleme', tarama });
  let degisti = false;
  let sonBildirim = Date.now();
  let degismeyenSeri = 0;
  for (const { yol, st, saglayici } of guncel) {
    const id = imza(`${saglayici}:${yolKimligi(yol)}`);
    const onceki = eski[id];
    let okundu = false;
    try {
      if (onceki && degismedi(onceki.konum, st)) {
        const kayitlar = onceki.kayitlar.filter(k => k.t >= bas);
        if (kayitlar.length !== onceki.kayitlar.length) {
          degisti = true;
          yeni[id] = { ...onceki, kayitlar };
        } else {
          yeni[id] = onceki;
        }
      } else {
        yeni[id] = oturumOku(yol, st, id, bas, saglayici, onceki);
        degisti = true;
        okundu = true;
      }
    } catch (err) {
      if (!yok(err)) {
        okunamadi();
        if (onceki) yeni[id] = onceki;
      }
    }
    tarama.islenen++;
    if (Date.now() - sonBildirim >= 100) {
      bildir({ tur: 'ilerleme', tarama });
      sonBildirim = Date.now();
    }
    // Uzun ilk taramada Gemini arşivinin zamanlayıcısı da çalışabilsin; değişmeyen dosyalarda her adımda bekleme.
    if (okundu || ++degismeyenSeri >= 64) {
      degismeyenSeri = 0;
      await araVer();
    }
  }
  onbellek.dosyalar = yeni;
  const notlar = [...kapsamNotlari];
  if (!onbellek.diskteVar || degisti || Object.keys(yeni).length !== Object.keys(eski).length) {
    try {
      atomikYaz(dosya, { surum: 2, dosyalar: yeni });
      onbellek.diskteVar = true;
    } catch { notlar.push('Oturum önbelleği diske yazılamadı.'); }
  }
  const ayir: Record<'claude' | 'gpt', Kayit[]> = { claude: [], gpt: [] };
  let gptEski = false;
  for (const d of Object.values(yeni)) {
    gptEski ||= d.gptEski;
    for (const k of d.kayitlar) ayir[d.saglayici].push(k);
  }
  if (gptEski) notlar.push('Eski Codex oturumlarında kayıtlı istek artışları kullanıldı.');
  if (okunamayan) notlar.push('Bazı oturum dosyaları okunamadı.');
  if (!seritler.yenile(true)) notlar.push('Bazı şerit kayıtları okunamadı veya arşive yazılamadı.');
  if (seritler.semaUyumsuz()) notlar.push('Toplamı doğrulanamayan Gemini kullanımı atlandı.');
  const gemini = seritler.kayitlar();
  const kayitlar = { claude: tekillestir(ayir.claude), gpt: tekillestir(ayir.gpt), gemini };
  const isler = seritler.isler();
  const bit = kaynak.simdi ?? Date.now();
  const ozetler = Object.fromEntries(aralikAdlari.map(ad => [ad, ozetle(ad, bit, kayitlar, isler, gemini, notlar)])) as Record<AralikAdi, TuketimOzeti>;
  bildir({ tur: 'sonuc', tarama: { ...tarama, durum: okunamayan && tarama.toplam === 0 ? 'hata' : 'hazir' }, ozetler });
}

if (parentPort) {
  const port = parentPort;
  const kaynak = workerData as TuketimKaynaklari;
  const seritler = new SeritTuketimi(
    kaynak.defter,
    kaynak.geminiProjeleri,
    path.join(kaynak.veriKlasoru, 'tuketim-gemini.json'),
    kaynak.geminiProjeKokleri,
  );
  const onbellek: OturumOnbellegi = { yuklendi: false, diskteVar: false, dosyalar: {} };
  const bildir = (mesaj: TarayiciMesaji) => port.postMessage(mesaj);
  let taraniyor = false;
  seritler.yenile();
  setInterval(() => seritler.yenile(), 2_000).unref();
  port.on('message', () => {
    if (taraniyor) return;
    taraniyor = true;
    void tara(kaynak, seritler, onbellek, bildir).catch(() => bildir({ tur: 'hata' })).finally(() => { taraniyor = false; });
  });
}
