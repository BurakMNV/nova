import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  projeAdiHatasi,
  projeGrubuBelirle,
  type ProjeGrupTanimi,
  projeKartlariOlustur,
  projeKlasoruAc,
  projeYoluFiltredenGecerMi,
} from '../src/server/proje.ts';
import operatorGruplari from './fixtures-proje-gruplari.json' with { type: 'json' };

const G = operatorGruplari as ProjeGrupTanimi[];

const kokler: string[] = [];
afterEach(() => {
  while (kokler.length) rmSync(kokler.pop()!, { recursive: true, force: true });
});
function kok() {
  const k = mkdtempSync(path.join(os.tmpdir(), 'orkestra-proje-'));
  kokler.push(k);
  return k;
}

describe('yeni proje klasörü', () => {
  it('kökün altında Türkçe adlı boş klasör açar', () => {
    const k = kok();
    const yol = projeKlasoruAc(k, '  çiçekçi sitesi ');
    expect(yol).toBe(path.join(k, 'çiçekçi sitesi'));
    expect(existsSync(yol)).toBe(true);
  });

  it('var olan klasörün üstüne yazmaz', () => {
    const k = kok();
    projeKlasoruAc(k, 'menu');
    expect(() => projeKlasoruAc(k, 'menu')).toThrow('zaten var');
  });

  it('kökten dışarı çıkan ya da Windows\'ta geçersiz adları reddeder', () => {
    for (const ad of ['../kacak', 'a/b', 'a\\b', 'C:x', '.gizli', '_taslak', 'nokta.', 'con', 'NUL.txt', '', 'a?']) {
      expect(projeAdiHatasi(ad), ad).toBeTruthy();
    }
    expect(projeAdiHatasi('demo-proje 2')).toBeUndefined();
  });
});

