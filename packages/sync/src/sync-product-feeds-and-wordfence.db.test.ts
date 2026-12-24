import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import {
  createProductFeedSource,
  Secret,
  type SyncClock,
  WORDFENCE_PRODUCTION_FEED_URL,
  wordfenceSource,
} from "@sti/core";
import { loadCatalog, schema } from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import {
  aCatalog,
  aCategory,
  aProduct,
  createFakeFetch,
  type FakeRoute,
  fakeResolveHostAddresses,
  jsonResponse,
  wordpressPlugin,
} from "@sti/testing";
import { asc, eq, sql } from "drizzle-orm";
import { createSyncRunner } from "./create-sync-runner.ts";
import { readSourcesToRun } from "./read-sources-to-run.ts";

/**
 * The feed and Wordfence Sources through the real runner and database
 * (ADR-0012, ADR-0010): Bulletins stored for the right Product, health and
 * ETag saved, and Wordfence skipped without a key.
 */

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const NOW = new Date("2026-12-19T12:00:00Z");
const WP_FEED = "https://wordpress.org/news/category/security/feed/";
const FEEDS_DIR = `${import.meta.dir}/../../core/src/sources/adapters/product-feeds/fixtures`;
const WORDFENCE_DIR = `${import.meta.dir}/../../core/src/sources/adapters/wordfence/fixtures`;
const wordpressFeed = createProductFeedSource({ productSlug: "wordpress", url: WP_FEED });

beforeEach(async () => {
  await db.execute(sql`TRUNCATE sources, products, categories RESTART IDENTITY CASCADE`);
  await loadCatalog(
    db,
    aCatalog()
      .withProduct(
        aProduct().named("WordPress").withFeed(WP_FEED),
        aProduct().named("Elementor").withIdentifier(wordpressPlugin("elementor")),
      )
      .build(),
  );
});

const clock: SyncClock = { now: () => NOW, sleep: async () => {} };

function runnerFor(routes: Record<string, FakeRoute>, keys = new Map<string, Secret>()) {
  const { fetch, calls } = createFakeFetch(routes);
  const runner = createSyncRunner({
    db,
    fetch,
    resolveHostAddresses: fakeResolveHostAddresses(),
    clock,
    keys,
    settings: { retry: { maxRetries: 0, baseDelayMs: 1, maxRetryWaitMs: 1_000 } },
  });
  return { runner, calls };
}

const health = async (sourceId: string) =>
  (await db.select().from(schema.syncCursors).where(eq(schema.syncCursors.sourceId, sourceId)))[0];

describe("a feed Source", () => {
  test("stores its items as Source Records and as Bulletins of the Product that lists it", async () => {
    const body = await Bun.file(`${FEEDS_DIR}/wordpress-security-news.rss.xml`).text();
    const { runner } = runnerFor({
      [WP_FEED]: new Response(body, { headers: { etag: '"wp-1"' } }),
    });
    const outcome = await runner.runSource(wordpressFeed);
    expect(outcome).toMatchObject({ result: "succeeded", records: { inserted: 2 } });

    const rows = await db
      .select({
        product: schema.products.slug,
        title: schema.bulletins.title,
        url: schema.bulletins.url,
      })
      .from(schema.bulletins)
      .innerJoin(schema.products, eq(schema.products.id, schema.bulletins.productId))
      .orderBy(asc(schema.bulletins.publishedAt));
    expect(rows).toEqual([
      {
        product: "wordpress",
        title: "WordPress 6.9.4 Maintenance and Security Release",
        url: "https://wordpress.org/news/2026/09/wordpress-6-9-4/",
      },
      {
        product: "wordpress",
        title: "WordPress 7.0.2 Security Release",
        url: "https://wordpress.org/news/2026/12/wordpress-7-0-2-security-release/",
      },
    ]);
    expect(await health(wordpressFeed.id)).toMatchObject({ status: "working", etag: '"wp-1"' });
    const [source] = await db.select().from(schema.sources);
    expect(source).toMatchObject({ id: wordpressFeed.id, route: "feed" });
  });

  test("a feed Categories own stores Bulletins with no Product, read from the Catalog (ADR-0042)", async () => {
    const CISA_ALERTS = "https://www.cisa.gov/cybersecurity-advisories/alerts.xml";
    await loadCatalog(
      db,
      aCatalog()
        .withCategory(
          aCategory().named("Threat news").ofKind("feed").withFeeds({
            url: CISA_ALERTS,
            publisher: "CISA",
            publisherKind: "official",
            terms: null,
          }),
        )
        .build(),
    );
    const source = (await readSourcesToRun(db)).find((s) => s.attribution.name === "CISA");
    expect(source?.id).toBe("feed:www.cisa.gov/cybersecurity-advisories/alerts.xml");
    const body = await Bun.file(`${FEEDS_DIR}/cisa-alerts.rss.xml`).text();
    const outcome = await runnerFor({ [CISA_ALERTS]: new Response(body) }).runner.runSource(
      source as NonNullable<typeof source>,
    );
    expect(outcome).toMatchObject({ result: "succeeded", records: { inserted: 2 } });
    const rows = await db
      .select({ productId: schema.bulletins.productId, title: schema.bulletins.title })
      .from(schema.bulletins)
      .where(eq(schema.bulletins.sourceId, source?.id ?? ""))
      .orderBy(asc(schema.bulletins.publishedAt));
    expect(rows).toEqual([
      { productId: null, title: "CISA Adds Two Known Exploited Vulnerabilities to Catalog" },
      { productId: null, title: "CISA Adds Four Known Exploited Vulnerabilities to Catalog" },
    ]);
  });

  test("the next Sync sends the ETag, and a 304 keeps every Bulletin", async () => {
    const body = await Bun.file(`${FEEDS_DIR}/wordpress-security-news.rss.xml`).text();
    await runnerFor({
      [WP_FEED]: new Response(body, { headers: { etag: '"wp-1"' } }),
    }).runner.runSource(wordpressFeed);
    const { runner, calls } = runnerFor({ [WP_FEED]: new Response(null, { status: 304 }) });
    expect(await runner.runSource(wordpressFeed)).toMatchObject({ result: "succeeded" });
    expect(calls[0]?.headers.get("if-none-match")).toBe('"wp-1"');
    expect(await db.select().from(schema.bulletins)).toHaveLength(2);
  });

  test("a hostile feed fails the Source with our own short message and stores nothing", async () => {
    const body = await Bun.file(`${FEEDS_DIR}/billion-laughs.xml`).text();
    const { runner } = runnerFor({ [WP_FEED]: new Response(body) });
    expect(await runner.runSource(wordpressFeed)).toMatchObject({ result: "failed" });
    expect(await health(wordpressFeed.id)).toMatchObject({
      status: "failing",
      lastError:
        "Feed wordpress.org/news/category/security/feed/ declares a DOCTYPE or entities, which feeds never need",
    });
    expect(await db.select().from(schema.bulletins)).toEqual([]);
  });
});

