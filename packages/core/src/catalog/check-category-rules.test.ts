import { describe, expect, test } from "bun:test";
import { categoryHasContent, findCategoryTreeProblems } from "./check-category-rules.ts";

const tree = (edges: Record<string, string[]>) => new Map(Object.entries(edges));

describe("findCategoryTreeProblems (ADR-0039)", () => {
  test("accepts three levels and several parents", () => {
    expect(
      findCategoryTreeProblems(tree({ a: [], b: ["a"], c: ["a"], leaf: ["b", "c"], other: [] })),
    ).toEqual([]);
  });

  test("refuses a fourth level", () => {
    expect(findCategoryTreeProblems(tree({ a: [], b: ["a"], c: ["b"], d: ["c"] }))).toEqual([
      { slug: "d", message: "is 4 levels deep; Categories nest at most 3 deep" },
    ]);
  });

  test("refuses cycles, including a Category that is its own parent", () => {
    expect(findCategoryTreeProblems(tree({ a: ["b"], b: ["a"] }))).toEqual([
      { slug: "a", message: "parents form a cycle: a > b > a" },
    ]);
    expect(findCategoryTreeProblems(tree({ a: ["a"] }))).toEqual([
      { slug: "a", message: "parents form a cycle: a > a" },
    ]);
  });
});

describe("categoryHasContent (ADR-0039)", () => {
  const empty = { filter: null, description: null, links: [], feeds: [] };
  const link = { label: "NIST", url: "https://www.nist.gov/" };

  test("a Product, a filter, a feed, or text with a link is content", () => {
    expect(categoryHasContent(empty, 1)).toBe(true);
    const feed = {
      url: "https://www.cisa.gov/news.xml",
      publisher: "CISA",
      publisherKind: "official" as const,
      terms: null,
    };
    expect(categoryHasContent({ ...empty, feeds: [feed] }, 0)).toBe(true);
    expect(categoryHasContent({ ...empty, filter: { cwe: [89] } }, 0)).toBe(true);
    expect(categoryHasContent({ ...empty, description: "About", links: [link] }, 0)).toBe(true);
  });

  test("text without a link, or a link without text, is not", () => {
    expect(categoryHasContent(empty, 0)).toBe(false);
    expect(categoryHasContent({ ...empty, description: "About" }, 0)).toBe(false);
    expect(categoryHasContent({ ...empty, links: [link] }, 0)).toBe(false);
  });
});
