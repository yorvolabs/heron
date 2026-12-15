import { address, NoProductsError, PageLoadError } from '@heron/adapters';
import { withoutCredentials } from '@heron/recipes';
import type { AdapterInterface, FailureCause, Step, StepResult } from '@heron/recipes';
import { explain, machineLoad, type RunProgress } from './failure.js';

const RETRY_COUNT = 2;
const RETRY_DELAY_MS = 1_000;
const INSPECT_TIMEOUT_MS = 3_000;

async function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The page did answer, has had all the time it may take, or the store was searched completely. */
function isFinal(err: unknown): boolean {
  return err instanceof NoProductsError || (err instanceof PageLoadError && err.reason !== 'failed');
}

function listed<K extends 'alsoSeen' | 'evidence' | 'earlierErrors'>(
  key: K,
  lines: string[]
): Partial<Record<K, string[]>> {
  return lines.length > 0 ? ({ [key]: lines } as Record<K, string[]>) : {};
}

/** What caused the failure isn't something seen besides it. */
function isAbout(line: string, err: unknown): boolean {
  return err instanceof PageLoadError && line.startsWith(`${address(err.details.url)} `);
}

export class StepExecutor {
  private readonly adapter: AdapterInterface;
  private readonly screenshotOnFail: boolean;
  private readonly progress: RunProgress;
  /** The number the last passed order confirmation showed. */
  orderNumber: string | undefined;

  constructor(adapter: AdapterInterface, screenshotOnFail: boolean, progress: RunProgress) {
    this.adapter = adapter;
    this.screenshotOnFail = screenshotOnFail;
    this.progress = progress;
  }

  execute(step: Step, stepIndex: number): Promise<StepResult> {
    return this.attempt(step, stepIndex, () => this.dispatch(step));
  }

  /** Runs the order step's checks without placing the order. */
  checkOrderReady(step: Step, stepIndex: number): Promise<StepResult> {
    return this.attempt(step, stepIndex, () => this.adapter.checkOrderReady());
  }

  private async attempt(
    step: Step,
    stepIndex: number,
    action: () => Promise<void>
  ): Promise<StepResult> {
    const start = Date.now();
    const messages: string[] = [];
    let lastError: unknown;

    // Repeating a step such as placeOrder could create a second order, so retries are opt-in.
    const retries = step.retryable ? RETRY_COUNT : 0;
    for (let attempt = 0; attempt <= retries; attempt++) {
      this.adapter.beginAttempt();
      try {
        await action();
        this.progress.pageLoaded = true;
        return {
          step,
          status: 'pass',
          duration: Date.now() - start,
          ...listed('alsoSeen', this.adapter.alsoSeen(false)),
          ...listed('earlierErrors', messages),
        };
      } catch (err: unknown) {
        lastError = err;
        // The browser's own messages quote addresses in full.
        messages.push(withoutCredentials(err instanceof Error ? err.message : String(err)));
        if (isFinal(err)) break;
        if (attempt < retries) {
          await delay(RETRY_DELAY_MS);
        }
      }
    }

    const duration = Date.now() - start;
    const { cause, advice } = explain(lastError, this.progress);
    const alsoSeen = this.adapter.alsoSeen(true).filter((line) => !isAbout(line, lastError));
    const evidence = await this.evidence(step, lastError, cause);

    let screenshotPath: string | undefined;
    if (this.screenshotOnFail) {
      try {
        screenshotPath = await this.adapter.screenshot(`step-${stepIndex}-${step.type}`);
      } catch {
        // Screenshot failure must not mask the original step failure.
      }
    }

    return {
      step,
      status: 'fail',
      duration,
      error: messages.at(-1),
      cause,
      ...(advice !== undefined && { advice }),
      ...listed('evidence', evidence),
      ...listed('alsoSeen', alsoSeen),
      ...listed('earlierErrors', messages.slice(0, -1)),
      screenshotPath,
    };
  }

  private async evidence(step: Step, err: unknown, cause: FailureCause): Promise<string[]> {
    if (cause === 'slow') {
      const load = machineLoad();
      return load === undefined ? [] : [load];
    }
    // The address and the status already say everything about a page that didn't load.
    if (err instanceof PageLoadError) return [];
    // Explaining a failure must not take long or fail itself, even if the page hangs.
    return Promise.race([this.adapter.inspect(step).catch(() => []), delay(INSPECT_TIMEOUT_MS).then(() => [])]);
  }

  private async dispatch(step: Step): Promise<void> {
    const a = this.adapter;
    switch (step.type) {
      case 'navigate':
        await a.navigate(step.url ?? '');
        break;
      case 'clickProduct':
        await a.clickProduct();
        break;
      case 'addToCart':
        await a.addToCart();
        break;
      case 'openCart':
        await a.openCart();
        break;
      case 'beginCheckout':
        await a.beginCheckout();
        break;
      case 'fillAddress':
        await a.fillAddress();
        break;
      case 'selectShipping':
        await a.selectShipping();
        break;
      case 'selectPayment':
        await a.selectPayment();
        break;
      case 'placeOrder':
        await a.placeOrder();
        break;
      case 'assertOrderConfirmation':
        this.orderNumber = await a.assertOrderConfirmation();
        break;
      case 'assertVisible':
        await a.assertVisible(step.selector ?? '');
        break;
      case 'assertText':
        await a.assertText(step.selector ?? '', step.value ?? '');
        break;
      default: {
        const exhaustive: never = step.type;
        throw new Error(`Unknown step type: ${exhaustive}`);
      }
    }
  }
}
