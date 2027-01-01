// İnternet ya da bulut model yokken Nova'nın yerel yedeği: Ollama (http://127.0.0.1:11434).
// Ekran görüntüsü yalnız yerel görsel modele gider; buluta hiç çıkmaz.
import { execFile } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export class YerelModelHatasi extends Error {
  constructor(readonly durumKodu: number, mesaj: string) {
    super(mesaj);
    this.name = 'YerelModelHatasi';
  }
}

export interface YerelModelAyar {
  /** Ollama adresi; "kapali" ise yerel model hiç kullanılmaz. */
  adres?: string;
  model?: string;
  gorselModel?: string;
  getir?: typeof fetch;
  zamanAsimiMs?: number;
}

export interface YerelModelDurum {
  acik: boolean;
  hazir: boolean;
  model?: string;
  gorselModel?: string;
  modelVar?: boolean;
  gorselVar?: boolean;
  not?: string;
}

const YEREL_SISTEM = 'Sen Nova\'sın: kullanıcının dilinde konuşan yapay zekâ iş asistanı. Şu an internet yok, bilgisayardaki küçük modelle çalışıyorsun. '
  + 'Kısa, sıcak ve net cevap ver; en çok üç cümle. Bilmediğin şeyi uydurma, internet gelince bakabileceğini söyle. '
  + 'Kod çalıştıramaz, mesaj gönderemez, ekibe iş veremezsin; böyle bir istek gelirse şu an yapamadığını söyle ve internet gelince yeniden istemesini rica et; sonradan yapacağına söz verme.';

/** Ortam değişkenlerinden ayar: sesli asistan dosyası, sesli asistan dosyası, sesli asistan dosyası */
export function yerelModelAyariOku(ortam: NodeJS.ProcessEnv = process.env): YerelModelAyar {
  return {
    adres: ortam.ALICE_OLLAMA?.trim() || 'http://127.0.0.1:11434',
    model: ortam.ALICE_OLLAMA_MODEL?.trim() || 'llama3.2',
    gorselModel: ortam.ALICE_OLLAMA_GORSEL?.trim() || 'llama3.2-vision',
  };
}

