import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chromium, type Browser, type Page } from 'playwright';
import { shopware66Recipe, type ExecutionPlan } from '@heron/recipes';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { clickToPage, openPage } from '../src/page-load.js';
import { ShopwareAdapter, numberIn } from '../src/shopware.js';

// A real browser, because these cases depend on when Chromium reports what.
let browser: Browser;
let server: Server;
let base: string;
let page: Page;
let routes: Record<string, (res: ServerResponse) => void>;
let visits: string[];

const html = (body: string, status = 200) => (res: ServerResponse) => {
  res.writeHead(status, { 'content-type': 'text/html' }).end(`<!doctype html>${body}`);
};
const after = (ms: number, answer: (res: ServerResponse) => void) => (res: ServerResponse) => {
  setTimeout(() => answer(res), ms);
};
const redirect = (to: string) => (res: ServerResponse) => {
  res.writeHead(302, { location: to }).end();
};

const shopware = () =>
  new ShopwareAdapter(page, {
    plan: {
      selectors: shopware66Recipe.selectors,
      customSelectors: [],
      timeout: 500,
      pageTimeout: 800,
    } as unknown as ExecutionPlan,
    screenshotDir: '',
  });

beforeAll(async () => {
  browser = await chromium.launch();
  server = createServer((req, res) => {
    const path = req.url!.split('?')[0]!;
    visits.push(path);
    (routes[path] ?? html('missing', 404))(res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 30_000);

afterAll(async () => {
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
});

beforeEach(async () => {
  routes = {};
  visits = [];
  page = await browser.newPage();
});

afterEach(() => page.close());

describe('openPage', () => {
  it('opens a page through a redirect', async () => {
    routes = { '/': redirect('/de'), '/de': html('<h1>shop</h1>') };
    await openPage(page, `${base}/`, 2_000);
    expect(page.url()).toBe(`${base}/de`);
  });

  it.each([404, 500, 503])('reports status %i', async (status) => {
    routes = { '/': html('error', status) };
    await expect(openPage(page, `${base}/`, 2_000)).rejects.toMatchObject({
      reason: 'status',
      status,
      message: `The store answered ${status} on ${base}/.`,
    });
  });

  it('reports the status of an error without a body', async () => {
    routes = { '/': (res) => res.writeHead(500).end() };
    await expect(openPage(page, `${base}/`, 2_000)).rejects.toMatchObject({ reason: 'status', status: 500 });
  });

  it('reports a page that does not answer in time', async () => {
    routes = { '/': after(1_500, html('late')) };
    await expect(openPage(page, `${base}/`, 300)).rejects.toMatchObject({
      reason: 'timeout',
      message: expect.stringContaining('within 0.3 s'),
    });
  });

  it('reports a server that cannot be reached', async () => {
    await expect(openPage(page, 'http://127.0.0.1:9/', 2_000)).rejects.toMatchObject({
      reason: 'failed',
    });
  });
});

describe('an address with a password and a query', () => {
  const withSecrets = (path: string) => `${base.replace('http://', 'http://user:s3cret@')}${path}?token=s3cret`;
  const messageOf = (failing: Promise<void>) =>
    failing.then(
      () => 'nothing failed',
      (err: Error) => err.message
    );

  it.each([
    ['an error status', html('broken', 500)],
    ['a page that takes too long', after(1_500, html('late'))],
    ['a dropped connection', (res: ServerResponse) => void res.destroy()],
  ])('is printed without them after %s', async (_, answer) => {
    routes = { '/a': answer };
    const message = await messageOf(openPage(page, withSecrets('/a'), 500));
    expect(message).toContain(`${base}/a`);
    expect(message).not.toContain('s3cret');
  });

  it('is printed without them when the order confirmation does not open', async () => {
    routes = { '/a': html('still here') };
    await page.goto(withSecrets('/a'));
    page.setDefaultNavigationTimeout(300);
    const message = await messageOf(shopware().assertOrderConfirmation());
    expect(message).toBe(`The order confirmation page did not open. Still on: ${base}/a`);
  });
});

describe('the order confirmation', () => {
  const finish = (number: string) =>
    html(`<p class="finish-ordernumber"${number}>Your order number: 10042</p><div class="finish-order-details">summary</div>`);

  it('returns the order number from the storefront attribute', async () => {
    routes = { '/checkout/finish': finish(' data-order-number="SW-10042"') };
    await page.goto(`${base}/checkout/finish`);
    expect(await shopware().assertOrderConfirmation()).toBe('SW-10042');
  });

  it("falls back to the number in the element's text", async () => {
    routes = { '/checkout/finish': finish('') };
    await page.goto(`${base}/checkout/finish`);
    expect(await shopware().assertOrderConfirmation()).toBe('10042');
  });
});

it.each([
  ['the attribute', ' 10042 ', 'Your order number: 99', '10042'],
  ['a label in German', null, 'Ihre Bestellnummer: 10042', '10042'],
  ['a hash', null, 'Order #SW10042', 'SW10042'],
  ['no digit', null, 'Thank you', undefined],
  ['an attribute without a digit', 'pending', 'Your order number: 10042', '10042'],
  ['control characters', '10042\u001b[2J\u0007', null, '10042'],
  ['a long value', '1'.repeat(100), null, '1'.repeat(64)],
])('reads an order number from %s', (_, attribute, text, number) => {
  expect(numberIn(attribute, text)).toBe(number);
});

describe('clickToPage', () => {
  const link = '<h1>old</h1><a id="go" href="/next?token=secret">go</a>';
  const form = '<h1>old</h1><form method="post" action="/next"><button id="go">go</button></form>';
  const click = (options: { timeout?: number; pageTimeout?: number; state?: 'load' } = {}) =>
    clickToPage(page, page.locator('#go'), { timeout: 400, pageTimeout: 3_000, ...options });

  it.each([
    ['link', link],
    ['form', form],
  ])('waits longer for the page than for the element (%s)', async (_, start) => {
    routes = { '/': html(start), '/next': after(1_000, html('<h1>new</h1>')) };
    await page.goto(base);
    await click();
    expect(await page.locator('h1').textContent()).toBe('new');
  });

  it('follows redirects to the final page', async () => {
    routes = { '/': html(form), '/next': redirect('/b'), '/b': after(200, redirect('/c')), '/c': html('<h1>new</h1>') };
    await page.goto(base);
    await click();
    expect(page.url()).toBe(`${base}/c`);
  });

  it('waits for a form that posts back to the same address', async () => {
    let posts = 0;
    routes = { '/': (res) => html(`<h1>${posts++}</h1><form method="post" action="/"><button id="go">go</button></form>`)(res) };
    await page.goto(base);
    await click({ state: 'load' });
    expect(await page.locator('h1').textContent()).toBe('1');
  });

  it('reports an error status at once, without the query', async () => {
    routes = { '/': html(link), '/next': html('broken', 500) };
    await page.goto(base);
    const start = Date.now();
    await expect(click()).rejects.toMatchObject({
      reason: 'status',
      status: 500,
      message: `The store answered 500 on ${base}/next.`,
    });
    expect(Date.now() - start).toBeLessThan(2_500);
    expect(await page.locator('body').textContent()).toBe('broken');
  });

  it('reports an error status without a body', async () => {
    routes = { '/': html(link), '/next': (res) => res.writeHead(500).end() };
    await page.goto(base);
    await expect(click()).rejects.toMatchObject({ reason: 'status', status: 500 });
  });

  it('reports a page that does not answer in time', async () => {
    routes = { '/': html(link), '/next': after(2_000, html('late')) };
    await page.goto(base);
    await expect(click({ pageTimeout: 500 })).rejects.toMatchObject({ reason: 'timeout' });
  });

  it('reports a page that starts to answer but does not finish', async () => {
    routes = {
      '/': html(link),
      '/next': (res) => {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.write(`<!doctype html><h1>new</h1>${' '.repeat(4_096)}`);
      },
    };
    await page.goto(base);
    await expect(click({ pageTimeout: 800 })).rejects.toMatchObject({ reason: 'timeout' });
  });

  it('reports a dropped connection', async () => {
    routes = { '/': html(link), '/next': (res) => res.destroy() };
    await page.goto(base);
    await expect(click()).rejects.toMatchObject({ reason: 'failed' });
  });

  it('does not mistake a frame inside the page for the page', async () => {
    routes = {
      '/': html(`<button id="go" onclick="document.body.append(Object.assign(document.createElement('iframe'), { src: '/frame' }))">go</button>`),
      '/frame': html('broken', 500),
    };
    await page.goto(base);
    await expect(click()).rejects.toMatchObject({ name: 'NoPageOpenedError' });
  });

  it.each([
    ['never answers', () => {}, 'timeout'],
    ['drops the connection', (res: ServerResponse) => void res.destroy(), 'failed'],
  ] as const)("knows that another host isn't the store when it %s", async (_, answer, reason) => {
    const other = base.replace('127.0.0.1', 'localhost');
    routes = { '/': html(`<a id="go" href="${other}/pay">go</a>`), '/pay': answer };
    await page.goto(base);
    await expect(click({ pageTimeout: 800 })).rejects.toMatchObject({ reason, details: { elsewhere: true } });
  });

  it("does not call another host's error the store's", async () => {
    const other = base.replace('127.0.0.1', 'localhost');
    routes = { '/': html(`<a id="go" href="${other}/pay">go</a>`), '/pay': html('broken', 502) };
    await page.goto(base);
    await expect(click()).rejects.toMatchObject({
      message: `${other}/pay answered 502.`,
      details: { status: 502, elsewhere: true },
    });
  });

  it('reports a missing element as such', async () => {
    routes = { '/': html('nothing to click') };
    await page.goto(base);
    await expect(click()).rejects.toMatchObject({ name: 'TimeoutError' });
  });
});

describe('the search for a product', () => {
  const menu = (...paths: string[]) =>
    html(paths.map((p) => `<a class="main-navigation-link" href="${p}">${p}</a>`).join(''));
  const category = html('<div class="product-box"><a class="product-name" href="/product">p</a></div>');
  it.each([403, 404])('skips a category that answers %i', async (status) => {
    routes = { '/': menu('/a', '/b'), '/a': html('', status), '/b': category, '/product': html('p') };
    await page.goto(base);
    await shopware().clickProduct();
    expect(page.url()).toBe(`${base}/product`);
  });

  it.each([
    ['answers 500', html('broken', 500), 'status'],
    ['takes too long', after(1_500, html('late')), 'timeout'],
  ])('stops at a category that %s', async (_, answer, reason) => {
    routes = { '/': menu('/a', '/b'), '/a': answer, '/b': category };
    await page.goto(base);
    await expect(shopware().clickProduct()).rejects.toMatchObject({ reason });
    expect(visits).not.toContain('/b');
  });

  it('finds categories when the address has a password in it', async () => {
    routes = { '/': menu('https://other.test/x', '', '/a'), '/a': category, '/product': html('p') };
    await page.goto(base.replace('http://', 'http://user:s3cret@'));
    await shopware().clickProduct();
    expect(visits).toEqual(expect.arrayContaining(['/', '/a', '/product']));
  });

  it('starts again from the first page when it is repeated', async () => {
    let offline = true;
    routes = {
      '/': menu('/a'),
      '/a': (res) => (offline ? void res.destroy() : category(res)),
      '/product': html('p'),
    };
    await page.goto(base);
    const shop = shopware();
    await expect(shop.clickProduct()).rejects.toMatchObject({ reason: 'failed' });
    offline = false;
    await shop.clickProduct();
    expect(page.url()).toBe(`${base}/product`);
  });
});
