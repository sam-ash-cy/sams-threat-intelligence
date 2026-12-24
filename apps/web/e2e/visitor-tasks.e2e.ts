import { expect, type Page, test } from "@playwright/test";

/**
 * The three visitor tasks of docs/ui-design.md, walked in a real browser
 * against the fixture API: is my product affected by anything exploited, find
 * one CVE, and what is new today. Plus the shell: titles, skip link, keyboard
 * and the 375 px phone layout.
 */

const settled = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 10_000 });

test("home says what the site is and shows the Advisory list in the first screen", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Security advisories for the software you run" }),
  ).toBeVisible();
  const firstRow = page.locator('a[href^="/advisories/"]').first();
  await expect(firstRow).toBeVisible();
  const box = await firstRow.boundingBox();
  const viewport = page.viewportSize();
  expect(box && viewport && box.y + box.height <= viewport.height).toBeTruthy();
  await expect(page).toHaveTitle("Latest security advisories | Threat Intel");
});

test("find a CVE: typing its ID in the home search opens the Advisory", async ({ page }) => {
  await page.goto("/");
  const box = page.getByRole("searchbox", { name: "Search everything" });
  await box.fill("CVE-2026-00001");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/advisories\/CVE-2026-00001$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page).toHaveTitle(/^CVE-2026-00001.* \| Threat Intel$/);
});

test("is my product affected by anything exploited: Products, filter, product page", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Products" })
    .click();
  await expect(page).toHaveURL(/\/products$/);
  await page.getByRole("searchbox", { name: "Filter products by name" }).fill("php");
  await expect(page).toHaveURL(/\/products\?q=php$/);
  await page.getByRole("link", { name: /^PHP/ }).click();
  await expect(page).toHaveURL(/\/products\/php/);
  await settled(page);
  await expect(page).toHaveTitle(/^PHP.* \| Threat Intel$/);
  // Back returns to the filtered list: the filter lives in the URL.
  await page.goBack();
  await expect(page.getByRole("searchbox", { name: "Filter products by name" })).toHaveValue("php");
});

test("vendors list links to each vendor", async ({ page }) => {
  await page.goto("/vendors");
  await settled(page);
  await page.getByRole("link", { name: /^WordPress/ }).click();
  await expect(page).toHaveURL(/\/vendors\/wordpress/);
});

test("what is new today: the week's numbers link to their lists, and News opens", async ({
  page,
}) => {
  await page.goto("/");
  await settled(page);
  await page
    .getByRole("link", { name: /critical$/ })
    .first()
    .click();
  await expect(page).toHaveURL(/severity=critical/);
  await page.goto("/news");
  await expect(page.getByRole("heading", { level: 1, name: "News" })).toBeVisible();
  await expect(page).toHaveTitle("News | Threat Intel");
});

test("keyboard: the first Tab reaches the skip link, which moves focus to the page", async ({
  page,
}) => {
  await page.goto("/products");
  // Tab only once the app has drawn the page, or focus lands on the bare document.
  await expect(page.getByRole("heading", { level: 1, name: "Products" })).toBeVisible();
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();
});

test("every page has its own tab title", async ({ page }) => {
  const titles = new Set<string>();
  for (const path of [
    "/",
    "/products",
    "/vendors",
    "/news",
    "/categories",
    "/about",
    "/following",
  ]) {
    await page.goto(path);
    await settled(page);
    titles.add(await page.title());
  }
  expect(titles.size).toBe(7);
});

test.describe("375 px phone", () => {
  test.use({ viewport: { width: 375, height: 740 } });

  test("the menu holds the links, and no page scrolls sideways", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Menu" }).click();
    const menu = page.getByRole("dialog", { name: "Menu" });
    await menu.getByRole("link", { name: "Vendors" }).click();
    await expect(page).toHaveURL(/\/vendors$/);
    for (const path of ["/", "/products", "/vendors", "/news"]) {
      await page.goto(path);
      await settled(page);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
});
