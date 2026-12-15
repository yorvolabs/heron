import { join } from 'path';
import { chromium } from '@playwright/test';
import type { ExecutionPlan, Scenario, ScenarioResult } from '@heron/recipes';
import { checkSelectors, ShopwareAdapter } from '@heron/adapters';
import { StepExecutor } from './executor.js';
import type { RunProgress } from './failure.js';
import { OrderGuard } from './order-guard.js';
import { runSteps } from './scenario.js';

export interface ScenarioRunnerOptions {
  plan: ExecutionPlan;
  outputDir: string;
  headed: boolean;
  /** Stop after the first failed scenario. The rest are reported as skipped. */
  bail: boolean;
}

export class ScenarioRunner {
  private readonly plan: ExecutionPlan;
  private readonly outputDir: string;
  private readonly headed: boolean;
  private readonly bail: boolean;
  private readonly progress: RunProgress = { pageLoaded: false };

  constructor(options: ScenarioRunnerOptions) {
    this.plan = options.plan;
    this.outputDir = options.outputDir;
    this.headed = options.headed;
    this.bail = options.bail;
  }

  async runAll(): Promise<ScenarioResult[]> {
    await this.refuseInvalidSelectors();
    const results: ScenarioResult[] = [];

    for (const scenario of this.plan.scenarios) {
      const result = await this.runScenario(scenario);
      results.push(result);

      if (result.status === 'fail' && this.bail) {
        const remaining = this.plan.scenarios.slice(results.length).map((s) =>
          this.skippedResult(s)
        );
        results.push(...remaining);
        break;
      }
    }

    return results;
  }

  /** Before the store is visited, because a run that stops halfway leaves a customer behind. */
  private async refuseInvalidSelectors(): Promise<void> {
    const selectors: Record<string, unknown> = { ...this.plan.selectors };
    for (const { selector } of this.plan.scenarios.flatMap((s) => s.steps)) {
      if (selector !== undefined) selectors[selector] ??= selector;
    }
    const invalid = await checkSelectors(selectors);
    if (invalid.length === 0) return;
    throw Object.assign(
      new Error(`Not a valid selector: ${invalid.map((name) => `"${name}"`).join(', ')}. The store was not visited.`),
      { code: 'CONFIG_INVALID' }
    );
  }

  private async runScenario(scenario: Scenario): Promise<ScenarioResult> {
    const screenshotDir = join(this.outputDir, 'screenshots');
    const browser = await chromium.launch({ headless: !this.headed });
    try {
      const context = await browser.newContext({
        baseURL: this.plan.baseUrl,
        // Requests made by a service worker would bypass the order guard.
        serviceWorkers: 'block',
      });
      // On the context and before the first page, so that no tab can escape it.
      const guard = new OrderGuard(this.plan.placeRealOrdersOn);
      await context.route(
        (url) => ShopwareAdapter.isOrderRequest(url),
        (route) => (guard.handleRequest(route.request().url()) ? route.continue() : route.abort('blockedbyclient'))
      );

      const page = await context.newPage();
      page.setDefaultTimeout(this.plan.timeout);
      page.setDefaultNavigationTimeout(this.plan.pageTimeout);
      const adapter = new ShopwareAdapter(page, { plan: this.plan, screenshotDir });
      const executor = new StepExecutor(adapter, this.plan.screenshot, this.progress);
      return await runSteps(scenario, { plan: this.plan, adapter, executor, guard });
    } finally {
      await browser.close();
    }
  }

  private skippedResult(scenario: Scenario): ScenarioResult {
    return {
      scenario,
      status: 'skip',
      duration: 0,
      steps: scenario.steps.map((s) => ({ step: s, status: 'skip', duration: 0 })),
      order: 'not-sent',
      customer: 'not-created',
    };
  }
}
