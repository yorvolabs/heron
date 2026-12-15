// Copies the repository's README into the package, and its LICENSE once package.json names one.
// Fails rather than pack without them. In the container, compose mounts them at the root.
import { copyFileSync, existsSync, readFileSync, rmSync } from 'node:fs';

const root = new URL('../../../../', import.meta.url);
const { license } = JSON.parse(readFileSync('package.json', 'utf8'));
const wanted = license === 'UNLICENSED' ? ['README.md'] : ['README.md', 'LICENSE'];

rmSync('LICENSE', { force: true });
for (const name of wanted) {
  const source = new URL(name, root);
  if (!existsSync(source)) {
    console.error(`prepack: ${name} not found at ${source.pathname}. It must ship with the package.`);
    process.exit(1);
  }
  copyFileSync(source, name);
}
