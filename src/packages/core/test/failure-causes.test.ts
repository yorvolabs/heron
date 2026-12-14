import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { HeronConfig } from '@heron/recipes';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { run } from '../src/run.js';

type Answer = (res: ServerResponse) => void;

const html = (body: string, status = 200): Answer => (res) => {
  res.writeHead(status, { 'content-type': 'text/html' }).end(`<!doctype html>${body}`);
};
const never: Answer = () => {};
const drop: Answer = (res) => void res.destroy();
const startOnly: Answer = (res) => {
  res.writeHead(200, { 'content-type': 'text/html' });
  res.write(`<!doctype html>${' '.repeat(4_096)}`);
};
const product = (extra = '') =>
  html(`
    <span class="header-cart-badge"></span>
    <form id="productDetailPageBuyProductForm"><button type="button" class="btn-buy">Buy</button></form>
    <a class="begin-checkout-btn" href="/checkout/register" hidden>Checkout</a>
    <script>
      ${extra}
      document.querySelector('.btn-buy').onclick = async () => {
        const added = await fetch('/checkout/line-item/add', { method: 'POST' });
        if (!added.ok) return;
        const quantity = await fetch('/widgets/checkout/info');
        if (!quantity.ok) return;
        document.querySelector('.header-cart-badge').textContent = await quantity.text();
        document.querySelector('.begin-checkout-btn').hidden = false;
      };
    </script>`);

let server: Server;
let base: string;
let routes: Record<string, Answer>;
let visits: string[];

