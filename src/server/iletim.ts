import { readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { DevirBolumu, IletimDurumu, IletimKaydi, Is } from '../shared/model.ts';

const KAYIT_SINIRI = 256;
const BAYT_SINIRI = 512 * 1024;
const SON_DURUMLAR = new Set(['tamam', 'kota', 'hata', 'ihlal', 'kapali', 'yarida', 'durduruldu']);

export interface IletimAltIs {
  is: Pick<Is, 'id' | 'ajan' | 'durum' | 'basladi' | 'bitti'>;
  kesinBag: boolean;
}

interface DevirKaydi {
  isId: string;
  olayId: string;
  t: string;
  bolumler: DevirBolumu[];
}

type Kayit = IletimKaydi | DevirKaydi;

export function iletimAnlik(isId: string, ajan: Is['ajan'], olayId: string, t: string, altIsler: readonly IletimAltIs[]): IletimKaydi {
  const an = Date.parse(t);
  const hedefler = new Map<string, IletimKaydi['hedefler'][number]>();
  hedefler.set(isId, { id: isId, ajan, durum: 'bilinmiyor' });
  for (const { is, kesinBag } of altIsler) {
    if (hedefler.has(is.id) || Date.parse(is.basladi) > an) continue;
    let durum: IletimDurumu = 'bilinmiyor';
    if (kesinBag && SON_DURUMLAR.has(is.durum) && Date.parse(is.bitti ?? '') < an) durum = 'oncedenBitti';
    else if (kesinBag && is.durum === 'calisiyor' && Date.parse(is.basladi) < an) durum = 'oncekiTalimatlaCalisiyor';
    hedefler.set(is.id, { id: is.id, ajan: is.ajan, durum });
  }
  return { isId, olayId, t, hedefler: [...hedefler.values()] };
}

/** Yalnız kimlik, zaman ve doğrulanabilir durumlar. Sohbet metni mevcut akışta kalır. */
export class IletimDeposu {
  private readonly kayitlar = new Map<string, Kayit>();
  private readonly dosya: string;

  constructor(dataDir: string) {
    this.dosya = path.join(dataDir, 'iletim.json');
    try {
      if (statSync(this.dosya).size > BAYT_SINIRI) return;
      const kayitlar = JSON.parse(readFileSync(this.dosya, 'utf8')) as Kayit[];
      if (!Array.isArray(kayitlar)) return;
      for (const kayit of kayitlar.slice(-KAYIT_SINIRI)) {
        if (typeof kayit?.isId === 'string' && typeof kayit.olayId === 'string' && typeof kayit.t === 'string' &&
          ('hedefler' in kayit ? Array.isArray(kayit.hedefler) && kayit.hedefler[0]?.id === kayit.isId : Array.isArray(kayit.bolumler))) {
          this.kayitlar.set(this.anahtar(kayit.isId, kayit.olayId), kayit);
        }
      }
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('[iletim] Kayıt okunamadı.');
    }
  }

  private anahtar(isId: string, olayId: string): string {
    return `${isId}:${olayId}`;
  }

  oku(isId: string, olayId: string): IletimKaydi | undefined {
    const kayit = this.kayitlar.get(this.anahtar(isId, olayId));
    if (kayit && 'hedefler' in kayit) return kayit;
  }

  devirOku(isId: string, olayId: string): DevirBolumu[] | undefined {
    const kayit = this.kayitlar.get(this.anahtar(isId, olayId));
    if (kayit && 'bolumler' in kayit) return kayit.bolumler;
  }

  yaz(kayit: IletimKaydi, durum: IletimDurumu, ajan = kayit.hedefler[0]!.ajan): void {
    this.kaydet({ ...kayit, hedefler: [{ id: kayit.isId, ajan, durum }, ...kayit.hedefler.slice(1)] });
  }

  devirYaz(kayit: DevirKaydi): void {
    this.kaydet(kayit);
  }

  private kaydet(kayit: Kayit): void {
    const anahtar = this.anahtar(kayit.isId, kayit.olayId);
    this.kayitlar.delete(anahtar);
    this.kayitlar.set(anahtar, kayit);
    let json: string;
    for (;;) {
      json = JSON.stringify([...this.kayitlar.values()]);
      if (this.kayitlar.size <= KAYIT_SINIRI && Buffer.byteLength(json) <= BAYT_SINIRI) break;
      this.kayitlar.delete(this.kayitlar.keys().next().value!);
    }
    try {
      const gecici = this.dosya + '.tmp';
      writeFileSync(gecici, json);
      renameSync(gecici, this.dosya);
    } catch {
      console.warn('[iletim] Kayıt diske yazılamadı.');
    }
  }
}
