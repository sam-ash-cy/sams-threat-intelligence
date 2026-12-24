import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

/**
 * The Admin's tasks of docs/ui-design.md, walked in a real browser against
 * the fake admin API (e2e/fixture-admin-api.ts): what needs me today, re-run
 * a failing Source, decide a Match, accept a Suggestion, label a zero-day,
 * undo a decision. Plus axe on every Admin page, light and dark.
 */

const settled = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 10_000 });

async function signIn(page: Page, path = "/admin") {
  await page.goto(path);
  await page.getByLabel("Password").fill("e2e-admin");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("You are signed in as the Admin.")).toBeVisible();
  await settled(page);
}

test("what needs me today: counts first, each a link to its queue", async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveTitle(/^Admin: needs attention/);
  await expect(page.getByText("3 things need you today.")).toBeVisible();
  const matches = page.getByRole("link", { name: /Possible Matches to confirm or reject/ });
  await expect(matches).toContainText("2");
  await matches.click();
  await expect(page).toHaveURL(/\/admin\/review#matches$/);
  await expect(page).toHaveTitle(/^Admin: review/);
  await expect(page.getByRole("heading", { name: "Possible Matches" })).toBeVisible();
});

test("a Source is failing: its error shows first, Sync now re-runs it", async ({ page }) => {
  await signIn(page, "/admin/sources");
  const rows = page.locator("#sources li");
  await expect(rows.first()).toContainText("osv");
  await expect(rows.first()).toContainText("osv.dev answered 503");
  await page.getByRole("button", { name: "Sync now: osv" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Sync started" })).toBeVisible();
  // The list looks again while a Sync runs; the fake's Sync then works.
  await expect(rows.filter({ hasText: "osv" })).not.toContainText("osv.dev answered 503", {
    timeout: 20_000,
  });
});

test("accept or reject a match: the reason shows, c confirms, x rejects", async ({ page }) => {
  await signIn(page, "/admin/review");
  const first = page.getByRole("listitem", { name: "CVE-2026-00002 and Elementor" });
  await expect(first).toContainText('The Advisory\'s text has "page builder"');
  await expect(first.getByRole("link", { name: "CVE-2026-00002" })).toHaveAttribute(
    "href",
    "/advisories/CVE-2026-00002",
  );
  await first.focus();
  await page.keyboard.press("c");
  await expect(page.getByText("Confirmed: CVE-2026-00002 and elementor.")).toBeVisible();
  // Focus moved to the next row: x rejects it.
  await expect(
    page.getByRole("listitem", { name: "CVE-2026-00003 and WP File Manager" }),
  ).toBeFocused();
  await page.keyboard.press("x");
  await expect(page.getByText("Rejected: CVE-2026-00003 and wp-file-manager.")).toBeVisible();
  await expect(page.getByText("No possible Matches to review.")).toBeVisible();
});

test("undo a decision: from the message, and from Your decisions", async ({ page }) => {
  await signIn(page, "/admin/review");
  await page.getByRole("button", { name: "Reject CVE-2026-00002 and Elementor" }).click();
  const notice = page.getByRole("status").filter({ hasText: "Rejected: CVE-2026-00002" });
  await notice.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("#decided")).toContainText("No decisions yet.");

  await page.getByRole("button", { name: "Confirm CVE-2026-00003 and WP File Manager" }).click();
  await page.locator("#decided").getByRole("button", { name: /^Undo/ }).click();
  await expect(page.locator("#decided")).toContainText("No decisions yet.");
  await page.getByRole("link", { name: "Audit log" }).click();
  await expect(page.getByText("Undid a Match decision").first()).toBeVisible();
});

test("accept a Suggestion into the Catalog: it opens in the editor, then Save", async ({
  page,
}) => {
  await signIn(page, "/admin/catalog");
  await page
    .getByRole("button", { name: "Accept and edit the Suggestion for Acme Router" })
    .click();
  await expect(page.getByText(/Acme Router is open in the catalog editor below/)).toBeVisible();
  await expect(page.getByLabel("Catalog YAML")).toHaveValue(/name: "?Acme Router"?/);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /Saved/ })).toBeVisible();
  await expect(page.getByText("No Suggestions waiting.")).toBeVisible();
});

test("label a zero-day with proof: https only, then Undo", async ({ page }) => {
  await signIn(page, "/admin/labels");
  await page.getByLabel("Advisory ID").fill("CVE-2026-00001");
  await page.getByLabel("Proof link (https)").fill("https://vendor.example.com/psirt/1");
  await page.getByLabel("Said by (vendor or CISA)").fill("Vendor");
  await page.getByLabel("Said on").fill("2026-12-20");
  await page.getByRole("button", { name: "Set label" }).click();
  const notice = page.getByRole("status").filter({ hasText: "Labelled CVE-2026-00001" });
  await expect(notice).toBeVisible();
  await expect(page.locator("#zero-days")).toContainText("(Vendor, 2026-12-20)");
  await notice.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("#zero-days")).not.toContainText("(Vendor, 2026-12-20)");
});

const ADMIN_PAGES = [
  "/admin",
  "/admin/review",
  "/admin/sources",
  "/admin/catalog",
  "/admin/labels",
  "/admin/audit",
];
for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme });
    test("the Admin pages have no axe violations", async ({ page }) => {
      test.setTimeout(120_000);
      await signIn(page);
      for (const path of ADMIN_PAGES) {
        await page.goto(path);
        await settled(page);
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(
          violations.map(
            (v) => `${path} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
          ),
        ).toEqual([]);
      }
    });
  });
}
