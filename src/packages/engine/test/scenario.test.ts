import { shopware66Recipe } from '@heron/recipes';
import type { AdapterInterface, ExecutionPlan, StepType } from '@heron/recipes';
import { NoProductsError, PageLoadError } from '@heron/adapters';
import { describe, expect, it, vi } from 'vitest';
import { StepExecutor } from '../src/executor.js';
import { OrderGuard } from '../src/order-guard.js';
import { runSteps } from '../src/scenario.js';

const checkout = shopware66Recipe.scenarios['guest_checkout']!;
const ORDER_URL = 'https://shop.test/checkout/order';

function setup(options: { hosts?: string[]; pageUrl?: string; continueOnFailure?: boolean } = {}) {
  const guard = new OrderGuard(options.hosts ?? []);
  const done = () => vi.fn(async () => {});
  const adapter = {
    currentUrl: vi.fn(() => options.pageUrl ?? 'https://shop.test/checkout/confirm'),
    checkOrderReady: done(),
    navigate: done(),
    clickProduct: done(),
    addToCart: done(),
    openCart: done(),
    beginCheckout: done(),
    fillAddress: done(),
    selectShipping: done(),
    selectPayment: done(),
    placeOrder: vi.fn(async () => {
      guard.handleRequest(ORDER_URL);
    }),
    assertOrderConfirmation: done(),
    assertVisible: done(),
    assertText: done(),
    screenshot: vi.fn(async () => 'shot.png'),
  } satisfies AdapterInterface;
  const plan: ExecutionPlan = {
    baseUrl: 'https://shop.test',
    auth: {},
    checkout: {},
    scenarios: [checkout],
    timeout: 100,
    pageTimeout: 300,
    screenshot: true,
    continueOnFailure: options.continueOnFailure ?? false,
    selectors: {},
    placeRealOrdersOn: options.hosts ?? [],
  };
  const executor = new StepExecutor(adapter, plan.timeout, plan.screenshot);
  const run = () => runSteps(checkout, { plan, adapter, executor, guard });
  return { adapter, guard, run };
}

const statusOf = (result: Awaited<ReturnType<typeof runSteps>>, type: StepType) =>
  result.steps.find((s) => s.step.type === type)?.status;

describe('order permission', () => {
  it('places the order on a listed host', async () => {
    const { adapter, run } = setup({ hosts: ['shop.test'] });
    const result = await run();
    expect(adapter.placeOrder).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ status: 'pass', order: 'confirmed', customer: 'created' });
    expect(result.orderWithheldOn).toBeUndefined();
  });

  it('stops before the order without permission, and says so', async () => {
    const { adapter, run } = setup();
    const result = await run();
    expect(adapter.placeOrder).not.toHaveBeenCalled();
    expect(adapter.checkOrderReady).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      status: 'pass',
      order: 'not-sent',
      orderWithheldOn: 'shop.test',
    });
    expect(statusOf(result, 'placeOrder')).toBe('skip');
    expect(statusOf(result, 'assertOrderConfirmation')).toBe('skip');
    expect(result.steps).toHaveLength(checkout.steps.length);
  });

  it('goes by the page address, not the configured one', async () => {
    const { adapter, run } = setup({ hosts: ['shop.test'], pageUrl: 'https://live.test/confirm' });
    const result = await run();
    expect(adapter.placeOrder).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: 'fail', order: 'not-sent' });
    const error = result.steps.find((s) => s.status === 'fail')?.error;
    expect(error).toContain('shop.test');
    expect(error).toContain('live.test');
  });

  it('fails without permission when the order could not have been placed', async () => {
    const { adapter, run } = setup();
    adapter.checkOrderReady.mockRejectedValue(new Error('The order button is disabled.'));
    const result = await run();
    expect(result).toMatchObject({ status: 'fail', order: 'not-sent' });
    expect(result.orderWithheldOn).toBeUndefined();
    expect(statusOf(result, 'placeOrder')).toBe('fail');
  });

  it('never orders after a failed step, even when the run continues', async () => {
    const { adapter, run } = setup({ hosts: ['shop.test'], continueOnFailure: true });
    adapter.selectPayment.mockRejectedValue(new Error('no such method'));
    const result = await run();
    expect(adapter.placeOrder).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: 'fail', order: 'not-sent' });
  });

  it('never tries the order twice', async () => {
    const { adapter, guard, run } = setup({ hosts: ['shop.test'] });
    adapter.placeOrder.mockImplementation(async () => {
      guard.handleRequest(ORDER_URL);
      throw new Error('timeout');
    });
    const result = await run();
    expect(adapter.placeOrder).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ status: 'fail', order: 'sent' });
  });
});

