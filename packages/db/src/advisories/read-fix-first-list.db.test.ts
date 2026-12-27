import { afterAll, beforeAll, expect, test } from "bun:test";
import { compareFixFirst, type FixFirstSignals, type SsvcExploitation } from "@sti/core";
import { loadCatalog } from "../catalog/load-catalog-into-db.ts";
import { readCatalogFile } from "../catalog/read-catalog-file.ts";
import { schema } from "../index.ts";
import { storeEpssScores } from "../sync/store-epss-scores.ts";
import { createTestDb } from "../test-database.ts";
import { readFixFirstList } from "./read-fix-first-list.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

interface Seed {
  id: string;
  matches: Record<string, "exact" | "name" | "possible">;
  exploitedAt?: Date;
  ssvc?: SsvcExploitation;
  epss?: number;
  exploitLink?: boolean;
  cvss?: number;
  vector?: string;
  publishedAt?: Date;
  /** A version OSV says fixes it. */
  osvFixed?: string;
}

/** Every tier, and ties broken by EPSS, CVSS and date, with missing values among them. */
const SEEDS: Seed[] = [
  { id: "CVE-2026-0001", matches: { wordpress: "exact" }, cvss: 9.8 },
  { id: "CVE-2026-0002", matches: { wordpress: "exact" }, exploitedAt: new Date("2026-11-03") },
  { id: "CVE-2026-0003", matches: { wordpress: "name" }, ssvc: "active", epss: 0.02 },
  { id: "CVE-2026-0004", matches: { wordpress: "exact" }, epss: 0.5 },
  { id: "CVE-2026-0005", matches: { wordpress: "exact" }, ssvc: "poc", cvss: 5 },
  { id: "CVE-2026-0006", matches: { wordpress: "exact" }, exploitLink: true, epss: 0.01 },
  {
    id: "CVE-2026-0007",
    matches: { wordpress: "exact" },
    cvss: 7.5,
    vector: "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:N/A:N",
    publishedAt: new Date("2026-12-01"),
  },
  {
    id: "CVE-2026-0008",
    matches: { wordpress: "exact" },
    cvss: 7.5,
    vector: "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:N/A:N",
    publishedAt: new Date("2025-12-01"),
  },
  { id: "CVE-2026-0009", matches: { wordpress: "exact" }, cvss: 7.5, vector: "CVSS:3.1/AV:L" },
  { id: "CVE-2026-0010", matches: { wordpress: "exact" }, epss: 0.09 },
  { id: "CVE-2026-0011", matches: { wordpress: "exact" } },
  {
    id: "CVE-2026-0012",
    matches: { drupal: "exact" },
    exploitedAt: new Date("2026-10-01"),
    publishedAt: new Date("2026-09-01"),
  },
  { id: "CVE-2026-0013", matches: { wordpress: "possible" }, exploitedAt: new Date("2026-09-01") },
  { id: "CVE-2026-0014", matches: { wordpress: "possible" }, cvss: 9.1 },
  // A possible Match beside an exact one ranks with the exact ones only.
  { id: "CVE-2026-0015", matches: { wordpress: "exact", php: "possible" }, cvss: 4 },
  { id: "CVE-2026-0016", matches: { php: "exact" }, cvss: 10 },
  { id: "CVE-2026-0018", matches: { laravel: "exact" }, cvss: 10, osvFixed: "11.0.3" },
  // Matched to nothing in the Catalog: nothing to fix here, even when a filter passes it.
  { id: "CVE-2026-0017", matches: {}, exploitedAt: new Date("2026-12-01") },
];

const signalsOf = (s: Seed): FixFirstSignals => ({
  exploitedAt: s.exploitedAt ?? null,
  knownRansomwareUse: null,
  ssvcExploitation: s.ssvc ?? null,
  ssvcAssessedAt: null,
  epss: s.epss === undefined ? null : { score: s.epss, scoreDate: "2026-12-19" },
  hasExploitReference: s.exploitLink ?? false,
  severity: "unscored",
  cvssScore: s.cvss ?? null,
  cvssVector: s.vector ?? null,
  publishedAt: s.publishedAt ?? null,
});

