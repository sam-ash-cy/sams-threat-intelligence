import { expect, test } from "bun:test";
import { describeCategoryCard } from "./describe-category-fill.ts";

test("a card says what its kind holds", () => {
  expect(describeCategoryCard("products", 1)).toBe("1 Product");
  expect(describeCategoryCard("products", 3)).toBe("3 Products");
  expect(describeCategoryCard("directory", 0)).toBe("Directory");
});
