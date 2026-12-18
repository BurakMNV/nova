import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { codexSunuculari, envanterBul, envanterOnbellegi, envanterOzeti, projeAdi } from '../src/server/arac-erisim.ts';

const EV = path.resolve('/ev');
function dosyalar(icerik: Record<string, string>) {
  return async (yol: string) => icerik[path.resolve(yol)];
}

describe('araç envanteri', () => {
  it('Codex config.toml içinden yalnız ad, url ve enabled okur', () => {
    const toml = [
      '[mcp_servers.meta-ads]', 'url = "https://mcp.facebook.com/ads"', 'bearer_token_env_var = "GIZLI"',
      '[mcp_servers."notion"]', "url = 'https://mcp.notion.com/mcp'", 'enabled = false',
      '[profiles.x]', 'url = "https://baska.example"',
    ].join('\n');
    expect(codexSunuculari(toml)).toEqual([
      { ad: 'meta-ads', url: 'https://mcp.facebook.com/ads', etkin: true },
      { ad: 'notion', url: 'https://mcp.notion.com/mcp', etkin: false },
    ]);
  });

  it('üç ajanın genel ve proje sunucularını listeler, kapalıları atlar, sır taşımaz', async () => {
    const proje = path.resolve('/isler/reklam');
    const oku = dosyalar({
      [path.join(EV, '.codex', 'config.toml')]: '[mcp_servers.meta]\nurl = "https://mcp.facebook.com/ads"\n[mcp_servers.kapali]\nurl = "https://x.example"\nenabled = false',
      [path.join(EV, '.claude.json')]: JSON.stringify({
        mcpServers: { gmail: { type: 'http', url: 'https://gmail.mcp.example/mcp', headers: { Authorization: 'Bearer GIZLI' } } },
        projects: { [proje]: { mcpServers: { hubspot: { command: 'npx', args: ['hubspot-mcp'], env: { TOKEN: 'GIZLI' } } } }, 'goreli/yol': { mcpServers: { x: {} } } },
      }),
      [path.join(proje, '.mcp.json')]: JSON.stringify({ mcpServers: { figma: { url: 'https://mcp.figma.com/mcp' }, eski: { url: 'https://e.example', disabled: true } } }),
      [path.join(EV, '.gemini', 'settings.json')]: JSON.stringify({ mcpServers: { drive: { httpUrl: 'https://drive.example/mcp' } } }),
    });
    const envanter = await envanterBul({ ev: EV, oku });
    expect(envanter).toEqual([
      { ajan: 'codex', kapsam: 'genel', ad: 'meta', host: 'mcp.facebook.com' },
      { ajan: 'claude', kapsam: 'genel', ad: 'gmail', host: 'gmail.mcp.example' },
      { ajan: 'claude', kapsam: 'proje', projeYolu: proje, ad: 'hubspot' },
      { ajan: 'claude', kapsam: 'proje', projeYolu: proje, ad: 'figma', host: 'mcp.figma.com' },
      { ajan: 'gemini', kapsam: 'genel', ad: 'drive', host: 'drive.example' },
    ]);
    expect(JSON.stringify(envanter)).not.toContain('GIZLI');
    expect(envanterOzeti(envanter)).toBe('Codex (genel) · Claude (genel, 1 proje) · Gemini (genel)');
    expect(projeAdi(proje)).toBe('reklam');
    expect(envanterOzeti([])).toBe('Hiçbir ajanda tanımlı değil.');
  });

  it('dosya yoksa ya da bozuksa boş liste döner, önbellek 30 sn tutar', async () => {
    expect(await envanterBul({ ev: EV, oku: async () => '{bozuk' })).toEqual([]);
    let sayac = 0;
    const oku = envanterOnbellegi(async () => { sayac += 1; return []; });
    await oku(0); await oku(29_000); await oku(31_000);
    expect(sayac).toBe(2);
    const hatali = envanterOnbellegi(async () => { throw new Error('x'); });
    expect(await hatali(0)).toEqual([]);
  });
});