describe("the Wordfence Source", () => {
  test("is skipped as needs-key when WORDFENCE_API_KEY is not set, without a request", async () => {
    const { runner, calls } = runnerFor({});
    expect(await runner.runSource(wordfenceSource)).toEqual({
      sourceId: "wordfence",
      result: "needs-key",
    });
    expect(calls).toEqual([]);
    expect(await health("wordfence")).toMatchObject({ status: "needs-key" });
  });

  test("with a key, stores every record in the feed, listed by a Product or not", async () => {
    const feed = await Bun.file(`${WORDFENCE_DIR}/production-feed.json`).json();
    const { runner, calls } = runnerFor(
      { [WORDFENCE_PRODUCTION_FEED_URL]: jsonResponse(feed) },
      new Map([["wordfence", new Secret("wf-key")]]),
    );
    expect(await runner.runSource(wordfenceSource)).toMatchObject({
      result: "succeeded",
      records: { inserted: 4 },
    });
    expect(calls[0]?.headers.get("authorization")).toBe("Bearer wf-key");
    expect(await health("wordfence")).toMatchObject({ status: "working" });
  });

  test("a feed cut off mid-stream fails, and keeps the old ETag and cursor", async () => {
    const text = await Bun.file(`${WORDFENCE_DIR}/production-feed.json`).text();
    const { runner } = runnerFor(
      {
        [WORDFENCE_PRODUCTION_FEED_URL]: () =>
          new Response(text.slice(0, text.length - 30), { headers: { etag: '"wf-2"' } }),
      },
      new Map([["wordfence", new Secret("wf-key")]]),
    );
    expect(await runner.runSource(wordfenceSource)).toMatchObject({ result: "failed" });
    expect(await health("wordfence")).toMatchObject({
      status: "failing",
      etag: null,
      cursor: null,
      lastError: "Wordfence feed: The feed ended before its closing '}'",
    });
  });

  test("a bad key (401) marks it failing, and the stored error never holds the key", async () => {
    const { runner } = runnerFor(
      {
        [WORDFENCE_PRODUCTION_FEED_URL]: jsonResponse({ error: "bad key wf-key" }, { status: 401 }),
      },
      new Map([["wordfence", new Secret("wf-key")]]),
    );
    expect(await runner.runSource(wordfenceSource)).toMatchObject({ result: "failed" });
    const row = await health("wordfence");
    expect(row).toMatchObject({
      status: "failing",
      lastError: "Wordfence refused the API key (401); check WORDFENCE_API_KEY",
    });
    expect(row?.lastError).not.toContain("wf-key");
  });
});
