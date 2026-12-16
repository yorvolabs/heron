# Orders

Heron's checkout ends at the order button. Whether it presses it is up to you, host by host.

## Without permission: no order

By default, Heron **doesn't place an order**. It goes through the checkout, checks that the order button is there and enabled, and stops. The run passes, and says what wasn't tested:

```
  ✓  Guest Checkout                  14.3 s  Order not placed
     └─ "staging.example.com" isn't in placeRealOrdersOn, so Heron stopped at the order button.
        Placing an order and its confirmation were not tested.
```

That's the right setting for a production store: it proves a customer can reach the order button, without an order anyone has to cancel.

## With permission: a real order

To test the order too, list the store's host in `heron.yml`:

```yaml
extends: shopware6.7
baseUrl: https://staging.example.com
placeRealOrdersOn:
  - staging.example.com
```

Every run then places a **real order** and checks its confirmation page: the order number and the order's details. The result names the order, so you can find it in the store:

```
  ✓  Guest Checkout                  10.6 s
     └─ Order 10042 was placed and confirmed. It exists in the store.
        This run created a guest customer in the store.
```

A real order has real consequences: stock is reserved, emails are sent, and connected systems (an ERP, a warehouse, a payment provider) receive it. Only list a store where that's fine, typically a staging store.

- **The host must match exactly,** including the port: `localhost:8080`, not `localhost`. `example.com` doesn't cover `www.example.com`, and wildcards aren't accepted.
- **The permission belongs to the host,** not to the file. If `HERON_BASE_URL` points Heron at another store, no order is placed there.
- **Only the platform's own checkout is recognised.** A plugin that sends orders to an address of its own isn't, so Heron can't hold its orders back. Don't run Heron against a store with such a plugin unless orders are allowed there.

## How Heron holds an order back

Heron doesn't rely on stopping before a click. It watches every request the browser sends, and blocks any order request that isn't allowed, before it leaves the browser:

- a request to a host that `placeRealOrdersOn` doesn't list;
- a request sent before the order step began, for example because a custom selector in `heron.yml` clicks the order button by mistake;
- a second order request in the same scenario.

A blocked request fails the scenario, with the reason. At most one order is placed per scenario, and after a failed step, none.

## What a run leaves in the store

Every run that gets past the address form creates a **guest customer**, even without an order. The report says so:

```
        This run created a guest customer in the store.
```

The customer is named "Heron Test", with the email address from `checkout.email`, or `heron@example.com` if that isn't set. Search for either among the store's customers.

**On Shopware:**

- Shopware can delete guest customers without orders by itself. The setting is `core.loginRegistration.unusedGuestCustomerLifetime`, in seconds: 86400 (one day) in the stock Shopware 6.6.10.6 and 6.7.2.2 stores Heron is tested on, and 0 turns it off. The clean-up needs Shopware's scheduled tasks to be running.
- If the store uses double opt-in for guest orders, Shopware sends an email to the guest's address. Set `checkout.email` to an address you own, or one that goes nowhere.
- Placed orders are ordinary orders, by "Heron Test". Cancel or delete them as you would any test order; the result names each one.

If a scenario fails after the order was sent, the report says whether the order may exist:

```
     └─ An order was sent but not confirmed. It may exist in the store.
```

If a check after the confirmation fails, the order exists, and the report names it: `Order 10042 was placed and confirmed. It exists in the store.`
