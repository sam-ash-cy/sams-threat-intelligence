import { describe, expect, test } from "bun:test";
import { parseAlias, primaryAlias, severityFromScore } from "./advisory.ts";

describe("severityFromScore (ADR-0007 bands)", () => {
  test.each([
    [10, "critical"],
    [9.0, "critical"],
    [8.9, "high"],
    [7.0, "high"],
    [6.9, "medium"],
    [4.0, "medium"],
    [3.9, "low"],
    [0, "low"],
    [null, "unscored"],
    [undefined, "unscored"],
    [Number.NaN, "unscored"],
  ] as const)("%p -> %s", (score, label) => {
    expect(severityFromScore(score)).toBe(label);
  });

  test("rejects scores outside 0-10", () => {
    expect(() => severityFromScore(10.1)).toThrow(RangeError);
    expect(() => severityFromScore(-1)).toThrow(RangeError);
  });
});

describe("parseAlias", () => {
  test.each([
    ["CVE-2026-12345", { id: "CVE-2026-12345", kind: "CVE" }],
    [" cve-2026-0001 ", { id: "CVE-2026-0001", kind: "CVE" }],
    ["GHSA-JFH8-C2JP-5V3Q", { id: "GHSA-jfh8-c2jp-5v3q", kind: "GHSA" }],
    ["PKSA-ab12-cd34-ef56", { id: "PKSA-ab12-cd34-ef56", kind: "PKSA" }],
    ["d1c4b2a0-uuid", { id: "d1c4b2a0-uuid", kind: "OTHER" }],
    ["CVE-26-1", { id: "CVE-26-1", kind: "OTHER" }],
  ])("%p", (raw, alias) => {
    expect(parseAlias(raw)).toEqual(alias as never);
  });
});

describe("primaryAlias", () => {
  const ghsa = parseAlias("GHSA-jfh8-c2jp-5v3q");
  const cve = parseAlias("CVE-2026-0001");
  const other = parseAlias("wf-123");

  test("prefers the CVE, then the GHSA, then the first", () => {
    expect(primaryAlias([other, ghsa, cve])).toEqual(cve);
    expect(primaryAlias([other, ghsa])).toEqual(ghsa);
    expect(primaryAlias([other])).toEqual(other);
    expect(primaryAlias([])).toBeUndefined();
  });
});
