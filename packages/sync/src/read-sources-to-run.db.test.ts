import { afterAll, expect, test } from "bun:test";
import { feedSourceId } from "@sti/core";
import { loadCatalog, schema } from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import { aCatalog, aProduct, captureLogMessages } from "@sti/testing";
import { readSourcesToRun } from "./read-sources-to-run.ts";
import { registeredSources } from "./registered-sources.ts";

const handle = await createTestDb();
afterAll(() => handle.close());

test("every registered Source, then one feed Source per Catalog feed", async () => {
  const feed = "https://www.php.net/releases/feed.php";
  await loadCatalog(
    handle.db,
    aCatalog().withProduct(aProduct().named("PHP").withFeed(feed)).build(),
  );
  const sources = await readSourcesToRun(handle.db);
  expect(sources.map((s) => s.id)).toEqual([
    ...registeredSources().map((s) => s.id),
    feedSourceId(feed),
  ]);
  expect(sources.at(-1)).toMatchObject({ route: "feed", allowedHosts: ["www.php.net"] });
});

test("a feed URL the fetch layer would refuse is left out and logged", async () => {
  // The Catalog loader refuses such URLs; this row bypasses it, as a corrupted row might.
  const [product] = await handle.db.select().from(schema.products);
  await handle.db
    .insert(schema.productFeeds)
    .values({ productId: product?.id ?? 0, url: "http://169.254.169.254/feed" });
  const { logger, messages: lines } = captureLogMessages();
  const sources = await readSourcesToRun(handle.db, logger);
  expect(sources.filter((s) => s.route === "feed")).toHaveLength(1);
  expect(lines).toEqual([
    // IPv4 addresses are masked in every log line (ADR-0072).
    "Feed of php left out: Refused feed [ip]/feed: must use https",
  ]);
});

test("a second spelling of a feed already listed is left out, so no two Sources share an ID", async () => {
  const [product] = await handle.db.select().from(schema.products);
  await handle.db
    .insert(schema.productFeeds)
    .values({ productId: product?.id ?? 0, url: "https://WWW.php.net:443/releases/feed.php" });
  const { logger, messages: lines } = captureLogMessages();
  const sources = await readSourcesToRun(handle.db, logger);
  const ids = sources.map((s) => s.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(lines).toContain(
    "Feed of php left out: it is the same feed as feed:www.php.net/releases/feed.php",
  );
});
