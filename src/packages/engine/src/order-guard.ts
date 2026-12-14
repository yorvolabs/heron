import { isOrderAllowed } from '@heron/recipes';

/**
 * Decides on every order request the browser sends. At most one gets through per scenario:
 * to a listed host, and only once the order step has begun.
 */
export class OrderGuard {
  requestSent = false;
  /** Why the first blocked request was blocked. */
  blockedReason: string | undefined;
  private orderStepBegan = false;

  constructor(private readonly orderHosts: readonly string[]) {}

  allows(url: string): boolean {
    return isOrderAllowed(url, this.orderHosts);
  }

  beginOrderStep(): void {
    this.orderStepBegan = true;
  }

  /** Returns whether the request may leave the browser. */
  handleRequest(url: string): boolean {
    const reason = this.reasonToBlock(url);
    if (reason === undefined) {
      this.requestSent = true;
      return true;
    }
    this.blockedReason ??= reason;
    return false;
  }

  private reasonToBlock(url: string): string | undefined {
    if (!this.allows(url)) {
      return `Heron blocked an order request to ${hostName(url)}, which isn't in "placeRealOrdersOn".`;
    }
    if (!this.orderStepBegan) {
      return (
        'Heron blocked an order request sent before the order step. ' +
        'Check whether a selector in heron.yml clicks the order button too early.'
      );
    }
    if (this.requestSent) return 'Heron blocked a second order request in the same scenario.';
    return undefined;
  }
}

export function hostName(url: string): string {
  try {
    return new URL(url).host || 'an unknown host';
  } catch {
    return 'an unknown host';
  }
}
