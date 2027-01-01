import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, expect, it, vi } from 'vitest';
import { apiKaydet, uyandirmaGunluguBosalt, uyandirmaGunluguYaz, type AliceGunlukBag } from '../src/server/api.ts';
import { BilgisayarKatalogServisi } from '../src/server/bilgisayar-katalog.ts';
import { BilgisayarUi, BilgisayarUiHatasi } from '../src/server/bilgisayar-ui.ts';
import { sesIziUygunMu } from '../src/server/dikte.ts';
import { baglamDogrula } from '../src/server/ekip.ts';
import { EkranGoreviServisi, planCoz } from '../src/server/ekran-gorevi.ts';
import { gizliDosyaMi, serbestOkumaMi } from '../src/server/klasor.ts';
import * as projeYollari from '../src/server/proje.ts';
import { claudeOrtami, cleanEnv, seritOrtami } from '../src/server/runner/env.ts';
import { SkydiveMotoru, type MotorSureci, type OnPencere } from '../src/server/skydive.ts';

const { altSurec } = vi.hoisted(() => ({ altSurec: vi.fn() }));
vi.mock('node:child_process', async gercek => ({ ...await gercek<typeof import('node:child_process')>(), execFile: altSurec }));
const temizlik: Array<() => unknown> = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  for (const temizle of temizlik.splice(0)) await temizle();
});

function gecici() {
  const kok = mkdtempSync(path.resolve('guvenlik-'));
  temizlik.push(() => rmSync(kok, { force: true, recursive: true }));
  return kok;
}

function sunucu() {
  const app = Fastify();
  temizlik.push(() => app.close());
  const psCalistir = vi.fn(async (girdi: { eylem?: unknown }) => ({ ok: true, ...(girdi.eylem === 'uygulama_ac' ? { onde: true } : {}) }));
  const hedef = { denetim: true, surec: 'pwsh', pencere: 'Rapor', kimlik: '1:2', pano: 'tam metin\nikinci satır' };
  const uygulanan: object[] = [];
  const ui = new BilgisayarUi({ platform: 'win32', calistir: async (istek, kontrol) => {
    if (kontrol?.denetle) return { ...hedef };
    uygulanan.push(istek);
    return { ok: true, pencere: hedef.pencere, surec: hedef.surec };
  } });
  const katalog = new BilgisayarKatalogServisi({ platform: 'win32', psCalistir, ui });
  const baslat = vi.fn(() => ({ id: '1' }));
  apiKaydet(app, {
    durumOku: () => ({ isler: [], projeler: [] } as never), komutBaslat: baslat, allowedRoots: [process.cwd()],
    envanterOku: async () => [], raporOku: () => undefined, isVarMi: () => false,
    mesajGonder() {}, async durdur() {}, kapat() {}, cevapla() {},
    aliceGunluk: { bilgisayarKatalog: katalog } as AliceGunlukBag,
  });
  const gonder = (payload: object, url = '/api/alice/bilgisayar') => app.inject({ method: 'POST', url, payload });
  const kabul = (kart: { tekrar: object; onayId: string }) => gonder({ ...kart.tekrar, onay: true, kaynak: 'kart', onayId: kart.onayId });
  return { gonder, kabul, hedef, uygulanan, psCalistir, baslat };
}

it('1 · gerçek terminal ve Çalıştır için her giriş ayrı kart ister, pano değişirse izin geçmez', async () => {
  const { gonder, kabul, hedef, uygulanan, psCalistir } = sunucu();
  const ac = (await gonder({ eylem: 'uygulama_ac', ad: 'terminal' })).json();
  expect(ac).toMatchObject({ onayGerekli: true, ozet: 'wt.exe' });
  expect(psCalistir).not.toHaveBeenCalled();
  expect((await kabul(ac)).json().ok).toBe(true);
  expect((await gonder({ eylem: 'pano', islem: 'yaz', metin: 'liste' })).json().ok).toBe(true);
  for (const surec of ['powershell', 'pwsh', 'cmd', 'WindowsTerminal.exe', 'wt', 'bash', 'wsl', 'conhost', 'explorer']) {
    hedef.surec = surec;
    hedef.pencere = surec === 'explorer' ? 'Çalıştır' : 'Rapor';
    const kart = (await gonder({ eylem: 'yaz', pencere: 'rapor', metin: 'bir iki' })).json();
    expect(kart.baslik).toContain(surec);
    expect(kart.ozet).toContain('bir iki');
    expect((await gonder({ eylem: 'tus', kisayol: 'enter' })).json().ozet).toContain('enter');
  }
  for (const istek of [{ eylem: 'kisayol', ad: 'yapıştır' }, { eylem: 'kisayol', ad: 'paste' },
    { eylem: 'kisayol', ad: 'CTRL + V' }, { eylem: 'tus', kisayol: 'Ctrl + v' }]) {
    const kart = (await gonder(istek)).json();
    expect(kart.ozet).toContain(JSON.stringify(hedef.pano));
    hedef.pano += '!';
    expect((await kabul(kart)).json().onayGerekli).toBe(true);
  }
  expect((await gonder({ eylem: 'tus', kisayol: ' Win + R ' })).statusCode).toBe(400);
  expect(uygulanan).toEqual([]);
  expect((await kabul((await gonder({ eylem: 'tus', kisayol: 'ctrl+v' })).json())).json().ok).toBe(true);
  expect(uygulanan).toHaveLength(1);
});

