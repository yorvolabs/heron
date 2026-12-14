import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const source = (name: string) =>
  fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));

export default defineConfig({
  // Test the sources, not the last build.
  resolve: { alias: { '@heron/recipes': source('recipes'), '@heron/adapters': source('adapters') } },
  test: { include: ['packages/*/test/**/*.test.ts'] },
});
