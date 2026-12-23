import { query } from '@anthropic-ai/claude-agent-sdk';

/** Read the connected Claude account's model catalogue without submitting a user turn. */
export async function claudeKatalogOku(): Promise<Array<{ value: string; displayName: string }>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  const prompt = (async function* () {
    await new Promise<void>((resolve) => controller.signal.addEventListener('abort', () => resolve(), { once: true }));
  })();
  const session = query({
    prompt,
    options: { abortController: controller, persistSession: false, tools: [], settingSources: [], maxTurns: 1 },
  });
  try {
    return (await session.supportedModels()).map(({ value, displayName }) => ({ value, displayName }));
  } finally {
    clearTimeout(timer);
    controller.abort();
    session.close();
  }
}
