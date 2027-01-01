import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { BeyinHafizasi, isSozleri } from '../src/server/beyin-hafiza.ts';

const kok = mkdtempSync(path.join(tmpdir(), 'nova-hafiza-'));
afterAll(() => rmSync(kok, { recursive: true, force: true }));
let no = 0;
const yeni = () => path.join(kok, `h${no++}.json`);

describe('tutan yolu hatırlama', () => {
  it('benzer sözü bulur, farklı işi karıştırmaz; hiçbir uygulama adı koda yazılı değildir', () => {
    const h = new BeyinHafizasi(yeni());
    const isler = ["Spotify'da listemi aç", 'sesi aç', "Blender'da son projemi aç", 'indirilenler klasörünün boyutunu söyle', "chrome'u kapat"];
    isler.forEach((g, i) => h.kaydet(g, `yol${i}`));
    const bul = (g: string) => h.ara(g)[0]?.yol;
    expect(bul('spotify listemi açar mısın')).toBe('yol0');
    expect(bul('hey Nova sesi aç lütfen')).toBe('yol1');
    expect(bul('blender son projemi açsana')).toBe('yol2');
    expect(bul('bana indirilenler klasörümün boyutunu söyler misin')).toBe('yol3');
    for (const g of ["Spotify'ı aç", 'sesi kapat', "chrome'u aç", 'müzik aç', 'indirilenler klasörünü aç', '']) expect(bul(g), g).toBeUndefined();
  });
  it('sayı, tırnak içi, adres ve e-posta saklanmaz', () => {
    const dosya = yeni();
    const h = new BeyinHafizasi(dosya);
    h.kaydet('Hesap Makinesi\'nde 25 kere 4 yap "gizli söz" https://a.example/x?t=1 ornek@example.com', 'uygulama_ac → tus');
    // Zaman damgasında da 25 geçebilir; yalnız işin sözüne bakılır.
    expect(JSON.stringify(JSON.parse(readFileSync(dosya, 'utf8')).map((k: { gorev: string }) => k.gorev))).not.toMatch(/25|gizli|example|ornek/);
    expect(h.ara("Hesap Makinesi'nde 12 kere 7 yap")).toHaveLength(1);
    expect(isSozleri('12 + 7')).toEqual([]);
  });
  it('iki kez üst üste tutmayanı unutur, arada tutarsa sayaç sıfırlanır; yeniden açılınca durur', () => {
    const dosya = yeni();
    const h = new BeyinHafizasi(dosya);
    h.kaydet('takvimi aç', 'a');
    h.sonuc('takvimi aç', false); h.sonuc('takvimi aç', true); h.sonuc('takvimi aç', false);
    expect(new BeyinHafizasi(dosya).ara('takvimi aç')).toHaveLength(1);
    h.sonuc('takvimi aç', false);
    expect(new BeyinHafizasi(dosya).ara('takvimi aç')).toHaveLength(0);
  });
  it('en çok 200 kayıt; bozuk dosya silinmez, kenara konur', () => {
    const dosya = yeni();
    const h = new BeyinHafizasi(dosya);
    const ad = (i: number) => `is${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}qqq`;
    for (let i = 0; i < 205; i++) h.kaydet(ad(i), 'y');
    expect(JSON.parse(readFileSync(dosya, 'utf8'))).toHaveLength(200);
    const bozuk = yeni();
    writeFileSync(bozuk, '{yarım');
    const b = new BeyinHafizasi(bozuk);
    b.kaydet('takvimi aç', 'a');
    expect(b.ara('takvimi aç')).toHaveLength(1);
    expect(readdirSync(kok).some((d) => d.startsWith(path.basename(bozuk) + '.bozuk-'))).toBe(true);
  });
});
