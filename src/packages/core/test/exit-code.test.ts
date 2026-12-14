import type { FailureCause, ScenarioResult } from '@heron/recipes';
import { expect, it } from 'vitest';
import { exitCodeFor } from '../src/exit-code.js';

const scenario = (outcome: 'pass' | 'skip' | FailureCause) =>
  (outcome === 'pass' || outcome === 'skip'
    ? { status: outcome }
    : { status: 'fail', cause: outcome }) as ScenarioResult;

it.each([
  [['pass'], 0],
  [['store'], 1],
  [['slow'], 1],
  [['unclear'], 1],
  [['environment'], 3],
  [['environment', 'skip'], 3],
  [['environment', 'environment'], 3],
  [['environment', 'store'], 1],
  [['environment', 'pass'], 1],
] as const)('%j exits %i', (outcomes, code) => {
  expect(exitCodeFor(outcomes.map(scenario))).toBe(code);
});
