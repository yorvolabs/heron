# Results

A run prints one line per scenario, then a summary, and ends with an exit code.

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

A failed scenario shows the step that failed, what happened, what to check, and a screenshot of the page.

## Exit codes

| Code | Meaning | What to do |
|---|---|---|
| 0 | Everything that was asked for passed | Nothing |
| 1 | A scenario failed | Read the cause, below |
| 2 | The settings are invalid, for example a selector that can't be read. The store wasn't visited | Fix `heron.yml`, the environment or the flags |
| 3 | Heron couldn't run, or couldn't reach the store. Nothing was checked | Check the browser install, `baseUrl` and the network |

A pipeline can act on the code alone. Exit 3 means "unknown", not "broken": nothing was checked.

## Why a scenario failed

Every failure names its cause. Heron decides it from what the store answered (status codes, requests that failed or never finished), never from the wording of an error message:

| Cause | What Heron saw | Exit code |
|---|---|---|
| `store` | The store answered 5xx on a page, or on a request the step waits for. Maintenance mode counts too | 1 |
| `slow` | A page, or a request the step waits for, was still loading when time ran out | 1 |
| `environment` | The first page couldn't be reached, or refused Heron with 401, 403 or 429. Nothing was checked | 3 |
| `unclear` | Something expected wasn't there, and nothing proves why | 1 |

`unclear` is common, and meant literally. A missing button can mean that the deployment removed it, or that a selector doesn't fit your theme, and only a person can tell which. To help, the failure lists the page Heron was on, which elements it expected were there and which weren't, and which of those selectors come from `heron.yml`:

```
        Page: https://staging.example.com/Main-product/SW10001
        Not on the page: "add_to_cart" (set in heron.yml)
```

Heron would rather say `unclear` than blame the store without proof. A false alarm costs more trust than an honest "I don't know".

## Other things a run reports

- **`[FLAKY]`**: a step passed only after a repeat. The run still passes, and the report shows what failed first. Only steps without lasting effects are repeated (opening a page, finding a product, opening the cart); adding to the cart, filling the address and ordering never are.
- **Also seen in the background**: other errors while the step ran, such as a widget's request that answered 500. They're listed, but never decide the cause.
- **Slowest page**: a passed scenario mentions its slowest page if that took more than 5 seconds.
- **Orders and customers**: whether an order was held back, sent or confirmed, and whether the run created a guest customer. See [Orders](orders.md).

## A failed step ends its scenario

The steps after a failed one are reported as skipped, and no order is placed after a failure. The other scenarios still run. `--bail` stops the run after the first failed scenario and reports the rest as skipped.

## Screenshots

A failed step saves a screenshot of the page, in `heron-report/screenshots/` (or the folder `--output` names), named after the step. `--no-screenshot`, or `screenshot: false` in `heron.yml`, turns them off.

A screenshot shows what the browser saw, which can include customer data: the guest's address, or anything else on the page. Treat the report folder like the store's own data: don't commit it, and keep it out of public issues and public CI artifacts.

## Should a failure roll back a deployment?

Don't do it automatically. `store` is the only cause worth considering a rollback for, and even that shows only that the store is broken now, not that this deployment broke it. Let a person decide, with Heron's report in front of them.
