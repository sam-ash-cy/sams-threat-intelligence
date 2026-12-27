import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { waitFor, within } from "@testing-library/react";
import { aBulletin, bulletinListWire, sourcesWire } from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";
import { typeInto } from "../test/type-into.ts";
import { shownEntries } from "../ui/catalogue-list.tsx";
import type { DirectoryView } from "../ui/directory-panel.tsx";
import { filterEntries, letterOf } from "../ui/filter-by-name.ts";

keepDomForThisFile();

const none = { critical: 0, high: 0, medium: 0, low: 0, unscored: 0 };
const counts = (bySeverity: Partial<typeof none>, exploited = 0) => ({
  bySeverity: { ...none, ...bySeverity },
  exploited,
});
const cms = { slug: "cms", name: "CMS and web apps" };

const api = {
  "/api/sources": sourcesWire(),
  "/api/products": {
    items: [
      {
        slug: "drupal",
        name: "Drupal",
        vendor: "Drupal",
        category: cms,
        advisories: counts({ high: 2 }),
      },
      { slug: "php", name: "PHP", vendor: "The PHP Group", category: null, advisories: counts({}) },
      {
        slug: "wordpress",
        name: "WordPress",
        vendor: "WordPress",
        category: cms,
        advisories: counts({ critical: 3, medium: 1 }, 1),
      },
      { slug: "7zip", name: "7-Zip", vendor: null, category: null, advisories: counts({ low: 1 }) },
    ],
    vendorCount: 61,
  },
  "/api/vendors": {
    items: [
      { slug: "drupal", name: "Drupal", productSlugs: ["drupal"], advisories: counts({ high: 2 }) },
      {
        slug: "php-group",
        name: "The PHP Group",
        productSlugs: ["php", "pecl"],
        advisories: counts({}),
      },
    ],
    productCount: 74,
  },
  "/api/categories": { items: [] },
  "/api/bulletins": bulletinListWire([aBulletin()]),
};

describe("the A to Z helpers", () => {
  test("letters drop accents and put the rest under #", () => {
    expect(letterOf("Élan")).toBe("E");
    expect(letterOf("7-Zip")).toBe("#");
    expect(letterOf("php")).toBe("P");
  });

  test("the filter needs every word, in the name or the detail", () => {
    const items = [
      { slug: "php", name: "PHP", detail: "The PHP Group" },
      { slug: "wp", name: "WordPress", detail: "WordPress" },
    ];
    expect(filterEntries(items, "php group").map((i) => i.slug)).toEqual(["php"]);
    expect(filterEntries(items, "  ").map((i) => i.slug)).toEqual(["php", "wp"]);
    expect(filterEntries(items, "word nope")).toEqual([]);
  });
});

describe("/products", () => {
  test("lists every product in a table, linked, with its vendor, category and advisories", async () => {
    const app = renderAppAt("/products", api);
    const php = await app.findByRole("link", { name: "PHP" });
    expect(php.getAttribute("href")).toBe("/products/php");
    const row = php.closest("tr") as HTMLElement;
    expect(within(row).getAllByText("The PHP Group").length).toBeGreaterThan(0);
    const wordpress = app.getByRole("link", { name: "WordPress" }).closest("tr") as HTMLElement;
    expect(within(wordpress).getByRole("link", { name: "CMS and web apps" })).toBeTruthy();
    expect(
      within(wordpress).getByRole("list", { name: "Advisories of WordPress by severity" }),
    ).toBeTruthy();
    expect(within(wordpress).getByRole("button", { name: "Follow WordPress" })).toBeTruthy();
    expect(app.getByRole("status").textContent).toBe("4 products");
    expect(app.getByRole("heading", { level: 1, name: "Products" })).toBeTruthy();
    expect(document.title).toBe("Products | Threat Intel");
    expect(app.requests).toContain("/api/products");
    // The Vendor count comes with the products, not from the whole Vendor list.
    expect(app.getByText("61")).toBeTruthy();
    expect(app.requests).not.toContain("/api/vendors");
  });

  test("the filter goes into the URL, and a shared URL keeps it", async () => {
    const app = renderAppAt("/products", api);
    typeInto(
      await app.findByRole("searchbox", { name: "Filter products by name or vendor" }),
      "word",
    );
    await waitFor(() => expect(app.router.state.location.search).toEqual({ q: "word" }));
    expect(app.getByRole("status").textContent).toBe("1 of 4 products");
    app.unmount();

    const shared = renderAppAt("/products?q=php&letter=P", api);
    await shared.findByRole("link", { name: "PHP" });
    expect(shared.queryByRole("link", { name: "Drupal" })).toBeNull();
  });

  test("the side panel keeps exploited ones, a letter, or the most advisories first", () => {
    const { items } = api["/api/products"];
    const names = (view: DirectoryView) => shownEntries(items, "", view).map((p) => p.name);
    expect(names({ exploited: true })).toEqual(["WordPress"]);
    expect(names({ letter: "#" })).toEqual(["7-Zip"]);
    expect(names({ order: "advisories" })).toEqual(["WordPress", "Drupal", "7-Zip", "PHP"]);
  });

  test("a filter that finds nothing offers a search of everything", async () => {
    const app = renderAppAt("/products?q=nginx", api);
    const search = await app.findByRole("link", { name: "Search everything for “nginx”" });
    expect(search.getAttribute("href")).toBe("/search?q=nginx");
  });

  test("a failed request says so with a retry", async () => {
    const app = renderAppAt("/products", { ...api, "/api/products": { not: "the contract" } });
    const alert = await app.findByRole("alert");
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});

describe("/vendors and /news", () => {
  test("vendors are listed with how many products each has", async () => {
    const app = renderAppAt("/vendors", api);
    const link = await app.findByRole("link", { name: /^The PHP Group 2 products/ });
    expect(link.getAttribute("href")).toBe("/vendors/php-group");
    const drupal = app.getByRole("link", { name: /^Drupal 1 product/ });
    expect(
      within(drupal).getByRole("list", { name: "Advisories of Drupal by severity" }),
    ).toBeTruthy();
    expect(app.getByText("74")).toBeTruthy();
    expect(app.requests).not.toContain("/api/products");
  });

  test("news lists Bulletins newest first", async () => {
    const app = renderAppAt("/news", api);
    expect(
      await app.findByRole("heading", { level: 1, name: "Security news and releases." }),
    ).toBeTruthy();
    expect(await app.findByText("PHP 8.5.1 released")).toBeTruthy();
    expect(document.title).toBe("News | Threat Intel");
  });
});
