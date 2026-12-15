import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PLATFORMS, resolveRecipe, shopware66Recipe } from '@heron/recipes';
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
  writeFileSync(path, `extends: shopware6.6\nbaseUrl: https://staging.test\n${yaml}`);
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
    expect(plan.baseUrl).toBe('https://live.test/');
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

// These pin how the YAML parser reads the file, so that updating it can't change what is allowed.
describe('reading heron.yml', () => {
  it('keeps an unquoted host with a port as text', () => {
    const config = load('placeRealOrdersOn:\n  - localhost:8066');
    expect(config.placeRealOrdersOn).toEqual(['localhost:8066']);
    expect(buildExecutionPlan(config, shopware66Recipe).placeRealOrdersOn).toEqual(['localhost:8066']);
  });

  it('reads an empty placeRealOrdersOn as null, not as absent', () => {
    const config = load('placeRealOrdersOn:');
    expect(config.placeRealOrdersOn).toBeNull();
    expect(() => buildExecutionPlan(config, shopware66Recipe)).toThrow(
      expect.objectContaining({ code: 'CONFIG_INVALID' })
    );
  });

  it.each([
    ['a duplicate key', 'placeRealOrdersOn: []\nplaceRealOrdersOn: [live.test]'],
    ['a syntax error', 'placeRealOrdersOn: [staging.test'],
  ])('refuses %s', (_, yaml) => {
    expect(() => load(yaml)).toThrow(expect.objectContaining({ code: 'CONFIG_READ_ERROR' }));
  });
});

describe('YAML merge keys', () => {
  it('still reuse a shared block', () => {
    const config = load('x-base: &base {add_to_cart: .buy}\nselectors:\n  <<: *base\n  terms: .agb');
    expect(config.selectors).toEqual({ add_to_cart: '.buy', terms: '.agb' });
  });

  it('are refused when a chain of them would take quadratic time', () => {
    const links = Array.from({ length: 1000 }, (_, i) => `k${i + 1}: &k${i + 1} {<<: *k${i}, a${i + 1}: 1}`);
    const yaml = ['k0: &k0 {a0: 1}', ...links].join('\n');
    expect(() => load(yaml)).toThrow(
      expect.objectContaining({
        code: 'CONFIG_READ_ERROR',
        message: expect.stringContaining('maxTotalMergeKeys'),
      })
    );
  });
});

describe('continueOnFailure', () => {
  it.each(['true', 'false', '"no"'])('is refused as %s, pointing to --bail', (value) => {
    expect(() => load(`continueOnFailure: ${value}`)).toThrow(
      /"continueOnFailure" was removed\. .*use --bail\./
    );
  });
});

describe('extends', () => {
  const write = (value: string) => {
    const path = join(dir, 'heron.yml');
    writeFileSync(path, `extends: ${value}\nbaseUrl: https://staging.test\n`);
    return path;
  };

  it.each(PLATFORMS)('accepts %s and resolves the recipe of that name', (name) => {
    const config = loadConfig(write(name));
    expect(config.extends).toBe(name);
    expect(resolveRecipe(config.extends).platform).toBe(name);
  });

  it.each(['shopware', 'shopware67', '6.6', ''])('refuses "%s" and lists the versions', (value) => {
    expect(() => loadConfig(write(value))).toThrow(
      expect.objectContaining({
        code: 'CONFIG_INVALID',
        message: expect.stringContaining('shopware6.6, shopware6.7'),
      })
    );
  });
});

describe('time limits', () => {
  it('default to 10 s for elements and 30 s for pages', () => {
    const plan = buildExecutionPlan(load(''), shopware66Recipe);
    expect(plan).toMatchObject({ timeout: 10_000, pageTimeout: 30_000 });
  });

  it('can be set', () => {
    const plan = buildExecutionPlan(load('timeout: 5000\npageTimeout: 60000'), shopware66Recipe);
    expect(plan).toMatchObject({ timeout: 5_000, pageTimeout: 60_000 });
  });

  describe.each(['timeout', 'pageTimeout'])('%s', (key) => {
    it.each(['0', '-1', '.nan', '.inf', '2147483648', '10s', '"5000"', '1_000', '', '[5000]'])(
      'refuses %s',
      (value) => {
        expect(() => buildExecutionPlan(load(`${key}: ${value}`), shopware66Recipe)).toThrow(
          expect.objectContaining({
            code: 'CONFIG_INVALID',
            message: expect.stringContaining(`"${key}"`),
          })
        );
      }
    );
  });
});

describe('a config error never prints a secret', () => {
  const messageOf = (yaml: string) => {
    try {
      buildExecutionPlan(load(yaml), shopware66Recipe);
    } catch (err: unknown) {
      return (err as Error).message;
    }
    return 'no error';
  };

  it.each([
    ['a missing bracket', 'auth:\n  password: s3cret\n  x: [', 'at line 6, column 1.'],
    ['a value that starts with *', 'auth:\n  password: *s3cret', 'unidentified alias at line 4'],
    ['a value that starts with !', 'auth:\n  password: !s3cret x', 'unknown tag at line 4'],
    ['an undeclared tag', 'auth:\n  password: !a!s3cret x', 'undeclared tag handle at line 4'],
    ['a duplicate key', 'auth:\n  password: s3cret\n  password: s3cret', 'duplicated mapping key at line 5'],
    ['an order host with a login', 'placeRealOrdersOn: [a.test, "https://u:s3cret@shop.test"]', 'Entry 2 of'],
    ['an order host with a cut login', 'placeRealOrdersOn: ["u:12/s3cret@shop.test"]', 'Use a host such as'],
    ['an unreadable order host', 'placeRealOrdersOn: ["u:s3cret@"]', 'Entry 1 of'],
  ])('%s', (_, yaml, expected) => {
    const message = messageOf(yaml);
    expect(message).toContain(expected);
    expect(message).not.toContain('s3cret');
  });

  it.each([
    'u:s3cret@shop.test',
    'https://u:s3cret@',
    'ftp://u:s3cret@shop.test',
    'http://u:12/s3cret@shop.test',
    'http://u:12?s3cret@shop.test',
    'http://u:12#s3cret@shop.test',
  ])(
    'the address %s',
    (url) => {
      vi.stubEnv('HERON_BASE_URL', url);
      const message = messageOf('');
      expect(message).toContain('"baseUrl" must be a full address');
      expect(message).toContain('%2F');
      expect(message).not.toMatch(/s3cret|shop\.test|12/);
    }
  );

  it('an address without a scheme, without advice about passwords', () => {
    vi.stubEnv('HERON_BASE_URL', 'shop.test');
    expect(messageOf('')).toBe('"baseUrl" must be a full address, such as https://staging.example.com.');
  });

  it('settings indented under extends', () => {
    const path = join(dir, 'heron.yml');
    writeFileSync(path, 'extends:\n  auth:\n    password: s3cret\n');
    expect(() => loadConfig(path)).toThrow(/^"extends" must be one of: [^:]*\.$/);
  });
});
