import { errors } from '@playwright/test';
import type { Locator, Page, Request, Response } from '@playwright/test';

export interface PageLoadDetails {
  url: string;
  status?: number;
  /** Whether the server answered at all, even if the page never finished. */
  answered: boolean;
  /** Set when the address is on another host than the page Heron came from. */
  elsewhere?: boolean;
}

/** A page, or a request a step waits for, that answered with an error, took too long or failed. */
export class PageLoadError extends Error {
  override readonly name = 'PageLoadError';

  constructor(
    readonly reason: 'status' | 'timeout' | 'failed',
    message: string,
    readonly details: PageLoadDetails
  ) {
    super(message);
  }

  get status(): number | undefined {
    return this.details.status;
  }
}

/** The click worked, but the page stayed, for example because a form is incomplete. */
export class NoPageOpenedError extends Error {
  override readonly name = 'NoPageOpenedError';
}

/** Opens an address and waits until its document is parsed. */
export async function openPage(page: Page, url: string, pageTimeout: number): Promise<void> {
  const watch = new PageWatch(page);
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: pageTimeout });
  } catch (err: unknown) {
    // Chromium reports an error status with an empty body as a failed navigation.
    watch.throwOnErrorStatus();
    if (err instanceof errors.TimeoutError) throw tooSlow(watch.url ?? url, pageTimeout, watch.everAnswered, watch.cameFrom);
    // The browser's own error page appears a moment later, and would interrupt the next load.
    await until(() => page.url().startsWith('chrome-error:'), 1_000);
    throw unreachable(watch.url ?? url, watch.failure ?? firstLine(err), watch.hasAnswer, watch.cameFrom);
  } finally {
    watch.stop();
  }
  watch.throwOnErrorStatus();
}

export interface ClickOptions {
  /** How long the element may take to become clickable, and then to start opening a page. */
  timeout: number;
  pageTimeout: number;
  state?: 'domcontentloaded' | 'load';
}

/** Clicks something that opens a page, and waits for that page rather than the current one. */
export async function clickToPage(page: Page, target: Locator, options: ClickOptions): Promise<void> {
  const { timeout, pageTimeout, state = 'domcontentloaded' } = options;
  const watch = new PageWatch(page);
  try {
    // A plain click also waits for the next page, so a slow page would look like a broken button.
    await target.click({ timeout, noWaitAfter: true });
    if (!(await until(() => watch.started, timeout))) {
      throw new NoPageOpenedError(`The click did not open a page within ${seconds(timeout)}.`);
    }

    const deadline = Date.now() + pageTimeout;
    await until(() => watch.opened || watch.hasFailed || watch.hasErrorStatus, pageTimeout);
    if (watch.hasErrorStatus) {
      // Let the error page appear, for the screenshot.
      await until(() => watch.opened || watch.hasFailed, Math.min(2_000, deadline - Date.now()));
      watch.throwOnErrorStatus();
    }
    if (watch.hasFailed) throw unreachable(watch.url!, watch.failure!, watch.hasAnswer, watch.cameFrom);
    if (!watch.opened) throw tooSlow(watch.url!, pageTimeout, watch.everAnswered, watch.cameFrom);

    // Only now: before the new page has replaced the old one, this would check the old one.
    await waitForState(page, state, Math.max(1, deadline - Date.now()), pageTimeout, watch.cameFrom);
  } finally {
    watch.stop();
  }
}

/** Waits until the current page has loaded completely, scripts and images included. */
export function waitForLoad(page: Page, pageTimeout: number): Promise<void> {
  return waitForState(page, 'load', pageTimeout, pageTimeout, page.url());
}

async function waitForState(
  page: Page,
  state: 'domcontentloaded' | 'load',
  timeLeft: number,
  pageTimeout: number,
  cameFrom: string
): Promise<void> {
  try {
    await page.waitForLoadState(state, { timeout: timeLeft });
  } catch (err: unknown) {
    throw err instanceof errors.TimeoutError ? tooSlow(page.url(), pageTimeout, true, cameFrom) : err;
  }
}

