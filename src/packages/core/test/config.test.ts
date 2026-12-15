import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PLATFORMS, resolveRecipe, shopware66Recipe } from '@heron/recipes';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig, type LoadConfigOptions } from '../src/config.js';
import { buildExecutionPlan } from '../src/planner.js';
import { run } from '../src/run.js';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'heron-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true });
});

const HEAD = 'extends: shopware6.6\nbaseUrl: https://staging.test\n';

/** Loads a file without the test machine's own environment. */
function loadFile(content: string, options: LoadConfigOptions = {}) {
  const path = join(dir, 'heron.yml');
  writeFileSync(path, content);
  return loadConfig(path, { label: 'heron.yml', env: {}, ...options });
}

const load = (yaml: string, options: LoadConfigOptions = {}) => loadFile(HEAD + yaml, options);
const plan = (yaml: string, options: LoadConfigOptions = {}) =>
  buildExecutionPlan(load(yaml, options), shopware66Recipe);

/** The problems of a config that is refused, one per line. */
function problemsOf(content: string, options: LoadConfigOptions = {}): string[] {
  try {
    loadFile(content, options);
  } catch (err: unknown) {
    const e = err as { code?: string; problems?: string[]; message: string };
    return e.problems ?? [`${e.code}: ${e.message}`];
  }
  return [];
}
const problems = (yaml: string, options: LoadConfigOptions = {}) => problemsOf(HEAD + yaml, options);