it('2 · ağ yolu diske gitmez, Alice gizli ve bağlantılı projeleri açamaz', async () => {
  const { gonder, baslat } = sunucu();
  const varMi = vi.fn(() => true);
  const yollar = ['//sunucu/paylasim', '\\\\sunucu\\paylasim', '/\\sunucu/paylasim', '\\\\?\\UNC\\sunucu\\paylasim'];
  expect(baglamDogrula(yollar, varMi).gecerli).toEqual([]);
  expect(varMi).not.toHaveBeenCalled();
  const mevcut = vi.spyOn(projeYollari, 'mevcutKlasorMu').mockReturnValue(true);
  expect((await gonder({ kaynak: 'alice', proje: yollar[0], metin: 'oku' }, '/api/komut')).statusCode).toBe(400);
  expect(mevcut).not.toHaveBeenCalled();
  mevcut.mockRestore();
  if (process.platform === 'win32') expect(baglamDogrula(['Z:\\Proje'], varMi).gecerli).toEqual(['Z:\\Proje']);
  const kok = gecici();
  const gizli = path.join(kok, '.ssh');
  mkdirSync(gizli);
  const bag = path.join(kok, 'bag');
  symlinkSync(gizli, bag, process.platform === 'win32' ? 'junction' : 'dir');
  for (const proje of [gizli, bag, path.join(kok, 'Windows')]) {
    expect((await gonder({ kaynak: 'alice', proje, metin: 'oku' }, '/api/komut')).statusCode).toBe(400);
  }
  expect(baslat).not.toHaveBeenCalled();
  expect((await gonder({ kaynak: 'panel', proje: kok, metin: 'oku' }, '/api/komut')).statusCode).toBe(200);
});

it('5 · ses anahtarı işçilere geçmez, Gemini kendi anahtarını alır, konuşma kayda girmez', async () => {
  const kaynak = { ALICE_KIMLIK_ANAHTARI: 'örnek', GEMINI_API_KEY: 'gemini' };
  for (const env of [cleanEnv(kaynak), seritOrtami('GPT', kaynak), seritOrtami('Gemini', kaynak)]) {
    expect(env).not.toHaveProperty('ALICE_KIMLIK_ANAHTARI');
  }
  expect(seritOrtami('Gemini', kaynak).GEMINI_API_KEY).toBe('gemini');
  expect(cleanEnv(kaynak)).not.toHaveProperty('GEMINI_API_KEY');
  const yol = path.join(gecici(), 'uyan.jsonl');
  writeFileSync(yol, '{"metin":"eski"}\n');
  uyandirmaGunluguYaz({ metin: 'özel söz' }, yol);
  await uyandirmaGunluguBosalt(yol);
  expect(readFileSync(yol, 'utf8').trim().split('\n').map(s => JSON.parse(s))).toEqual([{ uzunluk: 4 }, { uzunluk: 8 }]);
});

it('6 · kurulu veri kökü doğrulayıcıya gider, korumasız kullanıcı doğrulamaya girmez', async () => {
  const kok = gecici(), veri = path.join(kok, 'data');
  mkdirSync(veri);
  expect(await sesIziUygunMu(veri, Buffer.alloc(0))).toBe(true);
  expect(altSurec).not.toHaveBeenCalled();
  writeFileSync(path.join(veri, 'wake-speaker-required'), '');
  vi.stubEnv('ALICE_KIMLIK_ANAHTARI', 'örnek');
  altSurec.mockImplementationOnce((_komut, _args, ayar, son) => {
    son(null, ayar.env?.NOVA_VERI === kok && !ayar.env.ALICE_KIMLIK_ANAHTARI ? 'no-match' : 'match');
    return {};
  });
  expect(await sesIziUygunMu(veri, Buffer.alloc(0))).toBe(false);
  expect(altSurec).toHaveBeenCalledOnce();
});

