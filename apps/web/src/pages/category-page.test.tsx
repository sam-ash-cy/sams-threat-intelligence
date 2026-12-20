import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { categoryPageResponseSchema } from "@sti/core";
import { fireEvent, waitFor } from "@testing-library/react";
import {
  aBulletin,
  advisoryListWire,
  anAdvisorySummary,
  bulletinListWire,
  categoriesWire,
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
  "/api/categories/cms": categoryPageResponseSchema.encode({
    slug: "cms",
    name: "CMS",
    products: [
      { slug: "wordpress", name: "WordPress" },
      { slug: "drupal", name: "Drupal" },
    ],
  }),
  "/api/advisories": advisoryListWire([anAdvisorySummary()]),
  "/api/bulletins": bulletinListWire([aBulletin()]),
  "/api/sources": sourcesWire(),
};

describe("Categories", () => {
  test("the index is a grid of Category cards with Product counts", async () => {
    const app = renderAppAt("/categories", api);
    const card = (await app.findByRole("heading", { name: "CMS" })).closest("a");
    expect(card?.getAttribute("href")).toBe("/categories/cms");
    expect(card?.textContent).toContain("2 Products");
    expect(app.getByText("1 Product")).toBeTruthy();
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

  test("the Bulletins tab lists the Category's Bulletins, linking to the post", async () => {
    const app = renderAppAt("/categories/cms?tab=bulletins", api);
    const row = (await app.findByText("PHP 8.5.1 released")).closest("a");
    expect(row?.getAttribute("href")).toBe("https://www.php.net/releases/8_5_1.php");
    expect(row?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(app.requests).toContain("/api/bulletins?category=cms");
  });

  test("the Categories menu filters by name and links to each Category", async () => {
    const app = renderAppAt("/about", api);
    fireEvent.click(await app.findByRole("button", { name: "Categories" }));
    const filter = await app.findByLabelText("Filter Categories");
    await app.findByRole("link", { name: /Languages/ });
    typeInto(filter, "cm");
    await waitFor(() => expect(app.queryByRole("link", { name: /Languages/ })).toBeNull());
    expect(app.getByRole("link", { name: /CMS/ }).getAttribute("href")).toBe("/categories/cms");
  });
});
