import { afterAll, beforeAll, expect, test } from "bun:test";
import { loadCatalog } from "../catalog/load-catalog-into-db.ts";
import { readCatalogFile } from "../catalog/read-catalog-file.ts";
import { schema } from "../index.ts";
import { registerSource } from "../sync/sync-state-store.ts";
import { createTestDb } from "../test-database.ts";
import { readWeeklyStats } from "./read-weekly-stats.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const TO = new Date("2026-12-19T12:00:00Z");
const daysAgo = (days: number) => new Date(TO.getTime() - days * 24 * 3600 * 1000);
const FEED = "feed:www.php.net/feed.atom";

/** 12 weekly counts, oldest first, from `{ weeksAgo: count }`. */
const weeks = (counts: Record<number, number> = {}) =>
  Array.from({ length: 12 }, (_, i) => counts[11 - i] ?? 0);

beforeAll(async () => {
  await loadCatalog(
    db,
    await readCatalogFile(`${import.meta.dir}/../../../../catalog/starter.yaml`),
  );
  const products = await db.select().from(schema.products);
  const productId = (slug: string) => products.find((p) => p.slug === slug)?.id ?? 0;
  const add = async (
    id: string,
    publishedAt: Date | null,
    matches: Record<string, "exact" | "name" | "possible">,
    extra: { severity?: "critical"; exploitedAt?: Date } = {},
  ) => {
    const [row] = await db
      .insert(schema.advisories)
      .values({ displayId: id, title: id, publishedAt, ...extra })
      .returning({ id: schema.advisories.id });
    for (const [slug, tier] of Object.entries(matches)) {
      await db
        .insert(schema.advisoryProducts)
        .values({ advisoryId: row?.id ?? 0, productId: productId(slug), tier });
    }
  };
  await add("today", daysAgo(0.5), { wordpress: "exact" }, { severity: "critical" });
  await add("six-days", daysAgo(6.9), { php: "name" });
  await add("exactly-a-week", daysAgo(7), { php: "exact" }, { exploitedAt: daysAgo(1) });
  await add("possible-only", daysAgo(1), { wordpress: "possible" });
  await add("unmatched", daysAgo(1), {});
  await add("unmatched-critical", daysAgo(2), {}, { severity: "critical" });
  await add("too-old", daysAgo(84), { php: "exact" });
  await add("oldest-week", daysAgo(83), { php: "exact" });
  await add("future", new Date(TO.getTime() + 1000), { php: "exact" });
  await add("undated", null, { php: "exact" });

  await registerSource(db, { id: FEED, route: "feed" });
  await db.insert(schema.bulletins).values([
    {
      productId: productId("php"),
      sourceId: FEED,
      externalId: "a",
      title: "a",
      url: "",
      publishedAt: daysAgo(2),
    },
    {
      productId: productId("php"),
      sourceId: FEED,
      externalId: "b",
      title: "b",
      url: "",
      publishedAt: daysAgo(20),
    },
  ]);
});

test("counts 12 weeks ending at `to`, oldest first, exact and name Matches only", async () => {
  expect(await readWeeklyStats(db, {}, TO)).toEqual({
    to: TO,
    // today and six-days; exactly-a-week falls in the week before; oldest-week is 83 days back.
    newAdvisories: weeks({ 0: 2, 1: 1, 11: 1 }),
    critical: weeks({ 0: 1 }),
    exploited: weeks({ 0: 1 }),
    bulletins: weeks({ 0: 1, 2: 1 }),
  });
});

test("limits every count to some Products or a Category", async () => {
  const php = await readWeeklyStats(db, { product: ["php"] }, TO);
  expect(php.newAdvisories).toEqual(weeks({ 0: 1, 1: 1, 11: 1 }));
  expect(php.critical).toEqual(weeks());
  expect(php.bulletins).toEqual(weeks({ 0: 1, 2: 1 }));

  const cms = await readWeeklyStats(db, { category: "cms" }, TO);
  expect(cms.newAdvisories).toEqual(weeks({ 0: 1 }));
  expect(cms.exploited).toEqual(weeks());
  expect(cms.bulletins).toEqual(weeks());

  const languages = await readWeeklyStats(db, { category: "languages-runtimes" }, TO);
  expect(languages.bulletins).toEqual(weeks({ 0: 1, 2: 1 }));
});

test("an advisory-filter Category counts the Advisories its filter passes, as its list does", async () => {
  await db.insert(schema.categories).values({
    slug: "critical-only",
    name: "Critical only",
    kind: "advisory-filter",
    filter: { severity: ["critical"] },
  });
  const all = await readWeeklyStats(db, { category: "critical-only" }, TO);
  expect(all.newAdvisories).toEqual(weeks({ 0: 2 }));
  expect(all.critical).toEqual(weeks({ 0: 2 }));

  const wordpress = { category: "critical-only", product: ["wordpress"] };
  expect((await readWeeklyStats(db, wordpress, TO)).newAdvisories).toEqual(weeks({ 0: 1 }));
});
