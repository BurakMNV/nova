// Başkan ayarı ve başarı sayılarının kalıcı kaydı: data/baskan.json.
// Bozuk ya da eksik dosya varsayılana düşer; yazma atomik (geçici dosya + yeniden adlandırma).
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { ModelAjani } from '../shared/model.ts';
import { ayarCoz, basariEkle, isTuruBul, type BaskanAyari, type BasariIstatistigi } from './baskan.ts';

interface Kayit { ayar: BaskanAyari; istatistik: BasariIstatistigi }

export class BaskanKaynagi {
  private kayit: Kayit;
  constructor(private readonly dosya: string) {
    this.kayit = this.oku();
  }

  private oku(): Kayit {
    try {
      const ham = JSON.parse(readFileSync(this.dosya, 'utf8'));
      const istatistik = ham?.istatistik && typeof ham.istatistik === 'object' ? ham.istatistik as BasariIstatistigi : {};
      return { ayar: ayarCoz(ham?.ayar), istatistik };
    } catch {
      return { ayar: ayarCoz(undefined), istatistik: {} };
    }
  }

  private yaz(): void {
    try {
      mkdirSync(path.dirname(this.dosya), { recursive: true });
      const gecici = this.dosya + '.' + process.pid + '.tmp';
      writeFileSync(gecici, JSON.stringify(this.kayit, null, 2));
      renameSync(gecici, this.dosya);
    } catch (hata) {
      console.warn('[başkan] ayar kaydedilemedi:', (hata as Error).message);
    }
  }

  ayar(): BaskanAyari { return { ...this.kayit.ayar, ucretliModeller: [...this.kayit.ayar.ucretliModeller] }; }
  istatistik(): BasariIstatistigi { return this.kayit.istatistik; }

  ayarDegistir(degisiklik: Partial<BaskanAyari>): BaskanAyari {
    this.kayit.ayar = ayarCoz({ ...this.kayit.ayar, ...degisiklik });
    this.yaz();
    return this.ayar();
  }

  /** İş bitince çağrılır. Görev metninden iş türü çıkarılır. */
  sonucKaydet(ajan: ModelAjani, gorev: string, basarili: boolean): void {
    this.kayit.istatistik = basariEkle(this.kayit.istatistik, ajan, isTuruBul(gorev), basarili);
    this.yaz();
  }
}

export function baskanKaynagi(dataDir: string): BaskanKaynagi {
  return new BaskanKaynagi(path.join(dataDir, 'baskan.json'));
}
