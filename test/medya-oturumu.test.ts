import { execFileSync } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
import { BilgisayarKatalogServisi } from '../src/server/bilgisayar-katalog.ts';
import { medyaUygula, type AcikUygulama, type MedyaDenetimi, type MedyaOturumu } from '../src/server/medya-oturumu.ts';
import { YerelKomutlar } from '../src/server/yerel-komut.ts';

const spotify = (durum: string, parca?: string): MedyaOturumu => ({ kimlik: 'Spotify.exe', durum, siteler: [], ...(parca ? { parca } : {}) });
const chrome = (durum: string, ...siteler: string[]): MedyaOturumu => ({ kimlik: 'Chrome', durum, siteler });
const acikSpotify = (yasSn: number): AcikUygulama => ({ ad: 'spotify', yasSn });

/** Sahte Windows: zaman yalnız beklenince ilerler; `dunya` o anki hali verir. */
function kur(dunya: (ms: number) => { oturumlar: MedyaOturumu[]; acik?: AcikUygulama[] }, tepki: 'calar' | 'reddeder' | 'yalniz_kabul' = 'calar') {
  let ms = 0;
  const degisen = new Map<string, string>();
  const uygula = vi.fn<MedyaDenetimi['uygula']>(async (kimlik, eylem) => {
    if (tepki === 'calar') degisen.set(kimlik, eylem === 'oynat' ? 'Playing' : 'Paused');
    return tepki !== 'reddeder';
  });
  const oynatKomutu = vi.fn<MedyaDenetimi['oynatKomutu']>(async () => {});
  const d: MedyaDenetimi = {
    uygula, oynatKomutu,
    oku: async () => { const h = dunya(ms); return { acik: h.acik ?? [], oturumlar: h.oturumlar.map((o) => ({ ...o, durum: degisen.get(o.kimlik) ?? o.durum })) }; },
  };
  const ac = vi.fn(async () => {});
  const de = async (soz: string, acilan?: string) => {
    const komut = new YerelKomutlar({ platform: 'win32' }).coz(soz);
    if (komut?.tur !== 'medya' || (komut.eylem !== 'oynat' && komut.eylem !== 'duraklat')) throw new Error('medya komutu değil: ' + soz);
    const s = await medyaUygula(d, komut.eylem, { uygulama: komut.uygulama, acilan, ac, simdi: () => ms, bekle: async (n) => { ms += n; } });
    return 'bilinmiyor' in s ? 'BİLİNMİYOR ' + s.bilinmiyor : s;
  };
  return { de, uygula, oynatKomutu, ac, gecen: () => ms };
}
const sabit = (...oturumlar: MedyaOturumu[]) => () => ({ oturumlar });

