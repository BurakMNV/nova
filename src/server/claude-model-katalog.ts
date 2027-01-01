import { existsSync } from 'node:fs';
import path from 'node:path';
import { query, type ModelInfo } from '@anthropic-ai/claude-agent-sdk';
import { claudeOrtami, findTools } from './runner/env.ts';

/** The user's own Claude Code; on Windows the npm shim (.cmd) cannot be spawned, so return the program behind it. */
export function kuruluClaude(yol = findTools(undefined, ['claude']).claude): string | undefined {
  if (!yol || !/\.(?:cmd|bat)$/i.test(yol)) return yol ?? undefined;
  const exe = path.join(path.dirname(yol), 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
  return existsSync(exe) ? exe : undefined;
}

/** Read one Claude Code program's model catalogue without submitting a user turn. */
async function katalogSor(program?: string): Promise<ModelInfo[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  const prompt = (async function* () {
    await new Promise<void>((resolve) => controller.signal.addEventListener('abort', () => resolve(), { once: true }));
  })();
  const session = query({
    prompt,
    options: {
      abortController: controller, env: claudeOrtami(), persistSession: false, tools: [], settingSources: [], maxTurns: 1,
      ...(program ? { pathToClaudeCodeExecutable: program } : {}),
    },
  });
  try {
    return await session.supportedModels();
  } finally {
    clearTimeout(timer);
    controller.abort();
    session.close();
  }
}

/**
 * The catalogue is baked into each Claude Code build. The one bundled with Nova is as old as the Nova
 * release; the user's own copy updates itself. Ask both, so a new model appears without a Nova update.
 */
export async function claudeKatalogOku(): Promise<ModelInfo[]> {
  const kurulu = kuruluClaude();
  const sonuclar = await Promise.allSettled([katalogSor(), ...(kurulu ? [katalogSor(kurulu)] : [])]);
  return sonuclar.flatMap((s) => s.status === 'fulfilled' ? s.value : []);
}
