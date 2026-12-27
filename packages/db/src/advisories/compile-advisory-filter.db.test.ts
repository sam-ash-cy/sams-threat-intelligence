import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { type AdvisoryFilter, advisoryFilterSchema } from "@sti/core";
import { readCategoryPage } from "../catalog/read-catalog-pages.ts";
import { schema } from "../index.ts";
import type { Database } from "../open-db.ts";
import { storeEpssScores } from "../sync/store-epss-scores.ts";
import { createTestDb } from "../test-database.ts";
import { readAdvisoryList } from "./read-advisory-list.ts";

/**
 * Every Advisory-filter field against a seeded database: each
 * Advisory below passes exactly the fields its name says, so each filter
 * must return exactly those, through the list and the Category page count.
 */

const handle = await createTestDb();
const db: Database = handle.db;
afterAll(() => handle.close());

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();

/** Display ID, then the columns that make it pass its fields. */
const SEEDED: [string, Partial<typeof schema.advisories.$inferInsert>][] = [
  ["CVE-2026-0001", { severity: "critical", publishedAt: new Date(now - 1 * DAY) }],
  [
    "CVE-2026-0002",
    {
      severity: "high",
      exploitedAt: new Date(now - 5 * DAY),
      kevRansomwareUse: true,
      cvssVector: "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H",
      publishedAt: new Date(now - 100 * DAY),
    },
  ],
  [
    "CVE-2026-0003",
    {
      severity: "medium",
      exploitedAt: new Date(now - 5 * DAY),
      kevRansomwareUse: false,
      hasExploitReference: true,
      cvssVector: "AV:L/AC:L/Au:N/C:P/I:P/A:P",
      publishedAt: new Date(now - 200 * DAY),
    },
  ],
  [
    "GHSA-aaaa-bbbb-cccc",
    {
      severity: "low",
      cvssVector: "CVSS:4.0/AV:P/AC:L/AT:N/PR:N/UI:N",
      affected: [{ identifier: { kind: "package", ecosystem: "npm", name: "left-pad" } }],
      publishedAt: new Date(now - 300 * DAY),
    },
  ],
  [
    "MAL-2026-0001",
    { affected: [{ identifier: { kind: "package", ecosystem: "PyPI", name: "evil" } }] },
  ],
];

beforeAll(async () => {
  const ids = new Map<string, number>();
  for (const [displayId, values] of SEEDED) {
    const [row] = await db
      .insert(schema.advisories)
      .values({ displayId, title: displayId, ...values })
      .returning({ id: schema.advisories.id });
    ids.set(displayId, row?.id ?? 0);
    await db.insert(schema.aliases).values({
      alias: displayId,
      advisoryId: row?.id ?? 0,
      kind: displayId.startsWith("CVE-") ? "CVE" : "OTHER",
    });
  }
  const id = (displayId: string) => ids.get(displayId) ?? 0;
  // The GHSA is also CVE-2026-0004, which has the EPSS score.
  await db
    .insert(schema.aliases)
    .values({ alias: "CVE-2026-0004", advisoryId: id("GHSA-aaaa-bbbb-cccc"), kind: "CVE" });
  // One label on a display ID, one on the GHSA's CVE Alias.
  await db.insert(schema.zeroDayLabels).values(
    ["CVE-2026-0003", "CVE-2026-0004"].map((advisoryDisplayId) => ({
      advisoryDisplayId,
      proofUrl: "https://example.com/statement",
      statedBy: "CISA",
      statedOn: "2026-12-01",
    })),
  );
  await db.insert(schema.advisoryWeaknesses).values([
    { advisoryId: id("CVE-2026-0001"), cweId: "CWE-89", sources: ["nvd"] },
    { advisoryId: id("CVE-2026-0002"), cweId: "CWE-79", sources: ["nvd"] },
    { advisoryId: id("CVE-2026-0003"), cweId: "CWE-22", sources: ["nvd"] },
  ]);
  await db.insert(schema.capecEntries).values([
    { id: "CAPEC-66", name: "SQL Injection", description: "", cweIds: ["CWE-89", "CWE-1286"] },
    { id: "CAPEC-63", name: "XSS", description: "", cweIds: ["CWE-79"] },
  ]);
  await storeEpssScores(db, [
    {
      cveId: "CVE-2026-0002",
      score: 0.2,
      percentile: 0.9,
      scoreDate: "2026-12-22",
      modelVersion: "v1",
    },
    {
      cveId: "CVE-2026-0004",
      score: 0.8,
      percentile: 0.99,
      scoreDate: "2026-12-22",
      modelVersion: "v1",
    },
  ]);
});

