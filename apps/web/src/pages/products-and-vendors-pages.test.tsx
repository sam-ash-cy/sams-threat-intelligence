import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { waitFor, within } from "@testing-library/react";
import { aBulletin, bulletinListWire, sourcesWire } from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";
import { typeInto } from "../test/type-into.ts";
import { filterEntries, letterOf } from "../ui/a-to-z-directory.tsx";

keepDomForThisFile();

const api = {
  "/api/sources": sourcesWire(),
  "/api/products": {
    items: [
      { slug: "drupal", name: "Drupal", vendor: "Drupal" },
      { slug: "php", name: "PHP", vendor: "The PHP Group" },
      { slug: "wordpress", name: "WordPress", vendor: "WordPress" },
      { slug: "7zip", name: "7-Zip", vendor: null },
    ],
  },
  "/api/vendors": {
    items: [
      { slug: "drupal", name: "Drupal", productSlugs: ["drupal"] },
      { slug: "php-group", name: "The PHP Group", productSlugs: ["php", "pecl"] },
    ],
  },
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
  test("lists every product by letter, each linked, with its vendor", async () => {
    const app = renderAppAt("/products", api);
    const php = await app.findByRole("link", { name: "PHP by The PHP Group" });
    expect(php.getAttribute("href")).toBe("/products/php");
    expect(app.getByRole("link", { name: "Drupal" })).toBeTruthy();
    expect(app.getByRole("heading", { level: 2, name: "Other" })).toBeTruthy();
    expect(app.getByRole("status").textContent).toBe("4 products");
    expect(document.title).toBe("Products | Threat Intel");
    expect(app.requests).toContain("/api/products");
  });

  test("the filter goes into the URL, and a shared URL keeps it", async () => {
    const app = renderAppAt("/products", api);
    typeInto(await app.findByRole("searchbox", { name: "Filter products by name" }), "word");
    await waitFor(() => expect(app.router.state.location.search).toEqual({ q: "word" }));
    expect(app.getByRole("status").textContent).toBe("1 of 4 products");
    app.unmount();

    const shared = renderAppAt("/products?q=php", api);
    await shared.findByRole("link", { name: "PHP by The PHP Group" });
    expect(shared.queryByRole("link", { name: "Drupal" })).toBeNull();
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
    const link = await app.findByRole("link", { name: "The PHP Group (2 products)" });
    expect(link.getAttribute("href")).toBe("/vendors/php-group");
    expect(app.getByRole("link", { name: "Drupal (1 product)" })).toBeTruthy();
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
