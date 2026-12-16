import { mkdir } from 'fs/promises';
import { join } from 'path';
import type { Locator, Page } from 'playwright';
import type { AdapterInterface, AdapterContext, SlowestPage, Step, StepType } from '@heron/recipes';
import {
  address,
  clickToPage,
  NoPageOpenedError,
  openPage,
  PageLoadError,
  waitForLoad,
} from './page-load.js';
import { RequestWatch, Traffic } from './traffic.js';

/** The whole search was done, so repeating it would only take longer. */
export class NoProductsError extends Error {
  override readonly name = 'NoProductsError';
}

const CART_TIMEOUT_MS = 5_000;

/**
 * Adding to the cart sends one request, whose redirect opens the cart drawer, and then one for the
 * new quantity. The page asks for the quantity when it loads as well, which isn't part of this.
 */
function isCartRequest(url: URL, begun: boolean): boolean {
  return (
    /\/checkout\/line-item\/add\/?$/.test(url.pathname) ||
    (begun && /\/widgets\/checkout\/info\/?$/.test(url.pathname))
  );
}

/** The cart drawer. Adding a product already asks for it, one step before it's needed. */
function isDrawerRequest(url: URL): boolean {
  return /\/checkout\/offcanvas\/?$/.test(url.pathname);
}

/** Why the requests a step waited for didn't do their job, if one of them is to blame. */
function requestError(watch: RequestWatch, purpose: string): PageLoadError | undefined {
  const problem = watch.problem();
  if (!problem) return undefined;
  const { url, status, failure } = problem;
  const where = `${address(url)} when ${purpose}`;
  if (status !== undefined && status >= 400) {
    return new PageLoadError('status', `The store answered ${status} on ${where}.`, { url, status, answered: true });
  }
  if (failure !== undefined) {
    return new PageLoadError('failed', `Could not load ${where}: ${failure}`, { url, answered: status !== undefined });
  }
  return new PageLoadError('timeout', `The store did not answer in time on ${where}.`, { url, answered: false });
}

/** What each step needs on the page. Parts a store may leave out are not listed. */
const EXPECTED: Partial<Record<StepType, { path?: RegExp; selectors: string[] }>> = {
  clickProduct: { selectors: ['product_listing_item', 'category_link'] },
  addToCart: { selectors: ['add_to_cart'] },
  openCart: { selectors: ['checkout_begin', 'cart_icon'] },
  beginCheckout: { selectors: ['checkout_begin'] },
  fillAddress: {
    path: /\/checkout\/register/,
    selectors: [
      'address_firstname',
      'address_lastname',
      'address_email',
      'address_street',
      'address_zipcode',
      'address_city',
      'address_submit',
    ],
  },
  selectShipping: { path: /\/checkout\/confirm/, selectors: ['shipping_method'] },
  selectPayment: { path: /\/checkout\/confirm/, selectors: ['payment_method'] },
  placeOrder: { path: /\/checkout\/confirm/, selectors: ['place_order'] },
  assertOrderConfirmation: { path: /\/checkout\/finish/, selectors: ['order_number', 'order_summary'] },
};

