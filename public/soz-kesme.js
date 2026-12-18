// Saf söz kesme ve duraksama (ducking) durum makinesi (20 ms mikrofon kareleri).
// Oynatma sırasında 500 ms ön tampon tutar; >=120 ms konuşma enerjisinde sesi kısar ve
// tamponu Live'a akıtmaya başlar; 400 ms hece boşluğu toleransıyla >=600 ms sürerse keser,
// kısa öksürük / "hı" bitince sesi geri açar.

export const KARE_MS = 20;
export const ON_TAMPON_MS = 500;
export const KISMA_ESIK_MS = 120;
export const KESME_ESIK_MS = 600;
export const SESSIZLIK_TOLERANS_MS = 400;
export const YANKI_CARPANI = 0.35;
export const KISIK_KAZANC = 0.25;
export const KISMA_RAMP_MS = 80;
export const ACMA_RAMP_MS = 150;

export function sozKesmeMetniMi(soz) {
  const normal = String(soz || '')
    .replace(/[İI]/gu, 'i')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\p{P}/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
    .replaceAll('ı', 'i');
  if (!normal) return false;
  return /(?:^| )(?:dur|bekle|bir dakika|bi dk|bidk|bi dakika|sus|tamam dur|stop)(?=$| )/u.test(normal);
}

export function sozKesmeBaslangic() {
  return {
    faz: 'bekle', // 'bekle' | 'kisik' | 'kesildi'
    tampon: [], // [{ veri, sureMs }] — en çok ON_TAMPON_MS
    tamponMs: 0,
    enerjiMs: 0,
    konusmaMs: 0,
    sessizlikMs: 0,
  };
}

/**
 * Tek bir mikrofon karesini işler.
 * @param {ReturnType<typeof sozKesmeBaslangic> | undefined} oncekiDurum
 * @param {{ veri?: unknown, rms?: number, calanRms?: number, gurultu?: number, sureMs?: number, metin?: string }} kare
 * @returns {{ durum: ReturnType<typeof sozKesmeBaslangic>, eylem: 'bekle'|'kis'|'gonder'|'kes'|'ac', gonderilecek: unknown[] }}
 */
export function sozKesmeDurumu(oncekiDurum, kare = {}) {
  const d = oncekiDurum || sozKesmeBaslangic();
  const sure = typeof kare.sureMs === 'number' && kare.sureMs > 0 ? kare.sureMs : KARE_MS;
  const rms = Number(kare.rms) || 0;
  const calanRms = Number(kare.calanRms) || 0;
  const gurultu = Number(kare.gurultu) || 0.004;
  const veriVar = kare.veri !== undefined && kare.veri !== null;

  // Net dur/bekle/bi dk/sus/stop metni anında keser.
  if (kare.metin && sozKesmeMetniMi(kare.metin)) {
    const gonderilecek = [
      ...d.tampon.map((k) => k.veri),
      ...(veriVar ? [kare.veri] : []),
    ];
    return {
      durum: { faz: 'kesildi', tampon: [], tamponMs: 0, enerjiMs: 0, konusmaMs: KESME_ESIK_MS, sessizlikMs: 0 },
      eylem: 'kes',
      gonderilecek,
    };
  }

  // Kesme gerçekleştikten sonra gelen ilk kare ve devamı beklemeden gönderilir.
  if (d.faz === 'kesildi') {
    return {
      durum: d,
      eylem: 'gonder',
      gonderilecek: veriVar ? [kare.veri] : [],
    };
  }

  const tabanEsik = Math.max(0.018, gurultu * 3.8);
  const yankiEsik = calanRms * YANKI_CARPANI;
  const aktif = rms > Math.max(tabanEsik, yankiEsik);

  if (d.faz === 'bekle') {
    const tampon = d.tampon.slice();
    let tamponMs = d.tamponMs;
    if (veriVar) {
      tampon.push({ veri: kare.veri, sureMs: sure });
      tamponMs += sure;
      while (tamponMs > ON_TAMPON_MS && tampon.length > 1) {
        tamponMs -= tampon.shift().sureMs;
      }
    }
    if (!aktif) {
      return {
        durum: { faz: 'bekle', tampon, tamponMs, enerjiMs: 0, konusmaMs: 0, sessizlikMs: 0 },
        eylem: 'bekle',
        gonderilecek: [],
      };
    }
    const enerjiMs = d.enerjiMs + sure;
    if (enerjiMs < KISMA_ESIK_MS) {
      return {
        durum: { faz: 'bekle', tampon, tamponMs, enerjiMs, konusmaMs: 0, sessizlikMs: 0 },
        eylem: 'bekle',
        gonderilecek: [],
      };
    }
    const gonderilecek = tampon.map((k) => k.veri);
    if (enerjiMs >= KESME_ESIK_MS) {
      return {
        durum: { faz: 'kesildi', tampon: [], tamponMs: 0, enerjiMs: 0, konusmaMs: enerjiMs, sessizlikMs: 0 },
        eylem: 'kes',
        gonderilecek,
      };
    }
    return {
      durum: { faz: 'kisik', tampon: [], tamponMs: 0, enerjiMs: 0, konusmaMs: enerjiMs, sessizlikMs: 0 },
      eylem: 'kis',
      gonderilecek,
    };
  }

  // d.faz === 'kisik'
  if (aktif) {
    // Konuşma 400 ms boşluk toleransı içinde sürdüyse aradaki boşluk da konuşma süresine katılır.
    const konusmaMs = d.konusmaMs + d.sessizlikMs + sure;
    const gonderilecek = veriVar ? [kare.veri] : [];
    if (konusmaMs >= KESME_ESIK_MS) {
      return {
        durum: { faz: 'kesildi', tampon: [], tamponMs: 0, enerjiMs: 0, konusmaMs, sessizlikMs: 0 },
        eylem: 'kes',
        gonderilecek,
      };
    }
    return {
      durum: { faz: 'kisik', tampon: [], tamponMs: 0, enerjiMs: 0, konusmaMs, sessizlikMs: 0 },
      eylem: 'gonder',
      gonderilecek,
    };
  }

  // d.faz === 'kisik' ve bu kare eşik altı
  const sessizlikMs = d.sessizlikMs + sure;
  if (sessizlikMs >= SESSIZLIK_TOLERANS_MS) {
    const yeniTampon = veriVar ? [{ veri: kare.veri, sureMs: sure }] : [];
    return {
      durum: { faz: 'bekle', tampon: yeniTampon, tamponMs: veriVar ? sure : 0, enerjiMs: 0, konusmaMs: 0, sessizlikMs: 0 },
      eylem: 'ac',
      gonderilecek: [],
    };
  }
  return {
    durum: { faz: 'kisik', tampon: [], tamponMs: 0, enerjiMs: 0, konusmaMs: d.konusmaMs, sessizlikMs },
    eylem: 'gonder',
    gonderilecek: veriVar ? [kare.veri] : [],
  };
}