/** The order `compareFixFirst` gives the seeds that match `keep`. */
const expectedOrder = (keep: (s: Seed) => boolean) =>
  SEEDS.filter(keep)
    .sort((a, b) => compareFixFirst(signalsOf(a), signalsOf(b)))
    .map((s) => s.id);
const sure = (slugs: string[]) => (s: Seed) =>
  slugs.some((slug) => s.matches[slug] === "exact" || s.matches[slug] === "name");

beforeAll(async () => {
  await loadCatalog(
    db,
    await readCatalogFile(`${import.meta.dir}/../../../../catalog/starter.yaml`),
  );
  const products = await db.select().from(schema.products);
  for (const s of SEEDS) {
    const [row] = await db
      .insert(schema.advisories)
      .values({
        displayId: s.id,
        title: s.id,
        exploitedAt: s.exploitedAt ?? null,
        hasExploitReference: s.exploitLink ?? false,
        cvssScore: s.cvss === undefined ? null : String(s.cvss),
        cvssVector: s.vector ?? null,
        publishedAt: s.publishedAt ?? null,
        affected:
          s.osvFixed === undefined
            ? []
            : [
                {
                  sourceId: "osv",
                  identifier: {
                    kind: "package",
                    ecosystem: "Packagist",
                    name: "laravel/framework",
                  },
                  versions: { ranges: [{ type: "ECOSYSTEM", events: [{ fixed: s.osvFixed }] }] },
                },
                // Another package's fix is not Laravel's.
                {
                  sourceId: "osv",
                  identifier: { kind: "package", ecosystem: "npm", name: "left-pad" },
                  versions: { ranges: [{ type: "ECOSYSTEM", events: [{ fixed: "9.9.9" }] }] },
                },
              ],
      })
      .returning({ id: schema.advisories.id });
    const advisoryId = row?.id ?? 0;
    await db.insert(schema.aliases).values({ alias: s.id, advisoryId, kind: "CVE" });
    if (s.ssvc !== undefined)
      await db.insert(schema.advisorySsvc).values({ advisoryId, exploitation: s.ssvc });
    if (s.epss !== undefined)
      await storeEpssScores(db, [
        {
          cveId: s.id,
          score: s.epss,
          percentile: 0.5,
          scoreDate: "2026-12-19",
          modelVersion: "v2025.03.14",
        },
      ]);
    for (const [slug, tier] of Object.entries(s.matches)) {
      const productId = products.find((p) => p.slug === slug)?.id ?? 0;
      await db.insert(schema.advisoryProducts).values({ advisoryId, productId, tier });
    }
  }
  await db.insert(schema.categories).values({
    slug: "exploited-now",
    name: "Exploited now",
    kind: "advisory-filter",
    filter: { exploited: true },
  });
});

test("ranks a Product's sure Matches in the order compareFixFirst gives", async () => {
  const list = await readFixFirstList(db, { product: ["wordpress"], limit: 100 });
  expect(list.method).toBe("fix-first-1");
  expect(list.items.map((i) => i.id)).toEqual(expectedOrder(sure(["wordpress"])));
  expect(list.items.map((i) => i.tier)).toEqual([1, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 5]);
  expect(list.items[0]).toMatchObject({
    id: "CVE-2026-0002",
    tierLabel: "Exploited",
    reasons: ["Exploited (KEV, 2026-11-03)", "no EPSS score", "no CVSS score"],
    products: [{ slug: "wordpress", name: "WordPress", tier: "exact" }],
  });
  expect(list.possible.map((i) => i.id)).toEqual(["CVE-2026-0013", "CVE-2026-0014"]);
});

test("applies the limit after ranking", async () => {
  const list = await readFixFirstList(db, { product: ["wordpress"], limit: 2 });
  expect(list.items.map((i) => i.id)).toEqual(expectedOrder(sure(["wordpress"])).slice(0, 2));
});

