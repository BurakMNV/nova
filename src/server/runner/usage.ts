import { query, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { claudeProgrami, type ClaudeProgrami } from '../claude-model-katalog.ts';
import { cleanEnv } from './env.ts';
import { AsyncQueue } from './queue.ts';

export interface UsageReading {
  readAt: string;
  fiveHourPct?: number;
  fiveHourResetsAt?: string;
  weekPct?: number;
  weekResetsAt?: string;
}

/**
 * Claude plan limitlerini, hiç mesaj göndermeden boş bir SDK oturumunun
 * deneysel usage çağrısıyla okur: model çağrısı yok, token harcanmaz,
 * oturum diske yazılmaz. Okunamazsa undefined.
 */
export async function readClaudeUsage(
  cwd: string,
  program: ClaudeProgrami = claudeProgrami(),
): Promise<UsageReading | undefined> {
  const input = new AsyncQueue<SDKUserMessage>();
  const q = query({
    prompt: input,
    options: {
      cwd,
      env: cleanEnv(),
      settingSources: [],
      persistSession: false,
      permissionMode: 'dontAsk',
      ...(program.yol ? { pathToClaudeCodeExecutable: program.yol } : {}),
    },
  });
  try {
    const u = await withTimeout(
      q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true }),
      30_000,
    );
    const r = u.rate_limits_available ? u.rate_limits : null;
    if (!r) return undefined;
    return {
      readAt: new Date().toISOString(),
      fiveHourPct: r.five_hour?.utilization ?? undefined,
      fiveHourResetsAt: r.five_hour?.resets_at ?? undefined,
      weekPct: r.seven_day?.utilization ?? undefined,
      weekResetsAt: r.seven_day?.resets_at ?? undefined,
    };
  } catch {
    return undefined;
  } finally {
    input.close();
    q.close();
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('zaman aşımı')), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}
