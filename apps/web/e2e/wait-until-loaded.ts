import { expect, type Page } from "@playwright/test";

/** Waits until nothing on the page is still loading. */
export const settled = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 10_000 });
