import { afterAll, expect, test } from "bun:test";
import { aCatalog, aCategory, aProduct } from "@sti/testing";
import { loadCatalog } from "../catalog/load-catalog-into-db.ts";
import { createTestDb } from "../test-database.ts";
import { readCatalogFeeds } from "./read-catalog-feeds.ts";

const handle = await createTestDb();
afterAll(() => handle.close());

test("lists every Catalog feed with the slug of the Product that lists it", async () => {
  expect(await readCatalogFeeds(handle.db)).toEqual([]);
  await loadCatalog(
    handle.db,
    aCatalog()
      .withProduct(
        aProduct().named("PHP").withFeed({
          url: "https://www.php.net/releases/feed.php",
          publisher: "PHP",
          publisherKind: "project",
          terms: null,
        }),
        aProduct().named("Laravel").withFeed("https://github.com/laravel/framework/releases.atom"),
        aProduct().named("No feeds"),
      )
      .build(),
  );
  expect(await readCatalogFeeds(handle.db)).toEqual([
    {
      productSlug: "laravel",
      url: "https://github.com/laravel/framework/releases.atom",
      publisher: null,
      publisherKind: null,
      terms: null,
    },
    {
      productSlug: "php",
      url: "https://www.php.net/releases/feed.php",
      publisher: "PHP",
      publisherKind: "project",
      terms: null,
    },
  ]);
});

test("lists a feed several Categories own once, with its publisher and no Product (ADR-0042)", async () => {
  const feed = {
    url: "https://www.cisa.gov/news.xml",
    publisher: "CISA",
    publisherKind: "official" as const,
    terms: null,
  };
  await loadCatalog(
    handle.db,
    aCatalog()
      .withCategory(
        aCategory().named("Cyber news").ofKind("feed").withFeeds(feed),
        aCategory().named("Government news").ofKind("feed").withFeeds(feed),
      )
      .build(),
  );
  const feeds = await readCatalogFeeds(handle.db);
  expect(feeds.filter((f) => f.productSlug === null)).toEqual([
    { productSlug: null, url: feed.url, publisher: "CISA", publisherKind: "official", terms: null },
  ]);
});