describe('what was accepted silently before is refused', () => {
  it.each([
    ['a misspelled key', 'placeRealOrderOn: [staging.test]', 'heron.yml: "placeRealOrderOn" is not a setting. Did you mean "placeRealOrdersOn"?'],
    ['the first part of a name', 'checkout: { payment: Invoice }', 'heron.yml: "payment" under "checkout" is not a setting. Did you mean "paymentMethod"?'],
    ['a misspelled selector', 'selectors: { add_to_crt: .buy }', 'heron.yml: "add_to_crt" under "selectors" is not a selector of shopware6.6. Did you mean "add_to_cart"?'],
    ['a key in the wrong case', 'BaseURL: https://x.test', 'heron.yml: "BaseURL" is not a setting. Did you mean "baseUrl"?'],
    ['a removed key', 'continueOnFailure: "no"', 'heron.yml: "continueOnFailure" was removed. A failed step always ends its scenario, and the other scenarios still run. To stop after the first failed scenario, use --bail.'],
    ['quoted "no"', 'screenshot: "no"', 'heron.yml: "screenshot" must be true or false, without quotes.'],
    ['unquoted no', 'screenshot: no', 'heron.yml: "screenshot" must be true or false, without quotes.'],
    ['one scenario as text', 'scenarios: guest_checkout', 'heron.yml: "scenarios" must be a list, for example: [guest_checkout]'],
    ['an empty scenario list', 'scenarios: []', 'heron.yml: "scenarios" is an empty list. Name a scenario, or remove the key to run all.'],
    ['a scenario named twice', 'scenarios: [guest_checkout, guest_checkout]', 'heron.yml: The 2nd entry of "scenarios" repeats an earlier one.'],
    ['a misspelled scenario', 'scenarios: [guest_chekout]', 'heron.yml: The 1st entry of "scenarios" is not a scenario of shopware6.6. Did you mean "guest_checkout"?'],
    ['checkout as text', 'checkout: Invoice', 'heron.yml: "checkout" must be a section, with its settings indented below it.'],
    ['a payment method as a number', 'checkout: { paymentMethod: 5 }', 'heron.yml: "paymentMethod" under "checkout" must be text.'],
    ['a payment method without a value', 'checkout:\n  paymentMethod:', 'heron.yml: "paymentMethod" under "checkout" has no value. Give it one, or remove the key.'],
    ['an email address without @', 'checkout: { email: heron }', 'heron.yml: "email" under "checkout" must be an email address, such as heron@example.com.'],
    ['a product address as a number', 'productUrl: 5', 'heron.yml: "productUrl" must be text.'],
    ['a selector as a number', 'selectors: { terms: 5 }', 'heron.yml: "terms" under "selectors" must be a CSS selector, as text.'],
    ['environments', 'environments: { live: { baseUrl: https://live.test } }', 'heron.yml: "environments" is not supported yet. Use one file per store, or set HERON_BASE_URL.'],
    ['auth', 'auth: someone', 'heron.yml: "auth" is not supported: Heron can\'t sign in to a store yet. For the guest\'s email address, use "email" under "checkout".'],
    ['a time limit without a value', 'timeout:', 'heron.yml: "timeout" has no value. Give it one, or remove the key.'],
    ['a YAML merge', 'x: &x { terms: .agb }\nselectors:\n  <<: *x', 'heron.yml: Under "selectors", a YAML merge ("<<") is not supported. Write the settings out in full.'],
  ])('%s', (_, yaml, expected) => {
    expect(problems(yaml)).toContain(expected);
  });

  it('lists the valid names when none is close', () => {
    expect(problems('checkout: { colour: blue }')).toEqual([
      'heron.yml: "colour" under "checkout" is not a setting. Valid: paymentMethod, shippingMethod, email.',
    ]);
  });

  it('reports every problem at once, each with its source', () => {
    const config = 'placeRealOrderOn: [x.test]\nscreenshot: "no"\ncheckout: { payment: x }';
    expect(problems(config, { env: { HERON_BASE_URL: '' } })).toEqual([
      'HERON_BASE_URL is set but empty. Give it a value or remove it.',
      'heron.yml: "placeRealOrderOn" is not a setting. Did you mean "placeRealOrdersOn"?',
      'heron.yml: "screenshot" must be true or false, without quotes.',
      'heron.yml: "payment" under "checkout" is not a setting. Did you mean "paymentMethod"?',
    ]);
  });

  it('prints one line per problem under the heading', () => {
    expect(() => load('screenshot: "no"\ntimeout: 0')).toThrow(
      expect.objectContaining({
        code: 'CONFIG_INVALID',
        message:
          '\n  heron.yml: "screenshot" must be true or false, without quotes.' +
          '\n  heron.yml: "timeout" must be a number of milliseconds above 0, such as 10000.',
      })
    );
  });

  it('shows at most 20 problems', () => {
    const yaml = Array.from({ length: 30 }, (_, i) => `k${i}: 1`).join('\n');
    const message = (() => {
      try {
        load(yaml);
      } catch (err: unknown) {
        return (err as Error).message;
      }
    })();
    expect(message!.split('\n').filter(Boolean)).toHaveLength(21);
    expect(message).toContain('… and 10 more.');
  });
});

