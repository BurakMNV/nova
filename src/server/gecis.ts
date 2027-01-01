import type { BekleyenKarar, Gecis, Is } from '../shared/model.ts';

const PENCERE = 15 * 60_000;
const SINIR = 48;

// Başkanın idle durumu da 'bekliyor' gelir. Sessizlik tek başına karar sayılmaz.
function kod(is: Is, bekleyen: Set<string>): Gecis[1] {
  if (is.bitti || !['calisiyor', 'bekliyor', 'bosta'].includes(is.durum)) return 0;
  if (bekleyen.has(is.id) || is.soru || (is.tur === 'serit' && is.durum === 'bekliyor')) return 2;
  return is.durum === 'calisiyor' ? 1 : 0;
}

/** Sabit üst sınır. WS'ye yalnız görünen dilimin değişmez kopyası çıkar. */
class Halka {
  private readonly veri: Gecis[] = [];
  private ilk = 0;
  private adet = 0;
  private gorunum?: Gecis[];

  constructor(readonly basladi: string) {}

  private al(i: number): Gecis {
    return this.veri[(this.ilk + i) % SINIR]!;
  }

  get son() {
    return this.adet ? this.al(this.adet - 1) : undefined;
  }

  ekle(gecis: Gecis) {
    this.veri[(this.ilk + this.adet) % SINIR] = gecis;
    if (this.adet === SINIR) this.ilk = (this.ilk + 1) % SINIR;
    else this.adet++;
    this.gorunum = undefined;
  }

  oku(simdi: number): Gecis[] {
    const bas = simdi - PENCERE;
    // Sol sınırı kesen aralık için tek başlangıç yeter. Her tikte WS imzasını değiştirme.
    while (this.adet && (this.al(0)[1] === 0 || (this.adet > 1 && this.al(1)[0] <= bas))) {
      delete this.veri[this.ilk];
      this.ilk = (this.ilk + 1) % SINIR;
      this.adet--;
      this.gorunum = undefined;
    }
    if (this.adet && this.al(0)[0] < simdi - 3_600_000) {
      this.veri[this.ilk] = [bas, this.al(0)[1]];
      this.gorunum = undefined;
    }
    return this.gorunum ??= Array.from({ length: this.adet }, (_, i) => this.al(i));
  }
}

export class Gecisler {
  private kayitlar = new Map<string, Halka>();

  izle(isler: Is[], kararlar: BekleyenKarar[], simdi: number): Is[] {
    const bekleyen = new Set(kararlar.map((b) => b.isId));
    const onceki = this.kayitlar;
    this.kayitlar = new Map();
    return isler.map((is) => {
      const yeni = kod(is, bekleyen);
      let halka = onceki.get(is.id);
      if (halka?.basladi !== is.basladi || (halka.son?.[0] ?? 0) > simdi) {
        if (!yeni) return is;
        halka = new Halka(is.basladi);
      }
      const son = halka.son;
      if ((son?.[1] ?? 0) !== yeni) {
        const bitis = Date.parse(is.bitti ?? '');
        const an = yeni === 0 && Number.isFinite(bitis)
          ? Math.max(son?.[0] ?? 0, Math.min(simdi, bitis)) : simdi;
        halka.ekle([an, yeni]);
      }
      const iz = halka.oku(simdi);
      if (!iz.length) return is;
      this.kayitlar.set(is.id, halka);
      return { ...is, gecisler: iz };
    });
  }
}
