import { describe, expect, test } from "bun:test";
import { parseSearchQuery } from "./parse-search-query.ts";

describe("parseSearchQuery", () => {
  test("plain words have no filter", () => {
    expect(parseSearchQuery("remote  code execution")).toEqual({
      text: "remote code execution",
      filter: null,
    });
  });

  test("reads the ADR-0048 fields into the ADR-0041 filter", () => {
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
