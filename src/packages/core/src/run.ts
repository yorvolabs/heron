import type { HeronConfig, RunResult } from '@heron/recipes';
import { resolveRecipe, withoutCredentials } from '@heron/recipes';
import { ScenarioRunner } from '@heron/engine';
import { exitCodeFor } from './exit-code.js';
import { buildExecutionPlan } from './planner.js';
import { checkConfig } from './settings.js';

export interface RunOptions {
  config: HeronConfig;
  outputDir?: string;
  headed?: boolean;
  bail?: boolean;
}

export async function run(options: RunOptions): Promise<RunResult> {
  const { outputDir = './heron-report', headed = false, bail = false } = options;
  // First, so that every problem is reported before anything else can fail. Settings from
  // loadConfig pass again; a config given in code is checked here for the first time.
  const config = checkConfig({ config: { source: 'config', values: options.config } });

  const recipe = resolveRecipe(config.extends);
  const plan = buildExecutionPlan(config, recipe);

  const runner = new ScenarioRunner({ plan, outputDir, headed, bail });
  const start = Date.now();
  const scenarioResults = await runner.runAll();
  const duration = Date.now() - start;

  const passed = scenarioResults.filter((r: { status: string }) => r.status === 'pass').length;
  const failed = scenarioResults.filter((r: { status: string }) => r.status === 'fail').length;
  const skipped = scenarioResults.filter((r: { status: string }) => r.status === 'skip').length;

  return {
    baseUrl: withoutCredentials(plan.baseUrl),
    platform: config.extends,
    platformName: recipe.name,
    duration,
    scenarios: scenarioResults,
    passed,
    failed,
    skipped,
    exitCode: exitCodeFor(scenarioResults),
  };
}