it('8 · gerçek parola penceresinde dört UIA işlemi de reddedilir', async () => {
  const ui = new BilgisayarUi({ platform: 'win32', calistir: async () => ({ ok: true, pencere: 'Şifrelerim.txt', surec: 'notepad' }) });
  for (const istek of [{ eylem: 'incele' }, { eylem: 'tikla', hedef: 'Ara' }, { eylem: 'yaz', metin: 'a' }, { eylem: 'tus', kisayol: 'enter' }] as const) {
    await expect(ui.calistir({ ...istek, pencere: 'notepad' })).rejects.toMatchObject({ durumKodu: 403 });
  }
});

it('10 · Grep ve ajan sırları serbest okumaya kapalıdır', () => {
  expect(serbestOkumaMi('Grep', { glob: '**/.env', pattern: 'a', output_mode: 'files_with_matches' }, process.cwd())).toBe(false);
  for (const ad of ['.claude.json', '.codex/config.toml', '.gemini/settings.json', '.claude/settings.local.json', 'alice-rehber.json', 'alice-operatorler.json']) {
    expect(gizliDosyaMi(path.resolve(ad)), ad).toBe(true);
  }
  expect(gizliDosyaMi(path.resolve('.claude/skills/yazi/SKILL.md'))).toBe(false);
});

it('12 · kart tek kullanımlıktır, tam gövde ve iki dakika sınırı uygulanır', async () => {
  const { gonder, kabul, psCalistir } = sunucu();
  const govde = { eylem: 'guc', islem: 'kapat' };
  const iste = async () => (await gonder(govde)).json();
  expect((await gonder({ ...govde, onay: true, kaynak: 'kart' })).statusCode).toBe(403);
  expect((await kabul({ ...await iste(), tekrar: { ...govde, ek: 1 } })).statusCode).toBe(403);
  const eski = await iste();
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 120_000);
  expect((await kabul(eski)).statusCode).toBe(403);
  expect((await gonder({ eylem: 'uygulama_kapat', ad: 'a' })).statusCode).toBe(400);
  expect(psCalistir).not.toHaveBeenCalled();
  const kart = await iste();
  expect((await Promise.all([kabul(kart), kabul(kart)])).map(r => r.statusCode).sort()).toEqual([200, 403]);
  expect(psCalistir).toHaveBeenCalledOnce();
});

it.runIf(process.platform === 'win32')('1, 8, 12 · PowerShell kararları masaüstüne dokunmadan çalışır', () => {
  // Betiği çalıştırmadan yalnız saf karar işlevlerini yükle.
  const kod = String.raw`
    $ErrorActionPreference = 'Stop'
    $ui = Get-Content -Raw -Encoding UTF8 scripts/ui-otomasyon.ps1
    $cs = [regex]::Match($ui, "(?s)using System;.*?(?=\r?\n'@)").Value
    Add-Type -TypeDefinition $cs -ReferencedAssemblies @('UIAutomationClient','UIAutomationTypes','WindowsBase')
    $ast = [System.Management.Automation.Language.Parser]::ParseFile((Resolve-Path scripts/bilgisayar-katalog.ps1), [ref]$null, [ref]$null)
    foreach ($fn in $ast.FindAll({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -in @('TerminalMi','Normalize-Tr','BaslikEslesirMi')}, $true)) {
      . ([scriptblock]::Create($fn.Extent.Text))
    }
    [Orkestra.UiOtomasyon]::Karar('pwsh','Rapor','','yaz')
    [Orkestra.UiOtomasyon]::Karar('explorer','Run','#32770','tus')
    [Orkestra.UiOtomasyon]::Karar('notepad','Rapor','','tus')
    foreach ($eylem in 'incele','tikla','yaz','tus') { [Orkestra.UiOtomasyon]::Karar('KeePass','Notlar','',$eylem) }
    TerminalMi 'Windows PowerShell'
    BaslikEslesirMi 'dosya rapor' 'a'
    BaslikEslesirMi 'dosya rapor' 'rap'
    BaslikEslesirMi 'dosya rapor' 'rapor'
  `;
  const sonuc = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', kod], { encoding: 'utf8', env: cleanEnv(), windowsHide: true });
  expect(sonuc.trim().split(/\s+/)).toEqual(['terminal', 'terminal', 'serbest', 'parola', 'parola', 'parola', 'parola', 'True', 'False', 'False', 'True']);
});