describe('projeKartlari — süzgeç, grup kuralları ve sıralama', () => {
  it('\\AppData\\Local\\Temp\\, \\.claude\\ ve olmayan klasörleri eler', () => {
    const hepsiVar = () => true;
    expect(projeYoluFiltredenGecerMi('C:\\Home\\example\\AppData\\Local\\Temp\\orkestra-1', hepsiVar)).toBe(false);
    expect(projeYoluFiltredenGecerMi('C:\\Home\\example\\AppData\\Local\\Temp', hepsiVar)).toBe(false);
    expect(projeYoluFiltredenGecerMi('C:\\Home\\example\\.claude\\projects\\x', hepsiVar)).toBe(false);
    expect(projeYoluFiltredenGecerMi('C:\\Work\\workspace\\.claude', hepsiVar)).toBe(false);
    expect(projeYoluFiltredenGecerMi('C:\\Work\\nova', () => false)).toBe(false);
    expect(projeYoluFiltredenGecerMi('C:\\Work\\nova', hepsiVar)).toBe(true);

    const surucuKoku = path.parse(process.cwd()).root;
    expect(projeYoluFiltredenGecerMi(surucuKoku)).toBe(true);
    expect(projeYoluFiltredenGecerMi(path.join(surucuKoku, 'kesinlikle-olmayan-proje-99999'))).toBe(false);
  });

  it('her grup kuralını ilk tutan kazanır ve tr-TR büyük/küçük harf duyarsız olarak uygular', () => {
    expect(projeGrubuBelirle('C:/Work/acme.com(kapalı)')).toBe('diger');
    expect(projeGrubuBelirle('C:/Work/clients/EXAMPLE.ORG', undefined, G)).toBe('kendi');
    expect(projeGrubuBelirle('C:/Work/Clients/uygulama', undefined, G)).toBe('musteri');
    expect(projeGrubuBelirle('C:/Work/Media/demo', undefined, G)).toBe('video');
    expect(projeGrubuBelirle('C:/Work/MediaOld/demo', undefined, G)).toBe('diger');
    // 1. arsiv (diğer kuralların önünde gelir)
    expect(projeGrubuBelirle('C:\\Work\\ACME.COM(kapalı)', undefined, G)).toBe('arsiv');
    expect(projeGrubuBelirle('C:\\Work\\ORNEK(KAPALI)', undefined, G)).toBe('arsiv');
    expect(projeGrubuBelirle('C:\\Work\\SITE.COM(eski)', undefined, G)).toBe('arsiv');
    expect(projeGrubuBelirle('C:\\Work\\ESKI-PROJE(ESKİ)', undefined, G)).toBe('arsiv');
    expect(projeGrubuBelirle('C:\\Work\\cc-deneme-silinecek', undefined, G)).toBe('arsiv');
    expect(projeGrubuBelirle('C:\\Work\\SİLİNECEK-KLASOR', undefined, G)).toBe('arsiv');
    expect(projeGrubuBelirle('C:\\Work\\deneme-klip', undefined, G)).toBe('arsiv');

    // 2. musteri (alan adı uzantıları)
    expect(projeGrubuBelirle('C:\\Work\\ORNEK.COM', undefined, G)).toBe('musteri');
    expect(projeGrubuBelirle('C:\\Work\\FIRMA.COM.TR', undefined, G)).toBe('musteri');
    expect(projeGrubuBelirle('C:\\Work\\ornek.net', undefined, G)).toBe('musteri');
    expect(projeGrubuBelirle('C:\\Work\\dernek.ORG', undefined, G)).toBe('musteri');

    // 3. diger
    expect(projeGrubuBelirle('C:\\Work\\notlar', undefined, G)).toBe('diger');
    expect(projeGrubuBelirle('C:\\Work\\nova', undefined, G)).toBe('diger');
  });

  it('grup içinde sonT yeniden eskiye, ardından tr-TR ada göre sıralar ve süzgeci iki listeye birden uygular', () => {
    const varOlanlar = new Set([
      'c:\\work\\nova',
      'c:\\work\\notlar',
      'c:\\work\\araclar',
      'c:\\work\\çınar.com',
      'c:\\work\\can.com',
      'c:\\work\\deniz.com',
      'c:\\work\\ısparta.com',
      'c:\\work\\izmir.com',
      'c:\\work\\cc-deneme-silinecek',
      'C:\\Home\\example\\appdata\\local\\temp\\x',
      'C:\\Home\\example\\.claude\\projects',
    ]);
    const varMi = (yol: string) => varOlanlar.has(path.win32.resolve(yol).toLowerCase());

    const { projeler, projeKartlari } = projeKartlariOlustur(
      [
        'C:\\Home\\example\\AppData\\Local\\Temp\\x',
        'C:\\Home\\example\\.claude\\projects',
        'C:\\Work\\silinmis-proje',
        'C:\\Work\\deniz.com',
        'C:\\Work\\çınar.com',
        'C:\\Work\\can.com',
        'C:\\Work\\izmir.com',
        'C:\\Work\\ısparta.com',
        'C:\\Work\\notlar',
        'C:\\Work\\araclar',
        'C:\\Work\\nova',
        'C:\\Work\\cc-deneme-silinecek',
      ],
      [
        { proje: 'C:\\Work\\nova', basladi: '2026-12-11T08:00:00.000Z' },
        { proje: 'C:/Work/nova/', basladi: '2026-12-11T10:30:00.000Z' },
        { proje: 'C:\\Work\\notlar', basladi: '2026-12-11T09:15:00.000Z' },
        { proje: 'C:\\Work\\deniz.com', basladi: '2026-12-11T07:00:00.000Z' },
      ],
      varMi,
      [],
      G,
    );

    // Süzülenler projeler'e de projeKartlari'na da girmez.
    expect(projeler.some((p) => /Temp|\.claude|silinmis/i.test(p))).toBe(false);
    expect(projeKartlari).toHaveLength(projeler.length);

    const digerKartlari = projeKartlari.filter((k) => k.grup === 'diger');
    expect(digerKartlari.map((k) => ({ ad: k.ad, sonT: k.sonT }))).toEqual([
      { ad: 'nova', sonT: '2026-12-11T10:30:00.000Z' },
      { ad: 'notlar', sonT: '2026-12-11T09:15:00.000Z' },
      { ad: 'araclar', sonT: undefined },
    ]);
    expect('sonT' in digerKartlari[2]!).toBe(false);

    // musteri grubunda: önce sonT olan (deniz.com), sonra tr-TR alfabe (can < çınar < ısparta < izmir).
    const musteriKartlari = projeKartlari.filter((k) => k.grup === 'musteri');
    expect(musteriKartlari.map((k) => k.ad)).toEqual([
      'deniz.com',
      'can.com',
      'çınar.com',
      'ısparta.com',
      'izmir.com',
    ]);
  });
});
