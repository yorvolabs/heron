import { writeFileSync, existsSync } from 'fs';
import { PLATFORMS, type Platform } from '@heron/core';

const template = (platform: Platform) => `extends: ${platform}
baseUrl: https://staging.example.com

# auth:
#   username: test@example.com
#   password: Test1234!

# Heron stops before placing the order unless the store's host is listed here.
# Every run then places a REAL order: stock, emails and connected systems included.
# Even without an order, a run creates a guest customer in the store.
# placeRealOrdersOn:
#   - staging.example.com

# checkout:
#   paymentMethod: Invoice
#   shippingMethod: Standard

# Skip the product search and test one product:
# productUrl: /My-product/SKU123

# How long to wait, in milliseconds, for an element and for a page to load:
# timeout: 10000
# pageTimeout: 30000

# Which scenarios to run (leave empty to run all):
# scenarios:
#   - guest_checkout

# Override selectors for your custom theme:
# selectors:
#   add_to_cart: "button.my-custom-buy-btn"
`;

export function runInit(options: { platform?: string; force: boolean }): void {
  const platform = PLATFORMS.find((p) => p === options.platform);
  if (!platform) {
    console.error(`Choose the store's version: heron init --platform ${PLATFORMS.join(' | ')}`);
    process.exit(2);
  }

  const dest = './heron.yml';

  if (existsSync(dest) && !options.force) {
    console.error(`heron.yml already exists. Use --force to overwrite.`);
    process.exit(2);
  }

  writeFileSync(dest, template(platform), 'utf8');
  console.log(`Created heron.yml`);
}
