import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const source = (name: string) =>
  fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));

export default defineConfig({
  // Test the sources, not the last build.
  resolve: {
    alias: Object.fromEntries(
      ['recipes', 'adapters', 'engine', 'core', 'reporter'].map((name) => [`@heron/${name}`, source(name)])
    ),
  },
  test: {
    include: ['packages/*/test/**/*.test.ts'],
    // Many tests start a real browser, which can take a while on a busy machine.
    testTimeout: 30_000,
  },
});
