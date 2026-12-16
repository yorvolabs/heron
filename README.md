<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/yorvolabs/heron/main/docs/images/header-dark.png">
    <img src="https://raw.githubusercontent.com/yorvolabs/heron/main/docs/images/header-light.png" width="1280" alt="Heron: know your store still sells. Open source, MIT, by YorvoLabs. A terminal shows two runs of heron run on a Shopware 6.7 store at staging.example.com: the first failed Guest Checkout after 9.8 seconds with cause store, at step openCart, and customers most likely get this error too; the second passed in 14.3 seconds with the order not placed.">
  </picture>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@yorvolabs/heron"><img src="https://img.shields.io/npm/v/@yorvolabs/heron?label=npm&color=0E1116" alt="npm version"></a>
  <a href="https://github.com/yorvolabs/heron/blob/main/LICENSE"><img src="https://img.shields.io/badge/licence-MIT-0E1116" alt="Licence: MIT"></a>
  <a href="#supported-today"><img src="https://img.shields.io/badge/platforms-Shopware%206.6%20%C2%B7%206.7-0E1116" alt="Platforms: Shopware 6.6 and 6.7"></a>
</p>

<p align="center">
  <a href="#quick-start"><b>Quick start</b></a> ·
  <a href="#whose-fault-is-it">Whose fault is it?</a> ·
  <a href="#no-order-by-accident">No order by accident</a> ·
  <a href="#documentation">Documentation</a>
</p>

## Know your store still sells, minutes after every deployment

Heron is a checkout check for online stores. It goes through your store's checkout the way a customer does, in a real browser: it finds a product, puts it in the cart, fills in the address, picks shipping and payment, and reaches the order button. Then it tells you, in one line and one exit code, whether the store still works. When it doesn't, it tells you **whose fault it is**.

