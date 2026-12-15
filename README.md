# Heron

Heron goes through an online store's checkout in a real browser after a deployment and tells you whether it still works. It supports the stock storefronts of Shopware 6.6 and 6.7.

Heron is in early development and not published yet.

## Install

Heron needs Node.js 22 or later, and its own version of Chromium:

```sh
npm install -g @yorvolabs/heron
npx -y playwright@1.59.1 install chromium --with-deps
heron init --platform shopware6.6   # or shopware6.7
heron run
```

Install the browser with exactly that command. Heron is tested with one version of Playwright and its Chromium, and a plain `npx playwright install` would fetch the Chromium of another Playwright, which Heron can't start. If the browser is missing, `heron run` exits with code 3 and prints the command. `--with-deps` installs the system libraries Chromium needs on Linux, which takes root.

## Orders

By default, Heron **doesn't place an order**. It goes through the checkout, checks that the order button is ready, and stops there. The run passes, and the report says `Order not placed`.

To test the order as well, list the store's host in `heron.yml`:

```yaml
extends: shopware6.6 # or shopware6.7
baseUrl: https://staging.example.com
placeRealOrdersOn:
  - staging.example.com
```

Every run then places a **real order**, with everything that follows from it: stock, emails and connected systems. Only list a store where that's fine.

- The host must match exactly, including the port. `example.com` doesn't cover `www.example.com`.
- The permission belongs to the host. If `HERON_BASE_URL` points Heron at another store, no order is placed there.
- Heron recognises orders sent through Shopware's own checkout. A plugin with its own order address isn't recognised.

## What a run leaves in the store

Every run that gets past the address form creates a **guest customer**, even without an order. It's named "Heron Test" and has the email address from `checkout.email`, or `heron@example.com` if that isn't set. Search for either under Customers in the Shopware admin.

Shopware can delete guest customers without orders by itself. The setting is `core.loginRegistration.unusedGuestCustomerLifetime`, in seconds. It is 86400 (one day) in the Shopware 6.6.10.6 and 6.7.2.2 stores we checked, and 0 turns it off. The clean-up needs Shopware's scheduled tasks to be running.

If the store uses double opt-in for guest orders, Shopware sends an email to that address.

## Settings

Heron refuses a `heron.yml` it doesn't fully understand, and lists every problem at once, before the browser starts (exit code 2). A misspelled key is named with the one that was probably meant:

```
Configuration error:
  heron.yml: "placeRealOrderOn" is not a setting. Did you mean "placeRealOrdersOn"?
  heron.yml: "screenshot" must be true or false, without quotes.
  HERON_BASE_URL is set but empty. Give it a value or remove it.
```

- Settings override each other in this order: `heron.yml`, then environment variables, then flags such as `--timeout`.
- `HERON_BASE_URL` is the only environment variable Heron reads, and it may replace `baseUrl` in the file. Any other variable that starts with `HERON_` is refused, and so is an empty one: a pipeline passes a missing secret as an empty variable, and Heron would otherwise check the store from the file instead. Kubernetes adds variables such as `HERON_PORT` for a service called `heron`, so give the service another name.
- A section or list with nothing after the colon counts as not set. A single value with nothing after the colon is refused.
- `productUrl` is a path, such as `/My-product/SKU123`, or a full address on the host of `baseUrl`.
- Anchors and aliases work. YAML merges (`<<:`) don't: write the settings out in full.
- Problems never show a setting's value, because it could be a password in the wrong place.

## Time limits

| Key in `heron.yml` | Applies to | Default |
|---|---|---|
| `timeout` | Finding and clicking an element | 10000 (10 s) |
| `pageTimeout` | Loading a page | 30000 (30 s) |

Both are in milliseconds. `--timeout` overrides `timeout` for one run.

A page that answers with an error, such as 404 or 500, fails the step at once. Product categories are the exception: Heron skips one that answers 4xx and tries the next.

## Why a run failed

Every failure names its cause. Heron goes by what the store answered, not by the wording of an error:

| Cause | What Heron saw | Exit code |
|---|---|---|
| `store` | The store answered 5xx on a page, or on a request the step waits for. Maintenance mode counts too | 1 |
| `slow` | A page, or a request the step waits for, was still loading when time ran out | 1 |
| `environment` | The first page couldn't be reached, or refused Heron with 401, 403 or 429. Nothing was checked | 3 |
| `unclear` | Something expected wasn't there, and nothing proves why | 1 |

- `unclear` is common and meant literally. A missing button can mean that the deployment removed it, or that a selector doesn't fit your theme. The report lists what was on the page and which selectors come from `heron.yml`.
- Other errors in the background, such as a broken widget, are listed as "Also seen". They never decide the cause.
- A step that passed only after a repeat is marked `[FLAKY]`. The run still passes.
- A passed run mentions its slowest page if that took more than 5 s.

A failed step ends its scenario: the steps after it are reported as skipped, and no order is placed after a failure. The other scenarios still run. `--bail` stops the run after the first failed scenario and reports the rest as skipped.

Don't roll back a deployment automatically because of a failed run. `store` is the only cause worth considering it for, and even that shows only that the store is broken, not that this deployment broke it. Let a person decide.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Everything that was asked for passed |
| 1 | A scenario failed |
| 2 | `heron.yml` is invalid, for example because of a selector that can't be read. The store wasn't visited |
| 3 | Heron couldn't run or couldn't reach the store. Nothing was checked |

## Development

Everything runs in Docker, from `src/`:

```sh
docker compose run --rm heron npm run build
docker compose run --rm heron npm test
docker compose up -d --wait shopware66
docker compose run --rm heron node packages/cli/dist/index.js run
```

`checks/package.sh` packs Heron as npm would publish it, installs it in clean containers, globally and next to another Playwright, and runs it. `checks/run.sh 66` (or `67`) runs Heron against that store as it is and after breaking it in ten ways, and checks that no order is placed without permission. It needs about 10 GB of disk. A second number sets how many checkouts come first. Every pull request runs both, and the CI workflow can be started by hand with more checkouts.

## Licence

MIT. See [LICENSE](LICENSE).
