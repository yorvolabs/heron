import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ExecutionPlan, Scenario } from '@heron/recipes';
import { ScenarioRunner } from '@heron/engine';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { exitCodeFor } from '../src/exit-code.js';

// Two made-up scenarios of one step each: the store answers 404 on /broken and 200 on /ok.
const visit = (name: string, url: string): Scenario => ({
  name,
  tags: [],
  steps: [{ type: 'navigate', url }],
});

let server: Server;
let baseUrl: string;
let outputDir: string;
const requested: string[] = [];

beforeAll(async () => {
  outputDir = mkdtempSync(join(tmpdir(), 'heron-'));
  server = createServer((req, res) => {
    requested.push(req.url ?? '');
    const ok = req.url === '/ok';
    res.writeHead(ok ? 200 : 404, { 'content-type': 'text/html' }).end('<html><body>x</body></html>');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});

afterAll(() => {
  server.close();
  rmSync(outputDir, { recursive: true });
});

function runAll(scenarios: Scenario[], bail: boolean) {
  const plan: ExecutionPlan = {
    baseUrl,
    checkout: { email: 'heron@example.com' },
    scenarios,
    timeout: 5_000,
    pageTimeout: 10_000,
    screenshot: false,
    selectors: {},
    customSelectors: [],
    placeRealOrdersOn: [],
  };
  return new ScenarioRunner({ plan, outputDir, headed: false, bail }).runAll();
}

describe('a failed scenario', () => {
  it('does not stop the others', async () => {
    requested.length = 0;
    const results = await runAll([visit('first', '/broken'), visit('second', '/ok')], false);
    expect(results.map((r) => r.status)).toEqual(['fail', 'pass']);
    expect(requested).toContain('/ok');
    expect(exitCodeFor(results)).toBe(1);
  });

  it('stops the others with --bail, which are reported as skipped', async () => {
    requested.length = 0;
    const results = await runAll([visit('first', '/broken'), visit('second', '/ok')], true);
    expect(results.map((r) => r.status)).toEqual(['fail', 'skip']);
    expect(results[1]!.steps.map((s) => s.status)).toEqual(['skip']);
    expect(requested).not.toContain('/ok');
    expect(exitCodeFor(results)).toBe(1);
  });

  it('exits 1 when every scenario fails', async () => {
    const results = await runAll([visit('first', '/broken'), visit('second', '/gone')], false);
    expect(results.map((r) => r.status)).toEqual(['fail', 'fail']);
    expect(exitCodeFor(results)).toBe(1);
  });

  it('changes nothing with --bail when all pass', async () => {
    const results = await runAll([visit('first', '/ok'), visit('second', '/ok')], true);
    expect(results.map((r) => r.status)).toEqual(['pass', 'pass']);
    expect(exitCodeFor(results)).toBe(0);
  });
});