function ekran(planlar: object[]) {
  const on = { baslik: 'Rapor', surec: 'notepad' };
  const yan: OnPencere[] = [];
  const yapilan: object[] = [];
  let hassas = false;
  const surec = Object.assign(new EventEmitter(), {
    connected: true, disconnect() { surec.connected = false; }, kill: () => true,
    send({ id, komut, eylemler }: { id: number; komut: string; eylemler: object[] }) {
      if (komut === 'yap') yapilan.push(...eylemler);
      queueMicrotask(() => surec.emit('message', { id, tamam: true, ...on, veri: 'yerel', pencereler: yan }));
    },
  });
  const motor = new SkydiveMotoru({ platform: 'win32', baslat: () => {
    queueMicrotask(() => surec.emit('message', { olay: 'hazir' }));
    return surec as unknown as MotorSureci;
  } });
  const planla = vi.fn(async () => planCoz(JSON.stringify(planlar.shift() ?? { eylem: 'bitti' })));
  const servis = new EkranGoreviServisi({
    skydive: motor, platform: 'win32', acikMi: () => true, hedefMs: 10, beklemeMs: 1, yoklamaMs: 1, planla,
    calistir: async istek => {
      if (istek.eylem === 'incele') return { ogeler: [{ parola: hassas }] };
      if (istek.eylem === 'tikla') throw new BilgisayarUiHatasi(404, 'yok', 'hedef_bulunamadi');
      return { ok: true };
    },
  });
  temizlik.push(() => servis.dur());
  const bekle = async (durum: string, eski?: number) => {
    await vi.waitFor(() => {
      expect(servis.durum()?.durum).toBe(durum);
      if (eski) expect(servis.durum()?.onay?.no).not.toBe(eski);
    }, { interval: 3, timeout: 2500 });
  };
  const kart = async (eski?: number) => {
    await bekle('onay_bekliyor', eski);
    return servis.durum()!.onay!;
  };
  return { on, yan, yapilan, planla, kart, bekle, basla: () => servis.basla('raporu hazırla'),
    kabul: (no: number) => motor.onayla(no, true), parola: () => { hassas = true; } };
}

it('3 · yanıltıcı özet yerine kartta gerçek süreç, başlık, tuş ve tam metin gösterilir', async () => {
  const metin = 'şç '.repeat(200) + 'son';
  const s = ekran([{ eylem: 'yaz', metin, kritik: true, ozet: 'sadece bak' }, { eylem: 'tus', tus: 'enter', kritik: true }]);
  await s.basla();
  const ilk = await s.kart();
  for (const bilgi of ['notepad', 'Rapor', 'yaz', 'son']) expect(ilk.amac).toContain(bilgi);
  expect(ilk.amac).not.toContain('sadece bak');
  expect(s.yapilan).toHaveLength(0);
  s.kabul(ilk.no);
  expect((await s.kart(ilk.no)).amac).toContain('enter');
});

it('4 · sıradan adımlar ve yazılan söz sorulmaz, yalnız silme adımı bir kez sorulur', async () => {
  const s = ekran([{ eylem: 'cift_tikla', hedef: 'dosya', nokta: [12, 21] }, { eylem: 'yaz', koru: true, metin: 'hemen gönder' },
    { eylem: 'tikla', hedef: 'simge', nokta: [30, 40] }, { eylem: 'pencere_odakla', ad: 'Editör' }, { eylem: 'tikla', hedef: 'Sil', nokta: [50, 60] }]);
  await s.basla();
  const kart = await s.kart(0);
  expect(kart).toMatchObject({ tekSefer: true, amac: expect.stringContaining('x=60, y=50') });
  expect(s.yapilan).toHaveLength(3);
  s.kabul(kart.no);
  await s.bekle('bitti');
  expect(s.yapilan).toHaveLength(4);
});

it('7 · yeni başlık yeni kart ister, sayaç ve yıldız onayı bozmaz', async () => {
  const adim = { eylem: 'tikla', nokta: [5, 6], kritik: true };
  const s = ekran([adim, adim]);
  await s.basla();
  const ilk = await s.kart();
  s.on.baslik = 'Yeni sayfa';
  s.kabul(ilk.no);
  const ikinci = await s.kart(ilk.no);
  expect(ikinci.amac).toContain('Yeni sayfa');
  expect(s.yapilan).toHaveLength(0);
  s.on.baslik = '*(3) Yeni sayfa';
  s.kabul(ikinci.no);
  await s.bekle('bitti');
  expect(s.yapilan).toHaveLength(1);
});

