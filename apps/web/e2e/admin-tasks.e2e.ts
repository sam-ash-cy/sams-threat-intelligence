import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

/**
 * The Admin's tasks of docs/ui-design.md, walked in a real browser against
 * the fake admin API (e2e/fixture-admin-api.ts): what needs me today, re-run
 * a failing Source, decide a Match, accept a Suggestion, label a zero-day,
 * undo a decision, resolve a merge conflict. Plus axe on every Admin page.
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
  await expect(page.getByText("5 things need you today.")).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: "5 things need your attention." }),
  ).toBeVisible();
  const matches = page.getByRole("link", { name: /Possible Matches to confirm or reject/ });
  await expect(matches).toContainText("2");
  await matches.click();
  await expect(page).toHaveURL(/\/admin\/matches#matches$/);
  await expect(page).toHaveTitle(/^Admin: possible matches/);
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
  // The old Review address still opens the possible Matches.
  await signIn(page, "/admin/review");
  await expect(page).toHaveURL(/\/admin\/matches$/);
  const first = page.getByRole("listitem", { name: "CVE-2026-00002 and Elementor" });
  await expect(first).toContainText('The Advisory\'s text has "page builder"');
  await expect(first.getByRole("link", { name: "CVE-2026-00002" })).toHaveAttribute(
    "href",
    "/advisories/CVE-2026-00002",
  );
  await first.focus();
  await page.keyboard.press("c");
  await expect(
    page.getByRole("main").getByText("Confirmed: CVE-2026-00002 and elementor."),
  ).toBeVisible();
  // Focus moved to the next row: x rejects it.
  await expect(
    page.getByRole("listitem", { name: "CVE-2026-00003 and WP File Manager" }),
  ).toBeFocused();
  await page.keyboard.press("x");
  await expect(
    page.getByRole("main").getByText("Rejected: CVE-2026-00003 and wp-file-manager."),
  ).toBeVisible();
  await expect(page.getByText("No possible Matches to review.")).toBeVisible();
});

test("undo a decision: from the message, and from Your decisions", async ({ page }) => {
  await signIn(page, "/admin/matches");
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
  await signIn(page, "/admin/suggestions");
  await page
    .getByRole("button", { name: "Accept and edit the Suggestion for Acme Router" })
    .click();
  await expect(page).toHaveURL(/\/admin\/catalog$/);
  await expect(page.getByLabel("Catalog YAML")).toHaveValue(/name: "?Acme Router"?/);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /Saved/ })).toBeVisible();
  await page.getByRole("link", { name: "Suggestions", exact: true }).click();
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

test("resolve a merge conflict, dismiss a skip: each asks first", async ({ page }) => {
  await signIn(page, "/admin/conflicts");
  page.on("dialog", (dialog) => void dialog.accept());
  await page
    .getByRole("button", { name: "Resolve the conflict for CVE-2026-00004, CVE-2026-00005" })
    .click();
  await expect(page.getByText("No merge conflicts.")).toBeVisible();
  await page.getByRole("link", { name: "Data sources", exact: true }).click();
  await page.getByRole("button", { name: "Dismiss cve-list 2026-12-18" }).click();
  await expect(page.getByText("Nothing skipped.")).toBeVisible();
});

const ADMIN_PAGES = [
  "/admin",
  "/admin/suggestions",
  "/admin/catalog",
  "/admin/matches",
  "/admin/conflicts",
  "/admin/labels",
  "/admin/threats",
  "/admin/sources",
  "/admin/audit",
  "/admin/settings",
];
test("the Admin pages have no axe violations", async ({ page }) => {
  // Ten pages, while the other browser tests run beside it.
  test.setTimeout(240_000);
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

test("the Admin renames the site: the header and tab title follow, and reset brings it back", async ({
  page,
}) => {
  await signIn(page, "/admin/settings");
  await expect(page).toHaveTitle(/^Admin: site name and logo/);
  const header = page.getByRole("banner");
  await expect(header).toContainText("Threat Intel");
  const name = page.getByRole("form", { name: "Site name" });
  await name.getByLabel("Site name").fill("Acme Intel");
  await name.getByRole("button", { name: "Save name" }).click();
  await expect(header).toContainText("Acme Intel");
  await expect(page).toHaveTitle("Admin: site name and logo | Acme Intel");

  await name.getByRole("button", { name: "Reset to default" }).click();
  await expect(header).toContainText("Threat Intel");
  await expect(page).toHaveTitle("Admin: site name and logo | Threat Intel");
});