describe('Spotify açılınca müzik gerçekten çalar', () => {
  it('yeni açılan Spotify’ı hazır olana dek bekler, çaldığını doğrular ve parçayı söyler', async () => {
    const k = kur((ms) => (ms < 6000 ? { oturumlar: [], acik: ms < 2000 ? [] : [acikSpotify(1)] } : { oturumlar: [spotify('Paused', 'Tarkan - Kuzu Kuzu')], acik: [acikSpotify(5)] }));
    expect(await k.de('müziği aç', 'Spotify')).toEqual({ ok: true, uygulamaAcik: true, caliyor: true, uygulama: 'Spotify', parca: 'Tarkan - Kuzu Kuzu', mesaj: 'Spotify çalıyor: Tarkan - Kuzu Kuzu.' });
    expect(k.uygula.mock.calls).toEqual([['Spotify.exe', 'oynat']]);
    expect(k.gecen()).toBeLessThan(12_000);
  });
  it('açık ama çalacak bir şey seçili değilse böyle söyler; çalıyor demez', async () => {
    const k = kur(() => ({ oturumlar: [], acik: [acikSpotify(3)] }));
    expect(await k.de('müziği aç', 'Spotify')).toMatchObject({ ok: false, uygulamaAcik: true, caliyor: false, mesaj: 'Spotify açık ama çalacak bir şey seçili değil.' });
    expect(k.oynatKomutu).toHaveBeenCalledExactlyOnceWith('spotify');
    expect(k.gecen()).toBeLessThan(17_000);
  });
  it('isteği kabul edip çalmaya başlamayan uygulama için "çalıyor" demez', async () => {
    const k = kur(() => ({ oturumlar: [spotify('Paused')], acik: [acikSpotify(500)] }), 'yalniz_kabul');
    expect(await k.de("Spotify'da müziği aç")).toMatchObject({ ok: false, uygulamaAcik: true, caliyor: false, mesaj: expect.stringMatching(/başlatamadım/) });
    expect(k.gecen()).toBeLessThan(6000);
  });
  it('kapalı Spotify’ı açar; hiç açılmazsa söyler', async () => {
    const k = kur(() => ({ oturumlar: [chrome('Paused')] }));
    expect(await k.de("Spotify'da müziği aç")).toMatchObject({ ok: false, uygulamaAcik: false, caliyor: false, mesaj: expect.stringMatching(/açılmadı/) });
    expect(k.ac).toHaveBeenCalledExactlyOnceWith('spotify');
    expect(k.uygula).not.toHaveBeenCalled();
  });
  it('katalog: uygulama açıldı ile müzik çalıyor ayrı bildirilir, oynat az önce açılana gider, tuşa basılmaz', async () => {
    const istekler: Record<string, unknown>[] = [];
    let caliyor = false;
    const servis = new BilgisayarKatalogServisi({ platform: 'win32', psCalistir: async (p) => {
      istekler.push(p);
      if (p.eylem === 'uygulama_ac') return { ok: true, ad: 'Spotify', onde: true };
      if (p.islem === 'oynat') { caliyor = true; return { ok: true }; }
      return { ok: true, acik: [acikSpotify(1)], oturumlar: [chrome('Paused'), spotify(caliyor ? 'Playing' : 'Paused', 'X')] };
    } });
    expect(await servis.calistir({ eylem: 'uygulama_ac', ad: 'Spotify' })).toMatchObject({ uygulamaAcik: true, not: expect.stringMatching(/müzik çalmıyor/) });
    expect(await servis.calistir({ eylem: 'medya', islem: 'oynat' })).toMatchObject({ ok: true, caliyor: true, mesaj: 'Spotify çalıyor: X.' });
    expect(istekler.filter((p) => p.eylem === 'medya').map((p) => p.islem)).toEqual(['listele', 'oynat', 'listele']);
  });
  it('"müziği aç" çalma isteğidir, "müzik klasörünü aç" klasördür', () => {
    const y = new YerelKomutlar({ platform: 'win32' });
    expect(y.coz('müziği aç')).toEqual({ tur: 'medya', eylem: 'oynat' });
    expect(y.coz('müzik aç')).toEqual({ tur: 'medya', eylem: 'oynat' });
    expect(y.coz('müzik klasörünü aç')).toEqual({ tur: 'ac', hedef: 'muzik' });
  });
});

