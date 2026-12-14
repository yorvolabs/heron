import { join } from 'path';
import { chromium } from '@playwright/test';
import type { ExecutionPlan, Scenario, ScenarioResult } from '@heron/recipes';
import { ShopwareAdapter } from '@heron/adapters';
import { StepExecutor } from './executor.js';
import { OrderGuard } from './order-guard.js';
import { runSteps } from './scenario.js';

export interface ScenarioRunnerOptions {
  plan: ExecutionPlan;
  outputDir: string;
  headed: boolean;
}

export class ScenarioRunner {
  private readonly plan: ExecutionPlan;
  private readonly outputDir: string;
  private readonly headed: boolean;

  constructor(options: ScenarioRunnerOptions) {
    this.plan = options.plan;
    this.outputDir = options.outputDir;
    this.headed = options.headed;
  }

  async runAll(): Promise<ScenarioResult[]> {
    const results: ScenarioResult[] = [];

    for (const scenario of this.plan.scenarios) {
      const result = await this.runScenario(scenario);
      results.push(result);

      if (result.status === 'fail' && !this.plan.continueOnFailure) {
        const remaining = this.plan.scenarios.slice(results.length).map((s) =>
          this.skippedResult(s)
        );
        results.push(...remaining);
        break;
      }
    }

    return results;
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
        (route) => (guard.handleRequest(route.request().url()) ? route.continue() : route.abort())
      );

      const page = await context.newPage();
      page.setDefaultTimeout(this.plan.timeout);
      page.setDefaultNavigationTimeout(this.plan.pageTimeout);
      const adapter = new ShopwareAdapter(page, { plan: this.plan, screenshotDir });
      const executor = new StepExecutor(adapter, this.plan.timeout, this.plan.screenshot);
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
