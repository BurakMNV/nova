import { describe, expect, it, vi } from 'vitest';
import { agOnar } from '../src/server/ag-onar.ts';

const wifiId = '{ba99fea8-ba99-4abc-898a-ba99fea8898a}';
const kablo = { kablo: true, wifi: false, wifiId: null, gecit: 'yanit_var', dns: false, disAdres: true, web: false };
const wifi = { ...kablo, kablo: false, wifi: true, wifiId, dns: true, disAdres: false };

describe('ağ onarımı', () => {
  it.each([{ ...kablo, dns: true }, { ...wifi, dns: false, web: true }])('internet çalışıyorsa yalnız ölçer', async (tani) => {
    const kos = vi.fn().mockResolvedValue(tani);
    expect(await agOnar(kos)).toMatchObject({ ok: true, onarildi: false, mesaj: 'İnternet çalışıyor. Bağlantıya dokunmadım.' });
    expect(kos.mock.calls).toEqual([[{ islem: 'tani' }]]);
  });

  it('sayısal adres çalışıp DNS bozuksa önbelleği temizler ve tekrar ölçer', async () => {
    const kos = vi.fn()
      .mockResolvedValueOnce({ ...wifi, dns: false, disAdres: true })
      .mockResolvedValueOnce({ temizlendi: true })
      .mockResolvedValueOnce({ ...wifi, disAdres: true });
    expect(await agOnar(kos)).toMatchObject({ ok: true, onarildi: true, mesaj: expect.stringMatching(/DNS.*temizledim.*internet çalışıyor/) });
    expect(kos.mock.calls).toEqual([[{ islem: 'tani' }], [{ islem: 'dns_temizle' }], [{ islem: 'tani' }]]);
  });

  it('kablolu çıkışı kesmez ve dış adresin başarısızlığını DNS arızası sanmaz', async () => {
    const kos = vi.fn().mockResolvedValue({ ...kablo, wifi: true, dns: true, disAdres: false });
    expect(await agOnar(kos)).toMatchObject({ ok: false, mesaj: expect.stringContaining('deneme adreslerine ulaşamadım') });
    expect(kos.mock.calls).toEqual([[{ islem: 'tani' }]]);
  });

  it('bağlı kablo, Wi-Fi ve ağ geçidi yoksa onarım uygulamaz', async () => {
    const kos = vi.fn().mockResolvedValue({ ...kablo, kablo: false, gecit: 'yok', disAdres: false });
    expect(await agOnar(kos)).toMatchObject({ ok: false, mesaj: expect.stringContaining('Bağlı bir ağ kablosu, Wi-Fi bağlantısı veya internet çıkışı göremedim') });
    expect(kos).toHaveBeenCalledTimes(1);
  });

  it('Wi-Fi aynı ağa döndükten sonra internetin geldiğini ayrıca ölçer', async () => {
    const kos = vi.fn()
      .mockResolvedValueOnce({ ...wifi, gecit: 'yanitsiz' })
      .mockResolvedValueOnce({ durum: 'baglandi' })
      .mockResolvedValueOnce({ ...wifi, disAdres: true });
    expect(await agOnar(kos)).toMatchObject({ ok: true, mesaj: expect.stringMatching(/Ağ geçidinden.*aynı ağa yeniden bağladım.*internet çalışıyor/) });
    expect(kos.mock.calls).toEqual([[{ islem: 'tani' }], [{ islem: 'wifi_baglan', wifi: wifiId }], [{ islem: 'tani' }]]);
  });

  it('Wi-Fi geri gelmezse ve son ölçüm de başarısızsa ikisini açıkça söyler', async () => {
    const kos = vi.fn()
      .mockResolvedValueOnce(wifi)
      .mockResolvedValueOnce({ durum: 'geri_gelmedi' })
      .mockResolvedValueOnce({ ...wifi, wifi: false, wifiId: null, dns: false, gecit: 'yok' });
    expect(await agOnar(kos)).toMatchObject({ ok: false, mesaj: expect.stringMatching(/Wi-Fi aynı ağa geri bağlanamadı.*internet hâlâ çalışmıyor/) });
    expect(kos).toHaveBeenCalledTimes(3);
  });

  it('DNS temizliği doğrulanamazsa yeniden ölçer ve Wi-Fi aynı karttaysa onu dener', async () => {
    const tani = { ...wifi, dns: false, disAdres: true };
    const kos = vi.fn()
      .mockResolvedValueOnce(tani)
      .mockRejectedValueOnce(new Error('izin yok'))
      .mockResolvedValueOnce(tani)
      .mockResolvedValueOnce({ durum: 'baglandi' })
      .mockResolvedValueOnce(tani);
    expect(await agOnar(kos)).toMatchObject({ ok: false, mesaj: expect.stringMatching(/temizlendiğini doğrulayamadım.*hâlâ çalışmıyor/) });
    expect(kos.mock.calls).toEqual([
      [{ islem: 'tani' }], [{ islem: 'dns_temizle' }], [{ islem: 'tani' }],
      [{ islem: 'wifi_baglan', wifi: wifiId }], [{ islem: 'tani' }],
    ]);
  });

  it('ilk tanı başarısızsa ayarları değiştirmeden durur', async () => {
    const kos = vi.fn().mockRejectedValue(new Error('tanı yok'));
    expect(await agOnar(kos)).toMatchObject({ ok: false, mesaj: expect.stringContaining('Ağ ayarlarına dokunmadım') });
    expect(kos).toHaveBeenCalledTimes(1);
  });
});
