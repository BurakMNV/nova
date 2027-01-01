import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { sozdekiSpotifyBolumu } from '../src/server/spotify-cal.ts';
import { bilgisayarAracTanimiOlustur } from '../src/server/bilgisayar-katalog.ts';

const kaynak = readFileSync(path.join(import.meta.dirname, '..', 'public', 'alice.js'), 'utf8').replaceAll('\r\n', '\n');
const kes = (bas: string, son: string) => {
  const a = kaynak.indexOf(bas);
  const b = kaynak.indexOf(son, a);
  if (a < 0 || b < 0) throw new Error('bulunamadı: ' + bas);
  return kaynak.slice(a, b);
};

describe('Nova adını duymadığı uygulamayı kendiliğinden kapatmaz', () => {
  const kur = (gecmis: Array<{ sen: string }> = []) => vm.runInNewContext(
    `${kes('  let kapatmaSorulan;', "  let uyandirmaIstegi = '';")}; kapatmaSorusu`,
    { sohbetOku: () => gecmis, Date },
  ) as (ad: string, tur: { konusma: string }) => { ok: boolean; sor: string } | undefined;

  it('söylenen uygulamayı hemen kapatır', () => {
    expect(kur()('Spotify', { konusma: 'Spotify takıldı ya' })).toBeUndefined();
    expect(kur()('AfterFX.exe', { konusma: 'After Effects\'i kapat' })).toBeUndefined();
    expect(kur([{ sen: "WhatsApp'ı aç" }])('WhatsApp', { konusma: 'olmadı' })).toBeUndefined();
  });

  it('söylenmeyeni önce sorar; aynı turda ısrar geçmez, sonraki sözde geçer', () => {
    const sor = kur();
    const tur = { konusma: 'Bilgisayar yavaşladı, bir şey yap' };
    expect(sor('AfterFX', tur)).toMatchObject({ ok: false, sor: expect.stringContaining('kaydedilmemiş') });
    expect(sor('AfterFX', tur)).toMatchObject({ ok: false });
    expect(sor('AfterFX', { konusma: 'evet' })).toBeUndefined();
    expect(sor('AfterFX', { konusma: 'evet' })).toMatchObject({ ok: false });
  });
});

describe('Hey Nova\'dan sonraki söz ve top', () => {
  it('üç uyandırma yolu da sözün devamını taşır, oturum açılınca bir kez iletilir', () => {
    expect(kaynak).not.toMatch(/[^\w]uyandir\(\);/);
    expect(kaynak).toMatch(/uyandirmaIstegi = '';\n\s+if \(ilkIstek\.length > 1 && canliMetinGonder\(kayit, ilkIstek\)\)/);
  });

  it('pencere kapanınca konuşma da biter, küre olsa bile; ilk açılış yeni konuşmayı kesmez', () => {
    expect(kes('  async function tepsiDegisti', 'const ayar = ilkAyar')).toContain('if (!ilkAyar) sesOturumunuKapat();');
  });

  it('araç açıklaması zorla kapatmayı yalnız açık söze bağlar', () => {
    expect(bilgisayarAracTanimiOlustur().description).toMatch(/zorla yalnız operatör açıkça/);
  });
});

describe('listeye git derken ad unutulursa', () => {
  it('operatörün sözündeki bölüm kullanılır, alakasız söz bölüm sayılmaz', () => {
    expect(sozdekiSpotifyBolumu("Spotify'da beğenilenler listeme git")).toMatch(/Beğenilen/i);
    expect(sozdekiSpotifyBolumu('Mavi Deniz şarkısını aç')).toBeUndefined();
    expect(sozdekiSpotifyBolumu(undefined)).toBeUndefined();
  });
});
