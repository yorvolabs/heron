import { availableParallelism, loadavg } from 'node:os';
import { NoProductsError, PageLoadError } from '@heron/adapters';
import type { FailureCause } from '@heron/recipes';

/** Shared by all scenarios of a run. */
export interface RunProgress {
  /** Once a page has loaded, the store was reached, and something may have been left in it. */
  pageLoaded: boolean;
}

export interface Explanation {
  cause: FailureCause;
  advice?: string;
}

/** Goes by what the store answered, never by the wording of an error. */
export function explain(err: unknown, progress: RunProgress): Explanation {
  if (err instanceof NoProductsError) return { cause: 'unclear' };
  if (!(err instanceof PageLoadError)) {
    return { cause: 'unclear', advice: "Either the store changed, or Heron's setup doesn't fit it." };
  }

  const { status, answered, elsewhere } = err.details;
  if (elsewhere) {
    return { cause: 'unclear', advice: "This page isn't on the store's own host." };
  }
  if (status !== undefined && status >= 500) {
    return {
      cause: 'store',
      advice: "Customers most likely get this error too. Check the store's error log, and whether it is in maintenance mode.",
    };
  }
  const isBlocked = status === 401 || status === 403 || status === 429;
  if (!progress.pageLoaded && (isBlocked || !answered)) {
    return {
      cause: 'environment',
      advice:
        'Nothing was checked. ' +
        (isBlocked
          ? 'The store, or something in front of it, refuses this machine. Check the login and the access rules.'
          : 'Check "baseUrl", the network, and whether the store is running.'),
    };
  }
  if (err.reason === 'timeout') {
    return { cause: 'slow', advice: 'Either the store is slow, or the machine or network Heron runs on.' };
  }
  if (err.reason === 'failed') {
    return { cause: 'unclear', advice: 'The store stopped answering. Either the store or the network went down.' };
  }
  return {
    cause: 'unclear',
    advice: 'Either the deployment removed or closed this page, or an address in heron.yml is wrong.',
  };
}

/** Only a hint: a busy machine can make any store look slow. Windows doesn't report its load. */
export function machineLoad(): string | undefined {
  if (process.platform === 'win32') return undefined;
  return `Load of the machine Heron runs on: ${loadavg()[0]!.toFixed(1)} on ${availableParallelism()} processors`;
}
