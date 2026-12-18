import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error Tarayıcı modülü, sunucuya bağlı değildir.
import { icOlayMi, isAdi, raporOzeti, sadeBaslik, tanilamaOzeti, yollariSadelestir } from '../public/sohbet.js';

const RAPOR = `DURUM tamam
YAPILAN YOL-HARITASI.md [file:///C:/Work/nova/docs/YOL-HARITASI.md#L1](file:///C:/Work/nova/docs/YOL-HARITASI.md#L1) dosyası okundu. En üstteki başlık: # Nova — durum ve yol haritası
DEĞİŞEN DOSYALAR Yok (hiçbir dosyaya dokunulmadı).
ÇALIŞTIRDIĞIN KONTROLLER ve SONUÇLARI
- read_file ile C:/Work/nova/docs/YOL-HARITASI.md (1-30. satırlar) okundu.
SORULAR / AÇIK SORULAR Yok.
DERS: panel deneme dersi | beyin-ortak testi | yok sayılabilir`;

describe('Sade sohbet', () => {
  it('ajan raporunun yalnız yapılanını gösterir; yollar, kontroller ve ders gizli kalır', () => {
    const r = raporOzeti(RAPOR);
    expect(r?.durum).toBe('tamam');
    expect(r?.ozet).toContain('YOL-HARITASI.md');
    expect(r?.ozet).toContain('dosyası okundu');
    expect(r?.ozet).not.toMatch(/file:|C:\/|DERS|read_file|DEĞİŞEN|Soru/);
    expect(raporOzeti('DURUM tamam\nYAPILAN README dosyası okundu.\nDERS x')?.ozet).toBe('README dosyası okundu.');
  });

  it('açık soru varsa özete eklenir; düz cevap rapor sayılmaz', () => {
    const soru = 'DURUM bekliyor\nYAPILAN Taslak hazır.\nDEĞİŞEN DOSYALAR site/index.html\nSORULAR Renk koyu mu olsun?';
    expect(raporOzeti(soru)?.ozet).toBe('Taslak hazır.\n\nSoru: Renk koyu mu olsun?');
    expect(raporOzeti('Merhaba! Nasıl yardımcı olabilirim?')).toBeUndefined();
    expect(raporOzeti('Tamam.\nDURUM iyi\nYAPILAN x\nDERS y')?.ozet).toBe('Tamam.\n\nx');
    expect(raporOzeti('NOT: kısa\nbir cevap')).toBeUndefined();
  });

  it('sunucunun durum satırları, araç adımları ve tur süresi iç olaydır; karar kartları değildir', () => {
    expect(icOlayMi({ tur: 'metin', metin: 'Model değişti: GPT-6.2-Sol.' })).toBe(true);
    expect(icOlayMi({ tur: 'metin', metin: 'Gemini ile çalışıyor (gemini-4-pro-low).' })).toBe(true);
    expect(icOlayMi({ tur: 'sonuc', metin: 'tur bitti, 18 sn' })).toBe(true);
    expect(icOlayMi({ tur: 'arac', metin: '', arac: { ad: 'Read', ozet: 'x', durum: 'tamam' } })).toBe(true);
    expect(icOlayMi({ tur: 'metin', metin: 'Sitenin başlığı güncellendi.' })).toBe(false);
    expect(icOlayMi({ tur: 'operator', metin: 'selam' })).toBe(false);
    expect(icOlayMi({ tur: 'hata', metin: 'Kota doldu.' })).toBe(false);
    expect(icOlayMi({ tur: 'plan', metin: 'Plan', plan: { durum: 'bekliyor' } })).toBe(false);
    expect(icOlayMi({ tur: 'metin', metin: 'Biri', ic: true })).toBe(true);
  });

  it('başlık ve metinde tam yol yerine dosya adı kalır', () => {
    expect(yollariSadelestir('Bak: C:\\Work\\site\\index.html ve /home/b/x/app.ts')).toBe('Bak: index.html ve app.ts');
    expect(sadeBaslik('Operatör istiyor: kuaför sitesine randevu sayfası\nayrıntı')).toBe('kuaför sitesine randevu sayfası');
    expect(sadeBaslik('x'.repeat(100))).toHaveLength(70);
    expect(sadeBaslik(undefined)).toBe('');
  });

  it('ajana giden briefin iç açılışı iş adı olarak görünmez', () => {
    expect(sadeBaslik('İş: merhaba.txt yaz')).toBe('merhaba.txt yaz');
    expect(sadeBaslik('İş: merhaba.txt yaz Operatör bu işi doğrudan sana verdi. İşin klasörü: C:/x')).toBe('merhaba.txt yaz');
    expect(sadeBaslik('İş: Operatör istiyor: logo dosyasını küçült')).toBe('logo dosyasını küçült');
    expect(isAdi('Operatör bu işi doğrudan sana verdi.', 'GPT işi')).toBe('GPT işi');
    expect(isAdi('Claude başkan limitte; başkanın yerine bu işi sen yapıyorsun.')).toBe('Ajan işi');
    const uzun = 'Kuaför sitesine randevu sayfası ekle ve iletişim formunu bağla, ayrıca menüyü yeniden düzenle lütfen';
    expect(isAdi(uzun)).toBe(uzun);
  });
});

