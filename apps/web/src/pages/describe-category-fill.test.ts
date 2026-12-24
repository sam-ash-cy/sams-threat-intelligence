import { expect, test } from "bun:test";
import { describeCategoryCard, describeCategoryFill } from "./describe-category-fill.ts";

test("a card says what its kind holds", () => {
  expect(describeCategoryCard("products", 1)).toBe("1 Product");
  expect(describeCategoryCard("products", 3)).toBe("3 Products");
  expect(describeCategoryCard("directory", 0)).toBe("Directory");
});

test("a filter Category's fill gives its rule and count", () => {
  const filtered = (filterRule: string | null, advisoryCount: number | null) =>
    describeCategoryFill({
      kind: "advisory-filter",
      filterRule,
      advisoryCount,
    } as Parameters<typeof describeCategoryFill>[0]);
  expect(filtered("CWE-79", 1)).toBe("1 Advisory from every Source with CWE-79.");
  expect(filtered(null, null)).toBe(
    "Advisories that pass a saved filter. This Category has no filter yet.",
  );
});
