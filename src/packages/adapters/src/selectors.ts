import { launchChromium } from './browser.js';

/** Finds the selectors a browser can't read, without visiting the store. */
export async function checkSelectors(selectors: Record<string, unknown>): Promise<string[]> {
  const browser = await launchChromium();
  try {
    const page = await browser.newPage();
    const invalid: string[] = [];
    for (const [name, selector] of Object.entries(selectors)) {
      if (typeof selector !== 'string' || selector.trim() === '') {
        invalid.push(name);
        continue;
      }
      // On an empty page, only a selector that can't be read makes this fail.
      await page.locator(selector).count().catch(() => invalid.push(name));
    }
    return invalid;
  } finally {
    await browser.close();
  }
}
