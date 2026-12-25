import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { type SearchResponse, searchResponseSchema } from "@sti/core";
import { waitFor, within } from "@testing-library/react";
import { aBulletin } from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";

keepDomForThisFile();

const results = (overrides: Partial<SearchResponse> = {}) => {
  const groups = {
    advisories: [],
    products: [],
    vendors: [],
    categories: [],
    bulletins: [],
    threatProfiles: [],
    ...overrides,
  };
  // Unless a test says otherwise, every match is shown.
  const counts = {
    advisories: groups.advisories.length,
    products: groups.products.length,
    vendors: groups.vendors.length,
    categories: groups.categories.length,
    bulletins: groups.bulletins.length,
    threatProfiles: groups.threatProfiles.length,
  };
  return {
    "/api/search": searchResponseSchema.encode({ idMatch: null, filter: null, counts, ...groups }),
    "/api/categories": { items: [] },
    "/api/sources": { items: [] },
  };
};

describe("the search page", () => {
  test("shows each group with its links, and the filter in words", async () => {
    const app = renderAppAt(
      "/search?q=php%20kev:true",
      results({
        filter: "Known Exploited (CISA KEV)",
        advisories: [{ id: "CVE-2026-00001", title: "Memory corruption", severity: "critical" }],
        products: [{ slug: "php", name: "PHP" }],
        vendors: [{ slug: "php-group", name: "The PHP Group" }],
        categories: [{ slug: "languages", name: "Languages" }],
        bulletins: [aBulletin({ title: "PHP 8.4.2 released" })],
        threatProfiles: [
          { kind: "actor", sourceId: "mitre-attack", externalId: "G0007", name: "APT28" },
        ],
      }),
    );
    const advisories = await app.findByRole("list", { name: "Advisories found" });
    expect(within(advisories).getByRole("link").getAttribute("href")).toBe(
      "/advisories/CVE-2026-00001",
    );
    expect(app.getByRole("link", { name: "PHP" }).getAttribute("href")).toBe("/products/php");
    expect(app.getByRole("link", { name: "The PHP Group" }).getAttribute("href")).toBe(
      "/vendors/php-group",
    );
    expect(app.getByRole("link", { name: "Languages" })).toBeTruthy();
    expect(app.getByText("PHP 8.4.2 released")).toBeTruthy();
    // Each group says how many it found; products come first.
    const headings = app.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings.slice(0, 3)).toEqual(["Products (1)", "Vendors (1)", "Advisories (1)"]);
    expect(headings).toContain("News (1)");
    const profiles = await app.findByRole("list", { name: "Threat profiles found" });
    expect(within(profiles).getByRole("link").getAttribute("href")).toBe(
      "/threat-profiles/mitre-attack/G0007",
    );
    expect(app.getByText("Advisories filtered to: Known Exploited (CISA KEV).")).toBeTruthy();
    expect(app.requests).toContain("/api/search?q=php+kev:true");
    expect(
      (app.getByRole("searchbox", { name: "Search everything" }) as HTMLInputElement).value,
    ).toBe("php kev:true");
  });

  test("a query that is only an ID opens its record", async () => {
    const app = renderAppAt(
      "/search?q=CWE-89",
      results({ idMatch: { kind: "category", slug: "sql-injection" } }),
    );
    await waitFor(() =>
      expect(app.router.state.location.pathname).toBe("/categories/sql-injection"),
    );
  });

  test("words without fields link to every matching advisory on the list page", async () => {
    const app = renderAppAt(
      "/search?q=memory",
      results({
        advisories: [{ id: "CVE-2026-00001", title: "Memory corruption", severity: "critical" }],
      }),
    );
    const all = await app.findByRole("link", {
      name: /See the advisories matching “memory” for tracked products, with filters/,
    });
    expect(all.getAttribute("href")).toBe("/?q=memory");
  });

  test("a group with more matches than shown says how many, and links to them all", async () => {
    const app = renderAppAt(
      "/search?q=kev:true%20memory",
      results({
        advisories: [{ id: "CVE-2026-00001", title: "Memory corruption", severity: "critical" }],
        products: [{ slug: "memory-db", name: "Memory DB" }],
        counts: {
          advisories: 40,
          products: 12,
          vendors: 0,
          categories: 0,
          bulletins: 0,
          threatProfiles: 0,
        },
      }),
    );
    expect(await app.findByRole("heading", { name: "Advisories (40)" })).toBeTruthy();
    // Product names do not take field filters, so only the words go to the Products list.
    const all = app.getByRole("link", { name: "All 12 products matching “memory”" });
    expect(all.getAttribute("href")).toBe("/products?q=memory");
  });

  test("says when nothing matches, an unknown ID apart, and gives runnable examples", async () => {
    const none = renderAppAt("/search?q=zzz", results());
    expect(await none.findByText(/No matches for “zzz”/)).toBeTruthy();
    none.unmount();
    const id = renderAppAt("/search?q=CVE-2099-1", results());
    expect(await id.findByText(/No advisory with the ID CVE-2099-1 is stored yet/)).toBeTruthy();
    id.unmount();
    const blank = renderAppAt("/search", results());
    const example = await blank.findByRole("link", { name: "kev:true php" });
    expect(example.getAttribute("href")).toBe("/search?q=kev%3Atrue+php");
    expect(blank.requests.some((r) => r.startsWith("/api/search"))).toBe(false);
  });
});
