# Heron

**Know your store still sells, minutes after every deployment.**

Heron goes through your online store's checkout the way a customer does, in a real browser: it finds a product, puts it in the cart, fills in the address, picks shipping and payment, and reaches the order button. Then it tells you, in one line and one exit code, whether the store still works, and when it doesn't, whose fault it is.

```
  Heron  ·  Shopware Validation  ·  staging.example.com
  ─────────────────────────────────────────────────────
  ✗  Guest Checkout                  9.8 s  [FAILED: store]
     └─ Step openCart
        The store answered 500 on https://staging.example.com/checkout/offcanvas.
        Customers most likely get this error too. Check the store's error log, and whether it is in maintenance mode.
        Screenshot: heron-report/screenshots/step-3-openCart.png
  ─────────────────────────────────────────────────────
  1 failed  ·  Total: 9.8 s
```

> **Status:** 0.1.0-rc.1, the first release candidate ([changelog](https://github.com/yorvolabs/heron/blob/main/CHANGELOG.md)). Supports the stock storefronts of Shopware 6.6 and 6.7.

## Why Heron

A deployment can pass every test and still break the checkout: a plugin update hides the buy button, a theme change moves the address form, a payment method disappears from a sales channel. Customers find out first. A hand-written browser script finds out too, but then says "timeout" and leaves you to guess.

- **It knows the checkout.** Heron ships with the steps and selectors of Shopware's own storefront, checked on real stores. You write a few lines of settings, not a test suite.
- **It says whose fault it is.** Every failure names its cause: the `store` answered with an error, a page was `slow`, the `environment` kept Heron out, or it's `unclear`, with what was on the page and which of your selectors were involved. Heron goes by what the store answered, never by guessing from an error's wording.
- **It never places an order by accident.** Unless you list the store's host, Heron stops at a ready order button. With permission, it places a real order and checks its confirmation.
- **It doesn't hide flakiness.** Only steps without lasting effects are ever repeated. A pass that needed a repeat is reported as `[FLAKY]`, not as a clean pass.
- **It refuses settings it would ignore.** A misspelled key is named with the one that was meant, every problem at once, before a browser starts.
- **It fits a pipeline.** Exit code 0 passed, 1 a scenario failed, 2 the settings are wrong, 3 nothing could be checked.

## Quick start

Heron needs Node.js 22 or later, and its own version of Chromium:

```sh
npm install -g @yorvolabs/heron
npx -y playwright@1.59.1 install chromium --with-deps
heron init --platform shopware6.7   # or shopware6.6
```

Set the store's address in the new `heron.yml`:

```yaml
extends: shopware6.7
baseUrl: https://staging.example.com
```

and run it:

```sh
heron run
```

```
  Heron  ·  Shopware Validation  ·  staging.example.com
  ─────────────────────────────────────────────────────
  ✓  Guest Checkout                  14.3 s  Order not placed
     └─ "staging.example.com" isn't in placeRealOrdersOn, so Heron stopped at the order button.
        Placing an order and its confirmation were not tested.
        This run created a guest customer in the store.
  ─────────────────────────────────────────────────────
  1 passed  ·  Order not placed  ·  Total: 14.3 s
```

Install the browser with exactly that command: Heron is tested with one version of Playwright and its Chromium. [Getting started](https://github.com/yorvolabs/heron/blob/main/docs/getting-started.md) explains why, and what to do on a machine without root.

## Documentation

| Guide | What's in it |
|---|---|
| [Getting started](https://github.com/yorvolabs/heron/blob/main/docs/getting-started.md) | Install, the browser, the first run, and what the store needs |
| [Configuration](https://github.com/yorvolabs/heron/blob/main/docs/configuration.md) | Every setting in `heron.yml`, `HERON_BASE_URL`, the flags, and which wins |
| [Orders](https://github.com/yorvolabs/heron/blob/main/docs/orders.md) | Placing real orders safely, and what a run leaves in the store |
| [Results](https://github.com/yorvolabs/heron/blob/main/docs/results.md) | Reading a run: causes, exit codes, flaky steps, screenshots |
| [Custom themes](https://github.com/yorvolabs/heron/blob/main/docs/themes.md) | Replacing selectors when your theme changes the storefront |
| [CI](https://github.com/yorvolabs/heron/blob/main/docs/ci.md) | Running Heron after a deployment, on GitHub Actions and GitLab CI |
| [Shopware](https://github.com/yorvolabs/heron/blob/main/docs/shopware.md) | Supported versions, what Heron checks on each, and known quirks |

## Getting help

Questions, bugs and ideas: see [SUPPORT.md](https://github.com/yorvolabs/heron/blob/main/SUPPORT.md). Security issues: see [SECURITY.md](https://github.com/yorvolabs/heron/blob/main/SECURITY.md), never a public issue. Contributions: see [CONTRIBUTING.md](https://github.com/yorvolabs/heron/blob/main/CONTRIBUTING.md).

## Licence

MIT. See [LICENSE](https://github.com/yorvolabs/heron/blob/main/LICENSE). Heron is made by [YorvoLabs](https://github.com/yorvolabs).
