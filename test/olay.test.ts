import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it } from 'vitest';
import { ciktiKes, dusunceKes, farkUret } from '../src/server/kaynaklar/etkinlik.ts';
import { userMessage } from '../src/server/runner/jobs.ts';
import { akisDurumuOlustur, sdkMesajCevir, TODO_OLAY_ID } from '../src/server/runner/olay.ts';

function idSayaci() {
  let n = 0;
  return () => `id-${++n}`;
}

describe('sdkMesajCevir (saf SDK olay çevirisi)', () => {
  const now = '2026-12-10T10:00:00.000Z';

  it('stream_event text_delta parçalarını akis-parca olarak üretir ve assistant metninde aynı olayId ile kesinleştirir', () => {
    const durum = akisDurumuOlustur();
    const idUret = idSayaci();

    const s1 = sdkMesajCevir(
      durum,
      {
        type: 'stream_event',
        parent_tool_use_id: null,
        event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      } as unknown as SDKMessage,
      now,
      idUret,
    );
    expect(s1.parcalar).toEqual([]);

    const s2 = sdkMesajCevir(
      durum,
      {
        type: 'stream_event',
        parent_tool_use_id: null,
        event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Merhaba ' } },
      } as unknown as SDKMessage,
      now,
      idUret,
    );
    const s3 = sdkMesajCevir(
      durum,
      {
        type: 'stream_event',
        parent_tool_use_id: null,
        event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'dünya!' } },
      } as unknown as SDKMessage,
      now,
      idUret,
    );

    expect(s2.parcalar).toEqual([{ olayId: 'id-1', metin: 'Merhaba ' }]);
    expect(s3.parcalar).toEqual([{ olayId: 'id-1', metin: 'dünya!' }]);

    const son = sdkMesajCevir(
      durum,
      {
        type: 'assistant',
        parent_tool_use_id: null,
        message: {
          role: 'assistant',
          model: 'claude-opus-5-5',
          content: [{ type: 'text', text: 'Merhaba dünya!' }],
        },
      } as unknown as SDKMessage,
      now,
      idUret,
    );

    expect(son.olaylar).toHaveLength(1);
    expect(son.olaylar[0]).toMatchObject({
      id: 'id-1',
      tur: 'metin',
      metin: 'Merhaba dünya!',
    });
  });

  it('tool_use -> arac (calisiyor), tool_result -> aynı id ile tamam/hata ve ≤4000 kr çıktı', () => {
    const durum = akisDurumuOlustur();
    const idUret = idSayaci();

    const a1 = sdkMesajCevir(
      durum,
      {
        type: 'assistant',
        parent_tool_use_id: null,
        message: {
          role: 'assistant',
          content: [
            { type: 'tool_use', id: 'tu-bash', name: 'Bash', input: { command: 'npm test' } },
            { type: 'tool_use', id: 'tu-fail', name: 'Bash', input: { command: 'exit 1' } },
          ],
        },
      } as unknown as SDKMessage,
      now,
      idUret,
    );

    expect(a1.olaylar).toHaveLength(2);
    expect(a1.olaylar[0]).toMatchObject({
      id: 'tu-bash',
      tur: 'arac',
      arac: { ad: 'Bash', ozet: 'npm test', girdi: 'npm test', durum: 'calisiyor' },
    });

    const uzunCikti = 'A'.repeat(4500) + 'SON_SATIR';
    const r1 = sdkMesajCevir(
      durum,
      {
        type: 'user',
        parent_tool_use_id: null,
        message: {
          role: 'user',
          content: [
            { type: 'tool_result', tool_use_id: 'tu-bash', content: uzunCikti },
            { type: 'tool_result', tool_use_id: 'tu-fail', is_error: true, content: 'komut başarısız' },
          ],
        },
      } as unknown as SDKMessage,
      now,
      idUret,
    );

    expect(r1.olaylar).toHaveLength(2);
    expect(r1.olaylar[0]?.id).toBe('tu-bash');
    expect(r1.olaylar[0]?.arac?.durum).toBe('tamam');
    expect(r1.olaylar[0]?.arac?.cikti?.length).toBeLessThanOrEqual(4000);
    expect(r1.olaylar[0]?.arac?.cikti?.endsWith('SON_SATIR')).toBe(true);

    expect(r1.olaylar[1]?.id).toBe('tu-fail');
    expect(r1.olaylar[1]?.arac?.durum).toBe('hata');
    expect(r1.olaylar[1]?.arac?.cikti).toBe('komut başarısız');
    // Aynı id yerinde güncellendi, yeni kayıt eklenmedi.
    expect(durum.etkinlik).toHaveLength(2);
  });

  it('Edit, MultiEdit ve Write için birleşik fark üretir', () => {
    const durum = akisDurumuOlustur();
    const res = sdkMesajCevir(
      durum,
      {
        type: 'assistant',
        parent_tool_use_id: null,
        message: {
          role: 'assistant',
          content: [
            {
              type: 'tool_use',
              id: 'tu-edit',
              name: 'Edit',
              input: {
                file_path: 'src/app.ts',
                old_string: 'satir1\neski\nsatir3',
                new_string: 'satir1\nyeni\nsatir3',
              },
            },
            {
              type: 'tool_use',
              id: 'tu-multi',
              name: 'MultiEdit',
              input: {
                file_path: 'src/multi.ts',
                edits: [
                  { old_string: 'a', new_string: 'b' },
                  { old_string: 'c', new_string: 'd' },
                ],
              },
            },
            {
              type: 'tool_use',
              id: 'tu-write',
              name: 'Write',
              input: {
                file_path: 'src/yeni.ts',
                content: Array.from({ length: 450 }, (_, i) => `satir ${i + 1}`).join('\n'),
              },
            },
          ],
        },
      } as unknown as SDKMessage,
      now,
      idSayaci(),
    );

    const editFark = res.olaylar[0]?.fark ?? '';
    expect(editFark).toContain('--- a/src/app.ts');
    expect(editFark).toContain('+++ b/src/app.ts');
    expect(editFark).toContain(' satir1');
    expect(editFark).toContain('-eski');
    expect(editFark).toContain('+yeni');

    const multiFark = res.olaylar[1]?.fark ?? '';
    expect(multiFark).toContain('-a');
    expect(multiFark).toContain('+b');
    expect(multiFark).toContain('-c');
    expect(multiFark).toContain('+d');

    const writeFark = res.olaylar[2]?.fark ?? '';
    expect(writeFark).toContain('--- /dev/null');
    expect(writeFark).toContain('+satir 1');
    expect(writeFark).toContain('+satir 400');
    expect(writeFark).not.toContain('+satir 401');
    expect(writeFark).toContain('+50 satır daha');
  });

  it('TodoWrite tek olayda güncellenir ve durumları Türkçeye çevirir', () => {
    const durum = akisDurumuOlustur();
    const idUret = idSayaci();

    const t1 = sdkMesajCevir(
      durum,
      {
        type: 'assistant',
        parent_tool_use_id: null,
        message: {
          role: 'assistant',
          content: [
            {
              type: 'tool_use',
              id: 'tw-1',
              name: 'TodoWrite',
              input: {
                todos: [
                  { content: 'Adım 1', status: 'in_progress', activeForm: 'Adım 1' },
                  { content: 'Adım 2', status: 'pending', activeForm: 'Adım 2' },
                ],
              },
            },
          ],
        },
      } as unknown as SDKMessage,
      now,
      idUret,
    );

    expect(t1.olaylar[0]).toMatchObject({
      id: TODO_OLAY_ID,
      tur: 'todo',
      todo: [
        { metin: 'Adım 1', durum: 'suruyor' },
        { metin: 'Adım 2', durum: 'bekliyor' },
      ],
    });

    const t2 = sdkMesajCevir(
      durum,
      {
        type: 'assistant',
        parent_tool_use_id: null,
        message: {
          role: 'assistant',
          content: [
            {
              type: 'tool_use',
              id: 'tw-2',
              name: 'TodoWrite',
              input: {
                todos: [
                  { content: 'Adım 1', status: 'completed', activeForm: 'Adım 1' },
                  { content: 'Adım 2', status: 'in_progress', activeForm: 'Adım 2' },
                ],
              },
            },
          ],
        },
      } as unknown as SDKMessage,
      now,
      idUret,
    );

    expect(t2.olaylar[0]?.id).toBe(TODO_OLAY_ID);
    expect(t2.olaylar[0]?.todo).toEqual([
      { metin: 'Adım 1', durum: 'bitti' },
      { metin: 'Adım 2', durum: 'suruyor' },
    ]);
    // Aynı todo olayı yerinde güncellendi.
    expect(durum.etkinlik.filter((e) => e.tur === 'todo')).toHaveLength(1);
  });

  it('thinking bloğunu ≤2000 kr dusunce olayına ve result mesajını bağlam + maliyete çevirir', () => {
    const durum = akisDurumuOlustur([], 'claude-opus-5-5');
    const idUret = idSayaci();

    const a = sdkMesajCevir(
      durum,
      {
        type: 'assistant',
        parent_tool_use_id: null,
        message: {
          role: 'assistant',
          model: 'claude-opus-5-5',
          usage: {
            input_tokens: 12_000,
            cache_creation_input_tokens: 3_000,
            cache_read_input_tokens: 25_000,
            output_tokens: 1_500,
          },
          content: [{ type: 'thinking', thinking: 'D'.repeat(2500) }],
        },
      } as unknown as SDKMessage,
      now,
      idUret,
    );

    expect(a.olaylar[0]?.tur).toBe('dusunce');
    expect(a.olaylar[0]?.metin.length).toBeLessThanOrEqual(2000);

    const r = sdkMesajCevir(
      durum,
      {
        type: 'result',
        subtype: 'success',
        duration_ms: 4200,
        total_cost_usd: 0.1842,
        usage: { input_tokens: 99_999, output_tokens: 2_000 },
        modelUsage: {
          'claude-opus-5-5': {
            inputTokens: 12_000,
            outputTokens: 1_500,
            cacheReadInputTokens: 25_000,
            cacheCreationInputTokens: 3_000,
            webSearchRequests: 0,
            costUSD: 0.1842,
            contextWindow: 200_000,
            maxOutputTokens: 32_000,
          },
        },
      } as unknown as SDKMessage,
      now,
      idUret,
    );

    expect(r.bitti).toEqual({
      sureSn: 4,
      baglam: {
        kullanilan: 41_500,
        pencere: 200_000,
        alanlar: {
          girdi: 12_000,
          onbellekOkuma: 25_000,
          onbellekYazma: 3_000,
          cikti: 1_500,
        },
      },
      maliyet: 0.1842,
    });
  });

  it('yardımcı kesme ve görselli userMessage fonksiyonları sınırları korur', () => {
    expect(ciktiKes('x'.repeat(5000)).length).toBeLessThanOrEqual(4000);
    expect(dusunceKes('y'.repeat(3000)).length).toBeLessThanOrEqual(2000);
    expect(farkUret('Read', { file_path: 'a.ts' })).toBeUndefined();

    const msg = userMessage('ekranı incele', [{ tip: 'image/png', veri: 'AAAA' }]);
    expect(msg.message.content).toEqual([
      { type: 'text', text: 'ekranı incele' },
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } },
    ]);
  });

  it('#10 sonTamamlananYanit yalnız başarıyla biten üst düzey başkan turunda kaydedilir; devam eden tur ve alt ajan metni dönmez', () => {
    const durum = akisDurumuOlustur();
    const idUret = idSayaci();

    // 1. tur: devam ederken henüz sonTamamlananYanit oluşmaz.
    sdkMesajCevir(
      durum,
      {
        type: 'assistant',
        parent_tool_use_id: null,
        message: { role: 'assistant', content: [{ type: 'text', text: 'İlk tur ara mesajı' }] },
      } as unknown as SDKMessage,
      now,
      idUret,
    );
    expect(durum.sonTamamlananYanit).toBeUndefined();

    // Alt ajan metni üst düzey yanıtın üzerine yazmaz.
    sdkMesajCevir(
      durum,
      {
        type: 'assistant',
        parent_tool_use_id: 'tu-subagent-1',
        message: { role: 'assistant', content: [{ type: 'text', text: 'Alt ajan çıktısı' }] },
      } as unknown as SDKMessage,
      now,
      idUret,
    );

    // 1. tur başarıyla tamamlanır → üst düzey metin kaydedilir.
    const r1 = sdkMesajCevir(
      durum,
      {
        type: 'result',
        subtype: 'success',
        is_error: false,
        duration_ms: 1500,
        result: 'İlk tur ara mesajı',
      } as unknown as SDKMessage,
      now,
      idUret,
    );
    expect(durum.sonTamamlananYanit).toEqual({ metin: 'İlk tur ara mesajı', olayId: 'id-1' });
    expect(r1.bitti?.sonYanit).toEqual({ metin: 'İlk tur ara mesajı', olayId: 'id-1' });

    // 2. tur başlar: araç çağrısı öncesi kısa açıklama gelir → devam eden turun metni sonTamamlananYanit'i bozmaz.
    sdkMesajCevir(
      durum,
      {
        type: 'assistant',
        parent_tool_use_id: null,
        message: { role: 'assistant', content: [{ type: 'text', text: 'Dosyalara bakıyorum...' }] },
      } as unknown as SDKMessage,
      now,
      idUret,
    );
    expect(durum.sonTamamlananYanit).toEqual({ metin: 'İlk tur ara mesajı', olayId: 'id-1' });

    // 2. tur hata ile biterse önceki başarılı yanıt korunur.
    const r2Err = sdkMesajCevir(
      durum,
      {
        type: 'result',
        subtype: 'error_during_execution',
        is_error: true,
        duration_ms: 800,
      } as unknown as SDKMessage,
      now,
      idUret,
    );
    expect(durum.sonTamamlananYanit).toEqual({ metin: 'İlk tur ara mesajı', olayId: 'id-1' });
    expect(r2Err.bitti?.sonYanit).toBeUndefined();

    // 3. tur başarıyla biter → yeni üst düzey yanıt kaydedilir.
    sdkMesajCevir(
      durum,
      {
        type: 'assistant',
        parent_tool_use_id: null,
        message: { role: 'assistant', content: [{ type: 'text', text: 'Tüm işler tamamlandı.' }] },
      } as unknown as SDKMessage,
      now,
      idUret,
    );
    const r3 = sdkMesajCevir(
      durum,
      {
        type: 'result',
        subtype: 'success',
        is_error: false,
        duration_ms: 2000,
        result: 'Tüm işler tamamlandı.',
      } as unknown as SDKMessage,
      now,
      idUret,
    );
    expect(durum.sonTamamlananYanit).toEqual({ metin: 'Tüm işler tamamlandı.', olayId: 'id-6' });
    expect(r3.bitti?.sonYanit).toEqual({ metin: 'Tüm işler tamamlandı.', olayId: 'id-6' });
  });

  it('15) Canlı assistant usage kırılımı üretir, modelUsage yokken pencere 200000 varsaymaz ve autoCompactThreshold gelirse eşiği yazar', () => {
    const durum = akisDurumuOlustur([], 'claude-opus-5-5');
    const idUret = idSayaci();

    const canli = sdkMesajCevir(
      durum,
      {
        type: 'assistant',
        parent_tool_use_id: null,
        message: {
          role: 'assistant',
          model: 'claude-opus-5-5',
          usage: {
            input_tokens: 12_000,
            cache_creation_input_tokens: 3_000,
            cache_read_input_tokens: 25_000,
            output_tokens: 1_500,
          },
          content: [{ type: 'text', text: 'Devam ediyorum.' }],
        },
      } as unknown as SDKMessage,
      now,
      idUret,
    );

    expect(canli.baglam).toEqual({
      kullanilan: 41_500,
      alanlar: {
        girdi: 12_000,
        onbellekOkuma: 25_000,
        onbellekYazma: 3_000,
        cikti: 1_500,
      },
    });
    expect(canli.baglam?.pencere).toBeUndefined();
    expect(canli.baglam?.ozetlemeEsigi).toBeUndefined();

    // modelUsage olmadan result gelince pencere 200000 varsayılmamalı.
    const r = sdkMesajCevir(
      durum,
      {
        type: 'result',
        subtype: 'success',
        duration_ms: 1200,
        usage: {
          input_tokens: 12_000,
          cache_creation_input_tokens: 3_000,
          cache_read_input_tokens: 25_000,
          output_tokens: 1_500,
        },
      } as unknown as SDKMessage,
      now,
      idUret,
    );

    expect(r.bitti?.baglam).toEqual({
      kullanilan: 41_500,
      alanlar: {
        girdi: 12_000,
        onbellekOkuma: 25_000,
        onbellekYazma: 3_000,
        cikti: 1_500,
      },
    });
    expect(r.bitti?.baglam?.pencere).toBeUndefined();
    expect(r.bitti?.baglam?.ozetlemeEsigi).toBeUndefined();

    // autoCompactThreshold verildiğinde ozetlemeEsigi olarak aktarılır.
    const rEsikli = sdkMesajCevir(
      durum,
      {
        type: 'result',
        subtype: 'success',
        duration_ms: 1000,
        autoCompactThreshold: 165_000,
        usage: { input_tokens: 10_000, output_tokens: 500 },
        modelUsage: {
          'claude-opus-5-5': {
            inputTokens: 10_000,
            outputTokens: 500,
            cacheReadInputTokens: 0,
            cacheCreationInputTokens: 0,
            webSearchRequests: 0,
            costUSD: 0.02,
            contextWindow: 200_000,
            maxOutputTokens: 32_000,
          },
        },
      } as unknown as SDKMessage,
      now,
      idUret,
    );
    expect(rEsikli.bitti?.baglam).toEqual({
      kullanilan: 10_500,
      pencere: 200_000,
      alanlar: { girdi: 10_000, cikti: 500 },
      ozetlemeEsigi: 165_000,
    });
  });
});
