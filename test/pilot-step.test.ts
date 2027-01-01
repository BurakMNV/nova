import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';

it('acknowledges complete UI steps early, skips duplicates and halts after approval', async () => {
  const source = readFileSync(new URL('../public/alice.js', import.meta.url), 'utf8');
  const body = source.slice(source.indexOf('  async function araclariYanitla('), source.indexOf('  function canliMesaj('));
  const kayit = { iptalAraclar: new Set(), aracCalisiyor: false };
  const tur = {};
  const send = vi.fn(() => true);
  const kureYaz = vi.fn();
  const execute = vi.fn()
    .mockImplementationOnce(async () => ({ ok: true }))
    .mockImplementationOnce(async () => {
      expect(send).toHaveBeenCalledTimes(1);
      return { onayBekliyor: true };
    });
  const run = runInNewContext(body + '\naraclariYanitla', {
    PILOT_UI_EYLEMLERI: new Set(['tikla', 'yaz', 'tus']),
    pilot: { baslat: vi.fn(), iptalEdildi: () => false, signal: () => undefined, bitir: vi.fn() },
    oturum: kayit, kureYaz, aracIlerlemesi: () => '', turGecerli: () => true,
    ilerlemeYaz: vi.fn(), araciCalistir: execute, aracGunluguKaydet: vi.fn(),
    bulutVerisiniMaskele: (value: unknown) => value, yerelSaatlestir: (value: unknown) => value, canliGonder: send, performance,
    adlariDuzelt: (v: unknown) => v, okunusGerek: () => false, OKUNUS_EKI: '', yanitToplamaMs: 0,
  });
  const step = (id: string, eylem: string) => ({ id, name: 'bilgisayar', args: { eylem } });
  await run(kayit, tur, [
    { ...step('partial', 'tikla'), willContinue: true },
    step('one', 'tikla'), step('one', 'tikla'), step('two', 'yaz'), step('three', 'tus'),
  ]);
  expect(execute).toHaveBeenCalledTimes(2);
  expect(send.mock.calls).toHaveLength(2);
  const responses = (send.mock.calls as unknown as Array<[unknown, { toolResponse: { functionResponses: Array<{ id: string; response: unknown }> } }] >)
    .flatMap(([, envelope]) => envelope.toolResponse.functionResponses);
  expect(responses.map(({ id }) => id)).toEqual(['one', 'two', 'three']);
  expect(responses[2]?.response).toMatchObject({ ok: false, iptal: true });
  await run(kayit, tur, [step('four', 'tikla')]);
  expect(execute).toHaveBeenCalledTimes(2);
  expect(kureYaz.mock.calls.filter(([yeni]) => yeni)).toHaveLength(1);
});
