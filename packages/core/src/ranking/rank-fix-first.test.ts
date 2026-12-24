import { expect, test } from "bun:test";
import { matchKey } from "../matching/match-advisory-to-products.ts";
import {
  compareFixFirst,
  epssForDisplay,
  type FixFirstSignals,
  fixFirstReasons,
  fixFirstTier,
  hasNetworkAttackVector,
  osvFixedVersions,
} from "./rank-fix-first.ts";

const none: FixFirstSignals = {
  exploitedAt: null,
  knownRansomwareUse: null,
  ssvcExploitation: null,
  ssvcAssessedAt: null,
  epss: null,
  hasExploitReference: false,
  severity: "unscored",
  cvssScore: null,
  cvssVector: null,
  publishedAt: null,
};
const signals = (s: Partial<FixFirstSignals>): FixFirstSignals => ({ ...none, ...s });
const epss = (score: number) => ({ score, scoreDate: "2026-12-19" });
const KEV = new Date("2026-11-03T00:00:00Z");

test.each([
  ["nothing at all", {}, 5],
  ["in KEV", { exploitedAt: KEV }, 1],
  ["in KEV beats every other signal", { exploitedAt: KEV, ssvcExploitation: "active" }, 1],
  ["SSVC active, not in KEV", { ssvcExploitation: "active", epss: epss(0.9) }, 2],
  ["SSVC poc", { ssvcExploitation: "poc" }, 3],
  ["SSVC none is no signal", { ssvcExploitation: "none" }, 5],
  ["EPSS at the threshold", { epss: epss(0.1) }, 3],
  ["EPSS just below the threshold", { epss: epss(0.0999) }, 5],
  ["an Exploit reference", { hasExploitReference: true }, 3],
  ["CVSS 9.0", { cvssScore: 9 }, 4],
  ["CVSS 8.9, local", { cvssScore: 8.9, cvssVector: "CVSS:3.1/AV:L/AC:L" }, 5],
  ["CVSS 7.0, network", { cvssScore: 7, cvssVector: "CVSS:3.1/AV:N/AC:L" }, 4],
  ["CVSS 6.9, network", { cvssScore: 6.9, cvssVector: "CVSS:3.1/AV:N/AC:L" }, 5],
  ["CVSS 7.5, no vector", { cvssScore: 7.5 }, 5],
] as const)("tier: %s", (_name, s, tier) => {
  expect(fixFirstTier(signals(s as Partial<FixFirstSignals>))).toBe(tier);
});

test("finds AV:N in CVSS 2, 3 and 4 vectors only as a whole metric", () => {
  expect(hasNetworkAttackVector("AV:N/AC:L/Au:N")).toBe(true);
  expect(hasNetworkAttackVector("CVSS:3.1/AV:N/AC:L")).toBe(true);
  expect(hasNetworkAttackVector("CVSS:4.0/AV:N/AC:L")).toBe(true);
  expect(hasNetworkAttackVector("CVSS:3.1/AV:A/AC:L")).toBe(false);
  expect(hasNetworkAttackVector(null)).toBe(false);
});

test("orders by tier, then EPSS, then CVSS, then newest, each missing value last", () => {
  const rows = {
    severeOld: signals({ cvssScore: 9.8, publishedAt: new Date("2020-01-01") }),
    severeNew: signals({ cvssScore: 9.8, publishedAt: new Date("2026-01-01") }),
    severeUndated: signals({ cvssScore: 9.8 }),
    severeLowerCvss: signals({ cvssScore: 9.1, publishedAt: new Date("2026-06-01") }),
    severeWithEpss: signals({ cvssScore: 9.0, epss: epss(0.05) }),
    likelyHigh: signals({ epss: epss(0.9) }),
    likelyNoEpss: signals({ hasExploitReference: true, cvssScore: 10 }),
    exploited: signals({ exploitedAt: KEV }),
    other: signals({}),
  };
  const order = Object.entries(rows)
    .sort(([, a], [, b]) => compareFixFirst(a, b))
    .map(([name]) => name);
  expect(order).toEqual([
    "exploited",
    "likelyHigh",
    "likelyNoEpss",
    "severeWithEpss",
    "severeNew",
    "severeOld",
    "severeUndated",
    "severeLowerCvss",
    "other",
  ]);
});

