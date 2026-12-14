import type { HeronConfig, ExecutionPlan, Recipe, Scenario } from '@heron/recipes';
import { mergeConfig, parseOrderHosts } from '@heron/recipes';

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
    baseUrl: config.baseUrl,
    auth: config.auth ?? {},
    checkout: config.checkout ?? {},
    scenarios,
    timeout: config.timeout ?? 10_000,
    screenshot: config.screenshot !== false,
    continueOnFailure: config.continueOnFailure ?? false,
    selectors,
    productUrl: config.productUrl,
    placeRealOrdersOn: parseOrderHosts(config.placeRealOrdersOn),
  };
}
