import { describe, expect, test } from "bun:test";
import { advisoryListQuerySchema, fixFirstQuerySchema } from "@sti/core";
import {
  advisoryFiltersSchema,
  advisoryListParams,
  clearFilters,
  describeActiveFilters,
  fixFirstParams,
  selectedSources,
  toggleInList,
} from "./advisory-filters.ts";

const now = Date.parse("2026-12-19T12:00:30Z");

describe("advisoryListParams", () => {
  test("turns URL filters into a query the API contract accepts", () => {
    const filters = advisoryFiltersSchema.parse({
      severity: "high,bogus,critical",
      exploited: true,
      published: "7d",
      category: "cms",
      source: "nvd",
      q: "sql",
      possible: true,
    });
    const params = advisoryListParams(filters, { now });
    expect(params.toString()).toBe(
      "severity=critical%2Chigh&exploited=true&publishedFrom=2026-12-12T12%3A00%3A00.000Z&category=cms&source=nvd&q=sql&possible=true",
    );
    expect(advisoryListQuerySchema.safeParse(Object.fromEntries(params)).success).toBe(true);
  });

  test("the page's own Product wins over the followed list", () => {
    expect(advisoryListParams({ product: "php" }, { products: ["a", "b"] }).get("product")).toBe(
      "php",
    );
    expect(advisoryListParams({}, { products: ["a", "b"] }).get("product")).toBe("a,b");
  });

  test("asks for followed Vendors by slug, unless a Product is picked", () => {
    expect(advisoryListParams({}, { products: ["a"], vendors: ["v"] }).toString()).toBe(
      "product=a&vendor=v",
    );
    expect(advisoryListParams({ product: "php" }, { vendors: ["v"] }).toString()).toBe(
      "product=php",
    );
  });

  test("a KEV window starts at a whole UTC day, and the sort goes to the API", () => {
    const params = advisoryListParams({ added: "7d", sort: "exploited" }, { now });
    expect(params.toString()).toBe("exploitedFrom=2026-12-13T00%3A00%3A00.000Z&sort=exploited");
    expect(advisoryListQuerySchema.safeParse(Object.fromEntries(params)).success).toBe(true);
  });

  test("the highest score sort goes to the API", () => {
    expect(advisoryListParams({ sort: "score" }, { now }).get("sort")).toBe("score");
  });

  test("values that do not fit are dropped, not fatal", () => {
    expect(
      advisoryFiltersSchema.parse({
        published: "1y",
        category: "Not A Slug",
        exploited: "yes",
        sort: "oldest",
      }),
    ).toEqual({});
  });
});

describe("several values per filter", () => {
  test("Reset clears every filter and the sort, keeping only the search", () => {
    const filters = advisoryFiltersSchema.parse({
      severity: "critical,high",
      exploited: true,
      published: "7d",
      category: "cms",
      source: "nvd,github-advisories",
      sort: "score",
      possible: true,
      q: "sql",
    });
    expect(clearFilters(filters)).toEqual({ q: "sql" });
  });

  test("Reset on Fix this first clears only its own filters, keeping the Advisories tab's", () => {
    const filters = advisoryFiltersSchema.parse({
      severity: "critical",
      exploited: true,
      published: "7d",
      source: "nvd",
      sort: "score",
      q: "sql",
    });
    expect(clearFilters(filters, true)).toEqual(
      advisoryFiltersSchema.parse({ source: "nvd", sort: "score", q: "sql" }),
    );
  });

  test("sources toggle in and out of a comma list, and each has its own pill", () => {
    expect(toggleInList([], "nvd")).toBe("nvd");
    expect(toggleInList(["nvd"], "osv")).toBe("nvd,osv");
    expect(toggleInList(["nvd", "osv"], "nvd")).toBe("osv");
    expect(toggleInList(["nvd"], "nvd")).toBeUndefined();
    const filters = advisoryFiltersSchema.parse({ source: "nvd,osv" });
    expect(selectedSources(filters)).toEqual(["nvd", "osv"]);
    const pills = describeActiveFilters(filters, {
      category: () => undefined,
      source: (id) => id.toUpperCase(),
    });
    expect(pills.map((p) => [p.label, p.without.source])).toEqual([
      ["Source: NVD", "osv"],
      ["Source: OSV", "nvd"],
    ]);
  });

  test("a source list that is too long or holds a bad ID is dropped", () => {
    const nine = Array.from({ length: 9 }, (_, i) => `s${i}`).join(",");
    expect(advisoryFiltersSchema.parse({ source: nine }).source).toBeUndefined();
    expect(advisoryFiltersSchema.parse({ source: "nvd,<b>" }).source).toBeUndefined();
  });
});

describe("fixFirstParams", () => {
  test("adds only the filters Fix this first takes to the list's scope", () => {
    const filters = advisoryFiltersSchema.parse({
      severity: "critical",
      exploited: true,
      published: "7d",
      source: "nvd",
      possible: true,
      sort: "score",
    });
    const params = fixFirstParams(new URLSearchParams({ category: "cms" }), filters, now);
    expect(params.toString()).toBe(
      "category=cms&severity=critical&exploited=true&publishedFrom=2026-12-12T12%3A00%3A00.000Z",
    );
    expect(fixFirstQuerySchema.safeParse(Object.fromEntries(params)).success).toBe(true);
    expect(fixFirstParams(new URLSearchParams({ catalog: "true" }), {}).toString()).toBe(
      "catalog=true",
    );
  });
});
