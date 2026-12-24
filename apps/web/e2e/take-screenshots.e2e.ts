import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "@playwright/test";

/**
 * Full-page screenshots of the main pages at phone, tablet and desktop widths,
 * light and dark. Runs only with SCREENSHOT_DIR set (`bun run e2e:screenshots`);
 * the images stay out of git.
 */
const dir = process.env["SCREENSHOT_DIR"];
const WIDTHS = [375, 768, 1440];
const PAGES = [
  ["home", "/"],
  ["products", "/products"],
  ["vendors", "/vendors"],
  ["news", "/news"],
  ["product", "/products/php"],
  ["advisory", "/advisories/CVE-2026-00001"],
  ["search", "/search?q=php"],
  ["exploited", "/exploited"],
  ["this-week", "/this-week"],
  ["fix-first", "/fix-first"],
  ["search-empty", "/search?q=CVE-2099-0001"],
  ["ecosystems", "/ecosystems"],
  ["ecosystem", "/ecosystems/npm"],
  ["status", "/status"],
  ["about", "/about"],
  ["categories", "/categories"],
  ["category", "/categories/cms"],
  ["threat-profiles", "/threat-profiles"],
] as const;

test.skip(dir === undefined, "set SCREENSHOT_DIR to take screenshots");

for (const scheme of ["light", "dark"] as const) {
  for (const width of WIDTHS) {
    test(`screenshots at ${width} px, ${scheme}`, async ({ page }) => {
      if (dir === undefined) return;
      test.setTimeout(240_000);
      mkdirSync(dir, { recursive: true });
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: 900 });
      for (const [name, path] of PAGES) {
        await page.goto(path);
        // Every skeleton gone: the data, or its error state, is on screen.
        await page
          .waitForFunction(() => document.querySelector('[aria-busy="true"]') === null, null, {
            timeout: 10_000,
          })
          .catch(() => undefined);
        await page.screenshot({
          path: join(dir, `${name}-${width}-${scheme}.png`),
          fullPage: true,
        });
      }
    });
  }
}
