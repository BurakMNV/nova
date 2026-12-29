import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const main = readFileSync(new URL('./main.js', import.meta.url), 'utf8');

test('bildirim izni istek ve denetim yollarında panel kökeniyle sınırlı', () => {
  const handler = {};
  const defaultSession = {
    setPermissionRequestHandler: (fn) => { handler.request = fn; },
    setPermissionCheckHandler: (fn) => { handler.check = fn; },
  };
  const origin = 'http://127.0.0.1:4777';
  const izinler = main.slice(main.indexOf('function izinleriAyarla('));
  runInNewContext([
    main.match(/const IZINLI_IZINLER = [^\r\n]+/u)[0],
    main.slice(main.indexOf('function kokeneCevir('), main.indexOf('function disBaglantiAc(')),
    izinler.slice(0, izinler.indexOf('\n}') + 2),
    'izinleriAyarla();',
  ].join('\n'), { session: { defaultSession }, HEDEF_KOKEN: origin, URL });

  const panel = { getURL: () => `${origin}/?demo=1` };
  for (const [url, beklenen] of [[`${origin}/`, true], ['https://example.invalid', false], ['http://localhost:4777', false], ['geçersiz', false]]) {
    handler.request(panel, 'notifications', (izin) => assert.equal(izin, beklenen), { requestingUrl: url });
    assert.equal(handler.check(panel, 'notifications', url), beklenen);
  }
  assert.equal(handler.check(panel, 'geolocation', origin), false);
});
