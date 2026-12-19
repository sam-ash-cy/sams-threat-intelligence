import { describe, expect, test } from "bun:test";
import { cveIdsInLatestKevCatalog } from "./latest-kev-catalog.ts";

describe("cveIdsInLatestKevCatalog", () => {
  test.each([
    ["no list stored yet", undefined, []],
    ["null", null, []],
    ["the wrong shape", { cveIds: "CVE-2024-4577" }, []],
    ["missing fields", { cveIds: ["CVE-2024-4577"] }, []],
    [
      "a list, canonicalised, ignoring non-CVE IDs",
      {
        catalogVersion: "1",
        dateReleased: "2026-12-19",
        cveIds: ["cve-2024-4577", "GHSA-x7p5-p2c9-phvg", "junk"],
      },
      ["CVE-2024-4577"],
    ],
  ] as const)("%s", (_name, payload, expected) => {
    expect([...cveIdsInLatestKevCatalog(payload)]).toEqual([...expected]);
  });
});
