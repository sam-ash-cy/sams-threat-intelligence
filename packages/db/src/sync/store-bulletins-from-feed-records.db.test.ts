import { afterAll, beforeEach, expect, test } from "bun:test";
import type { FeedBulletinPayload } from "@sti/core";
import { aCatalog, aCategory, aProduct } from "@sti/testing";
import { asc, sql } from "drizzle-orm";
import { loadCatalog } from "../catalog/load-catalog-into-db.ts";
import { bulletins } from "../schema.ts";
import { createTestDb } from "../test-database.ts";
import { storeBulletinsFromFeedRecords } from "./store-bulletins-from-feed-records.ts";
import { storeSourceRecords } from "./store-source-records.ts";
import { registerSource } from "./sync-state-store.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const FEED = "https://www.php.net/releases/feed.php";
const SOURCE = "feed:www.php.net/releases/feed.php";
const NOW = new Date("2026-12-19T12:00:00Z");

beforeEach(async () => {
  await db.execute(sql`TRUNCATE sources, products, categories RESTART IDENTITY CASCADE`);
  await loadCatalog(db, aCatalog().withProduct(aProduct().named("PHP").withFeed(FEED)).build());
  await registerSource(db, { id: SOURCE, route: "feed" });
});

const payload = (overrides: Partial<FeedBulletinPayload> = {}): FeedBulletinPayload => ({
  productSlug: "php",
  feedUrl: FEED,
  title: "PHP 8.6.1 released!",
  url: "https://www.php.net/releases/8_6_1.php",
  summary: "There is a new PHP release in town!",
  publishedAt: "2026-12-17T00:00:00.000Z",
  aliases: [],
  ...overrides,
});

async function storeRecords(records: Array<[string, unknown]>, at = NOW) {
  await storeSourceRecords(
    db,
    SOURCE,
    records.map(([externalId, p]) => ({
      externalId,
      payload: p,
      payloadJson: JSON.stringify(p),
      modifiedAt: null,
    })),
    at,
  );
}

const bulletinRows = () => db.select().from(bulletins).orderBy(asc(bulletins.externalId));

test("builds one Bulletin per feed record, for the Product that lists the feed", async () => {
  await storeRecords([
    ["a", payload()],
    ["b", payload({ title: "PHP 8.5.14 released!", publishedAt: null, url: "" })],
    ["c", payload({ url: "https://www.php.net/a?utm_source=rss#x", aliases: ["CVE-2026-1234"] })],
  ]);
  expect(await storeBulletinsFromFeedRecords(db, SOURCE)).toEqual({ stored: 3, skipped: 0 });
  const rows = await bulletinRows();
  expect(rows).toHaveLength(3);
  expect(rows[0]).toMatchObject({
    productId: 1,
    sourceId: SOURCE,
    externalId: "a",
    title: "PHP 8.6.1 released!",
    url: "https://www.php.net/releases/8_6_1.php",
    summary: "There is a new PHP release in town!",
    publishedAt: new Date("2026-12-17T00:00:00Z"),
    aliases: [],
    linkKey: "https://www.php.net/releases/8_6_1.php",
  });
  expect(rows[1]).toMatchObject({ publishedAt: null, url: "", linkKey: "" });
  // Its CVEs let the Advisory gather it; its link key drops tracking.
  expect(rows[2]).toMatchObject({ aliases: ["CVE-2026-1234"], linkKey: "https://www.php.net/a" });
});

test("is safe to repeat: updates changed text and keeps when it was first seen", async () => {
  await storeRecords([["a", payload()]]);
  await storeBulletinsFromFeedRecords(db, SOURCE);
  const [before] = await bulletinRows();
  await storeRecords([["a", payload({ title: "PHP 8.6.1 released (corrected)" })]]);
  expect(await storeBulletinsFromFeedRecords(db, SOURCE)).toEqual({ stored: 1, skipped: 0 });
  const rows = await bulletinRows();
  expect(rows).toHaveLength(1);
  expect(rows[0]?.title).toBe("PHP 8.6.1 released (corrected)");
  expect(rows[0]?.id).toBe(before?.id ?? -1);
  expect(rows[0]?.firstSeenAt).toEqual(before?.firstSeenAt ?? new Date(0));
});

test("writes only the Bulletins that changed", async () => {
  // Postgres gives a row a new xmin each time it is written.
  const writes = async () =>
    db
      .select({ id: bulletins.externalId, xmin: sql<string>`${bulletins}.xmin::text` })
      .from(bulletins)
      .orderBy(asc(bulletins.externalId));
  await storeRecords([
    ["same", payload()],
    // Null and empty values must count as unchanged too.
    ["same-undated", payload({ publishedAt: null, url: "" })],
    ["edited", payload({ aliases: ["CVE-2026-1"] })],
  ]);
  await storeBulletinsFromFeedRecords(db, SOURCE);
  const [edited, ...unchanged] = await writes();
  await storeRecords([["edited", payload({ aliases: ["CVE-2026-1", "CVE-2026-2"] })]]);
  expect(await storeBulletinsFromFeedRecords(db, SOURCE)).toEqual({ stored: 3, skipped: 0 });
  const [editedAfter, ...unchangedAfter] = await writes();
  expect(unchangedAfter).toEqual(unchanged);
  expect(editedAfter?.xmin).not.toBe(edited?.xmin as string);
  expect((await bulletinRows())[0]?.aliases).toEqual(["CVE-2026-1", "CVE-2026-2"]);
});

test("stores nothing for a feed that has left the Catalog, or without records", async () => {
  expect(await storeBulletinsFromFeedRecords(db, SOURCE)).toEqual({ stored: 0, skipped: 0 });
  await storeRecords([["gone", payload()]]);
  await loadCatalog(db, aCatalog().withProduct(aProduct().named("PHP")).build());
  expect(await storeBulletinsFromFeedRecords(db, SOURCE)).toEqual({ stored: 0, skipped: 1 });
  expect(await bulletinRows()).toEqual([]);
});

test("refuses a record that is not a Bulletin payload", async () => {
  await storeRecords([["odd", { title: "<b>not ours</b>" }]]);
  await expect(storeBulletinsFromFeedRecords(db, SOURCE)).rejects.toThrow();
});

test("a feed moved to a Category takes its items along without a new fetch", async () => {
  await storeRecords([["old", payload()]]);
  await storeBulletinsFromFeedRecords(db, SOURCE);
  const moved = aCatalog()
    .withProduct(aProduct().named("PHP"))
    .withCategory(
      aCategory()
        .named("News")
        .ofKind("feed")
        .withFeeds({ url: FEED, publisher: "PHP", publisherKind: "project", terms: null }),
    )
    .build();
  await loadCatalog(db, moved);
  expect(await storeBulletinsFromFeedRecords(db, SOURCE)).toEqual({ stored: 1, skipped: 0 });
  expect(await bulletinRows()).toMatchObject([{ externalId: "old", productId: null }]);
});

test("posts a feed gives one generic title stay apart by their advisory ID", async () => {
  const title = "Heap-based buffer overflow";
  await storeRecords([
    ["x", payload({ title, url: "https://fortiguard.fortinet.com/psirt/FG-IR-26-204" })],
    ["y", payload({ title, url: "https://fortiguard.fortinet.com/psirt/FG-IR-26-211" })],
  ]);
  await storeBulletinsFromFeedRecords(db, SOURCE);
  expect((await bulletinRows()).map((r) => r.title)).toEqual([
    "FG-IR-26-204: Heap-based buffer overflow",
    "FG-IR-26-211: Heap-based buffer overflow",
  ]);
});
