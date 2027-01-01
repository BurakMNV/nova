import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error Tarayıcı ES modülü (tsconfig allowJs kapalı).
import { iletimAyrintisi } from '../public/iletim.js';
// @ts-expect-error Tarayıcı ES modülü (tsconfig allowJs kapalı).
import { ornekDurum } from '../public/demo.js';

const kok = path.resolve(import.meta.dirname, '..');
const oku = (yol: string) => readFileSync(path.join(kok, yol), 'utf8');

describe('Görünüş rötuşu (13 madde) sözleşmeleri', () => {
  const iletimCss = oku('public/iletim.css');
  const novaDugmeCss = oku('public/nova-dugme.css');
  const hazirJs = oku('public/hazir-ayar.js');
  const kaynakJs = oku('public/kaynaklar.js');
  const kaynakCss = oku('public/kaynaklar.css');
  const semaJs = oku('public/sema.js');
  const semaCss = oku('public/sema.css');
  const appJs = oku('public/app.js');
  const novaSohbetCss = oku('public/nova-sohbet.css');
  const indexHtml = oku('public/index.html');
  const menuJs = oku('public/acilir-menu.js');

  it('1-2. Ben yokken tek mat cam hap olarak stil alır ve sohbet paneli flex ile komut kutusuna binmez', () => {
    expect(novaDugmeCss).toContain('#ben-yokken:not([hidden])');
    expect(novaDugmeCss).toContain('#ben-yokken #ben-yokken-kapat');
    expect(iletimCss).toMatch(/#ben-yokken-ac[\s\S]*text-decoration:\s*none/);
    expect(iletimCss).toContain('.uygulama:has(:is(#sohbet, #orkestra-sekme-panel):not([hidden])) > .orta');
    expect(iletimCss).toMatch(/#sohbet:not\(\[hidden\]\)\s*\{[\s\S]*flex:\s*1 1 0/);
  });

  it('3-4-6. Ben yokken kodla odak çizgisiz, iletim odak halkası kırpılmaz ve kendi dönen › okunu kullanır', () => {
    expect(iletimCss).toContain('#ben-yokken-liste[data-kod-odak]:is(:focus, :focus-visible)');
    expect(iletimCss).toContain('#ben-yokken-liste:not([data-kod-odak]):focus-visible');
    expect(iletimCss).toContain('.sohbet-olay:has(.iletim-ayrinti):focus-within');
    expect(iletimCss).toMatch(/\.iletim-ayrinti summary:focus-visible[\s\S]*outline-offset:\s*-2px/);
    expect(iletimCss).toContain('::-webkit-details-marker');
    expect(iletimCss).toContain('content: "›"');
    expect(iletimCss).toContain('rotate(90deg)');
  });

  it('5. Kullanıcıya görünen iletim ve app metinlerinde Neon yerine Gemini yazar', () => {
    const sahteBelge = {
      createElement(tag: string) {
        const node: Record<string, unknown> = {
          tagName: tag.toUpperCase(),
          className: '',
          textContent: '',
          children: [] as unknown[],
          append(...args: unknown[]) {
            (this.children as unknown[]).push(...args);
          },
          addEventListener() {},
        };
        return node;
      },
    };
    const g = globalThis as Record<string, unknown>;
    const eski = g.document;
    g.document = sahteBelge;
    try {
      const detay = iletimAyrintisi(
        { isId: 'ana', hedefler: [{ id: 'n1', ajan: 'neon', durum: 'bilinmiyor' }] },
        { isAdi: () => 'Menü verisi' },
      ) as { children: Array<{ children: Array<{ children: Array<{ textContent: string }> }> }> };
      const satirMetinleri = detay.children[1]!.children[0]!.children.map((c) => c.textContent);
      expect(satirMetinleri[0]).toBe('Gemini · Menü verisi');
      expect(satirMetinleri.join(' ')).not.toContain('Neon');
    } finally {
      g.document = eski;
    }
    expect(appJs).not.toMatch(/neon:\s*'Neon'/);
    expect(oku('public/iletim.js')).not.toMatch(/neon:\s*'Neon'/);
  });

  it('7-10. Hazır ayarlar satırı önizleme açar, Düzenle/Çoğalt/Sil ⋯ menüsünde, istenAc varsayılanı sor', () => {
    expect(hazirJs).toContain('kp-satir-ac');
    expect(hazirJs).toContain('kp-menu-tetik');
    expect(hazirJs).toContain("ad: 'Düzenle'");
    expect(hazirJs).toContain("ad: 'Çoğalt'");
    expect(hazirJs).toContain("ad: 'Sil'");
    expect(hazirJs).toContain('Geri al');
    expect(hazirJs).toMatch(/istenAc[\s\S]*projeSecimi:\s*'sor'/);
    expect(hazirJs).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/);
    expect(menuJs).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/);
  });

  it('8. Kaynaklar Çıkar işlemini ⋯ menüsüne alır, kısa yol gösterir ve Tüm projeler süzgeç satırındadır', () => {
    expect(kaynakJs).toContain('function kisaYol(');
    expect(kaynakJs).toContain('suzgecKutu.append(...suzgecDugmeleri, kapsamDugme)');
    expect(kaynakJs).toContain('kp-menu-tetik');
    expect(kaynakJs).toContain('Çıkar (dosya silinmez)');
    expect(kaynakJs).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/);
    expect(kaynakCss).toContain('.kp-suzgec .kp-kapsam');
  });

  it('9. Projeler ekranında grup adları kullanıcı dostu görünen adlara çevrilir ve demo projeGruplari içerir', () => {
    const durum = ornekDurum();
    expect(Array.isArray(durum.projeGruplari)).toBe(true);
    expect(durum.projeGruplari.map((g: { id: string; ad: string }) => [g.id, g.ad])).toEqual([
      ['kendi', 'Kendi işlerimiz'],
      ['musteri', 'Müşteri siteleri'],
      ['video', 'Video ve görsel'],
      ['diger', 'Diğer'],
      ['arsiv', 'Arşiv'],
    ]);
    expect(appJs).toContain("kendi: 'Kendi işlerimiz'");
  });

  it('11-12. Şema Ben yokken özetini üstte gösterir, kalabalık bağı bilinmeyen işler kapalı başlar ve tek cümle ipucu taşır', () => {
    expect(semaJs).toContain('sema-yokluk');
    expect(semaJs).toContain('const kalabalik = data.bagimsiz.length >= 5');
    expect(semaJs).toContain('Neden bilinmiyor?');
    expect(semaCss).toContain('.sema-neden');
  });

  it('13. 390px sohbet başlığında tek satır düğme ve ⋯ menüsü vardır, masaüstü korunur', () => {
    expect(indexHtml).toContain('id="sohbet-diger"');
    expect(novaSohbetCss).toMatch(/#sohbet-diger\s*\{\s*display:\s*none;/);
    expect(novaSohbetCss).toContain('#sohbet-ust :is(#sohbet-duzen-kaydet, #sohbet-geri-al)');
    expect(novaSohbetCss).toContain('#sohbet-ust #sohbet-diger:not([hidden])');
    expect(appJs).toContain("id: 'sohbet-diger-menu'");
  });
});
