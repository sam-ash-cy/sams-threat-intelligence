import { expect, test } from "bun:test";
import { advisoryFilterSchema, describeAdvisoryFilter } from "./advisory-filter.ts";

const ok = (filter: unknown) => advisoryFilterSchema.safeParse(filter).success;

test("accepts every field with its own kind of value", () => {
  expect(
    ok({
      cwe: [89],
      capec: [66],
      severity: ["critical"],
      exploited: true,
      ransomwareUse: true,
      epssAtLeast: 0.5,
      attackVector: ["network"],
      exploitReference: true,
    }),
  ).toBe(true);
  expect(ok({ maliciousPackage: true, ecosystem: ["npm", "PyPI"], publishedWithinDays: 30 })).toBe(
    true,
  );
});

test("refuses unknown fields, wrong values, empty filters and SQL", () => {
  for (const bad of [
    {},
    { zeroDay: false },
    { sql: "1=1" },
    { cwe: ["89 OR 1=1"] },
    { cwe: [] },
    { severity: ["unscored"] },
    { exploited: false },
    { epssAtLeast: 1.5 },
    { attackVector: ["wifi"] },
    { ecosystem: ["npm'; --"] },
    { ecosystem: ["Debian:12"] },
    { ecosystem: ["NPM"] },
    { publishedWithinDays: 3651 },
  ]) {
    expect(ok(bad), JSON.stringify(bad)).toBe(false);
  }
});

test("caps a filter at 8 clauses and 50 values", () => {
  expect(ok({ cwe: Array.from({ length: 50 }, (_, i) => i + 1) })).toBe(true);
  expect(ok({ cwe: Array.from({ length: 49 }, (_, i) => i + 1), capec: [1, 2] })).toBe(false);
  expect(
    ok({
      cwe: [1],
      capec: [1],
      severity: ["low"],
      exploited: true,
      ransomwareUse: true,
      epssAtLeast: 0.1,
      attackVector: ["local"],
      exploitReference: true,
      maliciousPackage: true,
    }),
  ).toBe(false);
});

test("says the rule in words, no more precisely than it is", () => {
  expect(describeAdvisoryFilter({ cwe: [94, 77, 78, 502], attackVector: ["network"] })).toBe(
    "CWE-94, 77, 78 or 502, reachable over the network",
  );
  expect(describeAdvisoryFilter({ severity: ["critical"], exploited: true })).toBe(
    "critical severity, Known Exploited (CISA KEV)",
  );
  expect(describeAdvisoryFilter({ capec: [66], publishedWithinDays: 1 })).toBe(
    "a CWE of CAPEC-66, published in the last 1 day",
  );
  expect(describeAdvisoryFilter({ zeroDay: true })).toBe(
    "exploited before a fix was out, as the vendor or CISA stated, labelled by hand",
  );
});
