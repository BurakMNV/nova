import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Ajan, AliceOnay, BekleyenKarar, Is, IsDurumu, Limit, SunucuMesaji } from '../src/shared/model.ts';
import { DurumMerkezi, seritAnaEsle } from '../src/server/durum.ts';
import type { ProjeGrupTanimi } from '../src/server/proje.ts';
import operatorGruplari from './fixtures-proje-gruplari.json' with { type: 'json' };
import { planBilgisiOlustur } from '../src/server/kaynaklar/etkinlik.ts';
import type { JobRecord } from '../src/server/runner/jobs.ts';

function ornekIs(id: string, gorev: string): Is {
  return {
    id,
    ajan: 'gemini',
    tur: 'serit',
    model: 'gemini-4-pro-high',
    rol: 'kod',
    gorev,
    proje: 'C:/Work/nova',
    durum: 'calisiyor',
    basladi: '2026-12-10T09:00:00.000Z',
    sonHareket: '2026-12-10T09:00:00.000Z',
  };
}

function merkezKur(defterIsleriOku: () => Is[]): DurumMerkezi {
  return new DurumMerkezi({
    config: { projeKokleri: [], bitenSaat: 48 },
    baskanlar: () => [],
    baskanCanliMi: () => false,
    defterIsleri: defterIsleriOku,
    oturumIsleri: () => [],
    limitler: () => ({}),
    plan: () => undefined,
  });
}

describe('DurumMerkezi.bildir', () => {
  it('aynı tikte 10 kez çağrıldığında aboneye yalnız 1 yayın yapar ve 50 ms altında tamamlanır', async () => {
    let isler: Is[] = [ornekIs('is-1', 'İlk durum')];
    const merkez = merkezKur(() => isler);
    const alinan: SunucuMesaji[] = [];
    const gonder = vi.fn((mesaj: SunucuMesaji) => {
      alinan.push(mesaj);
    });

    merkez.aboneOl(gonder);
    expect(gonder).toHaveBeenCalledTimes(1);

    const baslangic = Date.now();
    isler = [ornekIs('is-1', 'Güncel durum')];
    for (let i = 0; i < 10; i++) {
      merkez.bildir();
    }

    await Promise.resolve();
    const gecenMs = Date.now() - baslangic;

    expect(gonder).toHaveBeenCalledTimes(2);
    expect(gecenMs).toBeLessThan(50);
    const ikinci = alinan[1];
    expect(ikinci?.tip).toBe('durum');
    if (ikinci?.tip === 'durum') {
      expect(ikinci.durum.isler[0]?.gorev).toBe('Güncel durum');
    }
    merkez.kapat();
  });

  it('durum imzası değişmediyse yayın yapmaz', async () => {
    const isler: Is[] = [ornekIs('is-1', 'Sabit durum')];
    const merkez = merkezKur(() => isler);
    const gonder = vi.fn();

    merkez.aboneOl(gonder);
    expect(gonder).toHaveBeenCalledTimes(1);

    merkez.bildir();
    await Promise.resolve();
    expect(gonder).toHaveBeenCalledTimes(1);

    merkez.kapat();
  });

  it('bekleyen yayın varken ikinci abone katılırsa ilk abone güncellemeyi kaçırmaz', async () => {
    let isler: Is[] = [ornekIs('is-1', 'İlk')];
    const merkez = merkezKur(() => isler);
    const abone1 = vi.fn();
    const abone2 = vi.fn();

    merkez.aboneOl(abone1);
    expect(abone1).toHaveBeenCalledTimes(1);

    isler = [ornekIs('is-1', 'İkinci')];
    merkez.bildir();
    // Mikro-görev henüz çalışmadan ikinci abone bağlanır.
    merkez.aboneOl(abone2);
    expect(abone2).toHaveBeenCalledTimes(1);

    await Promise.resolve();
    expect(abone1).toHaveBeenCalledTimes(2);
    const sonMesaj = abone1.mock.calls[1]?.[0] as SunucuMesaji;
    expect(sonMesaj.tip).toBe('durum');
    if (sonMesaj.tip === 'durum') {
      expect(sonMesaj.durum.isler[0]?.gorev).toBe('İkinci');
    }

    merkez.kapat();
  });

  it('olayYayinla akis ve akis-parca mesajlarını abonelere anında iletir', () => {
    const merkez = merkezKur(() => []);
    const alinan: SunucuMesaji[] = [];
    merkez.aboneOl((m) => alinan.push(m));

    merkez.olayYayinla({ tip: 'akis-parca', isId: 'is-1', olayId: 'm-1', metin: 'Mer' });
    merkez.olayYayinla({
      tip: 'akis',
      isId: 'is-1',
      etkinlik: { id: 'm-1', t: '2026-12-10T10:00:00.000Z', tur: 'metin', metin: 'Merhaba' },
    });

    expect(alinan).toHaveLength(3);
    expect(alinan[1]).toEqual({ tip: 'akis-parca', isId: 'is-1', olayId: 'm-1', metin: 'Mer' });
    expect(alinan[2]).toEqual({
      tip: 'akis',
      isId: 'is-1',
      etkinlik: { id: 'm-1', t: '2026-12-10T10:00:00.000Z', tur: 'metin', metin: 'Merhaba' },
    });
    merkez.kapat();
  });
});