describe('medya komutu adı ve istenen durumu korur', () => {
  it('aynı kimlikli iki oturumdan birini seçip ikisine birden komut göndermez', async () => {
    const k = kur(sabit(chrome('Playing', 'youtube'), chrome('Playing', 'netflix')));
    expect(await k.de("YouTube'daki videoyu duraklat")).toMatch(/dokunmadım/i);
    expect(k.uygula).not.toHaveBeenCalled();
  });

  it('arka sekme adı yalnız kendi tarayıcısında tek ve tam başlıkla eşleşir', () => {
    if (process.platform !== 'win32') return;
    const komut = `
      $ErrorActionPreference = 'Stop'
      $agac = [Management.Automation.Language.Parser]::ParseFile((Resolve-Path scripts/bilgisayar-katalog.ps1), [ref]$null, [ref]$null)
      $fn = $agac.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Medya-Sitesi'}, $true)
      . ([scriptblock]::Create($fn.Extent.Text))
      $sekme = @{chrome=@('Gelen kutusu','(2) Konser - YouTube','Dizi | Netflix'); msedge=@('Dizi - YouTube')}
      @(Medya-Sitesi Chrome Konser $sekme; Medya-Sitesi Chrome Dizi $sekme; Medya-Sitesi MSEdge Dizi $sekme)
      Medya-Sitesi Chrome Kon $sekme
      Medya-Sitesi Chrome '' $sekme
      Medya-Sitesi Firefox Konser $sekme
      Medya-Sitesi Chrome Dizi @{chrome=@('Netflix')}
      Medya-Sitesi Chrome Dizi @{chrome=@('Dizi - YouTube','Dizi | Netflix')}
      Medya-Sitesi Chrome Dizi @{chrome=@('Dizi - YouTube','Dizi - YouTube')}
    `;
    expect(execFileSync('powershell.exe', ['-NoProfile', '-Command', komut], { encoding: 'utf8' }).trim().split(/\s+/))
      .toEqual(['youtube', 'netflix', 'youtube']);
  });
  it('yalnız adı söylenen uygulamayı, yalnız istenen duruma getirir', async () => {
    const k = kur(sabit(spotify('Playing'), chrome('Playing', 'youtube')));
    expect(await k.de("Spotify'da müziği durdur")).toMatchObject({ ok: true, caliyor: false, mesaj: 'Spotify duraklatıldı.' });
    expect(await k.de("YouTube'daki videoyu duraklat")).toMatchObject({ ok: true, mesaj: 'YouTube duraklatıldı.' });
    expect(k.uygula.mock.calls).toEqual([['Spotify.exe', 'duraklat'], ['Chrome', 'duraklat']]);
  });
  it('durdur derken başlatmaz, devam ettir derken durdurmaz', async () => {
    const duran = kur(sabit(spotify('Paused'), chrome('Playing')));
    expect(await duran.de("Spotify'da müziği durdur")).toMatchObject({ mesaj: 'Spotify zaten duruyor.' });
    expect(duran.uygula).not.toHaveBeenCalled();
    const calan = kur(sabit(spotify('Playing')));
    expect(await calan.de('müziği devam ettir')).toMatchObject({ mesaj: 'Spotify zaten çalıyor.' });
    expect(calan.uygula).not.toHaveBeenCalled();
  });
  it('ad söylenmediyse çalan tek kaynağı durdurur; birden çoksa sorar', async () => {
    const tek = kur(sabit(spotify('Paused'), chrome('Playing')));
    expect(await tek.de('müziği durdur')).toMatchObject({ mesaj: 'Chrome duraklatıldı.' });
    const cok = kur(sabit(spotify('Playing'), chrome('Playing')));
    expect(await cok.de('müziği durdur')).toMatch(/^BİLİNMİYOR .*Spotify, Chrome.*Hangisi/);
    expect(cok.uygula).not.toHaveBeenCalled();
  });
  it('hedef ya da durum bilinemiyorsa hiçbir şeye basmaz, nedenini söyler', async () => {
    for (const [oturumlar, soz, beklenen] of [
      [[chrome('Playing')], "Spotify'da müziği durdur", /Spotify.*doğrulayamadım/],
      [[chrome('Playing', 'netflix')], "YouTube'da videoyu durdur", /YouTube.*doğrulayamadım/],
      [[{ kimlik: 'vlc.exe', durum: 'Playing', siteler: [] }], "Spotify'da müziği durdur", /Spotify.*bulamadım/],
      [[spotify('Changing')], 'müziği durdur', /durumu okunamadı/],
      [[], 'müziği durdur', /Çalan bir şey bulamadım/],
      [[], 'müziği aç', /Devam ettirilecek açık medya bulamadım/],
    ] as [MedyaOturumu[], string, RegExp][]) {
      const k = kur(sabit(...oturumlar));
      expect(await k.de(soz)).toMatch(beklenen);
      expect(k.uygula).not.toHaveBeenCalled(); expect(k.ac).not.toHaveBeenCalled();
    }
  });
  it('uygulama isteği geri çevirirse "duraklattım" demez', async () => {
    expect(await kur(sabit(spotify('Playing')), 'reddeder').de('müziği durdur')).toMatchObject({ ok: false, caliyor: true, mesaj: expect.stringMatching(/hâlâ çalıyor/) });
  });
  it('medya durumu okunamazsa tuşa basmadan söyler', async () => {
    const servis = new BilgisayarKatalogServisi({ platform: 'win32', psCalistir: async () => ({ ok: false }) });
    await expect(servis.calistir({ eylem: 'medya', islem: 'durdur' })).rejects.toThrow(/okunamadı/);
  });
  it('hem durdur hem başlat denirse yerelde tahmin etmez; yerel komut aç/kapa tuşuna basmaz', async () => {
    const calistir = vi.fn(async () => {});
    const y = new YerelKomutlar({ platform: 'win32', calistir });
    expect(y.coz('müziği durdur tekrar başlat')).toBeUndefined();
    await expect(y.yap({ tur: 'sessiz' })).rejects.toThrow();
    await expect(y.yap({ tur: 'medya', eylem: 'duraklat' })).rejects.toThrow();
    expect(calistir).not.toHaveBeenCalled();
  });
});
