import { describe, expect, it } from 'vitest';
import { parseOrderHosts, isOrderAllowed } from '../src/orders.js';

describe('isOrderAllowed', () => {
  it.each([
    ['http://shop.test/checkout/confirm', ['shop.test']],
    ['https://SHOP.test/', ['shop.test']],
    ['https://shop.test/', ['Shop.Test']],
    ['https://shop.test:443/', ['shop.test']],
    ['http://localhost:8066/', ['other.test', 'localhost:8066']],
  ])('allows %s for %j', (url, hosts) => {
    expect(isOrderAllowed(url, parseOrderHosts(hosts))).toBe(true);
  });

  it.each([
    ['https://shop.test/', []],
    ['https://www.shop.test/', ['shop.test']],
    ['https://shop.test/', ['www.shop.test']],
    ['https://shop.test.evil.example/', ['shop.test']],
    ['https://evilshop.test/', ['shop.test']],
    ['https://shop.test@evil.example/', ['shop.test']],
    ['https://evil.example/?x=shop.test', ['shop.test']],
    ['http://localhost:8067/', ['localhost:8066']],
    ['http://localhost/', ['localhost:8066']],
    ['http://localhost:8066/', ['localhost']],
    ['https://shop.test/', ['*']],
    ['about:blank', ['']],
    ['chrome-error://chromewebdata/', ['chromewebdata']],
    ['not a url', ['not a url']],
    ['', ['']],
  ])('refuses %s for %j', (url, hosts) => {
    expect(isOrderAllowed(url, hosts)).toBe(false);
  });
});

describe('parseOrderHosts', () => {
  it('allows nothing when the key is absent', () => {
    expect(parseOrderHosts(undefined)).toEqual([]);
  });

  it('normalises case and keeps ports', () => {
    expect(parseOrderHosts(['localhost:8066', 'Shop.Test', '[::1]:8080'])).toEqual([
      'localhost:8066',
      'shop.test',
      '[::1]:8080',
    ]);
  });

  it.each([
    ['shop.test', 'must be a list'],
    [true, 'must be a list'],
    [null, 'must be a list'],
    [[true], 'must be a host'],
    [[''], 'must be a host'],
    [['*'], 'Wildcards'],
    [['*.shop.test'], 'Wildcards'],
    [['https://shop.test'], 'Use only the host: shop.test'],
    [['shop.test/en'], 'Use only the host: shop.test'],
    [['shop.test:443'], 'Use only the host: shop.test'],
    [['shop.test:80'], 'Use only the host: shop.test'],
    [['user@shop.test'], 'Use only the host: shop.test'],
    [['two words'], 'Use a host such as'],
  ])('rejects %j', (value, message) => {
    expect(() => parseOrderHosts(value)).toThrow(
      expect.objectContaining({ code: 'CONFIG_INVALID', message: expect.stringContaining(message) })
    );
  });
});
