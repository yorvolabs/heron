# Heron

Heron goes through an online store's checkout in a real browser after a deployment and tells you whether it still works. It supports the stock storefronts of Shopware 6.6 and 6.7.

Heron is in early development and not published yet.

## Orders

By default, Heron **doesn't place an order**. It goes through the checkout, checks that the order button is ready, and stops there. The run passes, and the report says `Order not placed`.

To test the order as well, list the store's host in `heron.yml`:

```yaml
extends: shopware # 6.6; use shopware67 for 6.7
baseUrl: https://staging.example.com
placeRealOrdersOn:
  - staging.example.com
```

Every run then places a **real order**, with everything that follows from it: stock, emails and connected systems. Only list a store where that's fine.

- The host must match exactly, including the port. `example.com` doesn't cover `www.example.com`.
- The permission belongs to the host. If `HERON_BASE_URL` points Heron at another store, no order is placed there.
- Heron recognises orders sent through Shopware's own checkout. A plugin with its own order address isn't recognised.

## What a run leaves in the store

Every run that gets past the address form creates a **guest customer**, even without an order. It's named "Heron Test" and has the email address from `auth.username`, or `heron@example.com` if that isn't set. Search for either under Customers in the Shopware admin.

Shopware can delete guest customers without orders by itself. The setting is `core.loginRegistration.unusedGuestCustomerLifetime`, in seconds. It is 86400 (one day) in the Shopware 6.6.10.6 and 6.7.2.2 stores we checked, and 0 turns it off. The clean-up needs Shopware's scheduled tasks to be running.

If the store uses double opt-in for guest orders, Shopware sends an email to that address.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Everything that was asked for passed |
| 1 | A scenario failed |
| 2 | `heron.yml` is invalid |
| 3 | Heron couldn't run |

## Development

Everything runs in Docker, from `src/`:

```sh
docker compose run --rm heron npm run build
docker compose run --rm heron npm test
docker compose up -d --wait shopware66
docker compose run --rm heron node packages/cli/dist/index.js run
```
