import { configDefaults, defineConfig } from 'vitest/config';

// uygulama/ kendi node:test testlerini koşar (node --test); vitest onları almasın.
export default defineConfig({ test: { testTimeout: 30_000, exclude: [...configDefaults.exclude, 'uygulama/**', 'data/**', 'dist/**', 'orkestra-community/**'] } });
