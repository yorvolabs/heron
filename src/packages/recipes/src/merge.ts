import type { HeronConfig, Platform, Recipe } from './types.js';
import { shopware66Recipe } from './shopware66.js';
import { shopware67Recipe } from './shopware67.js';

const RECIPES: Record<Platform, Recipe> = {
  'shopware6.6': shopware66Recipe,
  'shopware6.7': shopware67Recipe,
};

export function resolveRecipe(platform: Platform): Recipe {
  const recipe = RECIPES[platform];
  if (!recipe) {
    throw new Error(
      `Unknown platform "${platform}". Valid platforms: ${Object.keys(RECIPES).join(', ')}`
    );
  }
  return recipe;
}

/**
 * Merges recipe defaults with user config overrides.
 * Layer order (lowest to highest priority): recipe → config → CLI flags.
 * Selectors are merged at key level: user key replaces only that key.
 */
export function mergeConfig(recipe: Recipe, config: HeronConfig): {
  selectors: Record<string, string>;
} {
  return {
    selectors: {
      ...recipe.selectors,
      ...(config.selectors ?? {}),
    },
  };
}
