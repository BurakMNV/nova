import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error Tarayıcı modülü.
import { kareButcesi, odakYoneticisi, ODAK_DISI_AZAMI_FPS, sahneKoptu, tuvaliKoru } from '../public/kare.js';

describe('Tuval çizim bütçesi', () => {
  for (const ekran of [59.94, 60, 90, 120, 144, 165, 240]) {
    for (const hedef of [30, 40, 60]) {
      it(ekran + ' Hz ekranda en çok ' + hedef + ' kare/sn', () => {
        const k = kareButcesi();
        let adet = 0;
        for (let i = 0; i < ekran * 10; i++) if (k.hazir(i * 1000 / ekran, hedef)) adet++;
        expect(Math.abs(adet - hedef * 10)).toBeLessThanOrEqual(2);
      });
    }
  }
  it('bekleme dönüşünde çizim yığılmaz ve sesle hız aynı karede yükselir', () => {
    const k = kareButcesi();
    expect(k.hazir(0, 40)).toBe(true);
    expect(k.hazir(10, 40)).toBe(false);
    expect(k.hazir(1000, 40)).toBe(true);
    expect(k.hazir(1000, 40)).toBe(false);
    expect(k.hazir(1001, 60)).toBe(true);
    k.sifirla();
    expect(k.hazir(1002, 60)).toBe(true);
  });
  it('çizim uzaktaysa bekler, yakınsa çağıranın animasyon karesini kullanır', () => {
    vi.useFakeTimers();
    try {
      const butce = kareButcesi();
      const ciz = vi.fn();
      butce.hazir(0, 20);
      expect(butce.sonra(0, ciz)).toBeDefined();
      vi.advanceTimersByTime(49);
      expect(ciz).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(ciz).toHaveBeenCalledOnce();
      expect(butce.sonra(50, ciz)).toBeUndefined();
      expect(ciz).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Alt+Tab ve ekran kartı kopması', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('gizlenen tuval yeni kare çizilene kadar görünmez kalır', () => {
    const belge = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal('document', belge);
    const tuval = { style: { visibility: '' } };
    const goster = tuvaliKoru(tuval, new AbortController().signal);
    belge.hidden = true;
    belge.dispatchEvent(new Event('visibilitychange'));
    expect(tuval.style.visibility).toBe('hidden');
    goster();
    expect(tuval.style.visibility).toBe('hidden');
    belge.hidden = false;
    belge.dispatchEvent(new Event('visibilitychange'));
    expect(tuval.style.visibility).toBe('hidden');
    goster();
    expect(tuval.style.visibility).toBe('');
  });

  it('kopan sahne kurulana kadar yeniden dener, altıda durur', () => {
    vi.useFakeTimers();
    let adet = 0;
    sahneKoptu(() => ++adet === 3);
    vi.advanceTimersByTime(60000);
    expect(adet).toBe(3);
    vi.advanceTimersByTime(60001);
    adet = 0;
    sahneKoptu(() => { adet++; return false; });
    vi.advanceTimersByTime(120000);
    expect(adet).toBe(6);
  });

  it('duraklatılmış sahne geri gelince ve boyut değişince bir kare çizer', () => {
    const sahne = readFileSync(new URL('../public/kobalt-sahne.js', import.meta.url), 'utf8');
    expect(sahne.match(/tekKare = true;/g)).toHaveLength(2);
    expect(sahne.match(/motion\.matches && !tekKare/g)).toHaveLength(2);
    expect(sahne).toContain('!ready || !olculdu');
  });
});

describe('Odak dışı sahne hafifletmesi', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('varsayılanda görünür pencere hiç donmaz, odak dışında yalnız 12 FPS\'e yavaşlar', () => {
    vi.useFakeTimers();
    const pencere = new EventTarget();
    let odakDurum = true;
    vi.stubGlobal('window', pencere);
    vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false, hasFocus: () => odakDurum }));
    const odak = odakYoneticisi({ etkinMi: () => false });
    odakDurum = false;
    pencere.dispatchEvent(new Event('blur'));
    vi.advanceTimersByTime(10 * 60_000);
    expect(odak.durdu()).toBe(false);
    expect(odak.azamiFps()).toBe(ODAK_DISI_AZAMI_FPS);
    expect(odak.hizCarpani(performance.now())).toBe(1);
  });

  it('gecikme verilirse odak dışı boşta 5 sn sonra yumuşakça durur, konuşma sürüyorsa en çok 12 FPS sürer ve odak gelince anında devam eder', () => {
    vi.useFakeTimers();
    const pencere = new EventTarget();
    let odakDurum = true;
    const belge = Object.assign(new EventTarget(), { hidden: false, hasFocus: () => odakDurum });
    vi.stubGlobal('window', pencere);
    vi.stubGlobal('document', belge);

    let etkin = false;
    const degisimler: Array<{ odakli: boolean; durdu: boolean; azamiFps: number }> = [];
    const ac = new AbortController();
    const odak = odakYoneticisi({
      etkinMi: () => etkin,
      gecikmeMs: 5000,
      signal: ac.signal,
      onDegisim: (d: { odakli: boolean; durdu: boolean; azamiFps: number }) => degisimler.push(d),
    });

    expect(odak.odakli()).toBe(true);
    expect(odak.durdu()).toBe(false);
    expect(odak.azamiFps()).toBe(Infinity);

    // Odak kaybolur, konuşma ya da görünür iş yok -> 5 sn içinde yavaşlayıp durur.
    odakDurum = false;
    const blurBas = performance.now();
    pencere.dispatchEvent(new Event('blur'));
    expect(odak.odakli()).toBe(false);
    expect(odak.durdu()).toBe(false);
    expect(odak.azamiFps()).toBe(ODAK_DISI_AZAMI_FPS);

    vi.advanceTimersByTime(4400);
    expect(odak.durdu()).toBe(false);
    expect(odak.hizCarpani(blurBas + 4400)).toBeLessThan(1);
    expect(odak.hizCarpani(blurBas + 4400)).toBeGreaterThan(0);

    vi.advanceTimersByTime(600);
    expect(odak.durdu()).toBe(true);
    expect(odak.hizCarpani(blurBas + 5000)).toBe(0);

    // Odak dışındayken konuşma başlarsa hemen uyanır ve <= 12 FPS sürer.
    etkin = true;
    belge.dispatchEvent(new Event('alice-durum'));
    expect(odak.durdu()).toBe(false);
    expect(odak.azamiFps()).toBe(12);
    vi.advanceTimersByTime(10_000);
    expect(odak.durdu()).toBe(false);

    // Konuşma bitince tekrar 5 sn sonra durur.
    etkin = false;
    belge.dispatchEvent(new Event('alice-durum'));
    vi.advanceTimersByTime(5000);
    expect(odak.durdu()).toBe(true);

    // Odak geri gelince anında tam hızda devam eder.
    odakDurum = true;
    pencere.dispatchEvent(new Event('focus'));
    expect(odak.odakli()).toBe(true);
    expect(odak.durdu()).toBe(false);
    expect(odak.azamiFps()).toBe(Infinity);
    expect(odak.hizCarpani(performance.now())).toBe(1);
    expect(degisimler.at(-1)).toEqual({ odakli: true, durdu: false, azamiFps: Infinity });
    ac.abort();
  });
});
