import { writeFileSync, existsSync } from 'fs';

const TEMPLATE = `extends: shopware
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

# Which scenarios to run (leave empty to run all):
# scenarios:
#   - guest_checkout

# Override selectors for your custom theme:
# selectors:
#   add_to_cart: "button.my-custom-buy-btn"
`;

export function runInit(options: { platform: string; force: boolean }): void {
  const dest = './heron.yml';

  if (existsSync(dest) && !options.force) {
    console.error(`heron.yml already exists. Use --force to overwrite.`);
    process.exit(2);
  }

  const content =
    options.platform === 'shopware67'
      ? TEMPLATE.replace('extends: shopware', 'extends: shopware67')
      : TEMPLATE;

  writeFileSync(dest, content, 'utf8');
  console.log(`Created heron.yml`);
}
