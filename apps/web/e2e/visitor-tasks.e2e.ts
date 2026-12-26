import { expect, type Page, test } from "@playwright/test";

/**
 * The three visitor tasks of docs/ui-design.md, walked in a real browser
 * against the fixture API: is my product affected by anything exploited, find
 * one CVE, and what is new today. Plus the shell: titles, skip link, keyboard
 * and the 375 px phone layout.
 */

const settled = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 10_000 });

test("home says what the site is, offers its key actions first, then the Advisory list", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Know what’s exploited in the software you run." }),
  ).toBeVisible();
  // The hero's actions are in the first screen; the list follows one scroll down.
  const fixFirst = page.getByRole("link", { name: "Fix this first" }).first();
  const box = await fixFirst.boundingBox();
  const viewport = page.viewportSize();
  expect(box && viewport && box.y + box.height <= viewport.height).toBeTruthy();
  await expect(page.locator('a[href^="/advisories/"]').first()).toBeVisible();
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

test("search boxes: typed text shows, Enter opens /search, which shows and reruns the query", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/about");
  const header = page.getByRole("banner").getByRole("searchbox", { name: "Search" });
  await header.fill("php");
  await header.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=php$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const box = page.getByRole("main").getByRole("searchbox", { name: "Search everything" });
  await expect(box).toHaveValue("php");
  // The text must be visible: not the hero's white on the field's white.
  const colours = await box.evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.color, s.backgroundColor];
  });
  expect(colours[0]).not.toBe(colours[1]);
  await box.fill("openssl");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=openssl$/);
  await expect(box).toHaveValue("openssl");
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

test("which advisories hit my package registry: Ecosystems, then one ecosystem", async ({
  page,
}) => {
  await page.goto("/ecosystems");
  await settled(page);
  await page.getByRole("link", { name: "PyPI" }).click();
  await expect(page).toHaveURL(/\/ecosystems\/PyPI$/);
  await expect(page.getByRole("heading", { level: 1, name: "PyPI advisories" })).toBeVisible();
  await expect(page).toHaveTitle("PyPI advisories | Threat Intel");
});

