// Araç envanteri: hangi ajanda (Codex, Claude, Gemini) hangi MCP bağlantısı tanımlı?
// Yalnız yerel ayar dosyalarını okur; ağa istek atmaz, belirteç, başlık veya ortam
// değişkeni okumaz. Sonuçta yalnız sunucu adı, adresin alan adı ve proje klasörü durur.
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { agYoluMu } from './klasor.ts';

export type ErisimAjani = 'codex' | 'claude' | 'gemini';

export interface Sunucu {
  ajan: ErisimAjani;
  kapsam: 'genel' | 'proje';
  /** MCP sunucusunun ajan ayarındaki adı. */
  ad: string;
  /** Uzak sunucuysa adresin alan adı; yerel (komutla çalışan) sunucuda boş. */
  host?: string;
  /** Proje kapsamındaysa tam klasör yolu (yalnız sunucu içinde kullanılır, dışarı verilmez). */
  projeYolu?: string;
}

export const AJAN_ADI: Record<ErisimAjani, string> = { codex: 'Codex', claude: 'Claude', gemini: 'Gemini' };
const PROJE_SINIRI = 60;
const SUNUCU_SINIRI = 200;

function hostAl(ham: unknown): string | undefined {
  if (typeof ham !== 'string' || ham.length > 500) return undefined;
  try {
    const u = new URL(ham);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.hostname.toLowerCase() : undefined;
  } catch {
    return undefined;
  }
}

/** Codex config.toml içindeki `[mcp_servers.<ad>]` bölümlerinden yalnız url ve enabled okunur. */
export function codexSunuculari(toml: string): { ad: string; url?: string; etkin: boolean }[] {
  const sonuc: { ad: string; url?: string; etkin: boolean }[] = [];
  let aktif: { ad: string; url?: string; etkin: boolean } | undefined;
  for (const hamSatir of toml.replace(/\r\n/g, '\n').split('\n')) {
    const satir = hamSatir.replace(/^﻿/, '').trim();
    if (satir.startsWith('[')) {
      const bolum = /^\[\s*mcp_servers\.(?:"([^"]+)"|'([^']+)'|([A-Za-z0-9_-]+))\s*\]$/.exec(satir);
      aktif = bolum ? { ad: bolum[1] ?? bolum[2] ?? bolum[3]!, etkin: true } : undefined;
      if (aktif) sonuc.push(aktif);
      continue;
    }
    if (!aktif) continue;
    const url = /^url\s*=\s*(?:"([^"]*)"|'([^']*)')\s*(?:#.*)?$/.exec(satir);
    if (url) aktif.url = url[1] ?? url[2];
    const etkin = /^enabled\s*=\s*(true|false)\s*(?:#.*)?$/.exec(satir);
    if (etkin) aktif.etkin = etkin[1] === 'true';
  }
  return sonuc;
}

function jsonSunuculari(veri: unknown): { ad: string; host?: string }[] {
  if (!veri || typeof veri !== 'object') return [];
  const sunucular = (veri as Record<string, unknown>).mcpServers;
  if (!sunucular || typeof sunucular !== 'object') return [];
  const sonuc: { ad: string; host?: string }[] = [];
  for (const [ad, s] of Object.entries(sunucular as Record<string, unknown>)) {
    const n = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
    if (n.disabled === true || n.enabled === false) continue;
    const host = hostAl(n.url ?? n.httpUrl);
    sonuc.push({ ad, ...(host ? { host } : {}) });
  }
  return sonuc;
}

function jsonCoz(metin: string | undefined): unknown {
  if (!metin) return undefined;
  try { return JSON.parse(metin.replace(/^﻿/, '')); } catch { return undefined; }
}

export type DosyaOku = (yol: string) => Promise<string | undefined>;
const varsayilanOku: DosyaOku = (yol) => readFile(yol, 'utf8').catch(() => undefined);

/** Üç ajanın genel ve proje ayarlarındaki etkin MCP sunucularını listeler. */
export async function envanterBul(
  { ev = homedir(), oku = varsayilanOku }: { ev?: string; oku?: DosyaOku } = {},
): Promise<Sunucu[]> {
  const bulunan: Sunucu[] = [];
  const ekle = (s: Sunucu) => { if (bulunan.length < SUNUCU_SINIRI) bulunan.push(s); };

  const codex = await oku(path.join(ev, '.codex', 'config.toml'));
  for (const s of codex ? codexSunuculari(codex) : []) {
    if (!s.etkin) continue;
    const host = hostAl(s.url);
    ekle({ ajan: 'codex', kapsam: 'genel', ad: s.ad, ...(host ? { host } : {}) });
  }

  const claude = jsonCoz(await oku(path.join(ev, '.claude.json')));
  for (const s of jsonSunuculari(claude)) ekle({ ajan: 'claude', kapsam: 'genel', ...s });
  const projeler = claude && typeof claude === 'object' ? (claude as Record<string, unknown>).projects : undefined;
  if (projeler && typeof projeler === 'object') {
    for (const [yol, ayar] of Object.entries(projeler as Record<string, unknown>).slice(0, PROJE_SINIRI)) {
      if (agYoluMu(yol)) continue; // Ağdaki bilgisayara bağlanma.
      if (!path.isAbsolute(yol) && !/^[A-Za-z]:[\\/]/.test(yol)) continue;
      const projeDosyasi = jsonCoz(await oku(path.join(yol, '.mcp.json')));
      const gorulen = new Set<string>();
      for (const s of [...jsonSunuculari(ayar), ...jsonSunuculari(projeDosyasi)]) {
        if (gorulen.has(s.ad)) continue;
        gorulen.add(s.ad);
        ekle({ ajan: 'claude', kapsam: 'proje', projeYolu: yol, ...s });
      }
    }
  }

  const gemini = jsonCoz(await oku(path.join(ev, '.gemini', 'settings.json')));
  for (const s of jsonSunuculari(gemini)) ekle({ ajan: 'gemini', kapsam: 'genel', ...s });
  return bulunan;
}

/** Proje yolundan yalnız klasör adı (dışarı tam yol verilmez). */
export function projeAdi(yol: string): string {
  return yol.split(/[\\/]/).filter(Boolean).pop() ?? 'proje';
}

export function envanterOzeti(sunucular: readonly Sunucu[]): string {
  if (!sunucular.length) return 'Hiçbir ajanda tanımlı değil.';
  const parcalar: string[] = [];
  for (const ajan of ['codex', 'claude', 'gemini'] as const) {
    const kendi = sunucular.filter((s) => s.ajan === ajan);
    if (!kendi.length) continue;
    const projeler = new Set(kendi.filter((s) => s.kapsam === 'proje').map((s) => s.projeYolu));
    const genel = kendi.some((s) => s.kapsam === 'genel');
    parcalar.push(AJAN_ADI[ajan] + ' (' + [genel ? 'genel' : '', projeler.size ? projeler.size + ' proje' : '']
      .filter(Boolean).join(', ') + ')');
  }
  return parcalar.join(' · ');
}

/** Kısa ömürlü önbellek: her komutta ayar dosyalarını yeniden okumamak için. */
export function envanterOnbellegi(bul: () => Promise<Sunucu[]> = () => envanterBul(), sureMs = 30_000) {
  let kayit: { zaman: number; veri: Promise<Sunucu[]> } | undefined;
  return (simdi = Date.now()): Promise<Sunucu[]> => {
    if (kayit && simdi - kayit.zaman < sureMs) return kayit.veri;
    const veri = bul().catch(() => [] as Sunucu[]);
    kayit = { zaman: simdi, veri };
    return veri;
  };
}
