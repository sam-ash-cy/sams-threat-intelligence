import { expect, test } from "bun:test";
import { hasEveryWord } from "./filter-by-name.ts";

test("hasEveryWord finds each word in any of the texts, any case and order", () => {
  expect(hasEveryWord("press WORD", "WordPress", null)).toBe(true);
  expect(hasEveryWord("wordpress plugin", "WordPress", "A plugin host")).toBe(true);
  expect(hasEveryWord("wordpress theme", "WordPress", undefined)).toBe(false);
  expect(hasEveryWord("  ", "anything")).toBe(true);
});
