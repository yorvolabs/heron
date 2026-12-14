import { mkdir } from 'fs/promises';
import { join } from 'path';
import type { Locator, Page } from '@playwright/test';
import type { AdapterInterface, AdapterContext, HeronAuth } from '@heron/recipes';

export class ShopwareAdapter implements AdapterInterface {
  private readonly page: Page;
  private readonly ctx: AdapterContext;

  constructor(page: Page, ctx: AdapterContext) {
    this.page = page;
    this.ctx = ctx;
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

  async navigate(url: string): Promise<void> {
    await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: this.timeout });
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
      await this.page.goto(this.ctx.plan.productUrl, { waitUntil: 'domcontentloaded' });
      return;
    }
    const product = this.page.locator(this.sel('product_listing_item')).first();
    if ((await product.count()) === 0) await this.openCategoryWithProducts();
    await product.click();
  }

  /** The homepage often has no products, so try the main navigation's categories. */
  private async openCategoryWithProducts(): Promise<void> {
    const hrefs = await this.page
      .locator(this.sel('category_link'))
      .evaluateAll((els) => els.map((el) => (el as HTMLAnchorElement).href));
    const origin = new URL(this.page.url()).origin;
    const urls = [...new Set(hrefs)].filter((h) => h.startsWith(`${origin}/`)).slice(0, 10);

    for (const url of urls) {
      await this.page.goto(url, { waitUntil: 'domcontentloaded' });
      if ((await this.page.locator(this.sel('product_listing_item')).count()) > 0) return;
    }
    throw new Error(
      `No products found on the homepage or in ${urls.length} categories. ` +
        `Set "productUrl" in heron.yml to test a specific product.`
    );
  }

  async addToCart(): Promise<void> {
    // Before the storefront JS is ready, the buy form does a plain POST instead of opening the cart.
    await this.page.waitForLoadState('load');
    const before = await this.cartQuantity();
    await this.page.locator(this.sel('add_to_cart')).click();

    const deadline = Date.now() + 5_000;
    while ((await this.cartQuantity()) <= before) {
      if (Date.now() > deadline) {
        throw new Error(`Cart quantity did not increase within 5 s of adding the product (still ${before}).`);
      }
      await this.page.waitForTimeout(100);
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

    await this.page.locator(this.sel('cart_icon')).click();
    await checkoutBtn.waitFor({ state: 'visible' });
  }

  async beginCheckout(): Promise<void> {
    await this.page.locator(this.sel('checkout_begin')).first().click();
  }

  async fillAddress(auth: HeronAuth): Promise<void> {
    await this.page.locator(this.sel('address_firstname')).fill('Heron');
    await this.page.locator(this.sel('address_lastname')).fill('Test');
    await this.page.locator(this.sel('address_email')).fill(auth.username || 'heron@example.com');
    await this.page.locator(this.sel('address_street')).fill('Teststraße 1');
    await this.page.locator(this.sel('address_zipcode')).fill('10115');
    await this.page.locator(this.sel('address_city')).fill('Berlin');

    const salutation = this.page.locator(this.sel('address_salutation'));
    if ((await salutation.count()) > 0) await salutation.selectOption({ index: 1 });
    await this.selectCountry(['Germany', 'Deutschland']);

    await this.page.locator(this.sel('address_submit')).click();
    try {
      await this.page.waitForURL((url) => !url.pathname.includes('/register'), {
        waitUntil: 'load',
      });
    } catch {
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
    await Promise.all([this.page.waitForEvent('load'), input.click()]);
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
    await this.page.locator(this.sel('place_order')).click();
  }

  async assertOrderConfirmation(): Promise<void> {
    await this.page
      .waitForURL(/\/checkout\/finish/, { waitUntil: 'domcontentloaded' })
      .catch(() => {
        throw new Error(`The order confirmation page did not open. Still on: ${this.page.url()}`);
      });

    const orderNumber = this.page.locator(this.sel('order_number')).first();
    const [hasNumber, hasSummary] = await Promise.all([
      orderNumber.waitFor({ state: 'visible' }).then(async () => /\d/.test((await orderNumber.textContent()) ?? ''), () => false),
      this.page.locator(this.sel('order_summary')).first().waitFor({ state: 'visible' }).then(() => true, () => false),
    ]);
    const missing = [!hasNumber && 'order number', !hasSummary && 'order summary'].filter(Boolean);
    if (missing.length > 0) {
      throw new Error(`The order confirmation page opened, but is missing: ${missing.join(', ')}.`);
    }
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