test("names every signal, and a missing EPSS or CVSS as missing, never zero", () => {
  expect(
    fixFirstReasons(
      signals({
        exploitedAt: KEV,
        knownRansomwareUse: true,
        ssvcExploitation: "active",
        ssvcAssessedAt: new Date("2026-11-01T10:00:00Z"),
        hasExploitReference: true,
        epss: epss(0.9412),
        severity: "critical",
        cvssScore: 9.8,
        cvssVector: "CVSS:3.1/AV:N/AC:L",
      }),
    ),
  ).toEqual([
    "Exploited (KEV, 2026-11-03)",
    "Known ransomware use (KEV)",
    "Exploitation reported (CISA SSVC, 2026-11-01)",
    "Exploit link in references",
    "EPSS 0.94 (2026-12-19)",
    "Critical 9.8, network",
  ]);
  expect(fixFirstReasons(signals({ ssvcExploitation: "poc" }))).toEqual([
    "Proof of concept (CISA SSVC)",
    "no EPSS score",
    "no CVSS score",
  ]);
  expect(fixFirstReasons(signals({ epss: epss(0.00123) }))).toEqual([
    "EPSS 0.0012 (2026-12-19)",
    "no CVSS score",
  ]);
});

test("names the versions OSV says fix the Product's packages, never a commit or another package's", () => {
  const laravel = { kind: "package", ecosystem: "Packagist", name: "laravel/framework" } as const;
  const osv = (ranges: unknown, identifier: unknown = laravel) => ({
    sourceId: "osv",
    identifier,
    versions: { ranges },
  });
  const affected = [
    osv([
      { type: "ECOSYSTEM", events: [{ introduced: "0" }, { fixed: "8.3.4" }] },
      { type: "GIT", events: [{ introduced: "0" }, { fixed: "a1b2c3d" }] },
    ]),
    osv([{ type: "SEMVER", events: [{ introduced: "8.2.0" }, { fixed: "8.2.17" }] }]),
    osv([{ type: "ECOSYSTEM", events: [{ fixed: "8.3.4" }] }]),
    // Another package's fix, a distro's build, NVD's ranges and bad shapes add nothing.
    osv([{ type: "ECOSYSTEM", events: [{ fixed: "2.1.0" }] }], { ...laravel, name: "other/pkg" }),
    osv([{ type: "ECOSYSTEM", events: [{ fixed: "8.3.4-1+deb12u1" }] }], {
      ...laravel,
      ecosystem: "Debian",
    }),
    { sourceId: "nvd", identifier: laravel, versions: { versionEndExcluding: "9.0" } },
    osv(null),
    osv("not ranges"),
  ];
  const keys = new Set([matchKey({ ...laravel, name: "Laravel/Framework" })]);
  expect(osvFixedVersions(affected, keys)).toEqual(["8.3.4", "8.2.17"]);
  expect(osvFixedVersions(affected, new Set())).toEqual([]);
  expect(osvFixedVersions([], keys)).toEqual([]);
  expect(osvFixedVersions({ not: "a list" }, keys)).toEqual([]);
  const events = Array.from({ length: 14 }, (_, n) => ({ fixed: `1.${n}` }));
  expect(osvFixedVersions([osv([{ type: "SEMVER", events }])], keys)).toHaveLength(14);
  expect(fixFirstReasons(signals({ osvFixedVersions: ["8.3.4", "8.2.17"] })).at(-1)).toBe(
    "Fixed in 8.3.4, 8.2.17 (OSV)",
  );
  expect(fixFirstReasons(signals({ osvFixedVersions: ["1", "2", "3", "4", "5"] })).at(-1)).toBe(
    "Fixed in 1, 2, 3 and 2 more (OSV)",
  );
  expect(fixFirstReasons(signals({ osvFixedVersions: [] }))).toEqual([
    "no EPSS score",
    "no CVSS score",
  ]);
});

test("EPSS is cut to two digits, never rounded up past the threshold or to 1", () => {
  // A tier 5 row must never read "EPSS 0.1", the tier 3 threshold.
  expect(fixFirstTier(signals({ epss: epss(0.0997) }))).toBe(5);
  expect(epssForDisplay(0.0997)).toBe(0.099);
  expect(epssForDisplay(0.997)).toBe(0.99);
  expect(epssForDisplay(0.1)).toBe(0.1);
  expect(epssForDisplay(0.29)).toBe(0.29);
  expect(epssForDisplay(0.94)).toBe(0.94);
  expect(epssForDisplay(0.12345)).toBe(0.12);
  expect(epssForDisplay(1)).toBe(1);
  expect(epssForDisplay(0)).toBe(0);
});
