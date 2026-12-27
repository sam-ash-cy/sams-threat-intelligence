import { describe, expect, test } from "bun:test";
import { describeStatedVersions, STATED_VERSIONS_LIMIT } from "./describe-stated-versions.ts";

describe("describeStatedVersions", () => {
  test("OSV ranges become affected spans, and only `fixed` events are fixes", () => {
    const stated = {
      ranges: [
        {
          type: "ECOSYSTEM",
          events: [
            { introduced: "0" },
            { fixed: "8.3.4" },
            { introduced: "8.4.0" },
            { fixed: "8.4.2" },
          ],
        },
        { type: "SEMVER", events: [{ introduced: "9.0.0" }, { last_affected: "9.0.3" }] },
        { type: "SEMVER", events: [{ introduced: "10.0.0" }] },
        { type: "GIT", events: [{ introduced: "abc" }, { fixed: "def" }] },
      ],
      versions: ["8.3.3"],
    };
    expect(describeStatedVersions("osv", stated)).toEqual({
      affected: ["< 8.3.4", ">= 8.4.0, < 8.4.2", ">= 9.0.0, <= 9.0.3", ">= 10.0.0"],
      fixed: ["8.3.4", "8.4.2"],
    });
  });

  test("an OSV record with only a version list shows that list", () => {
    expect(describeStatedVersions("osv", { ranges: null, versions: ["1.0", "1.1"] })).toEqual({
      affected: ["1.0", "1.1"],
      fixed: [],
    });
  });

  test("CVE `lessThan` and changes to unaffected are fixes; `lessThanOrEqual` is not", () => {
    const stated = [
      { version: "0", lessThan: "2.4.58", status: "affected", versionType: "semver" },
      { version: "3.0", lessThanOrEqual: "3.2", status: "affected" },
      {
        version: "4.0",
        lessThan: "4.*",
        status: "affected",
        changes: [{ at: "4.1.2", status: "unaffected" }],
      },
      { version: "5.0", status: "affected" },
      { version: "2.4.58", status: "unaffected" },
      { version: "abc", lessThan: "def", status: "affected", versionType: "git" },
    ];
    expect(describeStatedVersions("cve-list", stated)).toEqual({
      affected: ["< 2.4.58", ">= 3.0, <= 3.2", ">= 4.0, < 4.*", "5.0"],
      fixed: ["2.4.58", "4.1.2"],
    });
  });

  test("CVE ranges marked unaffected from a version name that version as the fix", () => {
    const stated = [
      { version: "6.8", status: "affected" },
      { version: "0", lessThan: "6.8", status: "unaffected" },
      { version: "6.6.21", lessThanOrEqual: "6.6.*", status: "unaffected" },
      { version: "6.1.80", lessThanOrEqual: "6.1.*", status: "unaffected" },
      { version: "7.0", status: "unaffected" },
    ];
    expect(describeStatedVersions("cve-list", stated)).toEqual({
      affected: ["6.8"],
      fixed: ["6.6.21", "6.1.80"],
    });
  });

  test("a CVE range marked unaffected is no fix when the flaw came in after it", () => {
    // Unaffected before the flaw came in: 4.0 fixes nothing.
    expect(
      describeStatedVersions("cve-list", [
        { version: "4.0", lessThan: "4.2", status: "unaffected" },
        { version: "4.2", lessThan: "4.5", status: "affected" },
      ]),
    ).toEqual({ affected: [">= 4.2, < 4.5"], fixed: ["4.5"] });
    expect(
      describeStatedVersions("cve-list", [
        { version: "3.0", lessThanOrEqual: "3.9", status: "unaffected" },
        { version: "6.9", lessThanOrEqual: "*", status: "unaffected" },
      ]),
    ).toEqual({ affected: [], fixed: ["3.0", "6.9"] });
    // A fixed branch written with its end, below an affected one.
    expect(
      describeStatedVersions("cve-list", [
        { version: "2.4.5", lessThan: "2.5", status: "unaffected" },
        { version: "2.4", lessThan: "2.4.5", status: "affected" },
        { version: "2.5", lessThan: "2.5.3", status: "affected" },
      ]).fixed,
    ).toEqual(["2.4.5", "2.5.3"]);
  });

  test("NVD's range is affected only: its end is never called a fix", () => {
    expect(
      describeStatedVersions("nvd", {
        versionStartIncluding: "8.1.0",
        versionEndExcluding: "8.1.27",
      }),
    ).toEqual({ affected: [">= 8.1.0, < 8.1.27"], fixed: [] });
    expect(describeStatedVersions("nvd", {})).toEqual({ affected: [], fixed: [] });
  });

  test("Wordfence's affected keys and patched versions", () => {
    const stated = { affected: { "* - 3.30.2": { to_version: "3.30.2" } }, patched: ["3.30.3"] };
    expect(describeStatedVersions("wordfence", stated)).toEqual({
      affected: ["* - 3.30.2"],
      fixed: ["3.30.3"],
    });
  });

  test("other Sources' text is affected as published; other shapes show nothing", () => {
    expect(describeStatedVersions("github-advisories", "< 1.2.3")).toEqual({
      affected: ["< 1.2.3"],
      fixed: [],
    });
    expect(describeStatedVersions("github-advisories", null)).toEqual({ affected: [], fixed: [] });
    expect(describeStatedVersions("osv", "not osv")).toEqual({ affected: [], fixed: [] });
    expect(describeStatedVersions("cve-list", { not: "a list" })).toEqual({
      affected: [],
      fixed: [],
    });
  });

  test("keeps each version once, at most the limit, and drops over-long text", () => {
    const many = Array.from({ length: 30 }, (_, i) => `1.${i}`);
    const { fixed } = describeStatedVersions("wordfence", {
      patched: ["1.0", "1.0", "x".repeat(101), ...many],
    });
    expect(fixed).toHaveLength(STATED_VERSIONS_LIMIT);
    expect(fixed[0]).toBe("1.0");
    expect(fixed[1]).toBe("1.1");
  });
});
