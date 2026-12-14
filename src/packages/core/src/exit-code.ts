import type { RunResult, ScenarioResult } from '@heron/recipes';

/**
 * 3 promises that nothing was checked, so one scenario that got further makes it 1.
 * An invalid setup (2) never gets this far: it is refused before the run.
 */
export function exitCodeFor(scenarios: readonly ScenarioResult[]): RunResult['exitCode'] {
  const failed = scenarios.filter((s) => s.status === 'fail');
  if (failed.length === 0) return 0;
  const onlyUnreachable =
    failed.every((s) => s.cause === 'environment') && !scenarios.some((s) => s.status === 'pass');
  return onlyUnreachable ? 3 : 1;
}