beforeEach(async () => {
  visits = [];
  routes = {
    '/': html('<div class="product-box"><a class="product-name" href="/product">p</a></div>'),
    '/product': product(),
    '/checkout/line-item/add': html('added'),
    '/widgets/checkout/info': (res) => void res.end('1'),
    '/checkout/register': html('<h1>address</h1>'),
    '/favicon.ico': (res) => void res.writeHead(204).end(),
  };
  server = createServer((req, res) => {
    visits.push(req.url!);
    (routes[req.url!] ?? html('missing', 404))(res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(() => {
  server.closeAllConnections();
  server.close();
});

async function check(config: Partial<HeronConfig> = {}) {
  const result = await run({
    config: { extends: 'shopware6.6', baseUrl: base, screenshot: false, timeout: 500, pageTimeout: 1_500, ...config },
  });
  const scenario = result.scenarios[0]!;
  const failed = scenario.steps.find((s) => s.status === 'fail');
  const alsoSeen = scenario.steps.flatMap((s) => s.alsoSeen ?? []);
  return { exitCode: result.exitCode, cause: scenario.cause, step: failed?.step.type, failed, scenario, alsoSeen };
}

describe('the first page', { timeout: 30_000 }, () => {
  it.each([
    ['answers 500', html('', 500), 'store', 1],
    ['answers 503, as in maintenance', html('', 503), 'store', 1],
    ['answers 401', html('', 401), 'environment', 3],
    ['answers 403', html('', 403), 'environment', 3],
    ['answers 429', html('', 429), 'environment', 3],
    ['answers 404', html('', 404), 'unclear', 1],
    ['never answers', never, 'environment', 3],
    ['starts to answer but does not finish', startOnly, 'slow', 1],
    ['drops the connection', drop, 'environment', 3],
  ] as const)('%s', async (_, answer, cause, exitCode) => {
    routes['/'] = answer;
    const result = await check();
    expect(result).toMatchObject({ step: 'navigate', cause, exitCode });
    expect(result.failed?.alsoSeen).toBeUndefined();
  });

  it('is on a server that refuses the connection', async () => {
    expect(await check({ baseUrl: 'http://127.0.0.1:9/' })).toMatchObject({ cause: 'environment', exitCode: 3 });
  });
});

describe('a later page', { timeout: 30_000 }, () => {
  it.each([
    ['answers 500', html('', 500), 'store'],
    ['answers 404', html('', 404), 'unclear'],
    ['answers 403', html('', 403), 'unclear'],
    ['never answers', never, 'slow'],
    ['drops the connection', drop, 'unclear'],
  ] as const)('%s', async (_, answer, cause) => {
    routes['/checkout/register'] = answer;
    expect(await check()).toMatchObject({ step: 'beginCheckout', cause, exitCode: 1 });
  });

  it('is the configured product, and is missing', async () => {
    expect(await check({ productUrl: '/gone' })).toMatchObject({ step: 'clickProduct', cause: 'unclear', exitCode: 1 });
  });
});

describe('adding to the cart', { timeout: 30_000 }, () => {
  it.each([
    ['/checkout/line-item/add', 'answers 500', html('', 500), 'store'],
    ['/widgets/checkout/info', 'answers 500', html('', 500), 'store'],
    ['/checkout/line-item/add', 'answers 403', html('', 403), 'unclear'],
    ['/checkout/line-item/add', 'never answers', never, 'slow'],
    ['/checkout/line-item/add', 'drops the connection', drop, 'unclear'],
  ] as const)('%s %s', async (path, _, answer, cause) => {
    routes[path] = answer;
    const result = await check();
    expect(result).toMatchObject({ step: 'addToCart', cause, exitCode: 1 });
    expect(result.failed?.error).toContain(path);
  });

  it('is unclear when every request worked but the cart stayed empty', async () => {
    routes['/widgets/checkout/info'] = (res) => void res.end('0');
    expect(await check()).toMatchObject({ step: 'addToCart', cause: 'unclear', exitCode: 1 });
  });
});

describe('the cart drawer', { timeout: 30_000 }, () => {
  // The product is in the cart, and only the drawer is missing.
  const withoutDrawer = html(`
    <span class="header-cart-badge"></span>
    <form id="productDetailPageBuyProductForm"><button type="button" class="btn-buy">Buy</button></form>
    <script>
      document.querySelector('.btn-buy').onclick = () => {
        document.querySelector('.header-cart-badge').textContent = '1';
        fetch('/checkout/offcanvas');
      };
    </script>`);

  it.each([
    ['answers 500', html('', 500), 'store'],
    ['never answers', never, 'slow'],
    ['answers without a checkout button', html('empty'), 'unclear'],
  ] as const)('%s', async (_, answer, cause) => {
    routes['/product'] = withoutDrawer;
    routes['/checkout/offcanvas'] = answer;
    expect(await check()).toMatchObject({ step: 'openCart', cause, exitCode: 1 });
  });
});

describe('a cart drawer that the cart icon can still open', { timeout: 30_000 }, () => {
  beforeEach(() => {
    routes['/checkout/line-item/add'] = (res) => void res.writeHead(302, { location: '/checkout/offcanvas' }).end();
  });

  // As in Shopware: adding the product redirects to the drawer, and the icon asks for it directly.
  const page = html(`
    <span class="header-cart-badge"></span>
    <form id="productDetailPageBuyProductForm"><button type="button" class="btn-buy">Buy</button></form>
    <button type="button" class="header-cart-btn">Cart</button>
    <div id="drawer"></div>
    <script>
      const open = async (address) => {
        const answer = await fetch(address);
        if (answer.ok) document.querySelector('#drawer').innerHTML = await answer.text();
      };
      document.querySelector('.header-cart-btn').onclick = () => open('/checkout/offcanvas');
      document.querySelector('.btn-buy').onclick = () => {
        document.querySelector('.header-cart-badge').textContent = '1';
        open('/checkout/line-item/add');
      };
    </script>`);
  const inTurn = (...answers: Answer[]): Answer => {
    let i = 0;
    return (res) => answers[Math.min(i++, answers.length - 1)]!(res);
  };
  const full = html('<a class="begin-checkout-btn" href="/checkout/register">Checkout</a>');

  it.each([
    ['answered 500', html('', 500)],
    ['never answered', never],
  ])('goes on when only the first request %s', async (_, first) => {
    routes['/product'] = page;
    routes['/checkout/offcanvas'] = inTurn(first, full);
    const { scenario } = await check();
    expect(scenario.steps.find((s) => s.step.type === 'openCart')?.status).toBe('pass');
  });

  it.each([
    ['answered 500', html('', 500)],
    ['never answered', never],
  ])('goes by the latest request when the first one %s', async (_, first) => {
    routes['/product'] = page;
    routes['/checkout/offcanvas'] = inTurn(first, html('empty'));
    expect(await check()).toMatchObject({ step: 'openCart', cause: 'unclear', exitCode: 1 });
  });

  it('goes by the latest request when that one fails', async () => {
    routes['/product'] = page;
    routes['/checkout/offcanvas'] = inTurn(html('empty'), html('', 500));
    expect(await check()).toMatchObject({ step: 'openCart', cause: 'store', exitCode: 1 });
  });
});

describe('a wrong selector', { timeout: 30_000 }, () => {
  it('is not blamed on a broken widget', async () => {
    routes['/product'] = product(`fetch('/widgets/recommendations');`);
    routes['/widgets/recommendations'] = html('', 500);
    const result = await check({ selectors: { add_to_cart: '.wrong' } });
    expect(result).toMatchObject({ step: 'addToCart', cause: 'unclear', exitCode: 1 });
    expect(result.alsoSeen).toEqual([`${base}/widgets/recommendations answered 500`]);
  });

  it('is not blamed on a long poll', async () => {
    routes['/product'] = product(`addEventListener('load', () => fetch('/poll'));`);
    routes['/poll'] = never;
    const result = await check({ selectors: { add_to_cart: '.wrong' }, timeout: 4_000 });
    expect(result).toMatchObject({ step: 'addToCart', cause: 'unclear', exitCode: 1 });
    expect(result.alsoSeen).toEqual([`${base}/poll was still loading`]);
  });

  it('is named, with where it comes from', async () => {
    const result = await check({ selectors: { add_to_cart: '.wrong' } });
    expect(result.failed?.evidence).toEqual([
      `Page: ${base}/product`,
      'Not on the page: "add_to_cart" (set in heron.yml)',
    ]);
  });

  it("is told apart from a page that isn't the expected one", async () => {
    const result = await check();
    expect(result).toMatchObject({ step: 'fillAddress', cause: 'unclear' });
    expect(result.failed?.evidence?.[0]).toBe(`Page: ${base}/checkout/register`);
    routes['/checkout/register'] = (res) => void res.writeHead(302, { location: '/' }).end();
    const moved = await check();
    expect(moved.failed?.evidence?.[0]).toBe(`Page: ${base}/, which is not the page this step expects`);
  });
});

it.each(['a[', 'nonsense=x', ''])('refuses the selector "%s" before visiting the store', async (selector) => {
  await expect(check({ selectors: { place_order: selector } })).rejects.toMatchObject({
    code: 'CONFIG_INVALID',
    message: expect.stringContaining('"place_order"'),
  });
  expect(visits).toEqual([]);
});

it('keeps the error of an attempt that had to be repeated', { timeout: 30_000 }, async () => {
  const home = routes['/']!;
  let first = true;
  routes['/'] = (res) => {
    (first ? drop : home)(res);
    first = false;
  };
  const { scenario } = await check();
  const navigate = scenario.steps[0]!;
  expect(navigate.status).toBe('pass');
  expect(navigate.earlierErrors).toHaveLength(1);
});

it('remembers the slowest page and the skipped categories', { timeout: 30_000 }, async () => {
  const links = ['/gone', '/list'].map((p) => `<a class="main-navigation-link" href="${p}">x</a>`).join('');
  routes['/list'] = (res) => setTimeout(() => routes['/home']!(res), 700);
  routes['/home'] = routes['/']!;
  routes['/'] = html(links);
  const { scenario } = await check();
  expect(scenario.slowestPage?.address).toBe(`${base}/list`);
  expect(scenario.slowestPage?.duration).toBeGreaterThanOrEqual(650);
  expect(scenario.steps[1]).toMatchObject({ status: 'pass', alsoSeen: [`${base}/gone answered 404`] });
});
