# Getting started

This guide takes you from nothing to a first run against your store.

## What you need

- **Node.js 22 or later.**
- **A machine Chromium runs on.** Heron's browser comes from Playwright 1.65.2, which supports Debian 11 to 13 and Ubuntu up to 26.04. Heron is tested in a Debian 12 container, `node:22-bookworm-slim`; on another system, run it in one.
- **A store on a supported platform:** today, Shopware 6.6 or 6.7 ([what Heron needs from it](platforms/shopware.md#what-the-store-needs)). Start with a staging store.

## Install

```sh
npm install -g @yorvolabs/heron
npx -y playwright@1.65.2 install chromium --with-deps
heron --version
```

The second line installs the browser. Use exactly that command:

- Heron is tested with one version of Playwright and its Chromium, and runs only with that Chromium. A plain `npx playwright install` would fetch the Chromium of another Playwright version, which Heron can't start.
- `--with-deps` also installs the system libraries Chromium needs on Linux, which takes root. Without root, have an administrator run `npx -y playwright@1.65.2 install-deps chromium` once, then run the command above without `--with-deps` as your own user.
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
extends: shopware6.7                 # the store's platform and version
baseUrl: https://staging.example.com # the store's address
```

`heron init` refuses to overwrite an existing `heron.yml`; `--force` does. Every other setting is in [Configuration](configuration.md).

## Run it

```sh
heron run
```

Heron opens the store in a headless browser and goes through the checkout as a guest: it finds a product, puts it in the cart, fills in the address, chooses shipping and payment, checks that the order button is ready, and **stops there**. Then it prints the result. The exact steps, and what they need from the store, are on the platform's page: [Shopware](platforms/shopware.md#what-heron-checks).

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

## Next

- Run it after every deployment: [CI](ci.md).
- Understand a failure: [Results](results.md).
- Your theme changed the storefront: [Custom themes](themes.md).
- What Heron does on your platform: [Shopware](platforms/shopware.md).
