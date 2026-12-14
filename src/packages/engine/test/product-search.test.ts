import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chromium } from '@playwright/test';
import { ShopwareAdapter } from '@heron/adapters';
import { shopware66Recipe, type ExecutionPlan } from '@heron/recipes';
import { expect, it } from 'vitest';
import { StepExecutor } from '../src/executor.js';

it('visits each category once when none has products', { timeout: 30_000 }, async () => {
  const visits: string[] = [];
  const server = createServer((req, res) => {
    if (req.url !== '/favicon.ico') visits.push(req.url!);
    const link = (path: string) => `<a class="main-navigation-link" href="${path}">${path}</a>`;
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<!doctype html>${req.url === '/' ? ['/a', '/b', '/a'].map(link).join('') : 'empty'}`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
    const plan = { selectors: shopware66Recipe.selectors, customSelectors: [], timeout: 500, pageTimeout: 2_000 };
    const adapter = new ShopwareAdapter(page, {
      plan: plan as unknown as ExecutionPlan,
      screenshotDir: '',
    });

    const step = { type: 'clickProduct', retryable: true } as const;
    const result = await new StepExecutor(adapter, false, { pageLoaded: true }).execute(step, {}, 0);

    expect(result.error).toContain('No products found on the homepage or in 2 categories.');
    expect(visits).toEqual(['/', '/a', '/b']);
  } finally {
    await browser.close();
    server.close();
  }
});
