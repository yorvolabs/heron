import { describe, expect, it } from 'vitest';
import { ShopwareAdapter } from '../src/shopware.js';

describe('isOrderRequest', () => {
  it.each([
    '/checkout/order',
    '/checkout/order/',
    '/de/checkout/order',
    '/store-api/checkout/order',
    '/Checkout/Order',
    '/checkout/order?x=1',
  ])('recognises %s', (path) => {
    expect(ShopwareAdapter.isOrderRequest(new URL(path, 'https://shop.test'))).toBe(true);
  });

  it.each(['/checkout/confirm', '/checkout/finish?orderId=1', '/checkout/order-info', '/'])(
    'ignores %s',
    (path) => {
      expect(ShopwareAdapter.isOrderRequest(new URL(path, 'https://shop.test'))).toBe(false);
    }
  );
});
