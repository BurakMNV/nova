import { configDefaults, defineConfig } from 'vitest/config';

// uygulama/ kendi node:test testlerini koşar (node --test); vitest onları almasın.
export default defineConfig({ test: { exclude: [...configDefaults.exclude, 'uygulama/**', 'data/**', 'dist/**', 'orkestra-community/**'] } });
