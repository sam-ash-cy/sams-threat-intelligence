import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { fireEvent, waitFor, within } from "@testing-library/react";
import {
  aBulletin,
  advisoryListWire,
  anAdvisorySummary,
  bulletinListWire,
  categoriesWire,
  categoryWire,
  fixFirstWire,
  sourcesWire,
} from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";
import { typeInto } from "../test/type-into.ts";

keepDomForThisFile();

const api = {
  "/api/categories": categoriesWire([
    { slug: "cms", name: "CMS", productCount: 2 },
    { slug: "languages", name: "Languages", productCount: 1 },
  ]),
  "/api/categories/cms": categoryWire({
    slug: "cms",
    name: "CMS",
    products: [
      { slug: "wordpress", name: "WordPress" },
      { slug: "drupal", name: "Drupal" },
    ],
  }),
  "/api/advisories": advisoryListWire([anAdvisorySummary()]),
  "/api/bulletins": bulletinListWire([aBulletin()]),
  "/api/fix-first": fixFirstWire(),
  "/api/sources": sourcesWire(),
};

describe("Categories", () => {
  test("a Category with only one Product goes straight to it, replacing the history entry", async () => {
    const app = renderAppAt("/categories/languages", {
      ...api,
      "/api/categories/languages": categoryWire({
        slug: "languages",
        name: "Languages",
        products: [{ slug: "php", name: "PHP" }],
      }),
    });
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/products/php"));
    expect(app.router.history.length).toBe(1);
  });

  test("Fix this first ranks the Category's Products, or the one chip pressed", async () => {
    const app = renderAppAt("/categories/cms?tab=fix-first", api);
    expect(await app.findByRole("list", { name: "Fix this first" })).toBeTruthy();
    expect(app.requests).toContain("/api/fix-first?category=cms&limit=25");
    fireEvent.click(app.getByRole("button", { name: "Drupal" }));
    await waitFor(() => expect(app.requests).toContain("/api/fix-first?product=drupal&limit=25"));
  });

  test("Fix this first takes the severity filter from the URL and its pill removes it", async () => {
    const app = renderAppAt("/categories/cms?tab=fix-first&severity=critical&source=nvd", api);
    expect(await app.findByRole("list", { name: "Fix this first" })).toBeTruthy();
    // Source is an Advisories-tab filter: Fix this first neither sends nor shows it.
    expect(app.requests).toContain("/api/fix-first?category=cms&severity=critical&limit=25");
    const pills = app.getByRole("list", { name: "Active filters" });
    expect(within(pills).queryByRole("button", { name: /Source/ })).toBeNull();
    fireEvent.click(
      within(pills).getByRole("button", { name: "Remove filter Severity: Critical" }),
    );
    await waitFor(() => expect(app.requests).toContain("/api/fix-first?category=cms&limit=25"));
    expect(app.router.state.location.search).toMatchObject({ source: "nvd" });
  });

  test("a big Category shows its busiest Products, the pressed one first, then all with a find box", async () => {
    const products = Array.from({ length: 30 }, (_, i) => ({
      slug: `p${i}`,
      name: `Product ${i}`,
    }));
    const counts = (n: number) => ({
      bySeverity: { critical: n, high: 0, medium: 0, low: 0, unscored: 0 },
      exploited: 0,
    });
    const app = renderAppAt("/categories/big?product=p0", {
      ...api,
      "/api/categories/big": categoryWire({ slug: "big", name: "Big", products }),
      "/api/products": {
        items: products.map((p, i) => ({
          ...p,
          vendor: null,
          category: null,
          advisories: counts(i),
        })),
      },
    });
    const names = () =>
      within(app.getByRole("list", { name: "Products" }))
        .getAllByRole("button")
        .map((b) => b.textContent);
    await waitFor(() =>
      expect(names()).toEqual([
        "Product 0",
        ...[29, 28, 27, 26, 25, 24, 23].map((n) => `Product ${n}`),
      ]),
    );
    expect(app.queryByRole("searchbox", { name: "Find products" })).toBeNull();
    const more = app.getByRole("button", { name: "Show all 30 products" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    expect(names()).toHaveLength(30);
    typeInto(app.getByRole("searchbox", { name: "Find products" }), "product 1");
    // The pressed one stays; the rest narrow to the names that match.
    expect(names()).toEqual([
      "Product 0",
      ...[21, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 1].map((n) => `Product ${n}`),
    ]);
  });

  test("the index shows each top-level Category as a section with a linked tile and its count", async () => {
    const app = renderAppAt("/categories", api);
    expect(await app.findByRole("heading", { level: 2, name: "CMS" })).toBeTruthy();
    const card = app.getByRole("link", { name: /^CMS/ });
    expect(card.getAttribute("href")).toBe("/categories/cms");
    expect(card.textContent).toContain("2 Products");
    expect(app.getByText("1 Product")).toBeTruthy();
  });

  test("the index search narrows to matching Categories, kept in the URL", async () => {
    const app = renderAppAt("/categories", api);
    typeInto(await app.findByRole("searchbox", { name: "Find a category" }), "lang");
    await waitFor(() => expect(app.router.state.location.search).toEqual({ q: "lang" }));
    expect(app.getByRole("status").textContent).toBe("1 category matches “lang”.");
    expect(app.queryByRole("link", { name: /^CMS/ })).toBeNull();
  });

  test("Follow all follows every Product in the Category, and a second press unfollows them", async () => {
    const app = renderAppAt("/categories/cms", api);
    const button = await app.findByRole("button", { name: "Follow all 2" });
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute("aria-pressed")).toBe("true"));
    expect(localStorage.getItem("sti.following")).toContain('"drupal","wordpress"');
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute("aria-pressed")).toBe("false"));
  });

  test("a Category page lists everything for its Products; a chip narrows to one", async () => {
    const app = renderAppAt("/categories/cms", api);
    await app.findByText("CVE-2026-00001");
    expect(app.requests).toContain("/api/advisories?category=cms");
    fireEvent.click(app.getByRole("button", { name: "WordPress" }));
    await waitFor(() =>
      expect(app.requests).toContain("/api/advisories?category=cms&product=wordpress"),
    );
    expect(app.getByRole("button", { name: "WordPress" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  test("a filter Category says its rule and count and lists the Advisories it passes", async () => {
    const app = renderAppAt("/categories/sql-injection", {
      ...api,
      "/api/categories/sql-injection": categoryWire({
        slug: "sql-injection",
        name: "SQL Injection",
        kind: "advisory-filter",
        filterRule: "CWE-89",
        advisoryCount: 12,
      }),
    });
    await app.findByText("CVE-2026-00001");
    expect(app.getByText("12 Advisories from every Source with CWE-89.")).toBeTruthy();
    expect(app.requests).toContain("/api/advisories?category=sql-injection");
  });

  test("a filter Category's Fix this first tab ranks the Advisories it passes", async () => {
    const app = renderAppAt("/categories/sql-injection?tab=fix-first", {
      ...api,
      "/api/categories/sql-injection": categoryWire({
        slug: "sql-injection",
        name: "SQL Injection",
        kind: "advisory-filter",
        filterRule: "CWE-89",
        advisoryCount: 12,
      }),
    });
    expect(await app.findByRole("list", { name: "Fix this first" })).toBeTruthy();
    expect(app.requests).toContain("/api/fix-first?category=sql-injection&limit=25");
  });

  test("the Bulletins tab lists the Category's Bulletins, linking to the post", async () => {
    const app = renderAppAt("/categories/cms?tab=bulletins", api);
    const row = (await app.findByText("PHP 8.5.1 released")).closest("a");
    expect(row?.getAttribute("href")).toBe("https://www.php.net/releases/8_5_1.php");
    expect(row?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(app.requests).toContain("/api/bulletins?category=cms");
  });

  test("the menu's Categories filter by name and link to each Category", async () => {
    const app = renderAppAt("/about", api);
    const header = within(await app.findByRole("navigation", { name: "Main" }));
    expect(header.getByRole("link", { name: "Categories" }).getAttribute("href")).toBe(
      "/categories",
    );
    fireEvent.click(await app.findByRole("button", { name: "Menu" }));
    const filter = await app.findByLabelText("Filter Categories");
    await app.findByRole("link", { name: /Languages/ });
    typeInto(filter, "cm");
    await waitFor(() => expect(app.queryByRole("link", { name: /Languages/ })).toBeNull());
    expect(app.getByRole("link", { name: /CMS/ }).getAttribute("href")).toBe("/categories/cms");
  });

  const tree = {
    ...api,
    "/api/categories": categoriesWire([
      { slug: "cms", name: "CMS", productCount: 2 },
      { slug: "standards", name: "Standards", productCount: 0, kind: "directory", section: true },
      {
        slug: "nist-csf",
        name: "NIST CSF",
        productCount: 0,
        kind: "directory",
        parents: [{ slug: "standards", position: 1 }],
      },
    ]),
    "/api/categories/nist-csf": categoryWire({
      slug: "nist-csf",
      name: "NIST CSF",
      kind: "directory",
      description: "The NIST Cybersecurity Framework.",
      parents: [{ slug: "standards", name: "Standards" }],
      related: [{ slug: "cms", name: "CMS" }],
      links: [{ label: "NIST CSF", url: "https://www.nist.gov/cyberframework" }],
    }),
  };

  test("a section with no Products of its own shows its Categories, not empty tabs", async () => {
    const app = renderAppAt("/categories/software", {
      ...api,
      "/api/categories/software": categoryWire({
        slug: "software",
        name: "Software",
        children: [{ slug: "cms", name: "CMS", kind: "products" }],
      }),
    });
    await app.findByText("Grouped into the Categories below.");
    const children = app.getByRole("list", { name: "In Software" });
    expect(within(children).getByRole("link", { name: /^CMS/ }).getAttribute("href")).toBe(
      "/categories/cms",
    );
    expect(app.queryByRole("navigation", { name: "Sections" })).toBeNull();
    expect(app.requests.some((r) => r.startsWith("/api/advisories"))).toBe(false);
  });

  test("with sections, the index and menu show only sections, each with its children", async () => {
    const app = renderAppAt("/categories", tree);
    const section = await app.findByRole("region", { name: "Standards" });
    expect(within(section).getByRole("link", { name: "Open Standards" }).getAttribute("href")).toBe(
      "/categories/standards",
    );
    const tile = within(section).getByRole("link", { name: /^NIST CSF/ });
    expect(tile.getAttribute("href")).toBe("/categories/nist-csf");
    expect(tile.textContent).toContain("Directory");
    expect(app.queryByRole("heading", { name: "CMS" })).toBeNull();
  });

  test("a directory Category shows its text, how it is filled, links and related Categories", async () => {
    const app = renderAppAt("/categories/nist-csf", tree);
    await app.findByText("The NIST Cybersecurity Framework.");
    expect(app.getByText("Curated text and 1 official link.")).toBeTruthy();
    expect(
      app.getByRole("link", { name: /NIST CSF.*opens in a new tab/ }).getAttribute("href"),
    ).toBe("https://www.nist.gov/cyberframework");
    expect(app.getByRole("link", { name: "Standards" }).getAttribute("href")).toBe(
      "/categories/standards",
    );
    expect(app.getByRole("link", { name: "CMS" }).getAttribute("href")).toBe("/categories/cms");
    // Not a products Category: no Advisory list for Products.
    expect(app.requests.some((r) => r.startsWith("/api/advisories"))).toBe(false);
  });

  test("a feed Category names its publishers and lists its news, with no Product", async () => {
    const app = renderAppAt("/categories/cybersecurity-news", {
      ...api,
      "/api/categories/cybersecurity-news": categoryWire({
        slug: "cybersecurity-news",
        name: "Cybersecurity News",
        kind: "feed",
        feeds: [
          { url: "https://www.cisa.gov/news.xml", publisher: "CISA", publisherKind: "official" },
        ],
      }),
      "/api/bulletins": bulletinListWire([
        aBulletin({
          title: "CISA releases a guide",
          url: "https://www.cisa.gov/news-events/news/guide",
          product: null,
          source: { id: "feed:www.cisa.gov/news.xml", name: "CISA", publisherKind: "official" },
        }),
      ]),
    });
    expect(await app.findByText("News from 1 feed: CISA.")).toBeTruthy();
    const row = (await app.findByText("CISA releases a guide")).closest("a");
    expect(row?.getAttribute("href")).toBe("https://www.cisa.gov/news-events/news/guide");
    expect(row?.textContent).toContain("CISA");
    expect(app.requests).toContain("/api/bulletins?category=cybersecurity-news");
  });
});