let categoryCount = 0;
/** The Advisories an advisory-filter Category with `filter` lists, and its page's count. */
async function passing(filter: AdvisoryFilter) {
  const slug = `filter-${categoryCount++}`;
  await db.insert(schema.categories).values({
    slug,
    name: slug,
    kind: "advisory-filter",
    filter: advisoryFilterSchema.parse(filter),
  });
  const { items } = await readAdvisoryList(db, { category: slug, limit: 50 });
  const page = await readCategoryPage(db, slug);
  expect(page?.advisoryCount).toBe(items.length);
  return items.map((a) => a.id);
}

describe("advisoryFilterCondition: every field", () => {
  test.each<[string, AdvisoryFilter, string[]]>([
    ["cwe", { cwe: [89, 79] }, ["CVE-2026-0001", "CVE-2026-0002"]],
    ["capec, through its CWEs", { capec: [66] }, ["CVE-2026-0001"]],
    ["severity", { severity: ["critical", "low"] }, ["CVE-2026-0001", "GHSA-aaaa-bbbb-cccc"]],
    ["exploited", { exploited: true }, ["CVE-2026-0002", "CVE-2026-0003"]],
    ["ransomwareUse", { ransomwareUse: true }, ["CVE-2026-0002"]],
    ["epssAtLeast, through any CVE Alias", { epssAtLeast: 0.5 }, ["GHSA-aaaa-bbbb-cccc"]],
    [
      "attackVector, CVSS 2 to 4",
      { attackVector: ["network", "local"] },
      ["CVE-2026-0002", "CVE-2026-0003"],
    ],
    ["attackVector physical", { attackVector: ["physical"] }, ["GHSA-aaaa-bbbb-cccc"]],
    ["exploitReference", { exploitReference: true }, ["CVE-2026-0003"]],
    ["maliciousPackage", { maliciousPackage: true }, ["MAL-2026-0001"]],
    [
      "zeroDay, by display ID or any Alias",
      { zeroDay: true },
      ["CVE-2026-0003", "GHSA-aaaa-bbbb-cccc"],
    ],
    ["ecosystem", { ecosystem: ["npm", "PyPI"] }, ["GHSA-aaaa-bbbb-cccc", "MAL-2026-0001"]],
    ["publishedWithinDays", { publishedWithinDays: 150 }, ["CVE-2026-0001", "CVE-2026-0002"]],
    ["all clauses must hold", { exploited: true, attackVector: ["network"] }, ["CVE-2026-0002"]],
  ])("%s", async (_, filter, expected) => {
    expect(await passing(filter)).toEqual(expected);
  });

  test("lists every Advisory passing, not only those Matched to the Catalog, newest first", async () => {
    expect(await passing({ severity: ["critical", "high", "medium", "low"] })).toEqual([
      "CVE-2026-0001",
      "CVE-2026-0002",
      "CVE-2026-0003",
      "GHSA-aaaa-bbbb-cccc",
    ]);
  });

  test("a value is bound, never SQL", async () => {
    const filter = { ecosystem: ["npm"] } as AdvisoryFilter;
    // Bypassing the schema, a hostile value is still only a value.
    const hostile = { ecosystem: ["npm'); DROP TABLE advisories; --"] } as AdvisoryFilter;
    await db
      .insert(schema.categories)
      .values({ slug: "hostile", name: "hostile", kind: "advisory-filter", filter: hostile });
    expect((await readAdvisoryList(db, { category: "hostile", limit: 50 })).items).toEqual([]);
    expect(await passing(filter)).toEqual(["GHSA-aaaa-bbbb-cccc"]);
  });
});

describe("the list's severity counts", () => {
  test("come from shareCounts when given, so a later page reuses the first page's", async () => {
    let asked = 0;
    const list = await readAdvisoryList(
      db,
      { limit: 1, severity: ["high"] },
      {
        shareCounts: async () => {
          asked += 1;
          return [{ severity: "high", n: 7 }];
        },
      },
    );
    expect(asked).toBe(1);
    expect(list.total).toBe(7);
    expect(list.bySeverity.high).toBe(7);
  });

  test("are a real Promise, so a shared result is not read again each time it is awaited", async () => {
    let count: Promise<unknown> | undefined;
    await readAdvisoryList(
      db,
      { limit: 1 },
      {
        shareCounts: (read) => {
          count = read();
          return read();
        },
      },
    );
    expect(count).toBeInstanceOf(Promise);
  });
});
