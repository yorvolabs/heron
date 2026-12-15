import { printRunResult } from '@heron/reporter';
import type { RunResult, ScenarioResult, StepResult } from '@heron/recipes';
import { expect, it, vi } from 'vitest';

function print(scenario: Partial<ScenarioResult>, step: Partial<StepResult>): string {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const status = scenario.status ?? 'pass';
  printRunResult({
    baseUrl: 'https://shop.test/',
    platform: 'shopware6.6',
    platformName: 'Shopware 6.6',
    duration: 1,
    passed: status === 'pass' ? 1 : 0,
    failed: status === 'fail' ? 1 : 0,
    skipped: 0,
    exitCode: status === 'fail' ? 1 : 0,
    scenarios: [
      {
        scenario: { name: 'Guest Checkout', tags: [], steps: [] },
        status,
        duration: 1,
        steps: [{ step: { type: 'navigate' }, status, duration: 1, ...step }],
        order: 'not-sent',
        customer: 'not-created',
        ...scenario,
      },
    ],
  } satisfies RunResult);
  const printed = log.mock.calls.flat().join('\n').replace(/\u001b\[\d+m/g, '');
  log.mockRestore();
  return printed;
}

it("names the store's platform and host in the header", () => {
  const header = print({}, {}).split('\n').find((line) => line.includes('Heron'));
  expect(header?.trim()).toBe('Heron  ·  Shopware 6.6  ·  shop.test');
});

it('names the order a run placed', () => {
  const report = print({ order: 'confirmed', orderNumber: '10042' }, {});
  expect(report).toContain('Order 10042 was placed and confirmed. It exists in the store.');
});

it('says an order exists when a later check failed', () => {
  const report = print({ status: 'fail', cause: 'store', order: 'confirmed', orderNumber: '10042' }, { error: 'x' });
  expect(report).toContain('Order 10042 was placed and confirmed.');
});

it('prints the cause, the advice and the evidence of a failure', () => {
  const report = print(
    { status: 'fail', cause: 'slow' },
    { error: 'Too late.', advice: 'Look at the server.', evidence: ['Load: 9'], alsoSeen: ['/w answered 500'] }
  );
  expect(report).toContain('[FAILED: slow]');
  for (const line of ['Too late.', 'Look at the server.', 'Load: 9', '/w answered 500']) expect(report).toContain(line);
});

it('does not call a pass after a repeat a clean pass', () => {
  const report = print({}, { earlierErrors: ['refused', 'refused'] });
  expect(report).toContain('[FLAKY]');
  expect(report).toContain('Step navigate passed only on attempt 3');
  expect(report).toContain('1 passed  ·  1 flaky');
});

it('mentions the slowest page of a pass only when it took over 5 s', () => {
  const address = 'https://shop.test/a';
  expect(print({ slowestPage: { address, duration: 5_100 } }, {})).toContain(`${address} took 5.1 s`);
  expect(print({ slowestPage: { address, duration: 4_900 } }, {})).not.toContain(address);
});
