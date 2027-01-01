import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALICE_SISTEM_TALIMATI,
  aliceKisitlariOlustur,
  aliceSistemTalimatiOlustur,
} from '../src/server/alice.ts';
// @ts-expect-error Tarayıcı modülleri (allowJs kapalı).
import { kartAcilmaliMi } from '../public/baloncuk.js';
// @ts-expect-error Tarayıcı modülleri (allowJs kapalı).
import { LIVE_VAD_AYARI, kapanmaSozuMu, sesliKesmeKarari, sozKesmeSozuMu, uyandirmaSozuMu } from '../public/alice.js';
// @ts-expect-error Tarayıcı modülleri (allowJs kapalı).
import { uyandirmaSonrasi } from '../public/yerel-komut.js';

const kok = path.resolve(import.meta.dirname, '..');

describe('Nova kimlik, simge, sesli ad ve uyandırma (§1)', () => {
  it('aliceSistemTalimatiOlustur Nova kimliğini üretir ve varsayılan Nova olur', () => {
    const novaTalimat = aliceSistemTalimatiOlustur('Nova');
    expect(novaTalimat).toBe(ALICE_SISTEM_TALIMATI);
    expect(novaTalimat).not.toMatch(/\bAlice\b/);
    expect(novaTalimat).toContain('Sen Nova (kişisel yapay zekâ asistanı) adlı');
    expect(novaTalimat).toContain('Konuşmayı kaldığı yerden sürdür');

    const { config: novaConfig } = aliceKisitlariOlustur({ asistanAdi: 'Nova', tanimaNotlari: 'Test notu' });
    const metin = JSON.stringify(novaConfig.liveConnectConstraints?.config?.systemInstruction);
    expect(metin).toContain('Sen Nova (kişisel yapay zekâ asistanı) adlı');
    expect(metin).toContain('Bilgisayardaki işleri Nova kendisi yapar');

    const { config: varsayilanConfig } = aliceKisitlariOlustur({ tanimaNotlari: 'Test notu' });
    const varsayilanMetin = JSON.stringify(varsayilanConfig.liveConnectConstraints?.config?.systemInstruction);
    expect(varsayilanMetin).toContain('Sen Nova (kişisel yapay zekâ asistanı) adlı');
    expect(varsayilanMetin).toContain('Bilgisayardaki işleri Nova kendisi yapar');
  });

  it('Nova simge paketi (assets/nova.ico + 64px/SVG favicon) ve Nova Sans fontu hazırdır', () => {
    const ico = readFileSync(path.join(kok, 'assets', 'nova.ico'));
    const count = ico.readUInt16LE(4);
    expect(count).toBe(6);
    const sizes = Array.from({ length: count }, (_, i) => {
      const dim = ico[6 + i * 16];
      return dim === 0 ? 256 : dim;
    });
    expect(sizes).toEqual([16, 24, 32, 48, 64, 256]);
    expect(readFileSync(path.join(kok, 'public', 'nova.png')).length).toBeLessThan(8 * 1024);
    expect(readFileSync(path.join(kok, 'public', 'nova.svg')).length).toBeLessThan(8 * 1024);
    expect(existsSync(path.join(kok, 'public', 'fonts', 'nova-sans.woff2'))).toBe(true);
  });

  it('Hey Nova uyandırma, kapanma ve yerel komut ayrıştırması çalışır', () => {
    for (const kabul of ['Hey Nova', 'hey, nova!', 'Hey, Nova.', 'Hey Nova!', 'Hey Noah', 'Hey Nowa', 'Hey nova bak', 'Hey Nova sesi kıs']) {
      expect(uyandirmaSozuMu(kabul, 'nova'), kabul).toBe(true);
    }
    for (const ret of ['Hey Assistant', 'nova projesi', 'Nova projesini aç', 'Nova', 'bugün hey nova dedim']) {
      expect(uyandirmaSozuMu(ret, 'nova'), ret).toBe(false);
    }
    expect(kapanmaSozuMu('Nova kapan', 'nova')).toBe(true);
    expect(kapanmaSozuMu('Hey Nova kapat lütfen', 'nova')).toBe(true);
    expect(kapanmaSozuMu('Nova kapanma', 'nova')).toBe(false);
    expect(uyandirmaSonrasi('Hey Nova sesi kıs')).toBe('sesi kis');
  });

  it('index.html görünür metinde ve aria-label/title özniteliklerinde eski asistan adını taşımaz', () => {
    const html = readFileSync(path.join(kok, 'public', 'index.html'), 'utf8');
    const metin = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
    expect(metin).not.toMatch(new RegExp('\\b' + 'Ali' + 'ce' + '\\b', 'i'));
    for (const m of html.matchAll(/(?:aria-label|title)="([^"]*)"/g)) {
      expect(m[1]).not.toMatch(new RegExp('\\b' + 'Ali' + 'ce' + '\\b', 'i'));
    }
  });
});

