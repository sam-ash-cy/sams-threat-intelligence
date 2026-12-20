import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { Catalog } from "@sti/core";
import { aCatalog, aProduct, cpe, githubRepo, keyword, pkg } from "@sti/testing";
import { asc, sql } from "drizzle-orm";
import { schema } from "../index.ts";
import type { Database } from "../open-db.ts";
import { createTestDb } from "../test-database.ts";
import { CatalogConflictError, loadCatalog } from "./load-catalog-into-db.ts";
import { readCatalogFile } from "./read-catalog-file.ts";

const handle = await createTestDb();
const db: Database = handle.db;
afterAll(() => handle.close());

beforeEach(async () => {
  // One database per file; each test starts from empty Catalog tables.
  await db.execute(sql`TRUNCATE products, categories RESTART IDENTITY CASCADE`);
});

/** Every Catalog row, including IDs and timestamps, in a stable order. */
async function snapshot() {
  return {
    categories: await db.select().from(schema.categories).orderBy(asc(schema.categories.id)),
    products: await db.select().from(schema.products).orderBy(asc(schema.products.id)),
    links: await db
      .select()
      .from(schema.productCategories)
      .orderBy(asc(schema.productCategories.productId), asc(schema.productCategories.categoryId)),
    identifiers: await db.select().from(schema.identifiers).orderBy(asc(schema.identifiers.id)),
    feeds: await db.select().from(schema.productFeeds).orderBy(asc(schema.productFeeds.id)),
  };
}

const STARTER = `${import.meta.dir}/../../../../catalog/starter.yaml`;

describe("loading the starter catalog", () => {
  test("creates every Product, Category, Identifier and feed", async () => {
    const summary = await loadCatalog(db, await readCatalogFile(STARTER));
    expect(summary.products).toEqual({ created: 5, updated: 0, unchanged: 0 });
    expect(summary.categories).toEqual({ created: 4, updated: 0, unchanged: 0 });
    const rows = await snapshot();
    expect(rows.products.map((p) => p.name)).toEqual([
      "PHP",
      "WordPress",
      "Elementor",
      "Laravel",
      "Drupal",
    ]);
    expect(rows.identifiers).toHaveLength(10);
    expect(rows.feeds).toHaveLength(4);
    expect(rows.links).toHaveLength(5);
  });

  test("is idempotent: a second load changes no row, ID or timestamp", async () => {
    const catalog = await readCatalogFile(STARTER);
    await loadCatalog(db, catalog);
    const before = await snapshot();
    const summary = await loadCatalog(db, catalog);
    expect(await snapshot()).toEqual(before);
    expect(summary).toEqual({
      categories: { created: 0, updated: 0, unchanged: 4 },
      products: { created: 0, updated: 0, unchanged: 5 },
      productsFoundByIdentifiers: 0,
      identifiers: { added: 0, removed: 0 },
      feeds: { added: 0, removed: 0 },
      links: { added: 0, removed: 0 },
    });
  });
});

