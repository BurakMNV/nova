import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Token sunucu yeniden başlayınca da aynı kalmalı: yoksa açık panel eski token'la
 * bağlanmaya çalışır, 403 alır ve sayfa yenilenene dek "bağlantı koptu" der (10 Ara).
 * Dosya yalnız yerel data/ klasöründe durur (gitignore).
 */
function kaliciToken(dosya: string | undefined): string {
  if (dosya) {
    try {
      const eski = readFileSync(dosya, 'utf8').trim();
      if (/^[A-Za-z0-9_-]{32,}$/.test(eski)) return eski;
    } catch { /* ilk açılış */ }
  }
  const yeni = randomBytes(24).toString('base64url');
  if (dosya) {
    try {
      mkdirSync(path.dirname(dosya), { recursive: true });
      writeFileSync(dosya, yeni, { encoding: 'utf8', mode: 0o600 });
    } catch { /* yazılamazsa bu açılışlık token yeter */ }
  }
  return yeni;
}

/**
 * Panel Claude'u bypass izinle çalıştırabiliyor. Başka bir web sayfası (ya da
 * DNS rebinding ile kendini 127.0.0.1 gösteren bir alan adı) panele istek
 * atabilseydi makinede komut çalıştırabilirdi. Üç kat koruma:
 *  1. Sunucu yalnızca 127.0.0.1'e bağlanır (index.ts).
 *  2. Host başlığı yalnızca 127.0.0.1:<port> / localhost:<port> olabilir.
 *  3. Durum değiştiren her istek ve her WebSocket, açılışta üretilen token'ı taşır;
 *     token yalnızca aynı kökenden okunabilen ana sayfaya gömülür.
 */
export function createGuard(port: number, tokenDosyasi?: string) {
  const token = kaliciToken(tokenDosyasi);
  const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const allowedOrigins = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);

  return {
    token,
    hostOk(host: string | undefined): boolean {
      return !!host && allowedHosts.has(host.toLowerCase());
    },
    /** Origin yoksa (tarayıcı dışı yerel istemci) kabul; varsa yalnızca kendi kökenimiz. */
    originOk(origin: string | undefined): boolean {
      return origin === undefined || allowedOrigins.has(origin.toLowerCase());
    },
    tokenOk(candidate: string | undefined): boolean {
      if (!candidate) return false;
      const a = Buffer.from(candidate);
      const b = Buffer.from(token);
      return a.length === b.length && timingSafeEqual(a, b);
    },
  };
}

export type Guard = ReturnType<typeof createGuard>;