describe('seritAnaEsle — ana alanı ve yedek cwd/zaman eşlemesi', () => {
  const simdi = Date.parse('2026-12-10T10:15:00.000Z');

  it('defterdeki ana alanını sessionId veya başkan id üzerinden kanonik ana id ile eşler', () => {
    const baskan: Is = {
      id: 'job-baskan-1',
      ajan: 'claude',
      tur: 'baskan',
      model: 'claude-opus-5-5',
      sessionId: 'sess-baskan-1',
      rol: 'yonetim',
      gorev: 'Panel görevi',
      proje: 'C:/Work/nova',
      durum: 'calisiyor',
      basladi: '2026-12-10T10:00:00.000Z',
      sonHareket: '2026-12-10T10:14:00.000Z',
    };
    const oturum: Is = {
      id: 'oturum:sess-masa-1',
      ajan: 'claude',
      tur: 'oturum',
      model: 'claude-opus-5-5',
      sessionId: 'sess-masa-1',
      rol: 'yonetim',
      gorev: 'Masaüstü oturumu',
      proje: 'C:/Work/baska',
      durum: 'bosta',
      basladi: '2026-12-10T09:50:00.000Z',
      sonHareket: '2026-12-10T10:05:00.000Z',
    };
    const seritler: Is[] = [
      { ...ornekIs('s-1', 'Başkana bağlı (sessionId)'), ana: 'sess-baskan-1', proje: 'C:/Work/serit-x' },
      { ...ornekIs('s-2', 'Başkana bağlı (job id)'), ana: 'job-baskan-1', proje: 'C:/Work/serit-y' },
      { ...ornekIs('s-3', 'Masaüstü oturumuna bağlı'), ana: 'sess-masa-1', proje: 'C:/Work/serit-z' },
    ];

    const eslenmis = seritAnaEsle(seritler, [baskan, oturum], simdi);
    expect(eslenmis.map((s) => s.anaKaynak)).toEqual(['kayit', 'kayit', 'kayit']);
    expect(eslenmis.find((s) => s.id === 's-1')?.ana).toBe('job-baskan-1');
    expect(eslenmis.find((s) => s.id === 's-2')?.ana).toBe('job-baskan-1');
    expect(eslenmis.find((s) => s.id === 's-3')?.ana).toBe('oturum:sess-masa-1');
  });

  it('eski kayıtlarda ana yoksa aynı cwd ve başlangıç zamanıyla aktif oturuma eşler, farklı cwd bağımsız kalır', () => {
    const aktifOturum: Is = {
      id: 'oturum:sess-aktif',
      ajan: 'claude',
      tur: 'oturum',
      model: 'claude-opus-5-5',
      sessionId: 'sess-aktif',
      rol: 'yonetim',
      gorev: 'Orkestra çalışması',
      proje: 'C:\\Work\\nova\\',
      durum: 'calisiyor',
      basladi: '2026-12-10T10:00:00.000Z',
      sonHareket: '2026-12-10T10:14:30.000Z',
    };
    const eskiBosta: Is = {
      id: 'oturum:sess-eski',
      ajan: 'claude',
      tur: 'oturum',
      model: 'claude-opus-5-5',
      sessionId: 'sess-eski',
      rol: 'yonetim',
      gorev: 'Sabah oturumu',
      proje: 'C:/Work/nova',
      durum: 'bosta',
      basladi: '2026-12-10T08:00:00.000Z',
      sonHareket: '2026-12-10T08:30:00.000Z',
    };

    const ayniCwdSerit: Is = {
      ...ornekIs('s-yedek', 'Aynı klasör eski kayıt'),
      proje: 'C:/Work/nova',
      basladi: '2026-12-10T10:10:00.000Z',
    };
    const farkliCwdSerit: Is = {
      ...ornekIs('s-bagimsiz', 'Farklı klasör eski kayıt'),
      proje: 'C:/Work/baska-proje',
      basladi: '2026-12-10T10:10:00.000Z',
    };

    const merkez = new DurumMerkezi({
      config: { projeKokleri: [], bitenSaat: 48 },
      baskanlar: () => [],
      baskanCanliMi: () => false,
      defterIsleri: () => [ayniCwdSerit, farkliCwdSerit],
      oturumIsleri: () => [aktifOturum, eskiBosta],
      limitler: () => ({}),
      plan: () => undefined,
    });

    const durum = merkez.anlik(simdi);
    expect(durum.isler.find((i) => i.id === 's-yedek')?.ana).toBe('oturum:sess-aktif');
    expect(durum.isler.find((i) => i.id === 's-yedek')?.anaKaynak).toBe('tahmin');
    expect(durum.isler.find((i) => i.id === 's-bagimsiz')?.anaKaynak).toBeUndefined();
    expect(durum.isler.find((i) => i.id === 's-bagimsiz')?.ana).toBeUndefined();
    merkez.kapat();
  });
});

