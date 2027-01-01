import { describe, expect, it } from 'vitest';
import { dinlenenleriAyir, kotaBekleme, kotaGor } from '../src/server/gemini-model.ts';
import { beyinBilgisayarTanimi } from '../src/server/bilgisayar-katalog.ts';
import { KATALOG_DISI } from '../src/server/ekran-gorevi.ts';

const dakikalik = new Error('{"error":{"code":429,"message":"Quota exceeded ... Please retry in 26.28s.","status":"RESOURCE_EXHAUSTED","quotaId":"GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}}');
const gunluk = new Error('{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier","retryDelay":"30s"}}');

describe('ücretsiz Gemini kotası', () => {
  it('dakikalık kotada bekleme süresi okunur; günlükte ve başka hatada beklenmez', () => {
    expect(kotaBekleme(dakikalik)).toBe(26_580);
    expect(kotaBekleme(gunluk)).toBeUndefined();
    expect(kotaBekleme(new Error('503 overloaded'))).toBeUndefined();
  });
  it('kotası dolan model süresi dolana dek sorulmaz, öbürü hemen kullanılır', () => {
    kotaGor('kucuk-a', dakikalik, 1000); kotaGor('buyuk', gunluk, 1000);
    expect(dinlenenleriAyir(['kucuk-a', 'kucuk-b', 'buyuk'], 2000)).toEqual({ uygun: ['kucuk-b'], bekleMs: 25_580 });
    expect(dinlenenleriAyir(['buyuk'], 2000)).toEqual({ uygun: [], bekleMs: undefined });
    expect(dinlenenleriAyir(['kucuk-a', 'buyuk'], 28_000).uygun).toEqual(['kucuk-a']);
  });
});

it('beyin her eylemin gerçek alanlarını ve seçeneklerini görür', () => {
  const m = beyinBilgisayarTanimi(KATALOG_DISI).description!;
  expect(m).toMatch(/- pencere\(islem=odakla\|.*tam_ekran.*, pencere\?\)/);
  expect(m).toContain('medya(islem=oynat|');
  expect(m).not.toMatch(/- (?:tikla|ekranda_yap)\(/);
});
