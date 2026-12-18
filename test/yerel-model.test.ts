import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { apiKaydet, guvenlikKancasiEkle } from '../src/server/api.ts';
import { HafizaDeposu, HatirlatmaDeposu } from '../src/server/alice-gunluk.ts';
import { KimlikDeposu } from '../src/server/kimlik.ts';
import { createGuard } from '../src/server/security.ts';
import { YerelModel, windowsEkranGoruntusu, yerelModelAyariOku } from '../src/server/yerel-model.ts';

type Istek = { url: string; govde?: Record<string, unknown> };

function sahteOllama(modeller: string[], cevap = 'Merhaba Alex.') {
  const istekler: Istek[] = [];
  const getir = (async (adres: string | URL | Request, ayar?: RequestInit) => {
    const url = String(adres);
    istekler.push({ url, govde: ayar?.body ? JSON.parse(String(ayar.body)) : undefined });
    if (url.endsWith('/api/tags')) return new Response(JSON.stringify({ models: modeller.map((name) => ({ name })) }));
    return new Response(JSON.stringify({ message: { role: 'assistant', content: cevap } }));
  }) as typeof fetch;
  return { istekler, getir };
}

const kapaliGetir = (async () => { throw new TypeError('fetch failed'); }) as typeof fetch;

describe('YerelModel', () => {
  it('ayarı ortamdan okur, kapali ve uzak adresi kapatır', async () => {
    expect(yerelModelAyariOku({})).toMatchObject({ adres: 'http://127.0.0.1:11434', model: 'llama3.2', gorselModel: 'llama3.2-vision' });
    expect(await new YerelModel({ adres: 'kapali' }).durum()).toMatchObject({ acik: false, hazir: false });
    const { istekler, getir } = sahteOllama(['llama3.2:latest']);
    const uzak = new YerelModel({ adres: 'https://ornek.com', getir });
    expect(await uzak.durum()).toMatchObject({ acik: false });
    await expect(uzak.sohbet('selam')).rejects.toMatchObject({ durumKodu: 501 });
    expect(istekler).toEqual([]);
  });

  it('Ollama yoksa temiz biçimde hazır değil der', async () => {
    const model = new YerelModel({ getir: kapaliGetir });
    expect(await model.durum()).toMatchObject({ acik: true, hazir: false });
    await expect(model.sohbet('selam')).rejects.toMatchObject({ durumKodu: 503 });
  });

  it('kurulu modelleri tanır ve sohbeti yerel adrese yollar', async () => {
    const { istekler, getir } = sahteOllama(['llama3.2:latest']);
    const model = new YerelModel({ getir });
    expect(await model.durum()).toMatchObject({ hazir: true, modelVar: true, gorselVar: false });
    expect(await model.sohbet('saat kaçta toplantı var?')).toBe('Merhaba Alex.');
    const sohbet = istekler.at(-1);
    expect(sohbet?.url).toBe('http://127.0.0.1:11434/api/chat');
    expect(sohbet?.govde).toMatchObject({ model: 'llama3.2', stream: false });
  });

  it('ekran görüntüsünü görsel modele verir', async () => {
    const { istekler, getir } = sahteOllama(['llama3.2', 'llama3.2-vision'], 'Ekranda bir hata penceresi var.');
    const model = new YerelModel({ getir });
    expect(await model.gorselOku('UE5H', 'ne var?')).toContain('hata');
    const govde = istekler.at(-1)?.govde as { model: string; messages: Array<{ images?: string[] }> };
    expect(govde.model).toBe('llama3.2-vision');
    expect(govde.messages[0]?.images).toEqual(['UE5H']);
  });

  it('Windows dışında ekran görüntüsü almaz', async () => {
    await expect(windowsEkranGoruntusu('linux')()).rejects.toMatchObject({ durumKodu: 501 });
  });
});

