import type { Recipe } from './types.js';
import { shopwareBaseRecipe } from './shopware.js';

// Shopware 6.7: only the selectors that differ from the base.
// Checked against the stock Shopware 6.7.2.2 storefront.
export const shopware67Recipe: Recipe = {
  ...shopwareBaseRecipe,
  platform: 'shopware6.7',
  name: 'Shopware 6.7',
  selectors: {
    ...shopwareBaseRecipe.selectors,
    address_firstname: '#billingAddress-personalFirstName',
    address_lastname: '#billingAddress-personalLastName',
    address_street: '#billingAddress-AddressStreet',
  },
};
