import type { HeronConfig, ExecutionPlan, Recipe, Scenario } from '@heron/recipes';
import { hasAtSignAfterHost, mergeConfig, parseOrderHosts } from '@heron/recipes';

export function buildExecutionPlan(config: HeronConfig, recipe: Recipe): ExecutionPlan {
  const { selectors } = mergeConfig(recipe, config);

  const allScenarios = Object.values(recipe.scenarios);
  const selectedNames = config.scenarios;

  let scenarios: Scenario[];
  if (!selectedNames || selectedNames.length === 0) {
    scenarios = allScenarios;
  } else {
    scenarios = selectedNames.map((name) => {
      const s = recipe.scenarios[name];
      if (!s) {
        throw Object.assign(
          new Error(
            `Unknown scenario "${name}". Available: ${Object.keys(recipe.scenarios).join(', ')}`
          ),
          { code: 'CONFIG_INVALID' }
        );
      }
      return s;
    });
  }

  return {
    baseUrl: webAddress(config.baseUrl),
    auth: config.auth ?? {},
    checkout: config.checkout ?? {},
    scenarios,
    timeout: milliseconds('timeout', config.timeout, 10_000),
    pageTimeout: milliseconds('pageTimeout', config.pageTimeout, 30_000),
    screenshot: config.screenshot !== false,
    continueOnFailure: config.continueOnFailure ?? false,
    selectors,
    customSelectors: Object.keys(config.selectors ?? {}),
    productUrl: config.productUrl,
    placeRealOrdersOn: parseOrderHosts(config.placeRealOrdersOn),
  };
}

/** Timers can't hold more than this, and would fire at once. */
const MAX_MILLISECONDS = 2 ** 31 - 1;

function milliseconds(key: string, value: unknown, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value === 'number' && value > 0 && value <= MAX_MILLISECONDS) return value;
  throw Object.assign(
    new Error(`"${key}" must be a number of milliseconds above 0, such as ${fallback}.`),
    { code: 'CONFIG_INVALID' }
  );
}

/** Returns the address as browsers write it, with special characters in a password encoded. */
function webAddress(value: string): string {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  if (url && /^https?:$/.test(url.protocol) && !hasAtSignAfterHost(url)) return url.href;
  // The value itself isn't printed: it may contain a password.
  throw Object.assign(
    new Error(
      '"baseUrl" must be a full address, such as https://staging.example.com.' +
        (value.includes('@')
          ? ' In a user name or password, write / as %2F, ? as %3F, # as %23 and @ as %40.'
          : '')
    ),
    { code: 'CONFIG_INVALID' }
  );
}