test("is the data fresh: the footer opens the status page, with no error text", async ({
  page,
}) => {
  await page.goto("/");
  await settled(page);
  await page
    .getByRole("contentinfo")
    .getByRole("link", { name: "Data sources and status" })
    .click();
  await expect(page).toHaveURL(/\/status$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Vulnerability data" })).toBeVisible();
});

test("news from vendors only: the filter goes in the URL", async ({ page }) => {
  await page.goto("/news");
  await settled(page);
  await page.getByRole("checkbox", { name: "Vendors" }).check();
  await expect(page).toHaveURL(/publisher=vendor/);
  await page.getByLabel("Search news titles").fill("patch");
  await expect(page).toHaveURL(/q=patch/);
});

test("exploited this week: the home number opens /exploited for the same days", async ({
  page,
}) => {
  await page.goto("/");
  await settled(page);
  await page.getByRole("link", { name: /newly known to be exploited$/ }).click();
  await expect(page).toHaveURL(/\/exploited\?added=7d$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Known exploited advisories" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Last 7 days", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("this week: three short lists, each linking to its full list", async ({ page }) => {
  await page.goto("/");
  await settled(page);
  await page.getByRole("link", { name: "In the last 7 days" }).click();
  await expect(page).toHaveURL(/\/this-week$/);
  await settled(page);
  await page.getByRole("link", { name: "See all news from the last 7 days" }).click();
  await expect(page).toHaveURL(/\/news\?published=7d$/);
});

test("what to fix first: the rule is stated above the list, in words", async ({ page }) => {
  await page.goto("/fix-first");
  await settled(page);
  await expect(page.getByRole("region", { name: "How this is ranked" })).toBeVisible();
  await expect(page.getByText(/\bADR\b/)).toHaveCount(0);
});

test("what to fix first: a severity filter narrows the list and sits in the URL", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/fix-first");
  await settled(page);
  const ranked = page.getByRole("list", { name: "Fix this first" });
  await expect(ranked.getByText("CVE-2026-00042")).toBeVisible();
  const filters = page.getByRole("complementary", { name: "Filters" });
  await filters.getByRole("button", { name: /^Low/ }).click();
  await expect(page).toHaveURL(/severity=low/);
  await settled(page);
  await expect(page.getByText("No ranked advisory matches these filters.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Possibly affects" })).toBeVisible();
  await page
    .getByRole("list", { name: "Active filters" })
    .getByRole("button", { name: "Remove filter Severity: Low" })
    .click();
  await expect(page).not.toHaveURL(/severity=/);
  await expect(ranked.getByText("CVE-2026-00042")).toBeVisible();
});

test("the Advisory list keeps its sort in the URL", async ({ page }) => {
  await page.goto("/");
  await settled(page);
  await page.getByLabel("Sort").selectOption("exploited");
  await expect(page).toHaveURL(/sort=exploited/);
  await page.goBack();
  await expect(page).not.toHaveURL(/sort=exploited/);
});

test("choosing a filter or sort keeps the page where it is", async ({ page }) => {
  await page.goto("/");
  await settled(page);
  const high = page.getByRole("button", { name: /^High/ });
  await high.scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 200);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  const before = await page.evaluate(() => window.scrollY);
  await high.click();
  await expect(page).toHaveURL(/severity=high/);
  await settled(page);
  await page.getByLabel("Sort").selectOption("exploited");
  await expect(page).toHaveURL(/sort=exploited/);
  await settled(page);
  const after = await page.evaluate(() => window.scrollY);
  expect(Math.abs(after - before)).toBeLessThan(80);
  // A link to another page still starts at its top.
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "News" }).click();
  await expect(page).toHaveURL(/\/news/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test("Reset filters clears every filter and the sort, in the URL and the controls", async ({
  page,
}) => {
  await page.goto("/?severity=critical,high&published=7d&sort=score&exploited=true&source=nvd");
  await settled(page);
  await page.getByRole("button", { name: "Reset filters" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: /^Critical/ })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page.getByRole("checkbox", { name: "NVD" })).not.toBeChecked();
  await expect(page.getByLabel("Sort")).not.toHaveValue("score");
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
  test.setTimeout(90_000);
  const titles = new Set<string>();
  for (const path of [
    "/",
    "/products",
    "/vendors",
    "/news",
    "/categories",
    "/about",
    "/following",
    "/exploited",
    "/this-week",
    "/fix-first",
    "/ecosystems",
    "/status",
    "/privacy",
    "/terms",
  ]) {
    await page.goto(path);
    await settled(page);
    // A lazy page sets its title once its code loads, after the shell's bare "Threat Intel".
    await expect(page).toHaveTitle(/ \| Threat Intel$/);
    titles.add(await page.title());
  }
  expect(titles.size).toBe(14);
});

test.describe("375 px phone", () => {
  test.use({ viewport: { width: 375, height: 740 } });

  test("the menu holds the links, and no page scrolls sideways", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/");
    await page.getByRole("button", { name: "Menu" }).click();
    const menu = page.getByRole("dialog", { name: "Menu" });
    await menu.getByRole("link", { name: "Vendors" }).click();
    await expect(page).toHaveURL(/\/vendors$/);
    for (const path of [
      "/",
      "/products",
      "/vendors",
      "/news",
      "/exploited",
      "/this-week",
      "/fix-first",
      "/advisories/CVE-2026-00001",
      "/products/php",
      "/ecosystems",
      "/status",
      "/about",
      "/privacy",
      "/terms",
    ]) {
      await page.goto(path);
      await settled(page);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
});

test("long filter groups: no group draws more than its first options until opened", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const shown = 8; // OPTIONS_SHOWN; a group of one more is shown whole
  for (const path of ["/", "/exploited", "/fix-first", "/news"]) {
    await page.goto(path);
    await expect(page.locator("fieldset").first()).toBeVisible();
    for (const group of await page.locator("fieldset").all()) {
      expect(await group.getByRole("checkbox").count()).toBeLessThanOrEqual(shown + 1);
    }
  }
  await page.goto("/");
  const filters = page.getByRole("complementary", { name: "Filters" });
  const more = filters.getByRole("button", { name: "Show all 20 sources" });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await more.click();
  await expect(filters.getByRole("button", { name: "Show less" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(filters.getByRole("checkbox", { name: /^Feed / })).toHaveCount(19);
  await filters.getByRole("searchbox", { name: "Find sources" }).fill("feed 1");
  await expect(filters.getByRole("checkbox", { name: /^Feed / })).toHaveCount(11);
});
