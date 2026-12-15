import { STEP_EFFECTS, withoutCredentials } from '@heron/recipes';
import type {
  AdapterInterface,
  ExecutionPlan,
  Scenario,
  ScenarioResult,
  StepResult,
} from '@heron/recipes';
import type { StepExecutor } from './executor.js';
import { hostName, type OrderGuard } from './order-guard.js';

export interface ScenarioContext {
  plan: ExecutionPlan;
  adapter: AdapterInterface;
  executor: StepExecutor;
  guard: OrderGuard;
}

/** Runs a scenario's steps in an open page. */
export async function runSteps(scenario: Scenario, ctx: ScenarioContext): Promise<ScenarioResult> {
  const { plan, adapter, executor, guard } = ctx;
  const start = Date.now();
  const results: StepResult[] = [];
  let orderWithheldOn: string | undefined;

  const steps = scenario.steps.map((s) =>
    s.type === 'navigate' && !s.url ? { ...s, url: plan.baseUrl } : s
  );

  for (const [i, step] of steps.entries()) {
    if (STEP_EFFECTS[step.type] === 'order') {
      // A blocked request counts as a failure, although no step has failed yet.
      if (guard.blockedReason !== undefined) break;

      // The page's own address decides, because the store may have redirected to another host.
      const pageUrl = adapter.currentUrl();
      if (!guard.allows(pageUrl)) {
        if (guard.allows(plan.baseUrl)) {
          // The user expects an order here, so passing without one would hide the problem.
          const error =
            `Orders are allowed on ${hostName(plan.baseUrl)}, but the store redirected to ` +
            `${hostName(pageUrl)}, which isn't in "placeRealOrdersOn". No order was placed.`;
          results.push({ step, status: 'fail', duration: 0, error, cause: 'unclear' });
        } else {
          const ready = await executor.checkOrderReady(step, i);
          results.push(ready.status === 'fail' ? ready : { ...ready, status: 'skip' });
          if (ready.status === 'pass') orderWithheldOn = hostName(pageUrl);
        }
        break;
      }
      guard.beginOrderStep();
    }

    const result = await executor.execute(step, i);
    results.push(result);
    // Going on inside a broken checkout would only produce follow-up errors.
    if (result.status === 'fail') break;
  }

  // Before a blocked request can turn the confirmation step into a failure.
  const confirmed = results.some(
    (r) => r.step.type === 'assertOrderConfirmation' && r.status === 'pass'
  );

  if (guard.blockedReason !== undefined) {
    // The page breaks after a blocked request, so a later step's own error would mislead.
    const failed = results.findIndex((r) => r.status === 'fail');
    const at = failed === -1 ? results.length - 1 : failed;
    const { step, duration, alsoSeen, screenshotPath } = results[at]!;
    results[at] = {
      step,
      status: 'fail',
      duration,
      error: guard.blockedReason,
      cause: 'unclear',
      ...(alsoSeen && { alsoSeen }),
      screenshotPath,
    };
    orderWithheldOn = undefined;
  }

  for (const step of steps.slice(results.length)) {
    results.push({ step, status: 'skip', duration: 0 });
  }

  const cause = results.find((r) => r.status === 'fail')?.cause;
  const slowestPage = adapter.slowestPage();
  const customerStep = results.find((r) => STEP_EFFECTS[r.step.type] === 'customer');
  return {
    scenario,
    status: results.some((r) => r.status === 'fail') ? 'fail' : 'pass',
    duration: Date.now() - start,
    steps: results.map(withSafeUrl),
    order: confirmed ? 'confirmed' : guard.requestSent ? 'sent' : 'not-sent',
    ...(confirmed && executor.orderNumber !== undefined && { orderNumber: executor.orderNumber }),
    ...(orderWithheldOn !== undefined && { orderWithheldOn }),
    ...(cause !== undefined && { cause }),
    ...(slowestPage !== undefined && { slowestPage }),
    customer:
      customerStep === undefined || customerStep.status === 'skip'
        ? 'not-created'
        : customerStep.status === 'pass'
          ? 'created'
          : 'possible',
  };
}

/** Results end up in reports, so they must not carry a password. */
function withSafeUrl(result: StepResult): StepResult {
  const { step } = result;
  if (step.url === undefined) return result;
  return { ...result, step: { ...step, url: withoutCredentials(step.url) } };
}