describe('blocked order requests', () => {
  it('fails the scenario when an earlier step triggers an order', async () => {
    const { adapter, guard, run } = setup();
    adapter.selectPayment.mockImplementation(async () => {
      expect(guard.handleRequest(ORDER_URL)).toBe(false);
    });
    const result = await run();
    expect(result).toMatchObject({ status: 'fail', order: 'not-sent' });
    expect(result.steps.find((s) => s.status === 'fail')?.error).toContain('Heron blocked an order request to shop.test');
    expect(result.orderWithheldOn).toBeUndefined();
  });

  it('blocks an early order even on a listed host', async () => {
    const { adapter, guard, run } = setup({ hosts: ['shop.test'] });
    adapter.selectPayment.mockImplementation(async () => {
      expect(guard.handleRequest(ORDER_URL)).toBe(false);
    });
    const result = await run();
    expect(adapter.placeOrder).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: 'fail', order: 'not-sent' });
    const failed = result.steps.find((s) => s.status === 'fail');
    expect(failed?.step.type).toBe('selectPayment');
    expect(failed?.error).toContain('before the order step');
  });

  it('lets only one order through', async () => {
    const { adapter, guard, run } = setup({ hosts: ['shop.test'] });
    adapter.placeOrder.mockImplementation(async () => {
      expect(guard.handleRequest(ORDER_URL)).toBe(true);
      expect(guard.handleRequest(ORDER_URL)).toBe(false);
    });
    expect(await run()).toMatchObject({ status: 'fail', order: 'confirmed' });
  });

  it('warns that an order may exist when the confirmation is missing', async () => {
    const { adapter, run } = setup({ hosts: ['shop.test'] });
    adapter.assertOrderConfirmation.mockRejectedValue(new Error('no confirmation'));
    expect(await run()).toMatchObject({ status: 'fail', order: 'sent' });
  });

  it('fails when the order step itself targets an unlisted host', async () => {
    const { adapter, guard, run } = setup({ hosts: ['shop.test'] });
    adapter.placeOrder.mockImplementation(async () => {
      guard.handleRequest('https://live.test/checkout/order');
    });
    adapter.assertOrderConfirmation.mockRejectedValue(new Error('no confirmation'));
    expect(await run()).toMatchObject({ status: 'fail', order: 'not-sent' });
  });
});

describe('guest customer', () => {
  it('is possible when the address step fails', async () => {
    const { adapter, run } = setup();
    adapter.fillAddress.mockRejectedValue(new Error('timeout'));
    expect((await run()).customer).toBe('possible');
  });

  it('is not created when the run stops before the address', async () => {
    const { adapter, run } = setup();
    adapter.addToCart.mockRejectedValue(new Error('timeout'));
    expect((await run()).customer).toBe('not-created');
  });
});

describe('repeating a step', () => {
  it.each([
    ['a page that took too long', new PageLoadError('timeout', 'slow'), 1],
    ['a page that answered with an error', new PageLoadError('status', 'broken', 500), 1],
    ['a complete search without products', new NoProductsError('none'), 1],
    ['a page that could not be reached', new PageLoadError('failed', 'refused'), 3],
    ['any other error', new Error('covered'), 3],
  ])('after %s', { timeout: 10_000 }, async (_, error, attempts) => {
    const { adapter, run } = setup();
    adapter.navigate.mockRejectedValue(error);
    const result = await run();
    expect(result.status).toBe('fail');
    expect(adapter.navigate).toHaveBeenCalledTimes(attempts);
  });
});

it.each([
  'https://user:s3cret@shop.test/',
  'https://user:s3cr@t@shop.test:8080/a',
  'HTTP://s3cret@shop.test',
])('keeps the credentials in %s out of the result', async (url) => {
  const { adapter, run } = setup();
  adapter.clickProduct.mockRejectedValue(new NoProductsError(`navigated to "${url}" twice: ${url}`));
  const result = await run();
  expect(JSON.stringify(result.steps)).not.toContain('s3cr');
  expect(JSON.stringify(result.steps)).toContain('shop.test');
});
