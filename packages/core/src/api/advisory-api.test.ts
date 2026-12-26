import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { advisoryListQuerySchema, advisorySummarySchema } from "./advisory-api.ts";
import { encodePageCursor } from "./page-cursor.ts";

describe("advisoryListQuerySchema", () => {
  test("defaults the page size and leaves filters out", () => {
    expect(advisoryListQuerySchema.parse({})).toEqual({ limit: 25 });
  });

  test("reads Vendor slugs as a comma list of at most 200", () => {
    expect(advisoryListQuerySchema.parse({ vendor: "microsoft,cisco" }).vendor).toEqual([
      "microsoft",
      "cisco",
    ]);
    const tooMany = Array.from({ length: 201 }, (_, i) => `v${i}`).join(",");
    expect(advisoryListQuerySchema.safeParse({ vendor: tooMany }).success).toBe(false);
    expect(advisoryListQuerySchema.safeParse({ vendor: "Not A Slug" }).success).toBe(false);
  });

  test("reads comma lists, booleans, dates and the cursor", () => {
    const cursor = encodePageCursor({ publishedAt: new Date("2026-12-01T00:00:00Z"), id: 7 });
    const query = advisoryListQuerySchema.parse({
      severity: "critical,high,critical",
      exploited: "true",
      product: "php,wordpress",
      publishedFrom: "2026-12-01",
      publishedTo: "2026-12-19",
      cursor,
      limit: "10",
    });
    expect(query).toEqual({
      severity: ["critical", "high"],
      exploited: true,
      product: ["php", "wordpress"],
      publishedFrom: new Date("2026-12-01T00:00:00Z"),
      publishedTo: new Date("2026-12-19T23:59:59.999Z"),
      cursor: { publishedAt: new Date("2026-12-01T00:00:00Z"), id: 7 },
      limit: 10,
    });
  });

  test.each([
    ["severity", "urgent"],
    ["severity", ","],
    ["exploited", "yes please"],
    ["product", "Not A Slug"],
    ["publishedFrom", "yesterday"],
    ["cursor", "bm90LWEtY3Vyc29y"],
    ["limit", "101"],
    ["limit", "0"],
    ["q", " "],
    ["q", "x".repeat(201)],
  ])("refuses %s=%s", (field, value) => {
    const result = advisoryListQuerySchema.safeParse({ [field]: value });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path[0]).toBe(field);
  });
});

test("advisorySummarySchema sends dates as ISO strings and reads them back", () => {
  const summary = {
    id: "CVE-2026-0001",
    title: "t",
    severity: "high" as const,
    cvssScore: 7.5,
    cvssVersion: "3.1" as const,
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    exploitedAt: null,
    products: [],
  };
  const wire = advisorySummarySchema.encode(summary);
  expect(wire.publishedAt).toBe("2026-12-01T00:00:00.000Z");
  expect(advisorySummarySchema.parse(wire)).toEqual(summary);
});

// Property test: every query parameter comes from a visitor's URL.
describe("advisoryListQuerySchema on arbitrary query strings", () => {
  const keys = Object.keys(advisoryListQuerySchema.shape);
  test("never throws, and what it accepts stays within its limits", () => {
    fc.assert(
      fc.property(
        fc.dictionary(fc.constantFrom(...keys), fc.string({ unit: "grapheme", maxLength: 400 })),
        (query) => {
          const result = advisoryListQuerySchema.safeParse(query);
          if (!result.success) return;
          expect(result.data.q?.length ?? 0).toBeLessThanOrEqual(200);
          expect(result.data.product?.length ?? 0).toBeLessThanOrEqual(200);
          expect(result.data.vendor?.length ?? 0).toBeLessThanOrEqual(200);
          expect(result.data.limit).toBeGreaterThanOrEqual(1);
        },
      ),
    );
  });
});
