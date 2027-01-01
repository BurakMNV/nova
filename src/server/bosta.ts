import { EventEmitter } from 'node:events';

const KONTROL_ARALIGI_MS = 60_000;
const KAPANMA_ESIGI_MS = 30 * 60_000;

interface BostaSaati {
  simdi: () => number;
  setInterval: typeof setInterval;
  clearInterval: typeof clearInterval;
}

export class BostaIzleyici extends EventEmitter<{ aktif: []; bosta: [] }> {
  private istemciSayisi = 0;
  private bostaBaslangici: number;
  private kontrol?: ReturnType<typeof setInterval>;

  constructor(private readonly saat: BostaSaati = {
    simdi: () => performance.now(),
    setInterval,
    clearInterval,
  }) {
    super();
    this.bostaBaslangici = saat.simdi();
  }

  istemciGeldi(): void {
    this.istemciSayisi++;
    if (this.istemciSayisi === 1) this.emit('aktif');
  }

  istemciGitti(): void {
    if (!this.aktifMi()) return;
    this.istemciSayisi--;
    if (this.istemciSayisi === 0) {
      this.bostaBaslangici = this.saat.simdi();
      this.emit('bosta');
    }
  }

  aktifMi(): boolean {
    return this.istemciSayisi > 0;
  }

  kapanmayiIzle(isSuruyorMu: () => boolean, kapan: () => void): void {
    if (this.kontrol !== undefined) return;
    this.kontrol = this.saat.setInterval(() => {
      if (this.aktifMi() || this.saat.simdi() - this.bostaBaslangici < KAPANMA_ESIGI_MS || isSuruyorMu()) return;
      this.kapat();
      kapan();
    }, KONTROL_ARALIGI_MS);
    this.kontrol.unref();
  }

  kapat(): void {
    if (this.kontrol === undefined) return;
    this.saat.clearInterval(this.kontrol);
    this.kontrol = undefined;
  }
}

/** Zamanı gelecek plan, hatırlatma ya da zamanlayıcı varken sunucu boşta kapanmaz; kapanırsa kimse haber veremez. */
export function zamanliBekleyenVarMi(
  merkez: { bekleyenPlanVarMi(): boolean },
  hatirlatmalar: { listele(): readonly unknown[] },
  katalog: { bekleyenZamanlayici(): number },
): boolean {
  if (merkez.bekleyenPlanVarMi() || katalog.bekleyenZamanlayici() > 0) return true;
  // Dosya okunamıyorsa hatırlatma zaten gösterilemez; açık kalmanın yararı yok, hata da sunucuyu düşürmesin.
  try { return hatirlatmalar.listele().length > 0; } catch { return false; }
}
