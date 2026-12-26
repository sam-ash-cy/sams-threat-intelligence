import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { advisoryFilterSchema } from "./advisory-filter.ts";
import { parseSearchQuery } from "./parse-search-query.ts";

describe("parseSearchQuery", () => {
  test("plain words have no filter", () => {
    expect(parseSearchQuery("remote  code execution")).toEqual({
      text: "remote code execution",
      filter: null,
    });
  });

  test("reads the search fields into the Advisory filter", () => {
    expect(
      parseSearchQuery("kev:true cwe:89,CWE-79 epss>0.5 severity:Critical ecosystem:pypi sql"),
    ).toEqual({
      text: "sql",
      filter: {
        exploited: true,
        cwe: [89, 79],
        epssAtLeast: 0.5,
        severity: ["critical"],
        ecosystem: ["PyPI"],
      },
    });
    expect(parseSearchQuery("epss>=0.1 published:30d av:network").filter).toEqual({
      epssAtLeast: 0.1,
      publishedWithinDays: 30,
      attackVector: ["network"],
    });
  });

  test("a bare CWE ID is a cwe filter, and repeated lists add up", () => {
    expect(parseSearchQuery("CWE-89 cwe:79")).toEqual({ text: "", filter: { cwe: [89, 79] } });
  });

  test("unknown fields and refused values stay plain text", () => {
    expect(parseSearchQuery("vendor:acme kev:false severity:bad epss>2 cwe:x http://a")).toEqual({
      text: "vendor:acme kev:false severity:bad epss>2 cwe:x http://a",
      filter: null,
    });
  });

  test("a value past the filter's limits stays text", () => {
    const many = Array.from({ length: 51 }, (_, i) => i + 1).join(",");
    expect(parseSearchQuery(`cwe:${many}`).filter).toBeNull();
  });
});

// Property tests: the search box takes any text a visitor types.
describe("parseSearchQuery on arbitrary text", () => {
  const anyText = fc.oneof(
    fc.string({ unit: "grapheme", maxLength: 300 }),
    fc
      .array(
        fc.oneof(
          fc.constantFrom("cwe:", "kev:", "epss>", "epss>=", "severity:", "ecosystem:", "CWE-"),
          fc.string({ maxLength: 12 }),
          fc.constantFrom(" ", ",", "true", "0.5", "-1", "1e309", "NaN"),
        ),
        { maxLength: 40 },
      )
      .map((parts) => parts.join("")),
  );

  test("never throws, keeps only valid filters and never grows the text", () => {
    fc.assert(
      fc.property(anyText, (q) => {
        const { text, filter } = parseSearchQuery(q);
        expect(text.length).toBeLessThanOrEqual(q.length);
        if (filter !== null) expect(advisoryFilterSchema.safeParse(filter).success).toBe(true);
      }),
    );
  });
});