describe('Kart gürültüsü filtresi (§4)', () => {
  it('ara cümleler, devir bildirimleri ve kullanıcının kendi sözü kart açmaz', () => {
    expect(kartAcilmaliMi({ baslik: 'Sen', metin: 'Merhaba nasılsın', kaynak: 'sesli-soz', sesli: true })).toBe(false);
    expect(kartAcilmaliMi({ baslik: 'Nova', metin: 'Ekibe devrettim, ilgileniyorlar.', kaynak: 'sesli-yanit', sesli: true })).toBe(false);
    expect(kartAcilmaliMi({ baslik: 'Nova', metin: 'Tamam, şimdi kontrol ediyorum.', kaynak: 'sesli-yanit', sesli: true })).toBe(false);
    expect(kartAcilmaliMi({ baslik: 'Nova', metin: 'Durum güncellemesi: her şey yolunda.', kaynak: 'sesli-yanit', sesli: true })).toBe(false);
    expect(kartAcilmaliMi({ baslik: 'Nova', metin: 'Anladım.', kaynak: 'sesli-yanit', sesli: true })).toBe(false);
    expect(kartAcilmaliMi({ baslik: 'Nova', metin: 'Dosyalara bakıyorum', kaynak: 'ilerleme' })).toBe(false);
  });

  it('iş sonucu, onay isteği, hata/limit ve açıkça istenen görsel/metin kart açar', () => {
    expect(kartAcilmaliMi({ baslik: 'Nova', metin: 'Claude 5 saatlik limit doldu.', kaynak: 'sesli-yanit', sesli: true })).toBe(true);
    expect(kartAcilmaliMi({ baslik: 'Nova', metin: 'İş hata verdi, kontrol et.', kaynak: 'sesli-yanit', sesli: true })).toBe(true);
    expect(kartAcilmaliMi({ baslik: 'Onay', metin: 'Yayın için onay gerekiyor', tip: 'karar' })).toBe(true);
    expect(kartAcilmaliMi({ baslik: 'Sonuç', metin: 'Rapor hazır', kaynak: 'sonuc' })).toBe(true);
    expect(kartAcilmaliMi({ baslik: 'Kıyas', metin: 'Ölçüm', kaynak: 'gorsel_kart', veriler: [{ etiket: 'A', deger: 10 }] })).toBe(true);
    expect(kartAcilmaliMi({ baslik: 'Tablo', metin: 'Özet', tablo: { sutunlar: ['A'], satirlar: [['1']] } })).toBe(true);
  });
});

describe('Sözü kesme ve VAD yapılandırması (§5)', () => {
  it('LIVE_VAD_AYARI düşük hassasiyet, ~300ms prefix ve ~700ms sessizlik kullanır', () => {
    expect(LIVE_VAD_AYARI.automaticActivityDetection).toEqual({
      startOfSpeechSensitivity: 'START_SENSITIVITY_LOW',
      prefixPaddingMs: 300,
      silenceDurationMs: 700,
    });
  });

  it('tetik sözcükleri kesme çağırır; kısa gürültü ve ilgisiz sözcükler çağırmaz', () => {
    for (const tetik of ['dur', 'bekle', 'bir dakika', 'bi dk', 'sus', 'tamam dur', 'stop', 'Nova dur bi dk']) {
      expect(sozKesmeSozuMu(tetik), tetik).toBe(true);
      expect(sesliKesmeKarari({ metin: tetik, rms: 0.01, sureMs: 120 }).kes, tetik).toBe(true);
    }
    for (const gurultu of ['hı', 'hmm', 'ıhı', 'öksürük', 'durum nedir', 'durdurma', '']) {
      expect(sozKesmeSozuMu(gurultu), gurultu).toBe(false);
      expect(sesliKesmeKarari({ metin: gurultu, rms: 0.015, sureMs: 140 }).kes, gurultu).toBe(false);
    }
  });
});

describe('Parlama, tipografi ve dış denetim sözleşmeleri (§2, §3, §7)', () => {
  const kobaltCss = readFileSync(path.join(kok, 'public', 'kobalt.css'), 'utf8');
  const inciCss = readFileSync(path.join(kok, 'public', 'inci.css'), 'utf8');
  const styleCss = readFileSync(path.join(kok, 'public', 'style.css'), 'utf8');
  const gunesJs = readFileSync(path.join(kok, 'public', 'gunes.js'), 'utf8');
  const indexHtml = readFileSync(path.join(kok, 'public', 'index.html'), 'utf8');

  it('dikdörtgen drop-shadow ve taşan parlama yoktur; #komut z-index 6 ve --yazi bağlıdır', () => {
    expect(inciCss).toMatch(/\.komut-kenar\{[\s\S]*?border-radius:inherit/);
    expect(inciCss).not.toMatch(/#komut[^>]*\.komut-kenar[\s\S]{0,400}drop-shadow/);
    expect(kobaltCss).toMatch(/\.inci\.kobalt \.uygulama #komut\s*\{[\s\S]*?z-index:\s*6;/);
    expect(kobaltCss).toContain('--yazi:');
    expect(kobaltCss).toContain('src: url("./fonts/manrope-latin.woff2") format("woff2");');
    expect(styleCss).toContain('html[data-canli-gizli]');
    expect(gunesJs).toContain('tools.before(stageTop)');
    expect(gunesJs).not.toContain("filter: 'blur(6px)'");
    expect(gunesJs).not.toContain("filter:'blur(6px)'");
    expect(indexHtml).not.toContain('gsap.min.js');
  });
});
