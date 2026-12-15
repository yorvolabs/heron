import { readFileSync } from 'node:fs';
import { defineConfig } from 'tsup';

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

// The one published package: Heron's own packages are bundled in, its dependencies are not.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: false,
  sourcemap: false,
  clean: true,
  noExternal: [/^@heron\//],
  define: { HERON_VERSION: JSON.stringify(version) },
  banner: {
    js: '#!/usr/bin/env node',
  },
});
