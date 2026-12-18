import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
// @ts-expect-error Tarayıcı modülünün tip bildirimi yok.
import { oyunModuKomutu, yerelKomutCoz } from '../public/yerel-komut.js';

const hareketKodu = readFileSync(new URL('../public/hareket.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const alice = readFileSync(new URL('../public/alice.js', import.meta.url), 'utf8');

function depo(baslangic: Record<string, string> = {}) {
  const v = new Map(Object.entries(baslangic));
  return { getItem: (k: string) => v.get(k) ?? null, setItem: (k: string, d: string) => void v.set(k, d), removeItem: (k: string) => void v.delete(k), v };
}

function kur(yerel: Record<string, string> = {}, oturum: Record<string, string> = {}) {
  const kok = { dataset: {} as Record<string, string> };
  const window: Record<string, unknown> = { localStorage: depo(yerel), sessionStorage: depo(oturum), addEventListener() {} };
  const document = { documentElement: kok, addEventListener() {}, getElementById: () => null };
  runInNewContext(hareketKodu, { window, document, EventTarget, Event });
  return { kok, window: window as { orkestraHareket: EventTarget & { matches: boolean }; orkestraOyun: { acik: boolean; ayarla(a: boolean): boolean }; localStorage: ReturnType<typeof depo>; sessionStorage: ReturnType<typeof depo> } };
}

describe('oyun modu', () => {
  it('açınca çizim durur, kapatınca kayıtlı animasyon seçeneği aynen geri gelir', () => {
    const { kok, window } = kur();
    const olaylar: string[] = [];
    window.orkestraHareket.addEventListener('change', () => olaylar.push('change'));
    expect(window.orkestraHareket.matches).toBe(false);
    window.orkestraOyun.ayarla(true);
    expect(window.orkestraHareket.matches).toBe(true);
    expect(kok.dataset).toMatchObject({ hareket: 'az', oyun: 'acik' });
    expect(window.localStorage.getItem('orkestra-alice-animasyon-v1')).toBeNull();
    window.orkestraOyun.ayarla(false);
    expect(window.orkestraHareket.matches).toBe(false);
    expect(kok.dataset).toEqual({});
    expect(olaylar).toEqual(['change', 'change']);
  });

  it('animasyonlar zaten kapalıysa oyun modundan çıkınca da kapalı kalır', () => {
    const { kok, window } = kur({ 'orkestra-alice-animasyon-v1': 'kapali' });
    window.orkestraOyun.ayarla(true);
    window.orkestraOyun.ayarla(false);
    expect(window.orkestraHareket.matches).toBe(true);
    expect(kok.dataset).toEqual({ hareket: 'az' });
  });

  it('yalnız bu pencere oturumunda kalır; uygulama yeniden açılınca normal başlar', () => {
    const ilk = kur();
    ilk.window.orkestraOyun.ayarla(true);
    expect(ilk.window.sessionStorage.getItem('orkestra-oyun-modu-v1')).toBe('acik');
    expect(ilk.window.localStorage.v.size).toBe(0);
    expect(kur({}, { 'orkestra-oyun-modu-v1': 'acik' }).window.orkestraOyun.acik).toBe(true);
    expect(kur().window.orkestraOyun.acik).toBe(false);
  });

  it('ayarlarda klavyeyle kullanılabilen bir anahtar olarak durur', () => {
    expect(html).toMatch(/<button id="oyun-modu" type="button" role="switch" aria-checked="false" aria-labelledby="oyun-modu-etiket" aria-describedby="oyun-modu-not">/);
  });

  it('"Hey Nova oyun modunu aç/kapat" sözünü tanır, başka sözü yerel komut sanmaz', () => {
    for (const soz of ['oyun modunu aç', 'oyun moduna geç', 'oyun modu aç lütfen']) expect(oyunModuKomutu(soz)).toBe(true);
    for (const soz of ['oyun modunu kapat', 'oyun modundan çık', 'oyun bitti']) expect(oyunModuKomutu(soz)).toBe(false);
    for (const soz of ['oyun modu', 'oyun oyna', 'oyun modunu aç ve mail gönder', 'saat kaç']) expect(oyunModuKomutu(soz)).toBeUndefined();
    expect(yerelKomutCoz('oyun modunu aç')).toBeUndefined();
    expect(alice.indexOf('oyunModuKomutu(ic)')).toBeLessThan(alice.indexOf('if (yerelKomutCoz(ic))'));
  });
});