test("pages by offset and counts every ranked row, in all and by tier", async () => {
  const order = expectedOrder(sure(["wordpress"]));
  const page = await readFixFirstList(db, { product: ["wordpress"], limit: 5, offset: 5 });
  expect(page.items.map((i) => i.id)).toEqual(order.slice(5, 10));
  expect(page.total).toBe(order.length);
  expect(page.tierCounts).toEqual([1, 1, 3, 3, 4]);
  expect(page.possibleTotal).toBe(2);
  const possible = await readFixFirstList(db, {
    product: ["wordpress"],
    limit: 1,
    possibleOffset: 1,
  });
  expect(possible.possible.map((i) => i.id)).toEqual(["CVE-2026-0014"]);
});

test("a page past the end still counts every ranked row", async () => {
  const page = await readFixFirstList(db, { product: ["wordpress"], limit: 5, offset: 500 });
  expect(page.items).toEqual([]);
  expect(page.total).toBe(expectedOrder(sure(["wordpress"])).length);
  expect(page.tierCounts).toEqual([1, 1, 3, 3, 4]);
});

test("ranks over a Category's Products and over a Following list of Products and Vendors", async () => {
  const cms = await readFixFirstList(db, { category: "cms", limit: 100 });
  expect(cms.items.map((i) => i.id)).toEqual(expectedOrder(sure(["wordpress", "drupal"])));
  const following = await readFixFirstList(db, {
    product: ["php"],
    vendor: ["drupal"],
    limit: 100,
  });
  expect(following.items.map((i) => i.id)).toEqual(["CVE-2026-0012", "CVE-2026-0016"]);
  expect(following.possible.map((i) => i.id)).toEqual(["CVE-2026-0015"]);
});

test("names the version OSV says fixes the Product's package among the reasons", async () => {
  const list = await readFixFirstList(db, { product: ["laravel"], limit: 100 });
  expect(list.items.find((i) => i.id === "CVE-2026-0018")?.reasons).toEqual([
    "no EPSS score",
    "Unscored 10.0",
    "Fixed in 11.0.3 (OSV)",
  ]);
});

test("ranks an advisory-filter Category's Advisories that are Matched to the Catalog", async () => {
  const exploited = (s: Seed) => s.exploitedAt !== undefined;
  const all = await readFixFirstList(db, { category: "exploited-now", limit: 100 });
  expect(all.items.map((i) => i.id)).toEqual(
    expectedOrder((s) => exploited(s) && sure(["wordpress", "drupal", "php"])(s)),
  );
  expect(all.possible.map((i) => i.id)).toEqual(["CVE-2026-0013"]);
  const drupal = await readFixFirstList(db, {
    category: "exploited-now",
    product: ["drupal"],
    limit: 100,
  });
  expect(drupal.items.map((i) => i.id)).toEqual(["CVE-2026-0012"]);
  expect(drupal.possible).toEqual([]);
});

test("severity, exploited and published filters narrow the set and keep its order", async () => {
  const base = { product: ["wordpress"], limit: 100 };
  const exploited = await readFixFirstList(db, { ...base, exploited: true });
  expect(exploited.items.map((i) => i.id)).toEqual(["CVE-2026-0002"]);
  expect(exploited.possible.map((i) => i.id)).toEqual(["CVE-2026-0013"]);
  const notExploited = await readFixFirstList(db, { ...base, exploited: false });
  expect(notExploited.items.map((i) => i.id)).toEqual(
    expectedOrder((s) => sure(["wordpress"])(s) && s.exploitedAt === undefined),
  );
  const recent = await readFixFirstList(db, {
    ...base,
    publishedFrom: new Date("2026-06-01"),
    publishedTo: new Date("2026-12-31"),
  });
  expect(recent.items.map((i) => i.id)).toEqual(["CVE-2026-0007"]);
  expect(recent.tierCounts).toEqual([0, 0, 0, 1, 0]);
  // Every seed is stored unscored.
  expect((await readFixFirstList(db, { ...base, severity: ["critical"] })).total).toBe(0);
  expect(
    (await readFixFirstList(db, { ...base, severity: ["unscored"] })).items.map((i) => i.id),
  ).toEqual(expectedOrder(sure(["wordpress"])));
});
