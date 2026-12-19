import { afterAll, expect, test } from "bun:test";
import { aCatalog, aProduct } from "@sti/testing";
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
        aProduct().named("PHP").withFeed("https://www.php.net/releases/feed.php"),
        aProduct().named("Laravel").withFeed("https://github.com/laravel/framework/releases.atom"),
        aProduct().named("No feeds"),
      )
      .build(),
  );
  expect(await readCatalogFeeds(handle.db)).toEqual([
    { productSlug: "laravel", url: "https://github.com/laravel/framework/releases.atom" },
    { productSlug: "php", url: "https://www.php.net/releases/feed.php" },
  ]);
});
