import { expect, test } from "bun:test";
import { findAliasesInText, MAX_ALIASES_PER_BULLETIN } from "./find-aliases-in-text.ts";

test("finds CVE, GHSA and PKSA IDs once each, in canonical case", () => {
  expect(
    findAliasesInText(
      "Fixes cve-2026-41001 and CVE-2026-41001, GHSA-78FX-H6XR-VCH4, PKSA-abcd-efgh-1234.",
    ),
  ).toEqual(["CVE-2026-41001", "GHSA-78fx-h6xr-vch4", "PKSA-abcd-efgh-1234"]);
});

test("ignores look-alikes", () => {
  expect(findAliasesInText("XCVE-2026-1 CVE-26-12345 GHSA-1234")).toEqual([]);
});

test("stops at the limit", () => {
  const many = Array.from({ length: 80 }, (_, i) => `CVE-2026-${10000 + i}`).join(" ");
  expect(findAliasesInText(many)).toHaveLength(MAX_ALIASES_PER_BULLETIN);
});
