import { expect, test } from "bun:test";
import type { CategoryKind } from "@sti/core";
import { describeCategoryCount, describeCategoryFill } from "./describe-category-fill.ts";

test("a card counts what its kind holds, else the Categories in it", () => {
  const none = { totalProductCount: 0, advisoryCount: null, linkCount: 0 };
  const count = (kind: CategoryKind, has: Partial<typeof none> | object, children = 0) =>
    describeCategoryCount({ kind, ...none, ...has }, children);
  expect(count("products", { totalProductCount: 1 }, 2)).toBe("1 Product");
  expect(count("advisory-filter", { advisoryCount: 3 })).toBe("3 Advisories");
  expect(count("directory", { linkCount: 2 })).toBe("2 official links");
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
