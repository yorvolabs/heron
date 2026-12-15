# Getting started

This guide takes you from nothing to a first run against your store.

## What you need

- **Node.js 22 or later.**
- **A machine Chromium runs on.** Heron's browser comes from Playwright 1.59.1, which supports Debian 11 to 13 and Ubuntu up to 24.04. On another system, such as Ubuntu 26.04, run Heron in a Debian container, such as `node:22-bookworm-slim` (that's how Heron is tested).
- **A Shopware 6.6 or 6.7 store** with the stock storefront, or a theme close to it (see [Custom themes](themes.md)). Start with a staging store: see [What the store needs](#what-the-store-needs).

## Install

```sh
npm install -g @yorvolabs/heron
npx -y playwright@1.59.1 install chromium --with-deps
heron --version
```

The second line installs the browser. Use exactly that command:

- Heron is tested with one version of Playwright and its Chromium, and runs only with that Chromium. A plain `npx playwright install` would fetch the Chromium of another Playwright version, which Heron can't start.
- `--with-deps` also installs the system libraries Chromium needs on Linux, which takes root. Without root, have an administrator run `npx -y playwright@1.59.1 install-deps chromium` once, then run the command above without `--with-deps` as your own user.
- The browser goes into Playwright's cache (`~/.cache/ms-playwright` on Linux), shared with other Playwright projects on the machine.

If the browser is missing, `heron run` exits with code 3 and prints the command to install it.

Heron can also be installed in a project instead of globally: `npm install --save-dev @yorvolabs/heron`, then `npx heron run`. It brings its own Playwright, so it doesn't change the version your project's own tests use.

## Create heron.yml

In the folder you'll run Heron from:

```sh
heron init --platform shopware6.7   # or shopware6.6
```

This writes `heron.yml`, with every optional setting commented out. The two settings you need:

```yaml
extends: shopware6.7                 # the store's Shopware version
baseUrl: https://staging.example.com # the store's address
```

`heron init` refuses to overwrite an existing `heron.yml`; `--force` does. Every other setting is in [Configuration](configuration.md).

## Run it

```sh
heron run
```

Heron opens the store in a headless browser, goes through the checkout, and prints the result. Without more settings it:

1. opens the homepage, and accepts the cookie banner if there is one;
2. opens the first product on the homepage, or in the first of the main navigation's categories that lists one;
3. puts it in the cart, opens the cart and starts the checkout;
4. fills in the address form as a guest, "Heron Test" in Berlin, Germany;
5. keeps the store's preselected shipping method, and chooses the payment method "Invoice" (or "Rechnung");
6. checks that the order button is ready, and **stops there**.

A first run creates a guest customer in the store, but no order. To test the order too, read [Orders](orders.md).

Useful flags:

| Flag | What it does |
|---|---|
| `-c, --config <path>` | Read another file than `./heron.yml` |
| `--headed` | Show the browser while it works, on a machine with a display |
| `--timeout <ms>` | Wait this long for each element, instead of the file's `timeout` |
| `--no-screenshot` | Take no screenshot of a failed step |
| `--output <dir>` | Where screenshots go, instead of `./heron-report` |
| `--bail` | Stop after the first failed scenario |

## What the store needs

Heron goes through the checkout as a customer would, so the store must let a customer do it:

- **A product to buy**, on the homepage or in one of the first ten categories of the main navigation, in stock and with a buy button. Or name one with `productUrl` (see [Configuration](configuration.md)).
- **Guest orders**, without creating an account.
- **Delivery to Germany.** Heron's guest lives in Berlin. A store that doesn't sell to Germany fails at the address step.
- **A payment method** called "Invoice" or "Rechnung", or the one you name in `checkout.paymentMethod`, available to a guest in Germany.
- **The stock storefront's pages:** the cart drawer, the checkout's address form and its confirmation page. A theme that changes them needs [its own selectors](themes.md).

## Next

- Run it after every deployment: [CI](ci.md).
- Understand a failure: [Results](results.md).
- Your theme changed the storefront: [Custom themes](themes.md).
