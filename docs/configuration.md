# Configuration

Heron reads its settings from three places, from lowest to highest priority:

1. the file, `heron.yml` in the current folder, or the one `--config` names;
2. the environment variable `HERON_BASE_URL`;
3. the flags of `heron run`, such as `--timeout`.

A later place overrides an earlier one, setting by setting.

## Strict by design

Heron checks every place together before the browser starts, and refuses to run with a setting it doesn't fully understand. It lists every problem at once and exits with code 2:

```
Configuration error:
  heron.yml: "placeRealOrderOn" is not a setting. Did you mean "placeRealOrdersOn"?
  heron.yml: "screenshot" must be true or false, without quotes.
  HERON_BASE_URL is set but empty. Give it a value or remove it.
```

- An unknown key is refused, with the closest valid one if there is one. A silently ignored key would leave you thinking a setting works.
- A problem never shows a setting's value, because it could be a password in the wrong place.
- At most 20 problems are listed. Fix them and run again to see the rest.

## heron.yml

```yaml
extends: shopware6.7                  # required
baseUrl: https://staging.example.com  # required, here or in HERON_BASE_URL

placeRealOrdersOn:                    # hosts where Heron may place a real order
  - staging.example.com

checkout:
  paymentMethod: Invoice
  shippingMethod: Standard
  email: heron@example.com

productUrl: /My-product/SKU123
timeout: 10000
pageTimeout: 30000
screenshot: true
scenarios:
  - guest_checkout
selectors:
  add_to_cart: "button.my-custom-buy-btn"
```

| Key | What it sets | Default |
|---|---|---|
| `extends` | The store's platform and version: today `shopware6.6` or `shopware6.7`. It decides the steps and the selectors | required |
| `baseUrl` | The store's address, such as `https://staging.example.com`. A full address with `http` or `https` | required |
| `placeRealOrdersOn` | The hosts where Heron places a real order. See [Orders](orders.md) | none: no order is placed |
| `checkout.paymentMethod` | The payment method to choose, by its name in the checkout. Upper and lower case don't matter | the platform's (Shopware: "Invoice", or "Rechnung") |
| `checkout.shippingMethod` | The shipping method to choose, by its name in the checkout | the one the store preselects |
| `checkout.email` | The guest's email address | `heron@example.com` |
| `productUrl` | The product to buy, instead of searching for one: a path, or a full address on the host of `baseUrl` | the first product found |
| `timeout` | How long to wait for an element to appear or be clickable, in milliseconds | 10000 (10 s) |
| `pageTimeout` | How long to wait for a page to load, in milliseconds | 30000 (30 s) |
| `screenshot` | Whether to save a screenshot of a failed step | `true` |
| `scenarios` | Which scenarios to run, by name | all: today `guest_checkout` |
| `selectors` | Selectors that replace the platform's own, by name. See [Custom themes](themes.md) and the [platform's names](platforms/shopware.md#selectors) | the platform's |

### Rules worth knowing

- **Names match by the visible name.** A payment or shipping method is matched by the name the checkout shows in bold, not by its description. If it isn't found, the failure lists the names that were on the page.
- **`productUrl` stays on the store.** An address on another host is refused, so a run can't wander off to another site.
- **Time limits** are whole numbers above 0. A page that answers with an error, such as 404 or 500, fails at once, without waiting.
- **Empty means not set, for sections and lists.** `checkout:` with nothing after the colon counts as not set. A single value with nothing after it, such as `timeout:`, is refused.
- **Text needs quotes only where YAML needs them.** `screenshot: "true"` is text, and refused: write `true`.
- **Anchors and aliases work. YAML merges (`<<:`) don't**: write the settings out in full.
- **Retired keys say what to use instead.** `continueOnFailure` was removed (use `--bail` to stop early), and `environments` and `auth` aren't supported yet.

## Environment variables

| Variable | What it sets |
|---|---|
| `HERON_BASE_URL` | `baseUrl`, overriding the file's |

It's the only one Heron reads, and it lets one `heron.yml` check several stores, such as staging and production, each from its own pipeline.

- **Any other variable that starts with `HERON_` is refused.** A typo such as `HERON_BASEURL` would otherwise leave the file's store in place, and Heron would check the wrong store.
- **An empty `HERON_BASE_URL` is refused.** Pipelines pass a missing secret as an empty variable; Heron would otherwise check the store from the file instead.
- **Kubernetes** adds variables such as `HERON_PORT` for a service called `heron`. Give the service another name.
- **Permission to order belongs to a host, not to a file.** If `HERON_BASE_URL` points Heron at a host that `placeRealOrdersOn` doesn't list, no order is placed there.

## Flags

`heron run`:

| Flag | What it does | Default |
|---|---|---|
| `-c, --config <path>` | The settings file | `./heron.yml` |
| `--timeout <ms>` | Overrides `timeout` for this run | |
| `--no-screenshot` | Overrides `screenshot` with `false` for this run | |
| `--output <dir>` | Where screenshots go | `./heron-report` |
| `--headed` | Shows the browser, on a machine with a display | headless |
| `--bail` | Stops after the first failed scenario; the rest are reported as skipped | run all |

`heron init`:

| Flag | What it does |
|---|---|
| `--platform <platform>` | The store's platform, as in `extends`: today `shopware6.6` or `shopware6.7`. Required |
| `--force` | Overwrites an existing `heron.yml` |

`heron --version` prints the version, and `heron help <command>` the flags.