function yerelAdresMi(adres: string): boolean {
  try {
    const url = new URL(adres);
    return /^https?:$/u.test(url.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

export class YerelModel {
  private readonly adres?: string;
  private readonly model: string;
  private readonly gorselModel: string;
  private readonly getir: typeof fetch;
  private readonly zamanAsimiMs: number;
  private readonly kapaliNedeni?: string;

  constructor(ayar: YerelModelAyar = {}) {
    const adres = (ayar.adres ?? 'http://127.0.0.1:11434').replace(/\/+$/u, '');
    if (adres === 'kapali') this.kapaliNedeni = 'Yerel model ayarla kapatıldı.';
    // Ekran ve konuşma bu bilgisayardan çıkmasın: yalnız yerel adres kabul edilir.
    else if (!yerelAdresMi(adres)) this.kapaliNedeni = 'Yerel model yalnız bu bilgisayardaki adresle çalışır.';
    else this.adres = adres;
    this.model = ayar.model ?? 'llama3.2';
    this.gorselModel = ayar.gorselModel ?? 'llama3.2-vision';
    this.getir = ayar.getir ?? fetch;
    this.zamanAsimiMs = ayar.zamanAsimiMs ?? 60_000;
  }

  private async iste(yol: string, govde?: object, zaman = this.zamanAsimiMs): Promise<unknown> {
    if (!this.adres) throw new YerelModelHatasi(501, this.kapaliNedeni ?? 'Yerel model kapalı.');
    let yanit: Response;
    try {
      yanit = await this.getir(this.adres + yol, {
        method: govde ? 'POST' : 'GET',
        headers: govde ? { 'content-type': 'application/json' } : undefined,
        body: govde ? JSON.stringify(govde) : undefined,
        signal: AbortSignal.timeout(zaman),
      });
    } catch {
      throw new YerelModelHatasi(503, 'Yerel model çalışmıyor; Ollama açık mı?');
    }
    if (yanit.status === 404) throw new YerelModelHatasi(503, 'Yerel model kurulu değil; ollama pull ile indir.');
    if (!yanit.ok) throw new YerelModelHatasi(502, 'Yerel model cevap vermedi.');
    return yanit.json();
  }

  async durum(): Promise<YerelModelDurum> {
    if (!this.adres) return { acik: false, hazir: false, not: this.kapaliNedeni };
    try {
      const veri = await this.iste('/api/tags', undefined, 2_000) as { models?: Array<{ name?: string; model?: string }> };
      const adlar = (veri.models ?? []).flatMap((m) => [m.name, m.model]).filter((ad): ad is string => typeof ad === 'string');
      const var_ = (ad: string) => adlar.some((x) => x === ad || x.startsWith(ad + ':'));
      const modelVar = var_(this.model);
      const gorselVar = var_(this.gorselModel);
      return {
        acik: true, hazir: modelVar, model: this.model, gorselModel: this.gorselModel, modelVar, gorselVar,
        ...(modelVar ? {} : { not: `ollama pull ${this.model} ile modeli indir.` }),
      };
    } catch (hata) {
      return { acik: true, hazir: false, model: this.model, gorselModel: this.gorselModel, not: (hata as Error).message };
    }
  }

  async sohbet(metin: string, ek?: string): Promise<string> {
    const veri = await this.iste('/api/chat', {
      model: this.model,
      stream: false,
      messages: [
        { role: 'system', content: YEREL_SISTEM + (ek ? '\n\n' + ek : '') },
        { role: 'user', content: metin },
      ],
    }) as { message?: { content?: string } };
    const cevap = veri.message?.content?.trim();
    if (!cevap) throw new YerelModelHatasi(502, 'Yerel model boş cevap verdi.');
    return cevap;
  }

  async gorselOku(pngBase64: string, soru: string): Promise<string> {
    const veri = await this.iste('/api/chat', {
      model: this.gorselModel,
      stream: false,
      messages: [{
        role: 'user',
        content: 'Bu kullanıcının ekran görüntüsü. Sorunun dilinde kısa cevap ver. Şifre, kod, kart numarası görürsen yazma. Soru: ' + soru,
        images: [pngBase64],
      }],
    }) as { message?: { content?: string } };
    const cevap = veri.message?.content?.trim();
    if (!cevap) throw new YerelModelHatasi(502, 'Yerel görsel model boş cevap verdi.');
    return cevap;
  }
}

export type EkranGoruntusuAl = () => Promise<string>;

/** Windows'ta birincil ekranın görüntüsünü geçici PNG'ye alır, base64 döner ve dosyayı siler. */
export function windowsEkranGoruntusu(platform: NodeJS.Platform = process.platform): EkranGoruntusuAl {
  return async () => {
    if (platform !== 'win32') throw new YerelModelHatasi(501, 'Ekran okuma şimdilik yalnız Windows\'ta çalışır.');
    const dosya = path.join(tmpdir(), `alice-ekran-${process.pid}-${Date.now()}.png`);
    const betik = 'Add-Type -AssemblyName System.Windows.Forms,System.Drawing; '
      + '$e = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; '
      + '$b = New-Object System.Drawing.Bitmap $e.Width, $e.Height; '
      + '$g = [System.Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($e.Location, [System.Drawing.Point]::Empty, $e.Size); '
      + `$b.Save('${dosya.replaceAll("'", "''")}', [System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $b.Dispose()`;
    try {
      await new Promise<void>((coz, red) => {
        execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', betik], { windowsHide: true, timeout: 15_000 },
          (hata) => (hata ? red(hata) : coz()));
      });
      return readFileSync(dosya).toString('base64');
    } catch {
      throw new YerelModelHatasi(500, 'Ekran görüntüsü alınamadı.');
    } finally {
      rmSync(dosya, { force: true });
    }
  };
}
