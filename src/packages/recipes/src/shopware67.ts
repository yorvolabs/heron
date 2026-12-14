import type { Recipe } from './types.js';
import { shopwareBaseRecipe } from './shopware.js';

// Shopware 6.7 — override selectors that changed between 6.6 and 6.7.
// Extend this as selector differences are verified against real stores.
export const shopware67Recipe: Recipe = {
  ...shopwareBaseRecipe,
  platform: 'shopware67',
  selectors: {
    ...shopwareBaseRecipe.selectors,
  },
};
