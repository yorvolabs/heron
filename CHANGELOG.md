# Changelog

Every release of `@yorvolabs/heron`. A release candidate (`-rc.N`) is published under npm's `next` tag.

## 0.1.0 (2026-12-16)

The first release of Heron: a command-line tool that goes through an online store's checkout in a real browser after a deployment, and says whether the store still works. The same code as 0.1.0-rc.3.

- **Stores:** the stock storefronts of Shopware 6.6 and 6.7 (`extends: shopware6.6` or `shopware6.7`), checked on 6.6.10.6 and 6.7.2.2.
- **Guest checkout:** product, cart, address, shipping, payment, and the order confirmation. Selectors can be replaced for a custom theme.
- **Orders:** no order is placed unless the store's host is listed in `placeRealOrdersOn`. Otherwise the run stops at a ready order button. A run that placed an order names it: `Order 10042 was placed and confirmed. It exists in the store.`
- **Why it failed:** each failure names its cause (`store`, `slow`, `environment` or `unclear`), and the exit code says what to do: 0 passed, 1 a scenario failed, 2 the configuration is invalid, 3 nothing could be checked.
- **Strict settings:** `heron.yml`, `HERON_BASE_URL` and the flags are checked together before the browser starts, and every problem is listed at once. Unknown keys are refused, with the closest valid one. Values are never printed.
- **Install:** `npm install -g @yorvolabs/heron`, then `npx -y playwright@1.65.2 install chromium --with-deps`. Needs Node.js 22 or later. Runs on Ubuntu 26.04.
- **Documentation:** guides for getting started, configuration, orders, results, custom themes, CI and Shopware, in `docs/`; a security policy, a support page and contribution rules.
- **Publishing:** the package is published only from the release workflow, through npm's trusted publishing. Its provenance names the workflow and the commit it was built from: check it with `npm audit signatures`.

## 0.1.0-rc.3 (2026-12-16)

- **No change to Heron itself:** the same code as 0.1.0-rc.2.
- **Publishing:** the package is published only from the release workflow, through npm's trusted publishing, never with a token. Its provenance names the workflow and the commit it was built from: check it with `npm audit signatures`.

## 0.1.0-rc.2 (2026-12-16)

- **Browser:** Heron now runs with Playwright 1.65.2 and its Chromium (Chrome for Testing 159). Install the browser again: `npx -y playwright@1.65.2 install chromium --with-deps`. It also runs on Ubuntu 26.04.
- **Order number:** a run that placed an order names it: `Order 10042 was placed and confirmed. It exists in the store.` Before, a passing run with an order said nothing about it.
- **Run header:** a run's header names the store's platform, such as `Heron  ·  Shopware 6.7  ·  staging.example.com`, instead of "Shopware Validation". `heron --help` describes Heron as a check of an online store's checkout.
- **Documentation:** guides for getting started, configuration, orders, results, custom themes, CI and Shopware, in `docs/`; a security policy, a support page and contribution rules.

## 0.1.0-rc.1 (2026-12-15)

The first release candidate of Heron: a command-line tool that goes through an online store's checkout in a real browser after a deployment, and says whether the store still works.

- **Stores:** the stock storefronts of Shopware 6.6 and 6.7 (`extends: shopware6.6` or `shopware6.7`), checked on 6.6.10.6 and 6.7.2.2.
- **Guest checkout:** product, cart, address, shipping, payment, and the order confirmation. Selectors can be replaced for a custom theme.
- **Orders:** no order is placed unless the store's host is listed in `placeRealOrdersOn`. Otherwise the run stops at a ready order button.
- **Why it failed:** each failure names its cause (`store`, `slow`, `environment` or `unclear`), and the exit code says what to do: 0 passed, 1 a scenario failed, 2 the configuration is invalid, 3 nothing could be checked.
- **Strict settings:** `heron.yml`, `HERON_BASE_URL` and the flags are checked together before the browser starts, and every problem is listed at once. Unknown keys are refused, with the closest valid one. Values are never printed.
- **Install:** `npm install -g @yorvolabs/heron`, then `npx -y playwright@1.59.1 install chromium --with-deps`. Needs Node.js 22 or later.
