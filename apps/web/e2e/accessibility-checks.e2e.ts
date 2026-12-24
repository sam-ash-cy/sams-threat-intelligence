import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** axe-core's WCAG 2.2 A and AA rules on the public pages, light and dark (docs/ui-design.md). */
const PAGES = [
  "/",
  "/products",
  "/vendors",
  "/news",
  "/search?q=php",
  "/products/php",
  "/exploited",
  "/this-week",
  "/fix-first",
  "/advisories/CVE-2026-00001",
  "/ecosystems",
  "/ecosystems/npm",
  "/status",
  "/about",
  "/categories",
];

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme });
    for (const path of PAGES) {
      test(`${path} has no axe violations`, async ({ page }) => {
        await page.goto(path);
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 10_000 });
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(
          violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
        ).toEqual([]);
      });
    }
  });
}
