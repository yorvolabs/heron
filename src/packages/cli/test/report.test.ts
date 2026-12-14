import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { run } from '@heron/core';
import { printRunResult } from '@heron/reporter';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => vi.restoreAllMocks());

it.each(["p'w", 'p"w', 'p w', 'p@w', 'p%2Fw'])(
  'keeps the password %s out of the result and the printed report',
  { timeout: 30_000 },
  async (password) => {
    const signedInWith: string[] = [];
    const server = createServer((req, res) => {
      const sent = req.headers.authorization?.replace('Basic ', '');
      if (sent) signedInWith.push(Buffer.from(sent, 'base64').toString());
      res.writeHead(sent ? 404 : 401, { 'www-authenticate': 'Basic', 'content-type': 'text/html' });
      res.end('x');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
    const printed = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const result = await run({
        config: {
          extends: 'shopware6.6',
          baseUrl: `http://someone:${password}@${host}/shop`,
          screenshot: false,
        },
      });
      printRunResult(result);

      // The browser did sign in, so the address was understood.
      expect(signedInWith).toContain(`someone:${decodeURIComponent(password)}`);
      expect(result.baseUrl).toBe(`http://${host}/shop`);
      expect(result.scenarios[0]!.steps[0]!.step.url).toBe(`http://${host}/shop`);
      const report = printed.mock.calls.flat().join('\n');
      expect(report).toContain(`The store answered 404 on http://${host}/shop.`);
      expect(JSON.stringify(result) + report).not.toMatch(/someone|p.{1,3}w@/);
    } finally {
      server.close();
    }
  }
);
