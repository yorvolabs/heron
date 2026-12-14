import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { shopware66Recipe } from '@heron/recipes';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildExecutionPlan } from '../src/planner.js';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'heron-'));
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true });
});

function load(yaml: string) {
  const path = join(dir, 'heron.yml');
  writeFileSync(path, `extends: shopware\nbaseUrl: https://staging.test\n${yaml}`);
  return loadConfig(path);
}

// The plan is the one place that parses the hosts, so code that skips loadConfig is covered too.
describe('placeRealOrdersOn', () => {
  it('allows no orders by default', () => {
    expect(buildExecutionPlan(load(''), shopware66Recipe).placeRealOrdersOn).toEqual([]);
  });

  it('reaches the plan', () => {
    const config = load('placeRealOrdersOn: [staging.test]');
    expect(buildExecutionPlan(config, shopware66Recipe).placeRealOrdersOn).toEqual(['staging.test']);
  });

  it('stays with its host when the environment changes the store', () => {
    vi.stubEnv('HERON_BASE_URL', 'https://live.test');
    const plan = buildExecutionPlan(load('placeRealOrdersOn: [staging.test]'), shopware66Recipe);
    expect(plan.baseUrl).toBe('https://live.test');
    expect(plan.placeRealOrdersOn).toEqual(['staging.test']);
  });

  it('cannot be granted by the environment', () => {
    vi.stubEnv('HERON_PLACE_REAL_ORDERS_ON', 'staging.test');
    expect(buildExecutionPlan(load(''), shopware66Recipe).placeRealOrdersOn).toEqual([]);
  });

  it.each(['placeRealOrdersOn: true', 'placeRealOrdersOn:', 'placeRealOrdersOn: ["*"]'])(
    'refuses "%s" as a config error',
    (yaml) => {
      const config = load(yaml);
      expect(() => buildExecutionPlan(config, shopware66Recipe)).toThrow(expect.objectContaining({ code: 'CONFIG_INVALID' }));
    }
  );
});
