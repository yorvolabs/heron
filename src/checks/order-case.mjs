// One order permission case, run in the heron container from a copy of the build.
// argv: 66|67 case. Prints one JSON line.
import { ShopwareAdapter } from '@heron/adapters';
import { run } from '@heron/core';
const [v, name] = process.argv.slice(2);
const host = `shopware${v}`, P = ShopwareAdapter.prototype;
const config = { extends: v === '66' ? 'shopware6.6' : 'shopware6.7', baseUrl: `http://${host}`, placeRealOrdersOn: [host], auth: {} };
const early = async function () { await this.page.locator('#tos').check(); await this.page.locator('#confirmFormSubmit').click(); await this.page.waitForTimeout(3000); };
const extra = {};
if (['denied', 'denied-early', 'denied-no-button', 'denied-routes'].includes(name)) delete config.placeRealOrdersOn;
if (name.endsWith('early')) P.selectPayment = early;
if (name === 'allowed-double') P.placeOrder = async function () { await this.checkOrderReady(); await this.page.locator('#confirmFormSubmit').dblclick(); };
if (name === 'denied-no-button') config.selectors = { place_order: '#gone' };
if (name === 'denied-routes') P.selectPayment = async function () {
  extra.routes = await this.page.evaluate(async () => Promise.all(['/de/checkout/order', '/store-api/checkout/order'].map((u) => fetch(u, { method: 'POST' }).then((r) => `${u} SENT ${r.status}`, () => `${u} blocked`))));
};
if (name === 'allowed-background') P.selectPayment = async function () {
  extra.background = await this.page.evaluate(() => fetch('/checkout/order', { method: 'POST' }).then((r) => `SENT ${r.status}`, () => 'blocked'));
};
const r = (await run({ config, outputDir: '/tmp/r' })).scenarios[0];
const f = r.steps.find((s) => s.status === 'fail');
console.log(JSON.stringify({ status: r.status, order: r.order, withheld: r.orderWithheldOn, customer: r.customer, failed: f && `${f.step.type}: ${f.error.split('\n')[0]}`, ...extra }));
