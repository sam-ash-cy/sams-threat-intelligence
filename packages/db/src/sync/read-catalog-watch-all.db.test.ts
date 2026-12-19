import { afterAll, expect, test } from "bun:test";
import { aCatalog, aCategory } from "@sti/testing";
import { eq } from "drizzle-orm";
import { loadCatalog } from "../catalog/load-catalog-into-db.ts";
import { categories } from "../schema.ts";
import { createTestDb } from "../test-database.ts";
import { readCatalogWatchAll } from "./read-catalog-watch-all.ts";

const handle = await createTestDb();
afterAll(() => handle.close());

test("lists the kinds any Category watches in full, once each, and follows the file", async () => {
  expect(await readCatalogWatchAll(handle.db)).toEqual([]);
  const plugins = aCategory().named("WordPress plugins").watchingAll("wordpress-plugin");
  const themes = aCategory().named("WordPress themes");
  const cms = aCategory().named("CMS").watchingAll("wordpress-plugin");

  const first = await loadCatalog(handle.db, aCatalog().withCategory(plugins, themes, cms).build());
  expect(first.categories.created).toBe(3);
  expect(await readCatalogWatchAll(handle.db)).toEqual(["wordpress-plugin"]);

  // Marking a Category counts as an update; loading the same file again changes nothing.
  themes.watchingAll("wordpress-theme");
  const second = await loadCatalog(
    handle.db,
    aCatalog().withCategory(plugins, themes, cms).build(),
  );
  expect(second.categories).toEqual({ created: 0, updated: 1, unchanged: 2 });
  expect(await readCatalogWatchAll(handle.db)).toEqual(["wordpress-plugin", "wordpress-theme"]);
  const again = await loadCatalog(handle.db, aCatalog().withCategory(plugins, themes, cms).build());
  expect(again.categories.unchanged).toBe(3);

  // Removing the field turns it off.
  plugins.watchingAll();
  cms.watchingAll();
  await loadCatalog(handle.db, aCatalog().withCategory(plugins, themes, cms).build());
  expect(await readCatalogWatchAll(handle.db)).toEqual(["wordpress-theme"]);
});

test("the database refuses a kind that cannot be watched in full", async () => {
  await expect(
    handle.db.insert(categories).values({ slug: "x", name: "X", watchAll: ["cpe"] }),
  ).rejects.toThrow();
  const rows = await handle.db.select().from(categories).where(eq(categories.slug, "x"));
  expect(rows).toEqual([]);
});
