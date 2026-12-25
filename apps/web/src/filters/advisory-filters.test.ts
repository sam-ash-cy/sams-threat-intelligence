import { describe, expect, test } from "bun:test";
import { advisoryListQuerySchema } from "@sti/core";
import { advisoryFiltersSchema, advisoryListParams } from "./advisory-filters.ts";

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
