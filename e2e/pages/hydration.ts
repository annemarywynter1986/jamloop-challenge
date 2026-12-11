import { expect, Locator } from "@playwright/test";

/**
 * Waits until React has hydrated `locator`'s element. Next.js sends the form
 * as server-rendered HTML first; text typed before React attaches is wiped
 * when it does. Seen in WebKit on slower CI runners ("Name is required." after
 * filling Name). React tags hydrated DOM nodes with a `__reactFiber$…` key.
 */
export async function waitForHydration(locator: Locator) {
  await expect
    .poll(() => locator.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactFiber"))))
    .toBe(true);
}