describe('what keeps working', () => {
  it('the template written by heron init', async () => {
    const { template } = await import('../../cli/src/commands/init.js');
    for (const platform of PLATFORMS) {
      expect(problemsOf(template(platform))).toEqual([]);
      // With every setting switched on.
      const all = template(platform).replace(/^# ( *[A-Za-z_]+:( .*)?| +- .+)$/gm, '$1');
      expect(all).toContain('\nplaceRealOrdersOn:');
      expect(problemsOf(all)).toEqual([]);
    }
  });

  it('Heron\'s own heron.yml', () => {
    const own = new URL('../../../heron.yml', import.meta.url);
    expect(loadConfig(own.pathname, { env: {} })).toMatchObject({ extends: 'shopware6.6' });
  });

  it('an empty section or list, which counts as not set', () => {
    expect(plan('checkout:\nselectors:\nscenarios:\nplaceRealOrdersOn:')).toMatchObject({
      checkout: { email: 'heron@example.com' },
      placeRealOrdersOn: [],
      customSelectors: [],
    });
  });

  it('plain anchors and aliases', () => {
    const config = load('checkout: &c { paymentMethod: Invoice }\nselectors: { terms: &t .agb, place_order: *t }');
    expect(config.selectors).toEqual({ terms: '.agb', place_order: '.agb' });
  });

  it('every setting at once', () => {
    const p = plan(
      'checkout: { paymentMethod: Invoice, shippingMethod: Standard, email: qa@shop.test }\n' +
        'scenarios: [guest_checkout]\nselectors: { terms: .agb }\ntimeout: 5000\npageTimeout: 60000\n' +
        'screenshot: false\nproductUrl: /p/1\nplaceRealOrdersOn: [staging.test]'
    );
    expect(p).toMatchObject({
      checkout: { paymentMethod: 'Invoice', shippingMethod: 'Standard', email: 'qa@shop.test' },
      timeout: 5000,
      pageTimeout: 60000,
      screenshot: false,
      productUrl: '/p/1',
      placeRealOrdersOn: ['staging.test'],
      customSelectors: ['terms'],
    });
    expect(p.scenarios.map((s) => s.name)).toEqual(['Guest Checkout']);
  });
});

describe('placeRealOrdersOn', () => {
  it('allows no orders by default', () => {
    expect(plan('').placeRealOrdersOn).toEqual([]);
  });

  it('means nowhere when written as []', () => {
    expect(plan('placeRealOrdersOn: []').placeRealOrdersOn).toEqual([]);
  });

  it('reaches the plan', () => {
    expect(plan('placeRealOrdersOn: [staging.test]').placeRealOrdersOn).toEqual(['staging.test']);
  });

  it('stays with its host when the environment changes the store', () => {
    const p = plan('placeRealOrdersOn: [staging.test]', { env: { HERON_BASE_URL: 'https://live.test' } });
    expect(p.baseUrl).toBe('https://live.test/');
    expect(p.placeRealOrdersOn).toEqual(['staging.test']);
  });

  it('cannot be granted by the environment', () => {
    expect(problems('', { env: { HERON_PLACE_REAL_ORDERS_ON: 'staging.test' } })).toEqual([
      'HERON_PLACE_REAL_ORDERS_ON is not a setting. Heron reads: HERON_BASE_URL.',
    ]);
  });

  it.each(['placeRealOrdersOn: true', 'placeRealOrdersOn: ["*"]', 'placeRealOrdersOn: [""]'])('refuses "%s"', (yaml) => {
    expect(problems(yaml)).toHaveLength(1);
  });
});

describe('productUrl', () => {
  it.each(['/p/1', 'https://staging.test/p/1', 'HTTPS://STAGING.TEST/p/1'])('accepts %s', (value) => {
    expect(problems(`productUrl: "${value}"`)).toEqual([]);
  });

  it.each(['https://other.test/p/1', 'http://staging.test/p/1', 'https://staging.test:8443/p', '//other.test/p', '/\\other.test/p'])(
    'refuses %s, which leads to another host',
    (value) => {
      expect(problems(`productUrl: '${value}'`)).toEqual([
        'heron.yml: "productUrl" leads to another host than "baseUrl". Use a path, such as /My-product/SKU123.',
      ]);
    }
  );

  it.each(['p/1', 'ftp://staging.test/p', 'javascript:alert(1)'])('refuses %s, which is no path', (value) => {
    expect(problems(`productUrl: '${value}'`)).toEqual([
      'heron.yml: "productUrl" must be a path, such as /My-product/SKU123, or a full address on the host of "baseUrl".',
    ]);
  });

  it('is checked against the store from the environment', () => {
    expect(problems('productUrl: https://staging.test/p', { env: { HERON_BASE_URL: 'https://live.test' } })).toHaveLength(1);
  });

  it('with a cut login is refused without printing it', () => {
    const lines = problems("productUrl: 'https://u:12/s3cret@staging.test/p'");
    expect(lines).toHaveLength(1);
    expect(lines.join()).not.toMatch(/s3cret|u:12/);
  });
});

describe('baseUrl', () => {
  it('can come from HERON_BASE_URL alone', () => {
    const config = loadFile('extends: shopware6.6\n', { env: { HERON_BASE_URL: 'https://live.test' } });
    expect(config.baseUrl).toBe('https://live.test');
  });

  it('is required', () => {
    expect(problemsOf('extends: shopware6.6\n')).toEqual([
      'heron.yml: "baseUrl" is required. Set it here or in HERON_BASE_URL.',
    ]);
  });
});

describe('the environment', () => {
  it.each([
    ['HERON_BASE_URL', '', 'HERON_BASE_URL is set but empty. Give it a value or remove it.'],
    ['HERON_BASE_ULR', 'https://x.test', 'HERON_BASE_ULR is not a setting. Did you mean HERON_BASE_URL?'],
    ['HERON_AUTH_USERNAME', 'qa@shop.test', 'HERON_AUTH_USERNAME is not read any more: Heron can\'t sign in to a store yet. For the guest\'s email address, use "email" under "checkout" in the file.'],
    ['HERON_AUTH_PASSWORD', 's3cret', 'HERON_AUTH_PASSWORD is not read any more: Heron can\'t sign in to a store yet.'],
    ['HERON_PORT_80_TCP', 'tcp://10.0.0.1:80', 'HERON_PORT_80_TCP is not a setting. Heron reads: HERON_BASE_URL.'],
    ['HERON_s3cret', 'x', 'A variable that starts with HERON_ is not a setting. Heron reads: HERON_BASE_URL.'],
  ])('refuses %s=%s', (name, value, expected) => {
    expect(problems('', { env: { [name]: value } })).toEqual([expected]);
  });

  it('leaves other variables alone', () => {
    expect(problems('', { env: { PATH: '/bin', HERONS: 'x', heron_x: 'y' } })).toEqual([]);
  });

  it('is named as the source of its value\'s problem', () => {
    expect(problems('', { env: { HERON_BASE_URL: 'shop.test' } })).toEqual([
      'HERON_BASE_URL: "baseUrl" must be a full address, such as https://staging.example.com.',
    ]);
  });
});

describe('flags', () => {
  it('override the file', () => {
    const flags = [
      { source: '--timeout', values: { timeout: 5000 } },
      { source: '--no-screenshot', values: { screenshot: false } },
    ];
    expect(plan('timeout: 1000\nscreenshot: true', { flags })).toMatchObject({ timeout: 5000, screenshot: false });
  });

  it('are named as the source of a problem', () => {
    expect(problems('', { flags: [{ source: '--timeout', values: { timeout: '10s' } }] })).toEqual([
      '--timeout: "timeout" must be a number of milliseconds above 0, such as 10000.',
    ]);
  });
});

// These pin how the YAML parser reads the file, so that updating it can't change what is allowed.
describe('reading heron.yml', () => {
  it('keeps an unquoted host with a port as text', () => {
    expect(plan('placeRealOrdersOn:\n  - localhost:8066').placeRealOrdersOn).toEqual(['localhost:8066']);
  });

  it.each([
    ['a duplicate key', 'placeRealOrdersOn: []\nplaceRealOrdersOn: [live.test]'],
    ['a syntax error', 'placeRealOrdersOn: [staging.test'],
    ['two documents', '---\nscreenshot: true\n---\nscreenshot: false'],
  ])('refuses %s', (_, yaml) => {
    expect(problems(yaml)[0]).toMatch(/^CONFIG_READ_ERROR: /);
  });

  it('refuses an empty file', () => {
    expect(problemsOf('')[0]).toMatch(/^CONFIG_READ_ERROR: .*input is empty/);
  });

  it.each(['- a\n- b', 'just text', '5'])('refuses a file that is not settings: %s', (content) => {
    expect(problemsOf(content)).toEqual([
      'heron.yml: must contain settings, one per line, such as "baseUrl: https://staging.example.com".',
    ]);
  });
});

describe('extends', () => {
  it.each(PLATFORMS)('accepts %s and resolves the recipe of that name', (name) => {
    const config = loadFile(`extends: ${name}\nbaseUrl: https://staging.test\n`);
    expect(config.extends).toBe(name);
    expect(resolveRecipe(config.extends).platform).toBe(name);
  });

  it.each(['shopware', 'shopware67', '6.6', '', '[shopware6.6]'])('refuses "%s" and lists the versions', (value) => {
    expect(problemsOf(`extends: ${value}\nbaseUrl: https://staging.test\n`)).toEqual([
      'heron.yml: "extends" must be one of: shopware6.6, shopware6.7.',
    ]);
  });

  it('is required', () => {
    expect(problemsOf('baseUrl: https://staging.test\n')).toEqual(['heron.yml: "extends" is required.']);
  });

  it('does not hide other problems when it is wrong', () => {
    expect(problemsOf('extends: magento\nbaseUrl: https://staging.test\nscreenshot: 1\n')).toHaveLength(2);
  });
});

describe('time limits', () => {
  it('default to 10 s for elements and 30 s for pages', () => {
    expect(plan('')).toMatchObject({ timeout: 10_000, pageTimeout: 30_000 });
  });

  it('can be set', () => {
    expect(plan('timeout: 5000\npageTimeout: 60000')).toMatchObject({ timeout: 5_000, pageTimeout: 60_000 });
  });

  describe.each(['timeout', 'pageTimeout'])('%s', (key) => {
    it.each(['0', '-1', '.nan', '.inf', '2147483648', '10s', '"5000"', '1_000', '1.5', '[5000]'])('refuses %s', (value) => {
      expect(problems(`${key}: ${value}`)).toEqual([
        `heron.yml: "${key}" must be a number of milliseconds above 0, such as ${key === 'timeout' ? 10000 : 30000}.`,
      ]);
    });
  });
});

describe('hostile input', () => {
  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])('refuses the key %s everywhere', (key) => {
    const lines = problems(`${key}: { polluted: 1 }\ncheckout: { ${key}: x }\nselectors: { ${key}: .x }`);
    expect(lines).toHaveLength(3);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('never descends into a value of the wrong kind', () => {
    const deep = '{ a: '.repeat(50) + 's3cret' + ' }'.repeat(50);
    const lines = problems(`checkout: { paymentMethod: ${deep} }\nunknown_key: ${deep}`);
    expect(lines).toEqual([
      'heron.yml: "paymentMethod" under "checkout" must be text.',
      'heron.yml: "unknown_key" is not a setting. Valid: extends, baseUrl, checkout, scenarios, selectors, timeout, pageTimeout, screenshot, productUrl, placeRealOrdersOn.',
    ]);
  });

  it('nesting deeper than the parser allows, without printing it', () => {
    const lines = problems(`checkout: ${'{ a: '.repeat(150)}s3cret${' }'.repeat(150)}`);
    expect(lines).toEqual([expect.stringMatching(/^CONFIG_READ_ERROR: .*nesting exceeded maxDepth \(100\) at line 3/)]);
    expect(lines.join()).not.toContain('s3cret');
  });

  it('a file of 1 MB, quickly', () => {
    const yaml = Array.from({ length: 60_000 }, (_, i) => `key_${'x'.repeat(i % 5)}${i}: value`).join('\n');
    expect(yaml.length).toBeGreaterThan(1_000_000);
    const start = Date.now();
    expect(problems(yaml).length).toBe(60_000);
    expect(Date.now() - start).toBeLessThan(5_000);
  });

  it('a chain of YAML merges, which would take quadratic time to merge', () => {
    const links = Array.from({ length: 1000 }, (_, i) => `k${i + 1}: &k${i + 1} {<<: *k${i}, a${i + 1}: 1}`);
    const start = Date.now();
    expect(problems(['k0: &k0 {a0: 1}', ...links].join('\n'))).toHaveLength(1001);
    expect(Date.now() - start).toBeLessThan(5_000);
  });
});

describe('a config error never prints a secret', () => {
  const messageOf = (yaml: string, options: LoadConfigOptions = {}) => {
    try {
      load(yaml, options);
    } catch (err: unknown) {
      return (err as Error).message;
    }
    return 'no error';
  };

  it.each([
    ['a missing bracket', 'checkout:\n  paymentMethod: s3cret\n  x: [', 'at line 5, column 7.'],
    ['a value that starts with *', 'checkout:\n  paymentMethod: *s3cret', 'unidentified alias at line 4'],
    ['a value that starts with !', 'checkout:\n  paymentMethod: !s3cret x', 'unknown scalar tag at line 4'],
    ['an undeclared tag', 'checkout:\n  paymentMethod: !a!s3cret x', 'undeclared tag handle at line 4'],
    ['a duplicate key', 'checkout:\n  paymentMethod: s3cret\n  paymentMethod: s3cret', 'duplicated mapping key at line 5'],
    ['an order host with a login', 'placeRealOrdersOn: [a.test, "https://u:s3cret@shop.test"]', 'Entry 2 of'],
    ['an order host with a cut login', 'placeRealOrdersOn: ["u:12/s3cret@shop.test"]', 'Use a host such as'],
    ['an unreadable order host', 'placeRealOrdersOn: ["u:s3cret@"]', 'Entry 1 of'],
    ['a password as a key', 's3cret: x', 'The 3rd key is not a setting.'],
    ['a password as a key under checkout', 'checkout: { "p@ss": x }', 'The 1st key under "checkout" is not a setting.'],
    ['a password as a selector name', 'selectors: { "s3cret!": x }', 'The 1st key under "selectors" is not a selector'],
    ['a long key', `${'s'.repeat(31)}: x`, 'The 3rd key is not a setting.'],
    ['a password as a scenario', 'scenarios: [s3cret]', 'The 1st entry of "scenarios"'],
    ['a password as an email address', 'checkout: { email: s3cret }', '"email" under "checkout" must be'],
    ['a password under auth', 'auth:\n  password: s3cret', '"auth" is not supported'],
    ['a password in a wrong-kind value', 'timeout: s3cret', '"timeout" must be a number'],
    ['a password in a section under a key', 'unknown:\n  password: s3cret', '"unknown" is not a setting'],
  ])('%s', (_, yaml, expected) => {
    const message = messageOf(yaml);
    expect(message).toContain(expected);
    expect(message).not.toContain('s3cret');
    expect(message).not.toContain('sssssssssssssssssssssssssssssss');
  });

  it.each([
    'u:s3cret@shop.test',
    'https://u:s3cret@',
    'ftp://u:s3cret@shop.test',
    'http://u:12/s3cret@shop.test',
    'http://u:12?s3cret@shop.test',
    'http://u:12#s3cret@shop.test',
  ])('the address %s', (url) => {
    const message = messageOf('', { env: { HERON_BASE_URL: url } });
    expect(message).toContain('"baseUrl" must be a full address');
    expect(message).toContain('%2F');
    expect(message).not.toMatch(/s3cret|shop\.test|12/);
  });

  it('an address without a scheme, without advice about passwords', () => {
    expect(messageOf('', { env: { HERON_BASE_URL: 'shop.test' } })).toBe(
      '\n  HERON_BASE_URL: "baseUrl" must be a full address, such as https://staging.example.com.'
    );
  });

  it('settings indented under extends', () => {
    expect(problemsOf('extends:\n  auth:\n    password: s3cret\nbaseUrl: https://staging.test\n')).toEqual([
      'heron.yml: "extends" must be one of: shopware6.6, shopware6.7.',
    ]);
  });
});

describe('run()', () => {
  it('checks a config given in code before anything else', async () => {
    const config = { extends: 'magento', baseUrl: 'https://staging.test', continueOnFailure: true };
    await expect(run({ config: config as never })).rejects.toMatchObject({
      code: 'CONFIG_INVALID',
      problems: [
        'config: "extends" must be one of: shopware6.6, shopware6.7.',
        expect.stringContaining('config: "continueOnFailure" was removed.'),
      ],
    });
  });
});
