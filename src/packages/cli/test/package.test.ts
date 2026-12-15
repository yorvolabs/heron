import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { builtinModules } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// What `npm publish` would ship. Needs the build: run `npm run build` first.
const dir = fileURLToPath(new URL('..', import.meta.url));
const read = (path: string) => readFileSync(new URL(path, new URL('..', import.meta.url)), 'utf8');
const pkg = JSON.parse(read('package.json')) as {
  name: string;
  version: string;
  private?: boolean;
  publishConfig: Record<string, unknown>;
  license: string;
  bin: Record<string, string>;
  dependencies: Record<string, string>;
};

describe('the published package', () => {
  it('is the CLI, under its decided name', () => {
    expect(pkg.name).toBe('@yorvolabs/heron');
    expect(pkg.bin).toEqual({ heron: './dist/index.js' });
  });

  it('is published publicly, with provenance', () => {
    expect(pkg.private).toBeUndefined();
    expect(pkg.publishConfig).toEqual({ access: 'public', provenance: true });
  });

  it('pins Playwright and js-yaml, whose exact behaviour Heron relies on', () => {
    expect(pkg.dependencies).toEqual({
      chalk: '^5.6.2',
      commander: '^12.1.0',
      'js-yaml': '5.6.0',
      playwright: '1.59.1',
    });
  });

  it('declares the same versions as the packages it bundles', () => {
    const own = (name: string) =>
      (JSON.parse(read(`../${name}/package.json`)) as { dependencies: Record<string, string> }).dependencies;
    expect(own('adapters').playwright).toBe(pkg.dependencies.playwright);
    expect(own('core')['js-yaml']).toBe(pkg.dependencies['js-yaml']);
    expect(own('reporter').chalk).toBe(pkg.dependencies.chalk);
  });

  it.each(['recipes', 'adapters', 'engine', 'core', 'reporter'])('keeps @heron/%s private', (name) => {
    expect(JSON.parse(read(`../${name}/package.json`)).private).toBe(true);
  });

  it('contains exactly the program, its README and, once chosen, its licence', () => {
    const [packed] = JSON.parse(
      execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    ) as [{ files: { path: string }[] }];
    const licensed = pkg.license !== 'UNLICENSED';
    expect(packed.files.map((f) => f.path).sort()).toEqual(
      [...(licensed ? ['LICENSE'] : []), 'README.md', 'dist/index.js', 'package.json'].sort()
    );
  });

  it('imports nothing but its dependencies and Node', () => {
    const code = read('dist/index.js');
    expect(code).not.toContain('@heron/');
    const imported = new Set([...code.matchAll(/(?:from|import\()\s*["']([^"']+)["']/g)].map((m) => m[1]!));
    const allowed = new Set([...Object.keys(pkg.dependencies), ...builtinModules, ...builtinModules.map((m) => `node:${m}`)]);
    expect([...imported].filter((name) => !allowed.has(name))).toEqual([]);
    expect([...imported]).toEqual(expect.arrayContaining(['playwright', 'js-yaml', 'chalk', 'commander']));
  });

  it('is installed with the browser command the README gives', () => {
    const readme = readFileSync(new URL('../../../../README.md', import.meta.url), 'utf8');
    expect(readme).toContain(`npx -y playwright@${pkg.dependencies.playwright} install chromium --with-deps`);
    expect(readme.match(/playwright@[\d.]+/g)?.every((v) => v === `playwright@${pkg.dependencies.playwright}`)).toBe(true);
  });

  it('has a CHANGELOG entry for its version', () => {
    const changelog = readFileSync(new URL('../../../../CHANGELOG.md', import.meta.url), 'utf8');
    expect(changelog).toMatch(new RegExp(`^## ${pkg.version.replaceAll('.', '\\.')} \\(\\d{4}-\\d{2}-\\d{2}\\)$`, 'm'));
  });

  it('has the version of its package.json', () => {
    expect(execFileSync('node', ['dist/index.js', '--version'], { cwd: dir, encoding: 'utf8' }).trim()).toBe(pkg.version);
  });

  it('says how to install the browser of its own Playwright when it is missing', () => {
    const config = join(mkdtempSync(join(tmpdir(), 'heron-')), 'heron.yml');
    writeFileSync(config, 'extends: shopware6.6\nbaseUrl: http://127.0.0.1:9\n');
    const result = spawnSync('node', ['dist/index.js', 'run', '-c', config], {
      cwd: dir,
      encoding: 'utf8',
      env: { PATH: process.env.PATH, PLAYWRIGHT_BROWSERS_PATH: join(tmpdir(), 'heron-no-browsers') },
    });
    expect(result.status).toBe(3);
    expect(result.stderr.trim()).toBe(
      `Runtime error: The browser Heron needs is not installed. Install it with: npx -y playwright@${pkg.dependencies.playwright} install chromium --with-deps`
    );
  });
});