describe("loading an edited catalog", () => {
  const laravel = () =>
    aProduct()
      .named("Laravel")
      .inCategories("php-frameworks")
      .withIdentifier(pkg("Packagist", "laravel/framework"), githubRepo("laravel/framework"))
      .withFeed("https://github.com/laravel/framework/releases.atom");

  test("adds and removes Identifiers but keeps the IDs of those that stay", async () => {
    await loadCatalog(db, aCatalog().withProduct(laravel()).build());
    const [kept] = (await snapshot()).identifiers.filter((i) => i.kind === "package");

    const edited = laravel().build();
    await loadCatalog(db, {
      categories: [{ slug: "php-frameworks", name: "php-frameworks", watchAll: [] }],
      products: [
        {
          ...edited,
          identifiers: [pkg("Packagist", "laravel/framework"), cpe("cpe:2.3:a:laravel:laravel")],
        },
      ],
    });

    const identifiers = (await snapshot()).identifiers;
    expect(identifiers.map((i) => `${i.kind} ${i.value}`).sort()).toEqual([
      "cpe cpe:2.3:a:laravel:laravel",
      "package Packagist:laravel/framework",
    ]);
    expect(identifiers.find((i) => i.kind === "package")?.id).toBe(kept?.id as number);
  });

  test("moves a Product between Categories and renames it in place", async () => {
    await loadCatalog(db, aCatalog().withProduct(laravel()).build());
    const before = await snapshot();
    const summary = await loadCatalog(
      db,
      aCatalog()
        .withProduct(laravel().named("Laravel").withSlug("laravel").inCategories("web-frameworks"))
        .build(),
    );
    const after = await snapshot();
    expect(after.products).toHaveLength(1);
    expect(after.products[0]?.id).toBe(before.products[0]?.id as number);
    expect(summary.links).toEqual({ added: 1, removed: 0 });

    const renamed = await loadCatalog(db, {
      categories: [],
      products: [{ ...laravel().build(), name: "Laravel Framework", categories: [] }],
    });
    expect(renamed.products).toEqual({ created: 0, updated: 1, unchanged: 0 });
    expect(renamed.links.removed).toBe(2);
    const final = await snapshot();
    expect(final.products[0]?.name).toBe("Laravel Framework");
    expect(final.products[0]?.updatedAt.getTime()).toBeGreaterThan(
      before.products[0]?.updatedAt.getTime() ?? Number.POSITIVE_INFINITY,
    );
    expect(final.links).toEqual([]);
    expect(final.feeds).toHaveLength(1);
  });

  test("moves an Identifier and a feed from one Product to another in one load", async () => {
    const feed = "https://example.org/feed.xml";
    await loadCatalog(
      db,
      aCatalog()
        .withProduct(aProduct().named("A").withIdentifier(cpe("cpe:2.3:a:x:x")).withFeed(feed))
        .build(),
    );
    await loadCatalog(
      db,
      aCatalog()
        .withProduct(aProduct().named("A"))
        .withProduct(aProduct().named("B").withIdentifier(cpe("cpe:2.3:a:x:x")).withFeed(feed))
        .build(),
    );
    const rows = await snapshot();
    const b = rows.products.find((p) => p.name === "B");
    expect(rows.identifiers.map((i) => i.productId)).toEqual([b?.id as number]);
    expect(rows.feeds.map((f) => f.productId)).toEqual([b?.id as number]);
  });

  test("finds a Product by its Identifiers when the file gives it a new slug", async () => {
    await loadCatalog(
      db,
      aCatalog()
        .withProduct(aProduct().named("A").withIdentifier(cpe("cpe:2.3:a:x:x")))
        .build(),
    );
    const before = await snapshot();
    const again = aCatalog()
      .withProduct(aProduct().named("B").withIdentifier(cpe("cpe:2.3:a:x:x"), githubRepo("x/x")))
      .build();
    const summary = await loadCatalog(db, again);
    expect(summary.products).toEqual({ created: 0, updated: 1, unchanged: 0 });
    expect(summary.productsFoundByIdentifiers).toBe(1);
    const rows = await snapshot();
    // Same row and slug, so links and Following keep working; the name is the file's.
    expect(rows.products.map((p) => [p.id, p.slug, p.name])).toEqual([
      [before.products[0]?.id as number, "a", "B"],
    ]);
    expect(rows.identifiers[0]).toEqual(before.identifiers[0] as never);
    expect(rows.identifiers).toHaveLength(2);

    // Imported again: nothing changes.
    await loadCatalog(db, again);
    expect(await snapshot()).toEqual(rows);
  });

  test("refuses a Product whose Identifiers belong to two Products, and changes nothing", async () => {
    await loadCatalog(
      db,
      aCatalog()
        .withProduct(aProduct().named("A").withIdentifier(cpe("cpe:2.3:a:x:x")))
        .withProduct(aProduct().named("B").withIdentifier(cpe("cpe:2.3:a:y:y")))
        .build(),
    );
    const before = await snapshot();
    const both: Catalog = aCatalog()
      .withProduct(aProduct().named("C").withIdentifier(cpe("cpe:2.3:a:x:x"), cpe("cpe:2.3:a:y:y")))
      .build();
    await expect(loadCatalog(db, both)).rejects.toBeInstanceOf(CatalogConflictError);
    await expect(loadCatalog(db, both)).rejects.toThrow(/belong to 2 Products/);
    expect(await snapshot()).toEqual(before);
  });

  test("refuses two file Products that both have Identifiers of one Product", async () => {
    await loadCatalog(
      db,
      aCatalog()
        .withProduct(
          aProduct().named("A").withIdentifier(cpe("cpe:2.3:a:x:x"), cpe("cpe:2.3:a:y:y")),
        )
        .build(),
    );
    await expect(
      loadCatalog(
        db,
        aCatalog()
          .withProduct(aProduct().named("B").withIdentifier(cpe("cpe:2.3:a:x:x")))
          .withProduct(aProduct().named("C").withIdentifier(cpe("cpe:2.3:a:y:y")))
          .build(),
      ),
    ).rejects.toThrow('Products "B" and "C" both have Identifiers of Product "a"');
  });

  test("refuses a feed owned by a Product that is not in the file, and changes nothing", async () => {
    const feed = "https://example.org/feed.xml";
    await loadCatalog(db, aCatalog().withProduct(aProduct().named("A").withFeed(feed)).build());
    const before = await snapshot();
    await expect(
      loadCatalog(db, aCatalog().withProduct(aProduct().named("B").withFeed(feed)).build()),
    ).rejects.toThrow(/already belongs to Product "A"/);
    expect(await snapshot()).toEqual(before); // the transaction rolled back
  });

  test("lets two Products share a keyword", async () => {
    await loadCatalog(
      db,
      aCatalog()
        .withProduct(aProduct().named("A").withIdentifier(keyword("cms")))
        .withProduct(aProduct().named("B").withIdentifier(keyword("cms")))
        .build(),
    );
    expect((await snapshot()).identifiers).toHaveLength(2);
  });

  test("refuses a Category whose name is already held under another slug", async () => {
    await loadCatalog(db, { categories: [{ slug: "a", name: "A", watchAll: [] }], products: [] });
    await expect(
      loadCatalog(db, { categories: [{ slug: "b", name: "A", watchAll: [] }], products: [] }),
    ).rejects.toThrow('Category "A" already exists with slug "a", but the file gives it slug "b"');
  });

  test("refuses two Categories swapping names, and changes nothing", async () => {
    await loadCatalog(db, {
      categories: [
        { slug: "c", name: "C", watchAll: [] },
        { slug: "d", name: "D", watchAll: [] },
      ],
      products: [],
    });
    const before = await snapshot();
    await expect(
      loadCatalog(db, {
        categories: [
          { slug: "c", name: "D", watchAll: [] },
          { slug: "d", name: "C", watchAll: [] },
        ],
        products: [],
      }),
    ).rejects.toBeInstanceOf(CatalogConflictError);
    expect(await snapshot()).toEqual(before);
  });

  test("loads a Catalog larger than one statement's 65,535 parameters", async () => {
    const big: Catalog = {
      categories: [{ slug: "bulk", name: "Bulk", watchAll: [] }],
      products: Array.from({ length: 3_000 }, (_, i) => ({
        slug: `p-${i}`,
        name: `P ${i}`,
        categories: ["bulk"],
        identifiers: Array.from({ length: 6 }, (_, j) => cpe(`cpe:2.3:a:v${i}:p${j}`)),
        feeds: [`https://feeds.example.org/${i}.xml`],
      })),
    };
    const first = await loadCatalog(db, big);
    expect(first.identifiers.added).toBe(18_000);
    const second = await loadCatalog(db, big);
    expect(second.products.unchanged).toBe(3_000);
    expect(second.identifiers).toEqual({ added: 0, removed: 0 });
  }, 60_000);

  test("loads an empty Catalog", async () => {
    const summary = await loadCatalog(db, { categories: [], products: [] });
    expect(summary.products).toEqual({ created: 0, updated: 0, unchanged: 0 });
  });

  test("refuses a Product in a Category that does not exist", async () => {
    expect(
      loadCatalog(db, {
        categories: [],
        products: [{ ...aProduct().named("X").build(), categories: ["missing"] }],
      }),
    ).rejects.toThrow(/Category "missing", which does not exist/);
  });
});
