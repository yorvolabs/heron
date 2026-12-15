# Custom themes

Heron finds the storefront's elements with selectors: the buy button is `#productDetailPageBuyProductForm .btn-buy`, the order button `#confirmFormSubmit`, and so on. They come from Shopware's stock storefront, checked on real stores. A theme that keeps Shopware's markup needs nothing more. A theme that changes it needs some selectors of its own.

## Replacing a selector

Name it under `selectors` in `heron.yml`:

```yaml
selectors:
  add_to_cart: "button.my-custom-buy-btn"
  order_confirmation: ".checkout-finished h1"
```

Only the selectors you name change; the others stay the platform's.

- A selector is a CSS selector, as text. Playwright's additions, such as `:has-text("Buy")`, work too.
- An unknown name is refused, with the closest valid one. The names are below.
- Before the run, Heron checks every selector in a browser, without visiting the store. One that can't be read stops the run with exit code 2.
- When a step fails, the report marks the selectors that come from `heron.yml`, so you can tell your own selector from the platform's.

## Finding the right selector

1. Open the page in your browser, right-click the element, and choose **Inspect**.
2. Pick something that names the element's purpose and won't change with the next design: an `id`, a `name`, or a class the theme uses for that purpose, such as `.btn-buy`. Avoid positions (`div:nth-child(3)`) and generated class names.
3. Check it in the browser's console: `document.querySelectorAll('your selector')` should find exactly the element you mean, on every page where the step runs.
4. Run Heron with `--headed` to watch it use the selector.

## The selectors

The same on Shopware 6.6 and 6.7, unless the table shows two values.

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

## When a selector stops working

A deployment that changes the theme can break a selector, and Heron will fail with `unclear`: the element isn't there, and nothing proves why. The failure lists the page and which expected elements were missing. If the element is on the page in your browser, update the selector; if it isn't, the deployment removed it, and that's what Heron is there to catch.
