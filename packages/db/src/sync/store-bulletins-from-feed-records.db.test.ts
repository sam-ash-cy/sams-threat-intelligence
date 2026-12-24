import { afterAll, beforeEach, expect, test } from "bun:test";
import type { FeedBulletinPayload } from "@sti/core";
import { aCatalog, aProduct } from "@sti/testing";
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
  // Its CVEs let the Advisory gather it; its link key drops tracking (ADR-0042).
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

test("skips records whose Product has left the Catalog, and does nothing without records", async () => {
  expect(await storeBulletinsFromFeedRecords(db, SOURCE)).toEqual({ stored: 0, skipped: 0 });
  await storeRecords([["gone", payload({ productSlug: "removed-product" })]]);
  expect(await storeBulletinsFromFeedRecords(db, SOURCE)).toEqual({ stored: 0, skipped: 1 });
  expect(await bulletinRows()).toEqual([]);
});

test("refuses a record that is not a Bulletin payload", async () => {
  await storeRecords([["odd", { title: "<b>not ours</b>" }]]);
  await expect(storeBulletinsFromFeedRecords(db, SOURCE)).rejects.toThrow();
});

test("a record from a feed Categories own becomes a Bulletin with no Product (ADR-0042)", async () => {
  await storeRecords([["n", payload({ productSlug: null, title: "CISA news" })]]);
  expect(await storeBulletinsFromFeedRecords(db, SOURCE)).toEqual({ stored: 1, skipped: 0 });
  expect(await bulletinRows()).toMatchObject([{ productId: null, title: "CISA news" }]);
});

test("a feed moved from a Product to a Category takes its older items along (ADR-0042)", async () => {
  await storeRecords([["old", payload()]], new Date("2026-12-01T00:00:00Z"));
  await storeRecords([["new", payload({ productSlug: null, title: "Now a Category's" })]]);
  expect(await storeBulletinsFromFeedRecords(db, SOURCE)).toEqual({ stored: 2, skipped: 0 });
  expect((await bulletinRows()).map((b) => [b.externalId, b.productId])).toEqual([
    ["new", null],
    ["old", null],
  ]);
});
