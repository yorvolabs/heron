import { hasAtSignAfterHost } from './credentials.js';
import type { StepType } from './types.js';

/**
 * What a step leaves behind in the store. The Record is exhaustive on purpose:
 * a new step type doesn't compile until someone decides what it leaves behind.
 */
export const STEP_EFFECTS: Record<StepType, 'none' | 'customer' | 'order'> = {
  navigate: 'none',
  clickProduct: 'none',
  addToCart: 'none',
  openCart: 'none',
  beginCheckout: 'none',
  // Submitting the address creates a guest customer, even if no order follows.
  fillAddress: 'customer',
  selectShipping: 'none',
  selectPayment: 'none',
  placeOrder: 'order',
  assertOrderConfirmation: 'none',
  assertVisible: 'none',
  assertText: 'none',
};

/**
 * Parses `placeRealOrdersOn` into hosts as `URL.host` writes them.
 * Throws a CONFIG_INVALID error for anything that isn't a list of plain hosts.
 */
export function parseOrderHosts(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw invalid('"placeRealOrdersOn" must be a list of hosts, for example: [staging.example.com]');
  }
  return (value as unknown[]).map((entry, i) => parseOrderHost(entry, i + 1));
}

function parseOrderHost(entry: unknown, position: number): string {
  // The entry itself isn't printed: it may be a full address with a password.
  const problem = `Entry ${position} of "placeRealOrdersOn" is invalid.`;
  if (typeof entry !== 'string' || entry === '') {
    throw invalid(`${problem} Each entry must be a host.`);
  }
  if (entry.includes('*')) {
    throw invalid(`${problem} Wildcards aren't supported; list each host.`);
  }

  const host = hostOf(entry);
  if (!host) {
    throw invalid(`${problem} Use a host such as staging.example.com or localhost:8080.`);
  }
  if (host !== entry.toLowerCase()) throw invalid(`${problem} Use only the host: ${host}`);
  return host;
}

function hostOf(entry: string): string | undefined {
  try {
    const url = new URL(/^https?:\/\//i.test(entry) ? entry : `http://${entry}`);
    // What looks like the host is then part of the login, so don't suggest it.
    if (hasAtSignAfterHost(url)) return undefined;
    // Browsers leave default ports out of an address, so an entry with one would never match.
    return url.host.replace(/:(80|443)$/, '') || undefined;
  } catch {
    return undefined;
  }
}

function invalid(message: string): Error {
  return Object.assign(new Error(message), { code: 'CONFIG_INVALID' });
}

/** True only if the URL's exact host and port are in the parsed list. Anything unclear means no. */
export function isOrderAllowed(url: string, orderHosts: readonly string[]): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  return orderHosts.includes(parsed.host);
}
