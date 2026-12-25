import { expect, test } from "bun:test";
import { isPageField, pageNumbers, pageOf, startListsAgainOnChange } from "./pagination.tsx";

test("offers the first, the last and the pages either side, with gaps between", () => {
  expect(pageNumbers(1, 1)).toEqual([1]);
  expect(pageNumbers(1, 3)).toEqual([1, 2, 3]);
  expect(pageNumbers(5, 10)).toEqual([1, null, 4, 5, 6, null, 10]);
  // One left-out number is shown, not hidden behind a gap.
  expect(pageNumbers(4, 10)).toEqual([1, 2, 3, 4, 5, null, 10]);
  expect(pageNumbers(10, 10)).toEqual([1, null, 9, 10]);
});

test("a page of a loaded list holds its rows only", () => {
  const items = Array.from({ length: 30 }, (_, i) => i);
  expect(pageOf(items, 1)).toHaveLength(25);
  expect(pageOf(items, 2)).toEqual([25, 26, 27, 28, 29]);
  expect(pageOf(items, 3)).toEqual([]);
});

test("a change to anything but a page starts every list again at page 1", () => {
  expect(isPageField("page")).toBe(true);
  expect(isPageField("possiblePage")).toBe(true);
  expect(isPageField("pages")).toBe(false);
  const run = (search: Record<string, unknown>, next: Record<string, unknown>) =>
    startListsAgainOnChange({ search, next: () => next });
  // Turning a page keeps the other list's page.
  expect(run({ page: 2, newsPage: 3 }, { page: 3, newsPage: 3 })).toEqual({ page: 3, newsPage: 3 });
  // A filter change drops the pages it did not set itself.
  expect(run({ page: 2, newsPage: 3 }, { page: 2, newsPage: 3, severity: "high" })).toEqual({
    severity: "high",
  });
  expect(run({ q: "php", page: 4 }, { q: "php,", page: 4 })).toEqual({ q: "php," });
});
