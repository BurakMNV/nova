import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { onTestFinished } from 'vitest';

export function geciciKlasor(onek: string) {
  const klasor = mkdtempSync(path.join(tmpdir(), onek));
  onTestFinished(() => rmSync(klasor, { recursive: true, force: true, maxRetries: 10 }));
  return klasor;
}