describe('Proje seçilmeden gönderme', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  it('tarayıcının İngilizce balonu yerine Türkçe uyarı gösterir', () => {
    expect(app).not.toMatch(/reportValidity\(/);
    expect(app).toMatch(/proje\.focus\(\);\s*hataGoster\(komutHata,'Önce bir proje seç\.'\)/);
  });
});

describe('onay isteyen adım', () => {
  it('rapor sadeleşse de ONAY GEREKİYOR satırı özette kalır', () => {
    const satirda = raporOzeti('DURUM: bekliyor\nÖZET: Reklam taslağı hazır.\nSIRADAKİ:\nONAY GEREKİYOR: Kampanyayı 50 TL ile başlat\nSORULAR: yok');
    expect(satirda?.ozet).toContain('ONAY GEREKİYOR: Kampanyayı 50 TL ile başlat');
    const bolumde = raporOzeti('DURUM: bekliyor\nÖZET: Taslak hazır.\nONAY GEREKİYOR:\n- Gönderiyi yayınla\nSORULAR: yok');
    expect(bolumde?.ozet).toContain('ONAY GEREKİYOR: Gönderiyi yayınla');
    // Özetin içindeyse iki kez yazılmaz.
    const ozette = raporOzeti('DURUM: bekliyor\nYAPILAN:\nONAY GEREKİYOR: Sil\nSORULAR: yok\nDERS: x');
    expect(ozette?.ozet.match(/ONAY GEREKİYOR/g)).toHaveLength(1);
  });
});

describe('Okunur rapor', () => {
  it('girişli ve biçimli raporu açmadan özetler; sıradan başlıkları rapor saymaz', () => {
    const r = raporOzeti('Baktım.\n**Durum:** tamam\n### Özet: Taslak hazır.\n### Testler: derleme geçti\n**Onay gerekiyor:** Yayınlayalım mı?');
    expect(r?.ozet).toBe('Baktım.\n\nTaslak hazır.\n\nONAY GEREKİYOR: Yayınlayalım mı?');
    expect(raporOzeti('ALFA\nYazı\nBETA\nYazı\nGAMA\nYazı')).toBeUndefined();
  });
  it('uzun tanı dökümünü kapatır ama soruyu gösterir; normal uzun metin açık kalır', () => {
    const log = [...Array(15).fill('[DEBUG] teknik iç çıktı'), 'ONAY GEREKİYOR: Devam edelim mi?'].join('\n');
    expect(tanilamaOzeti(log)?.ozet).toBe('Teknik döküm hazır.\n\nONAY GEREKİYOR: Devam edelim mi?');
    expect(tanilamaOzeti(Array(18).fill('Bir metin satırı.').join('\n'))).toBeUndefined();
  });
});
