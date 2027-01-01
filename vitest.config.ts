import { configDefaults, defineConfig } from 'vitest/config';

// uygulama/ kendi node:test testlerini koşar (node --test); vitest onları almasın.
// .claude/ oturumların çalışma kopyalarıdır; aynı testleri tekrar koşturmasın.
export default defineConfig({ test: { testTimeout: 30_000, exclude: [...configDefaults.exclude, 'uygulama/**', 'data/**', 'dist/**', 'orkestra-community/**', '.claude/**'] } });
