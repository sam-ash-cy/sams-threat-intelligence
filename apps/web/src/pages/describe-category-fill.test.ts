import { expect, test } from "bun:test";
import type { CategoryKind } from "@sti/core";
import {
  describeCategoryCount,
  describeCategoryFill,
  isOnlyAGroup,
  soleProductOf,
} from "./describe-category-fill.ts";

test("a card counts what its kind holds, else the Categories in it", () => {
  const none = {
    productCount: 0,
    totalProductCount: 0,
    advisoryCount: null,
    linkCount: 0,
    feedItemCount: 0,
  };
  const count = (kind: CategoryKind, has: Partial<typeof none> | object, children = 0) =>
    describeCategoryCount({ kind, ...none, ...has }, children);
  expect(count("products", { totalProductCount: 1 }, 2)).toBe("1 Product");
  expect(count("products", { productCount: 3, totalProductCount: 10 }, 1)).toBe("3 Products");
  expect(count("advisory-filter", { advisoryCount: 3 })).toBe("3 Advisories");
  expect(count("directory", { linkCount: 2 })).toBe("2 official links");
  expect(count("feed", { feedItemCount: 12 }, 1)).toBe("12 feed items");
  expect(count("feed", {}, 1)).toBe("1 Category");
  expect(count("products", {}, 4)).toBe("4 Categories");
  expect(count("feed", {})).toBeNull();
});

test("a filter Category's fill gives its rule and count", () => {
  const filtered = (filterRule: string | null, advisoryCount: number | null) =>
    describeCategoryFill({
      kind: "advisory-filter",
      filterRule,
      advisoryCount,
      children: [],
      products: [],
      links: [],
    } as unknown as Parameters<typeof describeCategoryFill>[0]);
  expect(filtered("CWE-79", 1)).toBe("1 Advisory from every Source with CWE-79.");
  expect(filtered(null, null)).toBe(
    "Advisories that pass a saved filter. This Category has no filter yet.",
  );
});

test("a feed Category's fill names its feeds' publishers", () => {
  const feed = (url: string, publisher: string) => ({
    url,
    publisher,
    publisherKind: "official" as const,
  });
  const fed = (feeds: ReturnType<typeof feed>[]) =>
    describeCategoryFill({ kind: "feed", feeds } as Parameters<typeof describeCategoryFill>[0]);
  expect(
    fed([
      feed("https://www.cisa.gov/news.xml", "CISA"),
      feed("https://www.cisa.gov/cybersecurity-advisories/alerts.xml", "CISA"),
      feed("https://www.ncsc.gov.uk/api/1/services/v1/all-rss-feed.xml", "NCSC"),
    ]),
  ).toBe("News from 3 feeds: CISA, NCSC.");
  expect(fed([])).toBe("News from its own feeds. It has none yet.");
});

test("an official link does not turn a section back into empty tabs", () => {
  const section = (kind: CategoryKind) =>
    isOnlyAGroup({
      kind,
      filterRule: null,
      children: [{}],
      products: [],
      feeds: [],
      links: [{}],
    } as unknown as Parameters<typeof isOnlyAGroup>[0]);
  expect(section("products")).toBe(true);
  expect(section("directory")).toBe(false);
});

test("a group with feeds of its own is not only a group", () => {
  expect(
    isOnlyAGroup({
      kind: "products",
      filterRule: null,
      children: [{}],
      products: [],
      feeds: [{}],
      links: [],
    } as unknown as Parameters<typeof isOnlyAGroup>[0]),
  ).toBe(false);
});

test("a Category holding one Product and nothing else goes straight to it", () => {
  const sole = (has: object) =>
    soleProductOf({
      kind: "products",
      filterRule: null,
      children: [],
      products: [{ slug: "php", name: "PHP" }],
      feeds: [],
      links: [],
      ...has,
    } as unknown as Parameters<typeof soleProductOf>[0]);
  expect(sole({})).toBe("php");
  expect(sole({ products: [{ slug: "php" }, { slug: "perl" }] })).toBeNull();
  expect(sole({ products: [] })).toBeNull();
  expect(sole({ children: [{}] })).toBeNull();
  expect(sole({ feeds: [{}] })).toBeNull();
  expect(sole({ links: [{}] })).toBeNull();
  expect(sole({ kind: "directory" })).toBeNull();
});
