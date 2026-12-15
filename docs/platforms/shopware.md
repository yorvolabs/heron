# Shopware

Shopware is the first platform Heron supports: the stock storefronts of Shopware 6.6 and 6.7. Choose the one your store runs with `extends`:

| `extends` | Tested on | How |
|---|---|---|
| `shopware6.6` | Shopware 6.6.10.6 | every pull request, and 20 checkouts in a row before each release |
| `shopware6.7` | Shopware 6.7.2.2 | the same |

Other patch versions of 6.6 and 6.7 are likely to work, but aren't tested: if one doesn't work, [open an issue](https://github.com/yorvolabs/heron/issues/new/choose) with its version.

Shopware 6.5 and older aren't supported, nor are newer minor versions until a release names them here.

## How Heron is tested on Shopware

Each release is tested against real Shopware stores, in containers (the `dockware/play` images of exactly the versions above), with their demo data:

- **The checkout,** 20 times in a row on each store, with the number of orders checked in the store's database after each one.
- **Ten ways to break a store,** each undone after it: the payment method off, the buy button gone, the confirmation's details gone, the confirmation page or the cart drawer answering 500, maintenance mode, a wrong selector, an invalid selector, a missing product, the store unreachable. Each must fail with the right cause and exit code, and place no order it shouldn't.
- **Holding orders back,** in twelve cases: with and without permission, an order button clicked too early, a second order, an order sent in the background, and with each of Heron's protections removed in turn, to prove the others still hold.

## What Heron checks

One scenario today, `guest_checkout`:

| Step | What happens | Repeated if it fails |
|---|---|---|
| `navigate` | Opens `baseUrl`, and accepts the cookie banner | yes |
| `clickProduct` | Opens `productUrl`, or the first product on the homepage or in one of the first ten categories | yes |
| `addToCart` | Clicks the buy button and waits until the cart has the product | no |
| `openCart` | Opens the cart drawer | yes |
| `beginCheckout` | Clicks "Go to checkout" | no |
| `fillAddress` | Fills in the guest's address and continues | no |
| `selectShipping` | Chooses `checkout.shippingMethod`, if set | no |
| `selectPayment` | Chooses `checkout.paymentMethod`, or "Invoice" | no |
| `placeOrder` | With permission, places the order. Without it, checks that the order button is enabled and stops | no |
| `assertOrderConfirmation` | Checks the confirmation page: the order number and the order's details | no |

## What the store needs

Heron goes through the checkout as a customer would, so the store must let a customer do it:

- **A product to buy**, on the homepage or in one of the first ten categories of the main navigation, in stock and with a buy button. Or name one with `productUrl` (see [Configuration](../configuration.md)).
- **Guest orders**, without creating an account.
- **Delivery to Germany.** Heron's guest lives in Berlin. A store that doesn't sell to Germany fails at the address step.
- **A payment method** called "Invoice" or "Rechnung", or the one you name in `checkout.paymentMethod`, available to a guest in Germany.
- **The stock storefront's pages:** the cart drawer, the checkout's address form and its confirmation page. A theme that changes them needs [its own selectors](../themes.md).

## Selectors

The names to use under `selectors` in `heron.yml` ([Custom themes](../themes.md)). The same on Shopware 6.6 and 6.7, unless the table shows two values.

| Name | The element | Shopware 6.6 | Shopware 6.7 |
|---|---|---|---|
| `cookie_accept` | The cookie banner's accept button | `.js-cookie-permission-button button` | |
| `category_link` | A link in the main navigation | `a.main-navigation-link` | |
| `product_listing_item` | A product in a listing, which opens it | `.product-box .product-name` | |
| `add_to_cart` | The buy button on a product page | `#productDetailPageBuyProductForm .btn-buy` | |
| `cart_icon` | The cart in the header | `.header-cart-btn` | |
| `cart_quantity` | The number of items on the cart icon | `.header-cart-badge` | |
| `checkout_begin` | The cart's "Go to checkout" button | `.begin-checkout-btn` | |
| `address_salutation` | The salutation in the address form | `#personalSalutation` | |
| `address_firstname` | First name | `#personalFirstName` | `#billingAddress-personalFirstName` |
| `address_lastname` | Last name | `#personalLastName` | `#billingAddress-personalLastName` |
| `address_email` | Email address | `#personalMail` | |
| `address_street` | Street and number | `#billingAddressAddressStreet` | `#billingAddress-AddressStreet` |
| `address_zipcode` | Postal code | `#billingAddressAddressZipcode` | |
| `address_city` | City | `#billingAddressAddressCity` | |
| `address_country` | Country | `#billingAddressAddressCountry` | |
| `address_submit` | The address form's continue button | `.register-submit button[type="submit"]` | |
| `shipping_method` | Each shipping method's radio button | `.shipping-method-input` | |
| `payment_method` | Each payment method's radio button | `.payment-method-input` | |
| `terms` | The terms and conditions checkbox | `#tos` | |
| `place_order` | The order button | `#confirmFormSubmit` | |
| `order_confirmation` | The confirmation page's heading | `.finish-header` | |
| `order_number` | The order number on the confirmation page | `.finish-ordernumber` | |
| `order_summary` | The order's details on the confirmation page | `.finish-order-details` | |

The 6.6 values were checked on Shopware 6.6.10.6, and the 6.7 values on 6.7.2.2.

## Good to know

- **The demo homepage has no products,** so Heron looks in the main navigation's categories. A store whose homepage lists products is faster.
- **Choosing a payment or shipping method reloads the page,** and Shopware moves the chosen method to the top of the list. Heron finds methods by name, never by position.
- **The cart drawer covers the cart icon** after adding a product. Heron uses the drawer's own checkout button.
- **Shopware 6.7 answers 400 for a domain it doesn't know,** `localhost` included. Use the address the sales channel is configured with as `baseUrl`.
- **The stock storefront has no test attributes** (`data-testid`) on these elements. Heron's selectors use Shopware's own ids and classes.