Install, set one address, run: [Quick start](#quick-start).

> **Status:** 0.1.0-rc.2, the second release candidate ([changelog](https://github.com/yorvolabs/heron/blob/main/CHANGELOG.md)). See [what it supports today](#supported-today).

## Why Heron

A deployment can pass every test and still break the checkout: a plugin update hides the buy button, a theme change moves the address form, a payment method disappears. Customers find out first. A hand-written browser script finds out too, but then says "timeout" and leaves you to guess.

| | A checkout script you write | Heron |
|---|---|---|
| **Steps and selectors** | You write them, and keep them working | The platform's own storefront (Shopware's, today), checked on real stores. A few lines of settings |
| **When it fails** | The error it hit, often a timeout | Whose fault it is: `store`, `slow`, `environment` or `unclear` |
| **Orders** | Whatever the script clicks | None, unless you list the store's host |
| **Settings** | Whatever the script reads | A misspelled key is named with the one meant, every problem at once |
| **In a pipeline** | The exit codes you define | `0` passed · `1` failed · `2` settings wrong · `3` nothing checked |

And one thing a pass never hides: **only steps without lasting effects are ever repeated, and a pass that needed a repeat is reported as `[FLAKY]`**, not as a clean pass.

## Quick start

Heron needs Node.js 22 or later, and its own version of Chromium:

```sh
npm install -g @yorvolabs/heron
npx -y playwright@1.65.2 install chromium --with-deps
heron init --platform shopware6.7   # the platforms supported today are listed below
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
  Heron  ·  Shopware 6.7  ·  staging.example.com
  ─────────────────────────────────────────────────────
  ✓  Guest Checkout                  14.3 s  Order not placed
     └─ "staging.example.com" isn't in placeRealOrdersOn, so Heron stopped at the order button.
        Placing an order and its confirmation were not tested.
        This run created a guest customer in the store.
  ─────────────────────────────────────────────────────
  1 passed  ·  Order not placed  ·  Total: 14.3 s
```

Install the browser with exactly that command: Heron is tested with one version of Playwright and its Chromium. [Getting started](https://github.com/yorvolabs/heron/blob/main/docs/getting-started.md) explains why, and what to do on a machine without root.

## Whose fault is it?

When a check fails, Heron names the step, what the store answered, what to check, and where the screenshot is:

```
  Heron  ·  Shopware 6.7  ·  staging.example.com
  ─────────────────────────────────────────────────────
  ✗  Guest Checkout                  9.8 s  [FAILED: store]
     └─ Step openCart
        The store answered 500 on https://staging.example.com/checkout/offcanvas.
        Customers most likely get this error too. Check the store's error log, and whether it is in maintenance mode.
        Screenshot: heron-report/screenshots/step-3-openCart.png
  ─────────────────────────────────────────────────────
  1 failed  ·  Total: 9.8 s
```

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/yorvolabs/heron/main/docs/images/causes-dark.png">
  <img src="https://raw.githubusercontent.com/yorvolabs/heron/main/docs/images/causes-light.png" width="1280" alt="Every failure says whose fault it is, from what the store answered, never from an error's wording. store: the store answered with an error, exit 1. slow: a page was still loading when time ran out, exit 1. environment: Heron was kept out and nothing was checked, exit 3. unclear: something was missing and nothing proves why, exit 1.">
</picture>

| Cause | What Heron saw | Exit code |
|---|---|---|
| `store` | The store answered 5xx on a page, or on a request the step waits for. Maintenance mode counts too | `1` |
| `slow` | A page, or a request the step waits for, was still loading when time ran out | `1` |
| `environment` | The first page couldn't be reached, or refused Heron with 401, 403 or 429. Nothing was checked | `3` |
| `unclear` | Something expected wasn't there, and nothing proves why. The failure lists what was on the page, and which selectors came from `heron.yml` | `1` |

Heron would rather say `unclear` than blame the store without proof: a false alarm costs more trust than an honest "I don't know". The exit code alone tells a pipeline what happened: `0` passed, `1` a scenario failed, `2` the settings are invalid and the store wasn't visited, `3` nothing could be checked.

[Results](https://github.com/yorvolabs/heron/blob/main/docs/results.md) explains each cause, flaky steps and screenshots.

## No order by accident

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/yorvolabs/heron/main/docs/images/orders-dark.png">
  <img src="https://raw.githubusercontent.com/yorvolabs/heron/main/docs/images/orders-light.png" width="1280" alt="It never places an order by accident. Heron watches every request the browser sends and blocks any order request that isn't allowed before it leaves the browser. By default, when the host isn't in placeRealOrdersOn, Heron goes through product, cart, address, and shipping and payment, then stops at the order button; the run passes as Order not placed and says ordering wasn't tested. With permission, when the host is listed, for example a staging store, it places a real order and checks the confirmation; at most one order per scenario, and none after a failed step.">
</picture>

To test the order too, list the store's host. Only list a store where a real order is fine, typically a staging store:

```yaml
extends: shopware6.7
baseUrl: https://staging.example.com
placeRealOrdersOn:
  - staging.example.com
```

[Orders](https://github.com/yorvolabs/heron/blob/main/docs/orders.md) covers what a run leaves in the store.

## Supported today

Heron checks the stock storefront of each platform it supports. A store with a custom theme replaces the selectors that changed ([Custom themes](https://github.com/yorvolabs/heron/blob/main/docs/themes.md)).

| Platform | Versions | Recipe | Guide |
|---|---|---|---|
| Shopware | 6.6, 6.7 | `shopware6.6`, `shopware6.7` | [Shopware](https://github.com/yorvolabs/heron/blob/main/docs/platforms/shopware.md) |

## Documentation

| Guide | What's in it |
|---|---|
| [Getting started](https://github.com/yorvolabs/heron/blob/main/docs/getting-started.md) | Install, the browser, the first run, and what the store needs |
| [Configuration](https://github.com/yorvolabs/heron/blob/main/docs/configuration.md) | Every setting in `heron.yml`, `HERON_BASE_URL`, the flags, and which wins |
| [Orders](https://github.com/yorvolabs/heron/blob/main/docs/orders.md) | Placing real orders safely, and what a run leaves in the store |
| [Results](https://github.com/yorvolabs/heron/blob/main/docs/results.md) | Reading a run: causes, exit codes, flaky steps, screenshots |
| [Custom themes](https://github.com/yorvolabs/heron/blob/main/docs/themes.md) | Replacing selectors when your theme changes the storefront |
| [CI](https://github.com/yorvolabs/heron/blob/main/docs/ci.md) | Running Heron after a deployment, on GitHub Actions and GitLab CI |

## Getting help

Questions, bugs and ideas: see [SUPPORT.md](https://github.com/yorvolabs/heron/blob/main/SUPPORT.md). Security issues: see [SECURITY.md](https://github.com/yorvolabs/heron/blob/main/SECURITY.md), never a public issue. Contributions: see [CONTRIBUTING.md](https://github.com/yorvolabs/heron/blob/main/CONTRIBUTING.md).

## Licence

MIT. See [LICENSE](https://github.com/yorvolabs/heron/blob/main/LICENSE).

<p align="center">
  <br>
  <img src="https://raw.githubusercontent.com/yorvolabs/heron/main/docs/images/heron-icon.svg" width="48" height="48" alt=""><br>
  Heron is made by <a href="https://github.com/yorvolabs">YorvoLabs</a>.
</p>
