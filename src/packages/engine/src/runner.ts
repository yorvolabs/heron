import { join } from 'path';
import { chromium } from '@playwright/test';
import type { ExecutionPlan, Scenario, ScenarioResult, StepResult } from '@heron/recipes';
import { ShopwareAdapter } from '@heron/adapters';
import { StepExecutor } from './executor.js';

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
    const context = await browser.newContext({ baseURL: this.plan.baseUrl });
    const page = await context.newPage();
    page.setDefaultTimeout(this.plan.timeout);

    const adapter = new ShopwareAdapter(page, { plan: this.plan, screenshotDir });
    const executor = new StepExecutor(adapter, this.plan.timeout, this.plan.screenshot);

    const stepResults: StepResult[] = [];
    const start = Date.now();

    try {
      // Patch navigate step: inject baseUrl when no explicit URL is set.
      const steps = scenario.steps.map((s) =>
        s.type === 'navigate' && !s.url ? { ...s, url: this.plan.baseUrl } : s
      );

      for (let i = 0; i < steps.length; i++) {
        const result = await executor.execute(steps[i]!, this.plan.auth, i);
        stepResults.push(result);

        if (result.status === 'fail' && !this.plan.continueOnFailure) {
          // Mark remaining steps as skipped.
          for (let j = i + 1; j < steps.length; j++) {
            stepResults.push({ step: steps[j]!, status: 'skip', duration: 0 });
          }
          break;
        }
      }
    } finally {
      await browser.close();
    }

    const failed = stepResults.some((r) => r.status === 'fail');
    return {
      scenario,
      status: failed ? 'fail' : 'pass',
      duration: Date.now() - start,
      steps: stepResults,
    };
  }

  private skippedResult(scenario: Scenario): ScenarioResult {
    return {
      scenario,
      status: 'skip',
      duration: 0,
      steps: scenario.steps.map((s) => ({ step: s, status: 'skip', duration: 0 })),
    };
  }
}
