# Custom themes

Heron finds the storefront's elements with selectors, by name: `add_to_cart` for the buy button, `place_order` for the order button, and so on. Each platform comes with its own, taken from its stock storefront and checked on real stores. A theme that keeps Shopware's markup needs nothing more. A theme that changes it needs some selectors of its own.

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

Each platform's page lists its selectors' names, what each finds, and their stock values: [Shopware](platforms/shopware.md#selectors).

## When a selector stops working

A deployment that changes the theme can break a selector, and Heron will fail with `unclear`: the element isn't there, and nothing proves why. The failure lists the page and which expected elements were missing. If the element is on the page in your browser, update the selector; if it isn't, the deployment removed it, and that's what Heron is there to catch.
