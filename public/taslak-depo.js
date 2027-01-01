// Gönderilmemiş yazı sayfa yenilenince ya da uygulama kapanınca kaybolmasın diye tarayıcıda da durur.
// Bellekteki kayıt görselleri de taşır; diske yalnız metin yazılır.
const ANAHTAR = 'orkestra-taslaklar';
export const TASLAK_SINIRI = 20;
export const TASLAK_SURESI = 7 * 24 * 60 * 60_000;

export class TaslakDeposu extends Map {
  constructor({ depo, hassasMi = () => false, simdi = Date.now } = {}) {
    super();
    Object.assign(this, { depo, hassasMi, simdi });
  }

  // Her işlemde yeniden okunur: başka sekmenin yazdığı taslak ezilmez.
  #oku() {
    try {
      const ham = JSON.parse(this.depo.getItem(ANAHTAR));
      const alt = this.simdi() - TASLAK_SURESI;
      return Object.entries(ham ?? {}).filter(([, k]) => typeof k?.metin === 'string' && k.t > alt);
    } catch { return []; }
  }

  #yaz(anahtar, metin) {
    const kayitlar = this.#oku().filter(([k]) => k !== anahtar);
    if (metin && !this.hassasMi(metin)) kayitlar.push([anahtar, { metin, t: this.simdi() }]);
    try {
      this.depo.setItem(ANAHTAR, JSON.stringify(Object.fromEntries(kayitlar.sort((a, b) => a[1].t - b[1].t).slice(-TASLAK_SINIRI))));
    } catch { /* Depolama isteğe bağlıdır. */ }
  }

  get(anahtar) {
    if (super.has(anahtar)) return super.get(anahtar);
    const kayit = this.#oku().find(([k]) => k === anahtar)?.[1];
    return kayit && { metin: kayit.metin };
  }

  set(anahtar, kayit) {
    super.set(anahtar, kayit);
    this.#yaz(anahtar, kayit?.metin?.trim() ? kayit.metin : '');
    return this;
  }

  delete(anahtar) {
    const vardi = super.delete(anahtar);
    this.#yaz(anahtar, '');
    return vardi;
  }
}