describe('yerel model uçları', () => {
  function kur(model: YerelModel, kodlu: boolean) {
    const klasor = mkdtempSync(path.join(tmpdir(), 'yerel-model-'));
    const kimlik = new KimlikDeposu(path.join(klasor, 'op.json'));
    if (kodlu) {
      kimlik.operatorEkle('Alex', 'sahip');
      kimlik.kodBelirle('Alex', '4821');
    }
    let ekranAlindi = 0;
    const app = Fastify();
    const guard = createGuard(4548);
    const headers = { host: '127.0.0.1:4548', origin: 'http://127.0.0.1:4548', 'x-orkestra-token': guard.token };
    guvenlikKancasiEkle(app, guard);
    apiKaydet(app, {
      durumOku: () => { throw new Error('yok'); },
      raporOku: () => undefined,
      isVarMi: () => false,
      komutBaslat: () => ({ id: 'x' }),
      mesajGonder: () => {},
      durdur: async () => {},
      kapat: () => {},
      cevapla: () => {},
      aliceGunluk: {
        hava: async (sehir) => ({ sehir, sicaklik: 1, durum: 'açık', kaynak: 'open-meteo.com' as const }),
        hatirlatmalar: new HatirlatmaDeposu(path.join(klasor, 'h.json')),
        hafiza: new HafizaDeposu(path.join(klasor, 'm.json'), undefined, () => Buffer.alloc(32, 1)),
        rehberNumara: () => undefined,
        kimlik,
        yerelModel: model,
        ekranGoruntusu: async () => { ekranAlindi++; return 'UE5H'; },
      },
    });
    const gonder = (url: string, payload: object = {}) => app.inject({ method: 'POST', url, headers, payload });
    return { app, gonder, kimlik, ekranAlindi: () => ekranAlindi };
  }

  it('yerel sohbet ve durum', async () => {
    const { getir } = sahteOllama(['llama3.2']);
    const { app, gonder } = kur(new YerelModel({ getir }), false);
    try {
      expect((await gonder('/api/alice/yerel-durum')).json()).toMatchObject({ hazir: true });
      expect((await gonder('/api/alice/yerel-sohbet', { metin: 'selam' })).json()).toEqual({ cevap: 'Merhaba Alex.' });
    } finally {
      await app.close();
    }
  });

  it('ekran okuma kod izni ister, görsel model yoksa ekranı hiç almaz, cevabı temizler', async () => {
    // Kodu olan operatör yoksa kapı kapalıdır: kurulum ister, ekranı almaz.
    const kurulumsuz = kur(new YerelModel({ getir: sahteOllama(['llama3.2', 'llama3.2-vision']).getir }), false);
    try {
      const r = await kurulumsuz.gonder('/api/alice/ekran-oku', { soru: 'ne var?' });
      expect(r.statusCode).toBe(403);
      expect(r.json().hata).toMatch(/operatör kodu kurulmalı/);
      expect(kurulumsuz.ekranAlindi()).toBe(0);
    } finally {
      await kurulumsuz.app.close();
    }
    const yok = kur(new YerelModel({ getir: sahteOllama(['llama3.2']).getir }), true);
    try {
      yok.kimlik.kodDogrula('Alex', '4821');
      expect((await yok.gonder('/api/alice/ekran-oku', { soru: 'ne var?' })).statusCode).toBe(503);
      expect(yok.ekranAlindi()).toBe(0);
    } finally {
      await yok.app.close();
    }
    const { getir } = sahteOllama(['llama3.2', 'llama3.2-vision'], 'Ekranda doğrulama kodu: 482913 yazıyor.');
    const { app, gonder, kimlik, ekranAlindi } = kur(new YerelModel({ getir }), true);
    try {
      expect((await gonder('/api/alice/ekran-oku', {})).statusCode).toBe(403);
      expect(ekranAlindi()).toBe(0);
      kimlik.kodDogrula('Alex', '4821');
      const yanit = (await gonder('/api/alice/ekran-oku', { soru: 'ne var?' })).json();
      expect(yanit).toEqual({ cevap: 'Ekranda doğrulama kodu: [KOD] yazıyor.', yerel: true });
      expect(ekranAlindi()).toBe(1);
    } finally {
      await app.close();
    }
  });
});
