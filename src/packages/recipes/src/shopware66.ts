import type { Recipe } from './types.js';
import { shopwareBaseRecipe } from './shopware.js';

// Shopware 6.6 — inherits all base selectors.
// Override here only when 6.6 diverges from base.
export const shopware66Recipe: Recipe = {
  ...shopwareBaseRecipe,
  platform: 'shopware6.6',
  name: 'Shopware 6.6',
};