/** Follows the page's own navigations, through redirects. Frames inside the page don't count. */
class PageWatch {
  private request: Request | undefined;
  private response: Response | undefined;
  private failed: { text: string; at: number } | undefined;
  private readonly shown = new Set<string>();
  readonly cameFrom: string;
  /** Redirects count: something did answer. */
  everAnswered = false;

  constructor(private readonly page: Page) {
    this.cameFrom = page.url();
    page.on('request', this.onRequest);
    page.on('response', this.onResponse);
    page.on('requestfailed', this.onFailed);
    page.on('framenavigated', this.onNavigated);
  }

  stop(): void {
    this.page.off('request', this.onRequest);
    this.page.off('response', this.onResponse);
    this.page.off('requestfailed', this.onFailed);
    this.page.off('framenavigated', this.onNavigated);
  }

  get started(): boolean {
    return this.request !== undefined;
  }

  get url(): string | undefined {
    return this.request?.url();
  }

  get failure(): string | undefined {
    return this.failed?.text;
  }

  get hasAnswer(): boolean {
    return this.response !== undefined;
  }

  /** A navigation that another one replaces also fails, so allow a moment for the next one. */
  get hasFailed(): boolean {
    return this.failed !== undefined && Date.now() - this.failed.at > 500;
  }

  get hasErrorStatus(): boolean {
    return (this.response?.status() ?? 0) >= 400;
  }

  /** The page that answered has replaced the previous one. */
  get opened(): boolean {
    return this.response !== undefined && this.shown.has(withoutHash(this.response.url()));
  }

  throwOnErrorStatus(): void {
    if (!this.response || !this.hasErrorStatus) return;
    const status = this.response.status();
    const url = this.response.url();
    const elsewhere = isElsewhere(this.cameFrom, url);
    throw new PageLoadError(
      'status',
      elsewhere ? `${address(url)} answered ${status}.` : `The store answered ${status} on ${address(url)}.`,
      { url, status, answered: true, elsewhere }
    );
  }

  private readonly onRequest = (request: Request): void => {
    if (!this.isPage(request)) return;
    this.request = request;
    this.response = undefined;
    this.failed = undefined;
  };

  private readonly onResponse = (response: Response): void => {
    if (this.isPage(response.request())) this.everAnswered = true;
    if (response.request() === this.request) this.response = response;
  };

  private readonly onFailed = (request: Request): void => {
    if (request !== this.request) return;
    this.failed = { text: request.failure()?.errorText ?? 'unknown error', at: Date.now() };
  };

  private readonly onNavigated = (frame: unknown): void => {
    if (frame === this.page.mainFrame()) this.shown.add(withoutHash(this.page.url()));
  };

  private isPage(request: Request): boolean {
    return request.isNavigationRequest() && request.frame() === this.page.mainFrame();
  }
}

export async function until(condition: () => boolean, timeout: number): Promise<boolean> {
  const deadline = Date.now() + timeout;
  while (!condition()) {
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return true;
}

/** The store's host is that of the page Heron was on: the configured one may redirect. */
function isElsewhere(from: string, to: string): boolean {
  if (!/^https?:/.test(from)) return false;
  return new URL(from).host !== new URL(to).host;
}

function tooSlow(url: string, pageTimeout: number, answered: boolean, from: string): PageLoadError {
  return new PageLoadError(
    'timeout',
    `${address(url)} did not finish loading within ${seconds(pageTimeout)} ("pageTimeout").`,
    { url, answered, elsewhere: isElsewhere(from, url) }
  );
}

function unreachable(url: string, detail: string, answered: boolean, from: string): PageLoadError {
  return new PageLoadError('failed', `${address(url)} could not be loaded: ${detail}`, {
    url,
    answered,
    elsewhere: isElsewhere(from, url),
  });
}

/**
 * An address that is safe to print: without a user name and password, and without the query,
 * which can identify an order or a customer.
 */
export function address(url: string): string {
  try {
    const { protocol, origin, pathname } = new URL(url);
    if (protocol === 'http:' || protocol === 'https:') return origin + pathname;
  } catch {
    // Not an address, so it could be anything.
  }
  return 'The page';
}

function withoutHash(url: string): string {
  return url.replace(/#.*$/, '');
}

function seconds(ms: number): string {
  return `${ms / 1000} s`;
}

function firstLine(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).split('\n')[0]!;
}
