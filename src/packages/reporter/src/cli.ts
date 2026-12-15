import chalk from 'chalk';
import type { RunResult, ScenarioResult, StepResult } from '@heron/recipes';

const PASS = chalk.green('✓');
const FAIL = chalk.red('✗');
const SKIP = chalk.gray('-');
const LINE = chalk.dim('─'.repeat(53));

function formatDuration(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

/** A page slower than this is worth a mention, even when the checkout worked. */
const SLOW_PAGE_MS = 5_000;
const MAX_ALSO_SEEN = 5;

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
    if (s.advice) console.log(`        ${s.advice}`);
    for (const line of s.evidence ?? []) {
      console.log(chalk.dim(`        ${line}`));
    }
    if (s.screenshotPath) {
      console.log(chalk.dim(`        Screenshot: ${s.screenshotPath}`));
    }
  }
}

function isFlaky(result: ScenarioResult): boolean {
  return result.steps.some((s) => s.status === 'pass' && s.earlierErrors !== undefined);
}

/** Things that deserve a look, whether or not the scenario passed. */
function printRemarks(result: ScenarioResult): void {
  for (const s of result.steps) {
    if (s.status !== 'pass' || s.earlierErrors === undefined) continue;
    const times = s.earlierErrors.length + 1;
    console.log(chalk.yellow(`     └─ Step ${s.step.type} passed only on attempt ${times}. Before that:`));
    for (const error of new Set(s.earlierErrors)) console.log(chalk.dim(`        ${error}`));
  }
  const { slowestPage } = result;
  if (result.status === 'pass' && slowestPage !== undefined && slowestPage.duration > SLOW_PAGE_MS) {
    console.log(
      chalk.yellow(`     └─ Slowest page: ${slowestPage.address} took ${formatDuration(slowestPage.duration)}`)
    );
  }
  const errors = result.steps.map((s) => s.error ?? '').join('\n');
  // A request can fail in one step and be the reason why the next one fails.
  const isNew = (line: string) => !errors.includes(`${line.split(' ')[0]} `);
  const alsoSeen = [...new Set(result.steps.flatMap((s) => s.alsoSeen ?? []))].filter(isNew);
  if (alsoSeen.length > 0) {
    console.log(chalk.dim('     └─ Also seen in the background:'));
    for (const line of alsoSeen.slice(0, MAX_ALSO_SEEN)) console.log(chalk.dim(`        ${line}`));
    const more = alsoSeen.length - MAX_ALSO_SEEN;
    if (more > 0) console.log(chalk.dim(`        and ${more} more`));
  }
}

function printOrderNotice(result: ScenarioResult): void {
  if (result.orderWithheldOn !== undefined) {
    const host = result.orderWithheldOn;
    console.log(chalk.yellow(`     └─ "${host}" isn't in placeRealOrdersOn, so Heron stopped at the order button.`));
    console.log(chalk.dim('        Placing an order and its confirmation were not tested.'));
  }
  if (result.order === 'sent') {
    console.log(chalk.yellow('     └─ An order was sent but not confirmed. It may exist in the store.'));
  }
  if (result.order === 'confirmed') {
    const order = result.orderNumber === undefined ? 'An order' : `Order ${result.orderNumber}`;
    console.log(chalk.yellow(`     └─ ${order} was placed and confirmed. It exists in the store.`));
  }
  if (result.customer === 'created') {
    console.log(chalk.dim('        This run created a guest customer in the store.'));
  } else if (result.customer === 'possible') {
    console.log(chalk.dim('        This run may have created a guest customer in the store.'));
  }
}

export function printRunResult(result: RunResult): void {
  const host = (() => {
    try { return new URL(result.baseUrl).hostname; } catch { return result.baseUrl; }
  })();

  console.log('');
  console.log(
    `  ${chalk.bold('Heron')}  ·  ${result.platformName}  ·  ${chalk.cyan(host)}`
  );
  console.log(`  ${LINE}`);

  for (const scenario of result.scenarios) {
    const icon = scenarioIcon(scenario);
    const name = scenario.scenario.name.padEnd(30);
    const duration =
      scenario.status === 'skip' ? chalk.dim('skipped') : formatDuration(scenario.duration);
    const withheld = scenario.orderWithheldOn !== undefined;
    const tag =
      (scenario.status === 'fail' ? chalk.red(`  [FAILED: ${scenario.cause ?? 'unclear'}]`) : '') +
      (scenario.status === 'pass' && isFlaky(scenario) ? chalk.yellow('  [FLAKY]') : '') +
      (withheld ? chalk.yellow('  Order not placed') : '');
    console.log(`  ${icon}  ${name}  ${chalk.dim(duration)}${tag}`);
    if (scenario.status === 'fail') {
      printFailedSteps(scenario.steps);
    }
    printOrderNotice(scenario);
    printRemarks(scenario);
  }

  console.log(`  ${LINE}`);

  const summary: string[] = [];
  if (result.passed) summary.push(chalk.green(`${result.passed} passed`));
  const flaky = result.scenarios.filter((s) => s.status === 'pass' && isFlaky(s)).length;
  if (flaky) summary.push(chalk.yellow(`${flaky} flaky`));
  if (result.failed) summary.push(chalk.red(`${result.failed} failed`));
  if (result.skipped) summary.push(chalk.gray(`${result.skipped} skipped`));
  if (result.scenarios.some((s) => s.orderWithheldOn !== undefined)) {
    summary.push(chalk.yellow('Order not placed'));
  }
  summary.push(`Total: ${formatDuration(result.duration)}`);

  console.log(`  ${summary.join('  ·  ')}`);
  console.log('');
}
