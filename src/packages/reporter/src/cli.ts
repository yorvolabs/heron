import chalk from 'chalk';
import type { RunResult, ScenarioResult, StepResult } from '@heron/recipes';

const PASS = chalk.green('✓');
const FAIL = chalk.red('✗');
const SKIP = chalk.gray('-');
const LINE = chalk.dim('─'.repeat(53));

function formatDuration(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

function scenarioIcon(result: ScenarioResult): string {
  if (result.status === 'pass') return PASS;
  if (result.status === 'fail') return FAIL;
  return SKIP;
}

function printFailedSteps(steps: StepResult[]): void {
  for (const s of steps) {
    if (s.status !== 'fail') continue;
    const stepLabel = `Step ${s.step.type}`;
    console.log(chalk.red(`     └─ ${stepLabel}`));
    if (s.error) {
      console.log(chalk.dim(`        ${s.error}`));
    }
    if (s.screenshotPath) {
      console.log(chalk.dim(`        Screenshot: ${s.screenshotPath}`));
    }
  }
}

export function printRunResult(result: RunResult): void {
  const host = (() => {
    try { return new URL(result.baseUrl).hostname; } catch { return result.baseUrl; }
  })();

  console.log('');
  console.log(
    `  ${chalk.bold('Heron')}  ·  Shopware Validation  ·  ${chalk.cyan(host)}`
  );
  console.log(`  ${LINE}`);

  for (const scenario of result.scenarios) {
    const icon = scenarioIcon(scenario);
    const name = scenario.scenario.name.padEnd(30);
    const duration =
      scenario.status === 'skip' ? chalk.dim('skipped') : formatDuration(scenario.duration);
    const tag = scenario.status === 'fail' ? chalk.red('  [FAILED]') : '';
    console.log(`  ${icon}  ${name}  ${chalk.dim(duration)}${tag}`);
    if (scenario.status === 'fail') {
      printFailedSteps(scenario.steps);
    }
  }

  console.log(`  ${LINE}`);

  const summary: string[] = [];
  if (result.passed) summary.push(chalk.green(`${result.passed} passed`));
  if (result.failed) summary.push(chalk.red(`${result.failed} failed`));
  if (result.skipped) summary.push(chalk.gray(`${result.skipped} skipped`));
  summary.push(`Total: ${formatDuration(result.duration)}`);

  console.log(`  ${summary.join('  ·  ')}`);
  console.log('');
}
