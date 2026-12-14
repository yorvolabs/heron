import { NoProductsError, PageLoadError } from '@heron/adapters';
import type { Step, StepResult, AdapterInterface, HeronAuth } from '@heron/recipes';

const RETRY_COUNT = 2;
const RETRY_DELAY_MS = 1_000;

async function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The page did answer, has had all the time it may take, or the store was searched completely. */
function isFinal(err: unknown): boolean {
  return err instanceof NoProductsError || (err instanceof PageLoadError && err.reason !== 'failed');
}

/** The browser's own messages quote addresses in full, such as https://user:password@host. */
function withoutCredentials(text: string): string {
  return text.replace(/(https?:\/\/)[^\s/?#"']*@/gi, '$1');
}

export class StepExecutor {
  private readonly adapter: AdapterInterface;
  private readonly timeout: number;
  private readonly screenshotOnFail: boolean;

  constructor(adapter: AdapterInterface, timeout: number, screenshotOnFail: boolean) {
    this.adapter = adapter;
    this.timeout = timeout;
    this.screenshotOnFail = screenshotOnFail;
  }

  execute(step: Step, auth: HeronAuth, stepIndex: number): Promise<StepResult> {
    return this.attempt(step, stepIndex, () => this.dispatch(step, auth));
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
    let lastError: string | undefined;

    // Repeating a step such as placeOrder could create a second order, so retries are opt-in.
    const retries = step.retryable ? RETRY_COUNT : 0;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        await action();
        return { step, status: 'pass', duration: Date.now() - start };
      } catch (err: unknown) {
        lastError = withoutCredentials(err instanceof Error ? err.message : String(err));
        if (isFinal(err)) break;
        if (attempt < retries) {
          await delay(RETRY_DELAY_MS);
        }
      }
    }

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
      duration: Date.now() - start,
      error: lastError,
      screenshotPath,
    };
  }

  private async dispatch(step: Step, auth: HeronAuth): Promise<void> {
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
        await a.fillAddress(auth);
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
        await a.assertOrderConfirmation();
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
