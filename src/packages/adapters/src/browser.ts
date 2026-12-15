import { createRequire } from 'node:module';
import { chromium, type Browser, type LaunchOptions } from 'playwright';

/** The Playwright that is loaded, which decides the Chromium revision it can start. */
export const PLAYWRIGHT_VERSION: string = createRequire(import.meta.url)('playwright/package.json').version;

/**
 * Starts Chromium. When the browser isn't installed, says how to install the one this Playwright needs:
 * a plain `npx playwright install` would use whichever Playwright npx finds, with another revision.
 */
export async function launchChromium(options?: LaunchOptions): Promise<Browser> {
  try {
    return await chromium.launch(options);
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes("Executable doesn't exist")) {
      throw Object.assign(
        new Error(
          `The browser Heron needs is not installed. Install it with: ` +
            `npx -y playwright@${PLAYWRIGHT_VERSION} install chromium --with-deps`
        ),
        { code: 'BROWSER_MISSING' }
      );
    }
    throw err;
  }
}
