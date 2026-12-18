import { readFileSync } from 'node:fs';
import { platform } from 'node:os';
import { describe, expect, it } from 'vitest';
// @ts-expect-error Düz JS betiği, tip bildirimi yok.
import { BOYLAR, tarayiciBul } from '../scripts/panel-goz.mjs';

// npm run panel:goz: 5 ekran boyunda başsız tarayıcı göz denetimi (§34).
describe('Panel göz denetimi', () => {
  it('beş sabit boyda çalışır, kısa ve telefon boyu dahil', () => {
    expect(BOYLAR).toEqual([[1440, 900], [1280, 560], [1024, 640], [760, 600], [390, 844]]);
  });
  it('tarayıcı indirmez: önce verilen yolu, sonra kurulu Chrome/Edge yolunu seçer', () => {
    expect(tarayiciBul({ PANEL_GOZ_TARAYICI: '/x/chrome' }, (y: string) => y === '/x/chrome')).toBe('/x/chrome');
    expect(tarayiciBul({}, () => false)).toBeNull();
    if (platform() === 'win32') {
      const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
      expect(tarayiciBul({ 'PROGRAMFILES(X86)': 'C:\\Program Files (x86)' }, (y: string) => y === edge)).toBe(edge);
    }
  });
  it('npm betiği var, yalnız puppeteer-core (indirme yapmayan) eklendi, çıktı git dışı', () => {
    const paket = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    expect(paket.scripts['panel:goz']).toBe('node scripts/panel-goz.mjs');
    expect(paket.devDependencies['puppeteer-core']).toBeTruthy();
    expect(paket.devDependencies.puppeteer).toBeUndefined();
    expect(paket.dependencies['puppeteer-core']).toBeUndefined();
    expect(readFileSync(new URL('../.gitignore', import.meta.url), 'utf8')).toMatch(/^\.panel-goz\/$/m);
  });
  it('denetimler: taşma, kesik yazı, ayarlarda binme, yığın-sohbet, yörünge kartı, Escape, konsol', () => {
    const betik = readFileSync(new URL('../scripts/panel-goz.mjs', import.meta.url), 'utf8');
    for (const ifade of ['taşma:', 'kesik yazı', 'ayarlarda binme', 'üst kısım tepsinin dışında', 'kart yığını sohbetin üstüne biniyor', 'yörünge kartı başka bir öğenin altında', 'Escape ayarları kapatmadı', 'konsol: ', 'sayfa yatay taşıyor'])
      expect(betik).toContain(ifade);
    expect(betik).not.toMatch(/spawnSync\(imp/);
  });
});
