import type { Page, Request, Response } from '@playwright/test';
import type { SlowestPage } from '@heron/recipes';
import { address } from './page-load.js';

/** Playwright's name for a request that Heron itself blocked. */
const BLOCKED_BY_HERON = 'net::ERR_BLOCKED_BY_CLIENT';
/** The browser drops what is still loading when a page is left. */
const DROPPED = 'net::ERR_ABORTED';
/** Shorter waits are normal while a page loads. */
const STILL_LOADING_AFTER_MS = 3_000;

/** Remembers what went wrong in the background, and which page took longest. */
export class Traffic {
  slowestPage: SlowestPage | undefined;
  private problems = new Set<string>();
  private readonly pending = new Map<Request, number>();
  private pageStart: number | undefined;

  constructor(private readonly page: Page) {
    page.on('request', this.onRequest);
    page.on('response', this.onResponse);
    page.on('requestfinished', (request) => this.pending.delete(request));
    page.on('requestfailed', this.onFailed);
    page.on('domcontentloaded', this.onPageLoaded);
  }

  /** Forgets the problems, so that a step or a repeat is never blamed for an earlier one. */
  reset(): void {
    this.problems = new Set();
  }

  /** Background problems since the last reset, in words. */
  seen(): string[] {
    return [...this.problems];
  }

  /** Requests that have been waiting for a while. A long poll is one, so this proves nothing. */
  stillLoading(): string[] {
    const now = Date.now();
    const waiting = [...this.pending].filter(([, start]) => now - start >= STILL_LOADING_AFTER_MS);
    return [...new Set(waiting.map(([request]) => `${address(request.url())} was still loading`))];
  }

  private readonly onRequest = (request: Request): void => {
    this.pending.set(request, Date.now());
    if (this.isPage(request) && !request.redirectedFrom()) this.pageStart = Date.now();
  };

  private readonly onResponse = (response: Response): void => {
    if (response.status() >= 400) {
      this.problems.add(`${address(response.url())} answered ${response.status()}`);
    }
  };

  private readonly onFailed = (request: Request): void => {
    this.pending.delete(request);
    const reason = request.failure()?.errorText ?? 'unknown error';
    if (reason === BLOCKED_BY_HERON || reason === DROPPED) return;
    this.problems.add(`${address(request.url())} could not be loaded: ${reason}`);
  };

  private readonly onPageLoaded = (): void => {
    if (this.pageStart === undefined) return;
    const duration = Date.now() - this.pageStart;
    this.pageStart = undefined;
    if (duration > (this.slowestPage?.duration ?? 0)) {
      this.slowestPage = { address: address(this.page.url()), duration };
    }
  };

  private isPage(request: Request): boolean {
    return request.isNavigationRequest() && request.frame() === this.page.mainFrame();
  }
}

/** Follows the requests a step waits for. `isPart` names them; their redirects belong to them. */
export class RequestWatch {
  private readonly requests: Request[] = [];
  private readonly responses = new Map<Request, number>();
  private readonly failures = new Map<Request, string>();

  constructor(
    private readonly page: Page,
    private readonly isPart: (url: URL, begun: boolean) => boolean
  ) {
    page.on('request', this.onRequest);
    page.on('response', this.onResponse);
    page.on('requestfailed', this.onFailed);
  }

  stop(): void {
    this.page.off('request', this.onRequest);
    this.page.off('response', this.onResponse);
    this.page.off('requestfailed', this.onFailed);
  }

  /**
   * The first request that went wrong, or else the first one without an answer. When the page asked
   * for the same address again, only the latest answer counts: the earlier one may be made good.
   */
  problem(): { url: string; status?: number; failure?: string } | undefined {
    const latest = new Map<string, Request>();
    for (const request of this.requests) {
      const first = this.firstOf(request);
      latest.set(new URL(first.url()).pathname, first);
    }
    const current = this.requests.filter((r) => [...latest.values()].includes(this.firstOf(r)));
    const wrong = current.find((r) => (this.responses.get(r) ?? 0) >= 400 || this.failures.has(r));
    const found = wrong ?? current.find((r) => !this.responses.has(r));
    if (!found) return undefined;
    return { url: found.url(), status: this.responses.get(found), failure: this.failures.get(found) };
  }

  /** Where a chain of redirects began, as far as this watch follows it. */
  private firstOf(request: Request): Request {
    const from = request.redirectedFrom();
    return from !== null && this.requests.includes(from) ? this.firstOf(from) : request;
  }

  private readonly onRequest = (request: Request): void => {
    const from = request.redirectedFrom();
    const follows = from !== null && this.requests.includes(from);
    if (follows || this.isPart(new URL(request.url()), this.requests.length > 0)) {
      this.requests.push(request);
    }
  };

  private readonly onResponse = (response: Response): void => {
    this.responses.set(response.request(), response.status());
  };

  private readonly onFailed = (request: Request): void => {
    this.failures.set(request, request.failure()?.errorText ?? 'unknown error');
  };
}