/** Characters an order number may have, so store text can't put control sequences into terminals and logs. */
const ORDER_NUMBER_PART = /[\w#./-]+/g;
const MAX_ORDER_NUMBER = 64;

/**
 * The order number: the storefront's data-order-number attribute, or else the last word with a digit in the
 * element's text, which follows a translated label such as "Your order number: ". Only a word with a digit counts.
 */
export function numberIn(attribute: string | null, text: string | null): string | undefined {
  const words = (value: string | null) =>
    (value?.match(ORDER_NUMBER_PART) ?? []).map((word) => word.replace(/^#/, '').slice(0, MAX_ORDER_NUMBER));
  const hasDigit = (word: string) => /\d/.test(word);
  return words(attribute).find(hasDigit) ?? words(text).reverse().find(hasDigit);
}

export class ShopwareAdapter implements AdapterInterface {
  private readonly page: Page;
  private readonly ctx: AdapterContext;
  private readonly traffic: Traffic;
  private searchStart: string | undefined;
  private drawer: RequestWatch | undefined;

  constructor(page: Page, ctx: AdapterContext) {
    this.page = page;
    this.ctx = ctx;
    this.traffic = new Traffic(page);
  }

  beginAttempt(): void {
    this.traffic.reset();
  }

  alsoSeen(failed: boolean): string[] {
    return failed ? [...this.traffic.seen(), ...this.traffic.stillLoading()] : this.traffic.seen();
  }

  slowestPage(): SlowestPage | undefined {
    return this.traffic.slowestPage;
  }

  async inspect(step: Step): Promise<string[]> {
    const expected = EXPECTED[step.type] ?? { selectors: step.selector ? [step.selector] : [] };
    const found: string[] = [];
    const missing: string[] = [];
    for (const key of expected.selectors) {
      const count = await this.page.locator(this.ctx.plan.selectors[key] ?? key).count();
      const own = this.ctx.plan.customSelectors.includes(key) ? ' (set in heron.yml)' : '';
      (count > 0 ? found : missing).push(`"${key}"${own}`);
    }

    const url = this.page.url();
    const isExpected = !expected.path || expected.path.test(url);
    return [
      `Page: ${address(url)}${isExpected ? '' : ', which is not the page this step expects'}`,
      ...(missing.length > 0 ? [`Not on the page: ${missing.join(', ')}`] : []),
      ...(found.length > 0 ? [`On the page: ${found.join(', ')}`] : []),
    ];
  }

  private sel(key: string): string {
    const selector = this.ctx.plan.selectors[key];
    if (!selector) {
      throw new Error(
        `Selector "${key}" not found. Add it to your heron.yml under "selectors:" to override.`
      );
    }
    return selector;
  }

  private get timeout(): number {
    return this.ctx.plan.timeout;
  }

  private open(url: string): Promise<void> {
    return openPage(this.page, url, this.ctx.plan.pageTimeout);
  }

  private clickToPage(target: Locator, state?: 'load'): Promise<void> {
    const { timeout, pageTimeout } = this.ctx.plan;
    return clickToPage(this.page, target, { timeout, pageTimeout, state });
  }

  async navigate(url: string): Promise<void> {
    await this.open(url);
    await this.dismissCookieBanner();
  }

  private async dismissCookieBanner(): Promise<void> {
    try {
      const banner = this.page.locator(this.sel('cookie_accept'));
      await banner.waitFor({ state: 'visible', timeout: 2_000 });
      await banner.click();
    } catch {
      // Banner not present — silent skip.
    }
  }

  async clickProduct(): Promise<void> {
    if (this.ctx.plan.productUrl) {
      await this.open(this.ctx.plan.productUrl);
      return;
    }
    if (this.searchStart === undefined) {
      this.searchStart = this.page.url();
    } else {
      // The previous attempt may have ended on any page.
      await this.open(this.searchStart);
    }

    const product = this.page.locator(this.sel('product_listing_item')).first();
    if ((await product.count()) === 0) await this.openCategoryWithProducts();
    await this.clickToPage(product);
  }

  /** The homepage often has no products, so try the main navigation's categories. */
  private async openCategoryWithProducts(): Promise<void> {
    const hrefs = await this.page
      .locator(this.sel('category_link'))
      .evaluateAll((els) => els.map((el) => (el as HTMLAnchorElement).href));
    const origin = new URL(this.page.url()).origin;
    // Compare origins: if the store's address has a password in it, so does every link.
    const isOnStore = (href: string) => URL.canParse(href) && new URL(href).origin === origin;
    const urls = [...new Set(hrefs)].filter(isOnStore).slice(0, 10);

    let skipped = 0;
    for (const url of urls) {
      try {
        await this.open(url);
      } catch (err: unknown) {
        // One missing or private category doesn't stop a customer from using the others.
        if (err instanceof PageLoadError && err.status !== undefined && err.status < 500) {
          skipped++;
          continue;
        }
        throw err;
      }
      if ((await this.page.locator(this.sel('product_listing_item')).count()) > 0) return;
    }
    throw new NoProductsError(
      `No products found on the homepage or in ${urls.length} categories` +
        `${skipped > 0 ? ` (${skipped} answered with an error)` : ''}. ` +
        `Set "productUrl" in heron.yml to test a specific product.`
    );
  }

  async addToCart(): Promise<void> {
    // Before the storefront JS is ready, the buy form does a plain POST instead of opening the cart.
    await waitForLoad(this.page, this.ctx.plan.pageTimeout);
    const before = await this.cartQuantity();
    const watch = new RequestWatch(this.page, isCartRequest);
    this.drawer?.stop();
    this.drawer = new RequestWatch(this.page, isDrawerRequest);
    try {
      await this.page.locator(this.sel('add_to_cart')).click();

      const deadline = Date.now() + CART_TIMEOUT_MS;
      while ((await this.cartQuantity()) <= before) {
        if (Date.now() > deadline) {
          throw (
            requestError(watch, 'adding the product to the cart') ??
            new Error(
              `Cart quantity did not increase within ${CART_TIMEOUT_MS / 1000} s of adding the product (still ${before}).`
            )
          );
        }
        await this.page.waitForTimeout(100);
      }
    } finally {
      watch.stop();
    }
  }

  /** The badge is absent while the cart is empty, and may be hidden by CSS on wide screens. */
  private async cartQuantity(): Promise<number> {
    const texts = await this.page.locator(this.sel('cart_quantity')).allTextContents();
    return parseInt(texts[0] ?? '', 10) || 0;
  }

  async openCart(): Promise<void> {
    // Adding a product normally opens the cart drawer, which then covers the cart icon.
    const checkoutBtn = this.page.locator(this.sel('checkout_begin')).first();
    const alreadyOpen = await checkoutBtn.waitFor({ state: 'visible', timeout: 3_000 }).then(
      () => true,
      () => false
    );
    if (alreadyOpen) return;

    try {
      await this.page.locator(this.sel('cart_icon')).click();
      await checkoutBtn.waitFor({ state: 'visible' });
    } catch (err: unknown) {
      throw (this.drawer && requestError(this.drawer, 'opening the cart')) ?? err;
    }
  }

  async beginCheckout(): Promise<void> {
    await this.clickToPage(this.page.locator(this.sel('checkout_begin')).first());
  }

  async fillAddress(): Promise<void> {
    await this.page.locator(this.sel('address_firstname')).fill('Heron');
    await this.page.locator(this.sel('address_lastname')).fill('Test');
    await this.page.locator(this.sel('address_email')).fill(this.ctx.plan.checkout.email);
    await this.page.locator(this.sel('address_street')).fill('Teststraße 1');
    await this.page.locator(this.sel('address_zipcode')).fill('10115');
    await this.page.locator(this.sel('address_city')).fill('Berlin');

    const salutation = this.page.locator(this.sel('address_salutation'));
    if ((await salutation.count()) > 0) await salutation.selectOption({ index: 1 });
    await this.selectCountry(['Germany', 'Deutschland']);

    let submitted = true;
    try {
      await this.clickToPage(this.page.locator(this.sel('address_submit')), 'load');
    } catch (err: unknown) {
      if (!(err instanceof NoPageOpenedError)) throw err;
      submitted = false;
    }
    if (!submitted || new URL(this.page.url()).pathname.includes('/register')) {
      const errors = await this.page.locator('.invalid-feedback:visible, .alert-danger:visible').allTextContents();
      const detail = errors.map((e) => e.trim().replace(/\s+/g, ' ')).filter(Boolean).join('; ');
      throw new Error(`The address form was not accepted. ${detail || 'The store showed no reason.'}`);
    }
  }

  private async selectCountry(names: string[]): Promise<void> {
    const select = this.page.locator(this.sel('address_country'));
    if ((await select.count()) === 0) return;
    const labels = (await select.locator('option').allTextContents()).map((t) => t.trim());
    const label = labels.find((l) => names.includes(l));
    if (!label) throw new Error(`Country ${names.join(' / ')} is not available in the address form.`);
    await select.selectOption({ label });
  }

  async selectShipping(): Promise<void> {
    const wanted = this.ctx.plan.checkout.shippingMethod;
    if (wanted) await this.selectMethod('shipping', [wanted]);
  }

  async selectPayment(): Promise<void> {
    const wanted = this.ctx.plan.checkout.paymentMethod;
    await this.selectMethod('payment', wanted ? [wanted] : ['Invoice', 'Rechnung']);
  }

  private async selectMethod(kind: 'shipping' | 'payment', wanted: string[]): Promise<void> {
    const inputs = this.page.locator(this.sel(`${kind}_method`));
    await inputs.first().waitFor({ state: 'attached' });

    const names = (await this.methodOptions(inputs)).map((o) => o.name);
    const lower = wanted.map((w) => w.toLowerCase());
    const index = names.findIndex((n) => lower.includes(n.toLowerCase()));
    if (index === -1) {
      throw new Error(
        `${kind === 'payment' ? 'Payment' : 'Shipping'} method "${wanted.join('" / "')}" was not found. ` +
          `Available: ${names.filter(Boolean).join(', ') || '(none)'}. Check heron.yml or Shopware admin.`
      );
    }

    const input = inputs.nth(index);
    if (await input.isChecked()) return;
    // Choosing a method submits the form and reloads the page.
    await this.clickToPage(input, 'load');
    // Compare by name: Shopware moves the selected method to the top of the list.
    const selected = (await this.methodOptions(inputs)).find((o) => o.checked)?.name;
    if (selected !== names[index]) {
      throw new Error(
        `The store did not keep the selected ${kind} method "${names[index]}" (now: ${selected ?? 'none'}).`
      );
    }
  }

  /** The name is the bold part of the label; the rest is a free-text description. */
  private methodOptions(inputs: Locator): Promise<{ name: string; checked: boolean }[]> {
    return inputs.evaluateAll((els) =>
      (els as HTMLInputElement[]).map((el) => {
        const label = el.labels?.[0];
        const name = (label?.querySelector('strong') ?? label)?.textContent?.trim() ?? '';
        return { name, checked: el.checked };
      })
    );
  }

  currentUrl(): string {
    return this.page.url();
  }

  /** Covers sales channels under a path (/de/checkout/order) and the Store API as well. */
  static isOrderRequest(url: URL): boolean {
    return /\/checkout\/order\/?$/i.test(url.pathname);
  }

  async checkOrderReady(): Promise<void> {
    const confirmBtn = this.page.locator(this.sel('place_order'));
    await confirmBtn.waitFor({ state: 'visible' });
    const terms = this.page.locator(this.sel('terms'));
    if ((await terms.count()) > 0) await terms.check();
    if (!(await confirmBtn.isEnabled())) throw new Error('The order button is disabled.');
  }

  async placeOrder(): Promise<void> {
    await this.checkOrderReady();
    await this.clickToPage(this.page.locator(this.sel('place_order')));
  }

  async assertOrderConfirmation(): Promise<string> {
    await this.page
      .waitForURL(/\/checkout\/finish/, { waitUntil: 'domcontentloaded' })
      .catch(() => {
        throw new Error(`The order confirmation page did not open. Still on: ${address(this.page.url())}`);
      });

    const orderNumber = this.page.locator(this.sel('order_number')).first();
    const [number, hasSummary] = await Promise.all([
      orderNumber.waitFor({ state: 'visible' }).then(
        async () => numberIn(await orderNumber.getAttribute('data-order-number'), await orderNumber.textContent()),
        () => undefined
      ),
      this.page.locator(this.sel('order_summary')).first().waitFor({ state: 'visible' }).then(() => true, () => false),
    ]);
    const missing = [number === undefined && 'order number', !hasSummary && 'order summary'].filter(Boolean);
    if (missing.length > 0 || number === undefined) {
      throw new Error(`The order confirmation page opened, but is missing: ${missing.join(', ')}.`);
    }
    return number;
  }

  async assertVisible(selector: string): Promise<void> {
    const resolved = this.ctx.plan.selectors[selector] ?? selector;
    await this.page.locator(resolved).waitFor({ state: 'visible', timeout: this.timeout });
  }

  async assertText(selector: string, expected: string): Promise<void> {
    const resolved = this.ctx.plan.selectors[selector] ?? selector;
    const el = this.page.locator(resolved);
    await el.waitFor({ state: 'visible', timeout: this.timeout });
    const text = await el.textContent();
    if (!text?.includes(expected)) {
      throw new Error(`Expected text "${expected}" in "${selector}", got: "${text}"`);
    }
  }

  async screenshot(name: string): Promise<string> {
    await mkdir(this.ctx.screenshotDir, { recursive: true });
    const filename = `${name}-${Date.now()}.png`;
    const fullPath = join(this.ctx.screenshotDir, filename);
    await this.page.screenshot({ path: fullPath, fullPage: false });
    return fullPath;
  }
}
