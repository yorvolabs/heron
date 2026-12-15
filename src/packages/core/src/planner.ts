import type { HeronConfig, ExecutionPlan, Recipe } from '@heron/recipes';
import { DEFAULT_GUEST_EMAIL, mergeConfig, parseOrderHosts } from '@heron/recipes';

/** Builds the plan from settings that `checkConfig` has accepted. */
export function buildExecutionPlan(config: HeronConfig, recipe: Recipe): ExecutionPlan {
  const { selectors } = mergeConfig(recipe, config);
  const scenarios = config.scenarios
    ? config.scenarios.map((name) => recipe.scenarios[name]!)
    : Object.values(recipe.scenarios);

  return {
    // As browsers write it, with special characters in a password encoded.
    baseUrl: new URL(config.baseUrl).href,
    checkout: { ...config.checkout, email: config.checkout?.email ?? DEFAULT_GUEST_EMAIL },
    scenarios,
    timeout: config.timeout ?? 10_000,
    pageTimeout: config.pageTimeout ?? 30_000,
    screenshot: config.screenshot !== false,
    selectors,
    customSelectors: Object.keys(config.selectors ?? {}),
    productUrl: config.productUrl,
    placeRealOrdersOn: parseOrderHosts(config.placeRealOrdersOn),
  };
}
