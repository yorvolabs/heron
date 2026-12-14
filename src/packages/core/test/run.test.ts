import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, it } from 'vitest';
import { run } from '../src/run.js';

it('returns a result without the password from the address', { timeout: 30_000 }, async () => {
  const authorized: boolean[] = [];
  const server = createServer((req, res) => {
    const ok = req.headers.authorization !== undefined;
    authorized.push(ok);
    res.writeHead(ok ? 404 : 401, { 'www-authenticate': 'Basic', 'content-type': 'text/html' }).end('x');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const result = await run({
      config: { extends: 'shopware6.6', baseUrl: `http://user:s3cret@${host}/shop`, screenshot: false },
    });
    expect(result.baseUrl).toBe(`http://${host}/shop`);
    expect(result.scenarios[0]!.steps[0]).toMatchObject({
      status: 'fail',
      step: { url: `http://${host}/shop` },
      error: `The store answered 404 on http://${host}/shop.`,
    });
    expect(JSON.stringify(result)).not.toContain('s3cret');
    // The browser itself still signs in.
    expect(authorized).toContain(true);
  } finally {
    server.close();
  }
});