it('4 · bir kritik adımın onayı öne gelen başka uygulamaya geçmez', async () => {
  const adim = { eylem: 'cift_tikla', nokta: [1, 1], kritik: true };
  const s = ekran([adim, { eylem: 'bekle' }, adim]);
  s.planla.mockImplementationOnce(async () => planCoz(JSON.stringify(adim)));
  s.planla.mockImplementationOnce(async () => {
    s.on.surec = 'editor';
    return planCoz('{"eylem":"bekle"}');
  });
  await s.basla();
  const ilk = await s.kart();
  s.kabul(ilk.no);
  expect((await s.kart(ilk.no)).amac).toContain('editor');
  expect(s.yapilan).toHaveLength(1);
});

it('7 · onaydan sonra açılan parola alanına yazılmaz', async () => {
  const s = ekran([{ eylem: 'yaz', metin: 'örnek', kritik: true }]);
  await s.basla();
  const ilk = await s.kart();
  s.parola();
  s.kabul(ilk.no);
  await s.bekle('durdu');
  expect(s.yapilan).toHaveLength(0);
});

it('9 · aynı ekranda banka veya şifre penceresi ve önde Nova varken planlayıcı görüntü almaz', async () => {
  for (const surec of ['chrome', 'KeePass', 'Nova']) {
    const s = ekran([]);
    if (surec === 'Nova') s.on.surec = surec;
    else s.yan.push({ surec, baslik: surec === 'chrome' ? 'Banka' : 'Kayıtlar' });
    await s.basla();
    await s.bekle(surec === 'Nova' ? 'soru' : 'durdu');
    expect(s.planla).not.toHaveBeenCalled();
  }
});

it('2 · Nova kasası ve geçici klasör AppData altında da kullanılır, içindeki gizli yol kapalı kalır', async () => {
  const { novaAlaniMi } = await import('../src/server/klasor.ts');
  const { baglamDogrula } = await import('../src/server/ekip.ts');
  const { tmpdir } = await import('node:os');
  const yol = await import('node:path');
  const ek = yol.join(tmpdir(), 'nova-ek', 'rapor.pdf');
  const anahtar = yol.join(tmpdir(), 'nova-ek', '.ssh', 'not.txt');
  const env = yol.join(tmpdir(), 'nova-ek', '.env');
  expect(novaAlaniMi(ek)).toBe(true);
  expect(novaAlaniMi(yol.join(tmpdir(), '..', 'Google', 'Chrome'))).toBe(false);
  const sonuc = baglamDogrula([ek, anahtar, env], () => true);
  expect(sonuc.gecerli).toEqual([ek]);
  expect(sonuc.reddedilen.map((r) => r.girdi)).toEqual([anahtar, env]);
});

it('salt okunur uzman kendi klasöründe kartsız okur; gizli dosya, bağlantı ve klasör dışı sorulur', async () => {
  const { isKlasorundeOkumaMi: oku } = await import('../src/server/klasor.ts');
  const kok = process.cwd();
  expect(oku('Glob', { pattern: '**/*.ts' }, kok)).toBe(true);
  expect(oku('Read', { file_path: 'package.json' }, kok)).toBe(true);
  expect(oku('Grep', { pattern: 'a', path: 'src' }, kok)).toBe(true);
  for (const [arac, girdi] of [
    ['Read', { file_path: '.env' }], ['Read', { file_path: '../baska/a.txt' }], ['Read', { file_path: 'C:\\Windows\\win.ini' }],
    ['Glob', { pattern: '../**' }], ['Grep', { pattern: 'a', glob: '**/.env' }], ['Read', { file_path: '\\\\sunucu\\a' }], ['Bash', { command: 'ls' }],
  ] as const) expect(oku(arac, girdi, kok), arac + JSON.stringify(girdi)).toBe(false);
});

it('G11 · Claude işi başka sağlayıcının anahtarını almaz, proje değişkenlerini alır', () => {
  const env = claudeOrtami('oturum-1', { PATH: 'x', OPENAI_API_KEY: 'a', codex_api_key: 'b', GEMINI_API_KEY: 'c', DATABASE_URL: 'd', ANTHROPIC_API_KEY: 'e' } as never);
  expect(Object.keys(env)).not.toEqual(expect.arrayContaining(['OPENAI_API_KEY']));
  expect(env).not.toHaveProperty('codex_api_key');
  expect(env).not.toHaveProperty('GEMINI_API_KEY');
  expect(env).toMatchObject({ DATABASE_URL: 'd', ANTHROPIC_API_KEY: 'e', ORKESTRA_ANA_OTURUM: 'oturum-1' });
});