describe('Durum.bekleyenler, Durum.uyarilar ve Durum.aliceOnaylari', () => {
  const simdi = Date.parse('2026-12-10T12:00:00.000Z');

  it('soru, izin, plan ve harici bekleyenleri kararlı id ile eskiden yeniye sıralar', () => {
    const uzunSoru = 'Veritabanı göçünü üretim ortamına şimdi mi yoksa gece bakım penceresinde mi uygulayalım? ' + 'A'.repeat(30);
    const baskan1: JobRecord = {
      ajan: 'claude',
      id: 'job-1',
      cwd: 'C:/Work/nova',
      title: 'Aktif başkan',
      createdAt: '2026-12-10T11:00:00.000Z',
      updatedAt: '2026-12-10T11:55:00.000Z',
      state: 'running',
      model: 'claude-opus-5-5',
      mod: 'acceptEdits',
      sessionId: 'sess-baskan-1',
      soru: {
        id: 'soru-tu-1',
        t: '2026-12-10T11:52:00.000Z',
        sorular: [{ question: uzunSoru, options: [{ label: 'Şimdi' }, { label: 'Gece' }] }],
      },
      bekleyenPlan: true,
      bekleyenIzinSayisi: 1,
      etkinlik: [
        {
          id: 'izin:tu-bash-1',
          t: '2026-12-10T11:50:00.000Z',
          tur: 'izin',
          metin: 'Bash: rm -rf dist',
          arac: { ad: 'Bash', ozet: 'rm -rf dist', durum: 'calisiyor' },
          izin: { durum: 'bekliyor' },
        },
        {
          id: 'plan-tu-1',
          t: '2026-12-10T11:55:00.000Z',
          tur: 'plan',
          metin: 'Yeni sunucu planı',
          plan: planBilgisiOlustur('# Plan\nAdım 1', 'bekliyor'),
        },
        {
          id: 'plan-eski',
          t: '2026-12-10T11:40:00.000Z',
          tur: 'plan',
          metin: 'Onaylı plan',
          plan: planBilgisiOlustur('# Eski\nTamam', 'onaylandi'),
        },
      ],
    };

    const kapaliBaskan: JobRecord = {
      ajan: 'claude',
      id: 'job-kapali',
      cwd: 'C:/Work/nova',
      title: 'Kapanmış',
      createdAt: '2026-12-10T10:00:00.000Z',
      state: 'closed',
      model: 'claude-opus-5-5',
      mod: 'plan',
      etkinlik: [
        {
          id: 'plan-hayalet',
          t: '2026-12-10T10:05:00.000Z',
          tur: 'plan',
          metin: 'Kapalı iş planı',
          plan: planBilgisiOlustur('# Kapalı', 'bekliyor'),
        },
      ],
    };

    const hariciler: BekleyenKarar[] = [
      {
        id: 'harici:sess-masa:tu-ask-9',
        isId: '',
        tur: 'harici',
        baslik: 'Hangi renk temasını seçelim?',
        proje: 'C:/Work/baska',
        ajan: 'claude',
        ilkT: '2026-12-10T11:48:00.000Z',
        ozet: 'Hangi renk temasını seçelim?',
      },
      // Başkanın kendi oturum kimliğiyle çakışan harici kayıt elenmeli.
      {
        id: 'harici:sess-baskan-1:tu-kopya',
        isId: '',
        tur: 'harici',
        baslik: 'Çift kayıt olmamalı',
        proje: 'C:/Work/nova',
        ajan: 'claude',
        ilkT: '2026-12-10T11:49:00.000Z',
        ozet: 'Çift kayıt olmamalı',
      },
    ];

    const merkez = new DurumMerkezi({
      config: { projeKokleri: [], bitenSaat: 48 },
      baskanlar: () => [baskan1, kapaliBaskan],
      baskanCanliMi: (id) => id === 'job-1',
      defterIsleri: () => [],
      oturumIsleri: () => [],
      hariciBekleyenler: () => hariciler,
      limitler: () => ({}),
      plan: () => undefined,
    });

    const d1 = merkez.anlik(simdi);
    const d2 = merkez.anlik(simdi);

    // Sıra: harici (11:48) → izin (11:50) → soru (11:52) → plan (11:55)
    expect(d1.bekleyenler.map((b) => ({ id: b.id, tur: b.tur }))).toEqual([
      { id: 'harici:sess-masa:tu-ask-9', tur: 'harici' },
      { id: 'izin:tu-bash-1', tur: 'izin' },
      { id: 'soru-tu-1', tur: 'soru' },
      { id: 'plan-tu-1', tur: 'plan' },
    ]);
    // Kararlı kimlikler yeniden çağrıda değişmez.
    expect(d2.bekleyenler.map((b) => b.id)).toEqual(d1.bekleyenler.map((b) => b.id));

    expect(d1.bekleyenler[1]?.baslik).toBe('Bash: rm -rf dist');
    expect(d1.bekleyenler[2]?.baslik.length).toBeLessThanOrEqual(80);
    expect(d1.bekleyenler[3]?.baslik).toBe('Plan onayı');
    expect(d1.uyarilar).toEqual([]);
    expect(d1.aliceOnaylari).toEqual([]);
    merkez.kapat();
  });

  it('son 2 saatteki hatalı/ihlal/yarıda şeritleri ve limit/kota (çıkış 9) uyarılarını üretir', () => {
    const defterIsleri: Is[] = [
      {
        ...ornekIs('gemini-hata-yeni', 'Sunucu'),
        ajan: 'gemini',
        durum: 'hata',
        bitti: '2026-12-10T11:30:00.000Z',
        ozet: 'TypeScript derlemesi başarısız',
        cikis: 1,
      },
      {
        ...ornekIs('gpt-ihlal-yeni', 'Arayüz'),
        ajan: 'gpt',
        durum: 'ihlal',
        bitti: '2026-12-10T10:30:00.000Z',
      },
      {
        ...ornekIs('gemini-kota-9', 'Kota testi'),
        ajan: 'gemini',
        durum: 'hata',
        bitti: '2026-12-10T11:45:00.000Z',
        cikis: 9,
      },
      {
        ...ornekIs('gpt-hata-eski', '2 saatten eski'),
        ajan: 'gpt',
        durum: 'yarida',
        bitti: '2026-12-10T09:59:00.000Z',
      },
      {
        ...ornekIs('gpt-tamam', 'Başarılı şerit'),
        ajan: 'gpt',
        durum: 'tamam',
        bitti: '2026-12-10T11:50:00.000Z',
        cikis: 0,
      },
    ];

    const limitler: Partial<Record<Ajan, Limit>> = {
      claude: {
        mod: 'SIKI',
        bes: { kullanilan: 84, sifir: '2026-12-10T12:45:00.000Z' },
        hafta: { kullanilan: 50 },
        okundu: '2026-12-10T11:58:00.000Z',
      },
      gpt: {
        mod: 'DUR',
        bes: { kullanilan: 100 },
        hafta: { kullanilan: 40 },
        okundu: '2026-12-10T11:59:00.000Z',
        not: 'Codex kotası bitti, 42 dk sonra açılır',
      },
      gemini: {
        mod: 'BOL',
        bes: { kullanilan: 20 },
        hafta: { kullanilan: 10 },
        okundu: '2026-12-10T11:57:00.000Z',
      },
    };

    const merkez = new DurumMerkezi({
      config: { projeKokleri: [], bitenSaat: 48 },
      baskanlar: () => [],
      baskanCanliMi: () => false,
      defterIsleri: () => defterIsleri,
      oturumIsleri: () => [],
      limitler: () => limitler,
      plan: () => undefined,
    });

    const durum = merkez.anlik(simdi);
    const uyariHarita = new Map(durum.uyarilar.map((u) => [u.id, u]));

    expect(uyariHarita.has('serit:gemini-hata-yeni')).toBe(true);
    expect(uyariHarita.get('serit:gemini-hata-yeni')?.metin).toBe(
      'Gemini işi “Sunucu” başarısız: TypeScript derlemesi başarısız',
    );
    expect(uyariHarita.get('serit:gemini-hata-yeni')?.isId).toBe('gemini-hata-yeni');

    expect(uyariHarita.has('serit:gpt-ihlal-yeni')).toBe(true);
    expect(uyariHarita.get('serit:gpt-ihlal-yeni')?.metin).toContain('GPT işi “Arayüz” başarısız');

    // 2 saatten eski şerit ve başarılı şerit uyarı üretmez.
    expect(uyariHarita.has('serit:gpt-hata-eski')).toBe(false);
    expect(uyariHarita.has('serit:gpt-tamam')).toBe(false);

    // Limit uyarıları (#14): id = limit:<ajan>:<kesinti başlangıcı ya da sıfırlama zamanı ISO>.
    expect(uyariHarita.get('limit:claude:2026-12-10T12:45:00.000Z')).toMatchObject({ tur: 'limit', ajan: 'claude' });
    expect(uyariHarita.get('limit:claude:2026-12-10T12:45:00.000Z')?.metin).toContain('Claude');
    expect(uyariHarita.get('limit:claude:2026-12-10T12:45:00.000Z')?.metin).toContain('45 dk sonra açılır');

    expect(uyariHarita.get('limit:gpt:2026-12-10T11:59:00.000Z')).toMatchObject({
      tur: 'limit',
      ajan: 'gpt',
      metin: 'Codex kotası bitti, 42 dk sonra açılır',
    });

    expect(uyariHarita.get('limit:gemini:2026-12-10T11:45:00.000Z')).toMatchObject({ tur: 'limit', ajan: 'gemini' });
    expect(uyariHarita.get('limit:gemini:2026-12-10T11:45:00.000Z')?.metin).toBe('Gemini limiti doldu');
    merkez.kapat();
  });

  it('uyarı metni gorev başlığının ilk 50 karakterini, gorev yoksa 8 haneli kimliği taşır; durduruldu uyarı üretmez', () => {
    const uzunGorev = 'Kullanıcı profil ekranındaki fotoğraf yükleme bileşenini yenile ve testlerini yaz';
    const defterIsleri: Is[] = [
      {
        ...ornekIs('2488f544-aaaa-bbbb-cccc-111111111111', uzunGorev),
        ajan: 'gpt',
        durum: 'hata',
        bitti: '2026-12-10T11:50:00.000Z',
        ozet: 'komut başarısız',
      },
      {
        ...ornekIs('99887766-1111-2222-3333-444444444444', ''),
        ajan: 'gpt',
        durum: 'hata',
        bitti: '2026-12-10T11:49:00.000Z',
        cikis: 2,
      },
      {
        ...ornekIs('abcdef12-3456-7890-abcd-ef1234567890', 'abcdef12-3456-7890-abcd-ef1234567890'),
        ajan: 'gemini',
        durum: 'hata',
        bitti: '2026-12-10T11:48:00.000Z',
        cikis: 1,
      },
      {
        ...ornekIs('durdurulan-1', 'İptal edilen görev'),
        ajan: 'gpt',
        durum: 'durduruldu',
        bitti: '2026-12-10T11:55:00.000Z',
      },
    ];

    const merkez = merkezKur(() => defterIsleri);
    const durum = merkez.anlik(simdi);
    const uyariHarita = new Map(durum.uyarilar.map((u) => [u.id, u]));

    expect(uyariHarita.get('serit:2488f544-aaaa-bbbb-cccc-111111111111')?.metin).toBe(
      `GPT işi “${uzunGorev.slice(0, 50).trimEnd()}…” başarısız: komut başarısız`,
    );
    expect(uyariHarita.get('serit:99887766-1111-2222-3333-444444444444')?.metin).toBe(
      'GPT işi “99887766” başarısız: iş hata verip durdu',
    );
    expect(uyariHarita.get('serit:abcdef12-3456-7890-abcd-ef1234567890')?.metin).toBe(
      'Gemini işi “abcdef12” başarısız: iş hata verip durdu',
    );
    expect(uyariHarita.has('serit:durdurulan-1')).toBe(false);
    expect(durum.isler.find((i) => i.id === 'durdurulan-1')?.durum).toBe('durduruldu');
    merkez.kapat();
  });

  it('#6 harici bekleme yalnız canlı (closed/error olmayan) panel işi için bastırılır; #14 limit uyarısı yeni kesintide yeni kimlik alır', () => {
    const canliBaskan: JobRecord = {
      ajan: 'claude',
      id: 'job-canli',
      cwd: 'C:/Work/nova',
      title: 'Canlı iş',
      createdAt: '2026-12-10T11:00:00.000Z',
      state: 'running',
      model: 'claude-fable-5-2',
      mod: 'bypassPermissions',
      sessionId: 'sess-canli',
      etkinlik: [],
    };
    const kapaliBaskan: JobRecord = {
      ajan: 'claude',
      id: 'job-kapali',
      cwd: 'C:/Work/nova',
      title: 'Kapalı iş',
      createdAt: '2026-12-10T10:00:00.000Z',
      state: 'closed',
      model: 'claude-fable-5-2',
      mod: 'bypassPermissions',
      sessionId: 'sess-kapali',
      etkinlik: [],
    };
    const hataliBaskan: JobRecord = {
      ajan: 'claude',
      id: 'job-hatali',
      cwd: 'C:/Work/nova',
      title: 'Hatalı iş',
      createdAt: '2026-12-10T10:30:00.000Z',
      state: 'error',
      model: 'claude-opus-5-5',
      mod: 'bypassPermissions',
      sessionId: 'sess-hatali',
      etkinlik: [],
    };

    const hariciler: BekleyenKarar[] = [
      {
        id: 'harici:sess-canli:tu-1',
        isId: '',
        tur: 'harici',
        baslik: 'Canlı oturumda bastırılmalı',
        proje: 'C:/Work/nova',
        ajan: 'claude',
        ilkT: '2026-12-10T11:50:00.000Z',
        ozet: 'Bastırılmalı',
      },
      {
        id: 'harici:sess-kapali:tu-2',
        isId: '',
        tur: 'harici',
        baslik: 'Kapalı oturum terminalde sürdü',
        proje: 'C:/Work/nova',
        ajan: 'claude',
        ilkT: '2026-12-10T11:51:00.000Z',
        ozet: 'Görünmeli',
      },
      {
        id: 'harici:sess-hatali:tu-3',
        isId: '',
        tur: 'harici',
        baslik: 'Hatalı oturum terminalde sürdü',
        proje: 'C:/Work/nova',
        ajan: 'claude',
        ilkT: '2026-12-10T11:52:00.000Z',
        ozet: 'Görünmeli',
      },
    ];

    let limitler: Partial<Record<Ajan, Limit>> = {
      gpt: {
        mod: 'DUR',
        bes: { kullanilan: 100 },
        hafta: { kullanilan: 40 },
        okundu: '2026-12-10T12:00:00.000Z',
      },
    };

    const bekleyenKaynak: BekleyenKarar[] = [
      {
        id: 'plan-canli-1',
        isId: 'job-canli',
        tur: 'plan',
        baslik: 'Plan onayı',
        proje: 'C:/Work/nova',
        ajan: 'claude',
        ilkT: '2026-12-10T11:55:00.000Z',
        ozet: 'JobManager bekleyen planı',
      },
    ];

    const merkez = new DurumMerkezi({
      config: { projeKokleri: [], bitenSaat: 48 },
      baskanlar: () => [canliBaskan, kapaliBaskan, hataliBaskan],
      baskanCanliMi: (id) => id === 'job-canli',
      baskanBekleyenler: () => bekleyenKaynak,
      defterIsleri: () => [],
      oturumIsleri: () => [],
      hariciBekleyenler: () => hariciler,
      limitler: () => limitler,
      plan: () => undefined,
    });

    const d1 = merkez.anlik(Date.parse('2026-12-10T12:00:00.000Z'));
    // #6: yalnız sess-canli bastırılır; sess-kapali ve sess-hatali görünür. #17: baskanBekleyenler doğrudan dahil edilir.
    expect(d1.bekleyenler.map((b) => b.id)).toEqual([
      'harici:sess-kapali:tu-2',
      'harici:sess-hatali:tu-3',
      'plan-canli-1',
    ]);
    // #15: Fable kayıtları Is çıktısında Opus 5.5 (claude-opus-5-5) olarak görünür.
    expect(d1.isler.find((i) => i.id === 'job-kapali')?.model).toBe('claude-opus-5-6');
    expect(d1.isler.find((i) => i.id === 'job-canli')?.model).toBe('claude-opus-5-6');

    // #14: Aynı kesinti sürerken okundu zamanı ilerlese bile kimlik sabit kalır.
    expect(d1.uyarilar[0]?.id).toBe('limit:gpt:2026-12-10T12:00:00.000Z');
    limitler = {
      gpt: {
        mod: 'DUR',
        bes: { kullanilan: 100 },
        hafta: { kullanilan: 40 },
        okundu: '2026-12-10T12:05:00.000Z',
      },
    };
    const d2 = merkez.anlik(Date.parse('2026-12-10T12:05:00.000Z'));
    expect(d2.uyarilar[0]?.id).toBe('limit:gpt:2026-12-10T12:00:00.000Z');

    // Normale dönünce uyarı kaybolur; tekrar dolunca YENİ kimlik alır.
    limitler = {
      gpt: {
        mod: 'BOL',
        bes: { kullanilan: 10 },
        hafta: { kullanilan: 40 },
        okundu: '2026-12-10T13:00:00.000Z',
      },
    };
    expect(merkez.anlik(Date.parse('2026-12-10T13:00:00.000Z')).uyarilar).toEqual([]);

    limitler = {
      gpt: {
        mod: 'DUR',
        bes: { kullanilan: 100 },
        hafta: { kullanilan: 45 },
        okundu: '2026-12-10T14:30:00.000Z',
      },
    };
    const d3 = merkez.anlik(Date.parse('2026-12-10T14:30:00.000Z'));
    expect(d3.uyarilar[0]?.id).toBe('limit:gpt:2026-12-10T14:30:00.000Z');
    merkez.kapat();
  });

  it('aliceOnaylari değişince bildir() yayını tetikler', async () => {
    let onaylar: AliceOnay[] = [];
    const merkez = new DurumMerkezi({
      config: { projeKokleri: [], bitenSaat: 48 },
      baskanlar: () => [],
      baskanCanliMi: () => false,
      defterIsleri: () => [],
      oturumIsleri: () => [],
      aliceOnaylari: () => onaylar,
      limitler: () => ({}),
      plan: () => undefined,
    });
    const gonder = vi.fn();
    merkez.aboneOl(gonder);
    expect(gonder).toHaveBeenCalledTimes(1);

    onaylar = [
      {
        onayId: 'onay-1',
        islem: 'Dosya silme',
        ozet: 'Eski yedeği sil',
        talimat: 'Operatör istiyor: eski yedeği sil',
        hedef: { isId: 'job-1' },
        durum: 'bekliyor',
        t: '2026-12-10T12:00:00.000Z',
      },
    ];
    merkez.bildir();
    await Promise.resolve();
    expect(gonder).toHaveBeenCalledTimes(2);
    merkez.kapat();
  });

  it('Durum.projeKartlari ve Durum.projeler aynı süzgeçten geçer; sonT yalnız başkan ve oturumdan alınır', () => {
    const baskan: JobRecord = {
      ajan: 'claude',
      id: 'job-ork',
      cwd: 'C:\\Work\\nova',
      title: 'Panel işi',
      createdAt: '2026-12-11T10:00:00.000Z',
      state: 'idle',
      model: 'claude-opus-5-5',
      mod: 'bypassPermissions',
      etkinlik: [],
    };
    const oturum: Is = {
      id: 'oturum:sess-video',
      ajan: 'claude',
      tur: 'oturum',
      model: 'claude-opus-5-5',
      sessionId: 'sess-video',
      rol: 'yonetim',
      gorev: 'Video oturumu',
      proje: 'C:\\Work\\medya-projesi',
      durum: 'calisiyor',
      basladi: '2026-12-11T09:45:00.000Z',
      sonHareket: '2026-12-11T10:05:00.000Z',
    };
    const seritNormal: Is = {
      ...ornekIs('s-musteri', 'Müşteri şeridi'),
      proje: 'C:\\Work\\ORNEK.COM.TR',
      basladi: '2026-12-11T10:20:00.000Z',
    };
    const seritTemp: Is = {
      ...ornekIs('s-temp', 'Geçici şerit'),
      proje: 'C:\\Home\\example\\AppData\\Local\\Temp\\gecici-test',
      basladi: '2026-12-11T10:25:00.000Z',
    };

    const merkez = new DurumMerkezi({
      config: { projeKokleri: [], bitenSaat: 48, projeGruplari: operatorGruplari as ProjeGrupTanimi[] },
      baskanlar: () => [baskan],
      baskanCanliMi: () => true,
      defterIsleri: () => [seritNormal, seritTemp],
      oturumIsleri: () => [oturum],
      limitler: () => ({}),
      plan: () => undefined,
      klasorVarMi: () => true,
    });

    const durum = merkez.anlik(Date.parse('2026-12-11T10:30:00.000Z'));
    expect(durum.projeler.some((p) => p.toLowerCase().includes('\\temp\\'))).toBe(false);
    expect(durum.projeKartlari).toEqual([
      {
        yol: 'C:\\Work\\ORNEK.COM.TR',
        ad: 'ORNEK.COM.TR',
        grup: 'musteri',
      },
      {
        yol: 'C:\\Work\\nova',
        ad: 'nova',
        grup: 'diger',
        sonT: '2026-12-11T10:00:00.000Z',
      },
      {
        yol: 'C:\\Work\\medya-projesi',
        ad: 'medya-projesi',
        grup: 'diger',
        sonT: '2026-12-11T09:45:00.000Z',
      },
    ]);
    // Bölümler ayarın gösterim sırasıyla gelir; kapalı grup (arşiv) "Diğer"in ardından.
    expect(durum.projeGruplari?.map((g) => g.id)).toEqual(['musteri', 'kendi', 'video', 'diger', 'arsiv']);
    merkez.kapat();
  });
});
it('arayüz proje gruplarını { id, ad } nesnesi olarak okur; dizi sanınca Projeler sekmesi açılmıyordu', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  expect(app).not.toMatch(/new Map\(projeGruplari\)|projeGruplari\.\w+\(\(\[/);
});

it('projeKokleri klasör listesini kısa süreli önbellekler; süre dolunca veya projeEkle ile yeniler', () => {
  const kok = mkdtempSync(path.join(os.tmpdir(), 'durum-kok-'));
  try {
    mkdirSync(path.join(kok, 'alfa'));
    const merkez = new DurumMerkezi({
      config: { projeKokleri: [kok], bitenSaat: 48 },
      baskanlar: () => [],
      baskanCanliMi: () => false,
      defterIsleri: () => [],
      oturumIsleri: () => [],
      limitler: () => ({}),
      plan: () => undefined,
    });
    const kokOku = (simdi: number) =>
      (merkez as unknown as { kokAltlariniOku: (an: number) => string[] }).kokAltlariniOku(simdi).map((y) => path.basename(y));
    const t0 = 1_700_000_000_000;
    expect(kokOku(t0)).toEqual(['alfa']);

    // TTL içinde yeni klasör diskten tekrar okunmaz (önbellek kullanılır).
    mkdirSync(path.join(kok, 'beta'));
    expect(kokOku(t0 + 10_000)).toEqual(['alfa']);

    // 30 sn TTL geçince yeni klasör görülür.
    expect(kokOku(t0 + 31_000)).toEqual(['alfa', 'beta']);

    // projeEkle önbelleği anında geçersiz kılar.
    mkdirSync(path.join(kok, 'gama'));
    merkez.projeEkle(path.join(kok, 'gama'));
    expect(kokOku(t0 + 32_000)).toEqual(['alfa', 'beta', 'gama']);
    merkez.kapat();
  } finally {
    rmSync(kok, { recursive: true, force: true });
  }
});
