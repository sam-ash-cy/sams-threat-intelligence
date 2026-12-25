import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { Catalog } from "@sti/core";
import {
  aCatalog,
  aCategory,
  aProduct,
  aVendor,
  cpe,
  githubRepo,
  keyword,
  pkg,
} from "@sti/testing";
import { asc, sql } from "drizzle-orm";
import { schema } from "../index.ts";
import type { Database } from "../open-db.ts";
import { createTestDb } from "../test-database.ts";
import {
  CatalogConflictError,
  keepNewCatalogEntries,
  loadCatalog,
} from "./load-catalog-into-db.ts";
import { readCatalogFile } from "./read-catalog-file.ts";
import { readCatalogFromDb } from "./read-catalog-from-db.ts";

const handle = await createTestDb();
const db: Database = handle.db;
afterAll(() => handle.close());

beforeEach(async () => {
  // One database per file; each test starts from empty Catalog tables.
  await db.execute(sql`TRUNCATE products, categories, vendors RESTART IDENTITY CASCADE`);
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
    categoryFeeds: await db
      .select()
      .from(schema.categoryFeeds)
      .orderBy(asc(schema.categoryFeeds.id)),
    parents: await db
      .select()
      .from(schema.categoryParents)
      .orderBy(asc(schema.categoryParents.childId), asc(schema.categoryParents.parentId)),
    related: await db
      .select()
      .from(schema.categoryRelated)
      .orderBy(asc(schema.categoryRelated.categoryId), asc(schema.categoryRelated.relatedId)),
  };
}

const STARTER = `${import.meta.dir}/../../../../catalog/starter.yaml`;
const TAXONOMY = `${import.meta.dir}/../../../../catalog/taxonomy.yaml`;

describe("loading the taxonomy over the starter catalog", () => {
  test("seeds the tree inactive, except the paths to the starter's Products, filters and feeds, and loads again unchanged", async () => {
    await loadCatalog(db, await readCatalogFile(STARTER));
    const taxonomy = await readCatalogFile(TAXONOMY);
    await loadCatalog(db, taxonomy);
    const active = (await snapshot()).categories
      .filter((c) => c.active)
      .map((c) => c.slug)
      .sort();
    const filtered = taxonomy.categories.filter((c) => c.filter !== null).map((c) => c.slug);
    expect(filtered).toHaveLength(20);
    expect(active).toEqual(
      [
        ...filtered,
        // The groups and sections above them.
        "vulnerabilities",
        "vulnerabilities-cves",
        "exploits-research",
        "ransomware-data-breaches",
        "ransomware-intelligence",
        "data-breaches-leaks",
        "supply-chain-third-party-security",
        "supply-chain-security",
        "cms",
        "languages-runtimes",
        "php-frameworks",
        "software-applications",
        "software-intelligence-applications",
        "wordpress-plugins",
        // Category feeds and the sections above them.
        "cybersecurity-news",
        "cyber-threat-intelligence",
        "threat-intelligence",
        "malware-malicious-software",
        "malware-intelligence",
        "critical-infrastructure-national-security",
        "critical-infrastructure",
      ].sort(),
    );
    expect((await snapshot()).categoryFeeds).toHaveLength(7);
    const before = await snapshot();
    const summary = await loadCatalog(db, taxonomy);
    expect(await snapshot()).toEqual(before);
    expect(summary.categories.unchanged).toBe(taxonomy.categories.length);
    // The starter file leaves `parents` out, so loading it again keeps them.
    await loadCatalog(db, await readCatalogFile(STARTER));
    expect(await snapshot()).toEqual(before);
  });
});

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
    expect(rows.identifiers).toHaveLength(16);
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
      vendors: { created: 0, updated: 0, unchanged: 5 },
      vendorNames: { added: 0, removed: 0 },
      categories: { created: 0, updated: 0, unchanged: 4 },
      products: { created: 0, updated: 0, unchanged: 5 },
      productsFoundByIdentifiers: 0,
      identifiers: { added: 0, removed: 0 },
      feeds: { added: 0, removed: 0 },
      categoryFeeds: { added: 0, removed: 0 },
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
      vendors: [],
      categories: [aCategory().named("php-frameworks").withSlug("php-frameworks").build()],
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
      vendors: [],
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

  test("a Product feed keeps the file's publisher, kind and terms, and follows a change", async () => {
    const url = "https://example.org/feed.xml";
    const terms = {
      termsUrl: "https://example.org/terms",
      credit: "Posts from Example.",
      store: "full",
      display: "excerpt",
      redistribute: "allowed",
      commercial: "allowed",
      logos: "not-allowed",
      reviewedAt: "2026-12-24",
      review: "reviewed",
      caveats: "",
    } as const;
    const load = (feed: Parameters<ReturnType<typeof aProduct>["withFeed"]>[0]) =>
      loadCatalog(db, aCatalog().withProduct(aProduct().named("A").withFeed(feed)).build());
    await load({ url, publisher: "Example", publisherKind: "vendor", terms });
    const first = await snapshot();
    expect(first.feeds).toMatchObject([
      { url, publisher: "Example", publisherKind: "vendor", terms },
    ]);
    await load({ url, publisher: "Example", publisherKind: "vendor", terms });
    expect(await snapshot()).toEqual(first);
    await load(url);
    expect((await snapshot()).feeds).toMatchObject([
      { id: first.feeds[0]?.id as number, url, publisher: null, publisherKind: null, terms: null },
    ]);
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
    await loadCatalog(db, {
      vendors: [],
      categories: [aCategory().named("A").withSlug("a").build()],
      products: [],
    });
    await expect(
      loadCatalog(db, {
        vendors: [],
        categories: [aCategory().named("A").withSlug("b").build()],
        products: [],
      }),
    ).rejects.toThrow('Category "A" already exists with slug "a", but the file gives it slug "b"');
  });

  test("refuses two Categories swapping names, and changes nothing", async () => {
    await loadCatalog(db, {
      vendors: [],
      categories: [
        aCategory().named("C").withSlug("c").build(),
        aCategory().named("D").withSlug("d").build(),
      ],
      products: [],
    });
    const before = await snapshot();
    await expect(
      loadCatalog(db, {
        vendors: [],
        categories: [
          aCategory().named("D").withSlug("c").build(),
          aCategory().named("C").withSlug("d").build(),
        ],
        products: [],
      }),
    ).rejects.toBeInstanceOf(CatalogConflictError);
    expect(await snapshot()).toEqual(before);
  });

  test("loads a Catalog larger than one statement's 65,535 parameters", async () => {
    const big: Catalog = {
      vendors: [],
      categories: [aCategory().named("Bulk").withSlug("bulk").build()],
      products: Array.from({ length: 3_000 }, (_, i) => ({
        slug: `p-${i}`,
        name: `P ${i}`,
        categories: ["bulk"],
        identifiers: Array.from({ length: 6 }, (_, j) => cpe(`cpe:2.3:a:v${i}:p${j}`)),
        feeds: [
          {
            url: `https://feeds.example.org/${i}.xml`,
            publisher: null,
            publisherKind: null,
            terms: null,
          },
        ],
        vendor: null,
        description: null,
        website: null,
      })),
    };
    const first = await loadCatalog(db, big);
    expect(first.identifiers.added).toBe(18_000);
    const second = await loadCatalog(db, big);
    expect(second.products.unchanged).toBe(3_000);
    expect(second.identifiers).toEqual({ added: 0, removed: 0 });
  }, 60_000);

  test("loads an empty Catalog", async () => {
    const summary = await loadCatalog(db, { vendors: [], categories: [], products: [] });
    expect(summary.products).toEqual({ created: 0, updated: 0, unchanged: 0 });
  });

  test("refuses a Product in a Category that does not exist", async () => {
    expect(
      loadCatalog(db, {
        vendors: [],
        categories: [],
        products: [{ ...aProduct().named("X").build(), categories: ["missing"] }],
      }),
    ).rejects.toThrow('Category "missing" is not declared in the file and not in the database');
  });
});

describe("loading the Category tree", () => {
  const section = aCategory()
    .named("Section")
    .ofKind("directory")
    .asSection()
    .active(false)
    .build();
  const group = aCategory().named("Group").under(section, 1).active(false).build();
  const leaf = { ...aCategory().named("Leaf").under(group, 2).build(), related: ["section"] };
  const products = [aProduct().named("P").inCategories(leaf).build()];

  async function tree() {
    const rows = await db.execute(sql`
      SELECT c.slug AS child, p.slug AS parent, cp.position
      FROM category_parents cp
      JOIN categories c ON c.id = cp.child_id JOIN categories p ON p.id = cp.parent_id
      ORDER BY c.slug, p.slug`);
    return (rows as unknown as { rows: unknown[] }).rows;
  }

  test("writes parents with positions and related Categories, and loads again unchanged", async () => {
    const catalog: Catalog = { vendors: [], categories: [section, group, leaf], products };
    await loadCatalog(db, catalog);
    expect(await tree()).toEqual([
      { child: "group", parent: "section", position: 1 },
      { child: "leaf", parent: "group", position: 2 },
    ]);
    const before = await snapshot();
    expect(before.related).toHaveLength(1);
    expect(before.categories.map((c) => [c.slug, c.kind, c.active])).toEqual([
      ["section", "directory", false],
      ["group", "products", false],
      ["leaf", "products", true],
    ]);
    await loadCatalog(db, catalog);
    expect(await snapshot()).toEqual(before);
  });

  test("makes each loaded Category's parents equal the file's", async () => {
    await loadCatalog(db, { vendors: [], categories: [section, group, leaf], products });
    const moved = { ...leaf, parents: [{ slug: "section", position: 5 }], related: [] };
    await loadCatalog(db, { vendors: [], categories: [section, moved], products: [] });
    expect(await tree()).toEqual([
      { child: "group", parent: "section", position: 1 },
      { child: "leaf", parent: "section", position: 5 },
    ]);
    expect((await snapshot()).related).toEqual([]);
  });

  test("once there are sections, an active Category needs a parent", async () => {
    await loadCatalog(db, { vendors: [], categories: [section, group, leaf], products });
    const loose = aCategory().named("Loose").build();
    await expect(
      loadCatalog(db, {
        vendors: [],
        categories: [loose],
        products: [aProduct().named("Q").inCategories(loose).build()],
      }),
    ).rejects.toThrow('Category "Loose" is active but has no parent');
    // Without sections (a Catalog from before the taxonomy), parentless Categories are fine.
    await db.execute(sql`TRUNCATE products, categories, vendors RESTART IDENTITY CASCADE`);
    await loadCatalog(db, {
      vendors: [],
      categories: [loose],
      products: [aProduct().named("Q").inCategories(loose).build()],
    });
  });

  test("a section or group with only active children is active itself", async () => {
    const top = aCategory().named("Top").asSection().build();
    const mid = aCategory().named("Mid").under(top).build();
    const end = aCategory().named("End").under(mid).build();
    await loadCatalog(db, {
      vendors: [],
      categories: [top, mid, end],
      products: [aProduct().named("P").inCategories(end).build()],
    });
    expect((await snapshot()).categories.map((c) => [c.slug, c.active])).toEqual([
      ["top", true],
      ["mid", true],
      ["end", true],
    ]);
  });

  test("once there are sections, an active parentless Category already in the database is refused", async () => {
    const cms = aCategory().named("CMS").build();
    await loadCatalog(db, {
      vendors: [],
      categories: [cms],
      products: [aProduct().named("P").inCategories(cms).build()],
    });
    await expect(
      loadCatalog(db, { vendors: [], categories: [section], products: [] }),
    ).rejects.toThrow('Category "CMS" in the database is active but has no parent');
  });

  test("a Category the file empties of Products, without naming it, is hidden", async () => {
    const a = aCategory().named("A").build();
    const b = aCategory().named("B").build();
    await loadCatalog(db, {
      vendors: [],
      categories: [a, b],
      products: [aProduct().named("P").inCategories(a).build()],
    });
    await loadCatalog(db, {
      vendors: [],
      categories: [b],
      products: [aProduct().named("P").inCategories(b).build()],
    });
    expect((await snapshot()).categories.map((c) => [c.slug, c.active])).toEqual([
      ["a", false],
      ["b", true],
    ]);
  });

  test("an empty Category stays inactive; marked active, the load is refused", async () => {
    await loadCatalog(db, {
      vendors: [],
      categories: [aCategory().named("Empty").build()],
      products: [],
    });
    expect((await snapshot()).categories.map((c) => c.active)).toEqual([false]);
    await expect(
      loadCatalog(db, {
        vendors: [],
        categories: [aCategory().named("Empty").active().build()],
        products: [],
      }),
    ).rejects.toThrow('Category "Empty" cannot be active with nothing to show');
  });

  test("a Category re-declared without its Products keeps those in the database as content", async () => {
    await loadCatalog(db, { vendors: [], categories: [section, group, leaf], products });
    await loadCatalog(db, {
      vendors: [],
      categories: [{ ...leaf, related: [] }, group, section],
      products: [],
    });
    const rows = (await snapshot()).categories;
    expect(rows.find((c) => c.slug === "leaf")?.active).toBe(true);
  });

  test("refuses, writing nothing, a file that makes the tree too deep with Categories already loaded", async () => {
    await loadCatalog(db, { vendors: [], categories: [section, group, leaf], products });
    const before = await snapshot();
    // Section moves under a new top: with Group and Leaf already below it, Leaf is level 4.
    const top = aCategory().named("Top").asSection().active(false).build();
    const lowered = { ...section, section: false, parents: [{ slug: "top", position: 0 }] };
    await expect(
      loadCatalog(db, { vendors: [], categories: [top, lowered], products: [] }),
    ).rejects.toThrow('Category "leaf" is 4 levels deep');
    expect(await snapshot()).toEqual(before);
  });

  describe("naming a Category already in the database without declaring it", () => {
    const top = aCategory().named("Top").asSection().active(false).build();
    const mid = aCategory().named("Mid").under(top).active(false).build();
    const seeded = { vendors: [], categories: [top, mid], products: [] };

    test("a new child, and a Product, under a seeded empty group switch the group and section on", async () => {
      await loadCatalog(db, seeded);
      const leaf = aCategory().named("Leaf").under(mid).build();
      await loadCatalog(db, {
        vendors: [],
        categories: [leaf],
        products: [aProduct().named("P").inCategories(leaf).build()],
      });
      expect(await tree()).toEqual([
        { child: "leaf", parent: "mid", position: 0 },
        { child: "mid", parent: "top", position: 0 },
      ]);
      expect((await snapshot()).categories.map((c) => [c.slug, c.active])).toEqual([
        ["top", true],
        ["mid", true],
        ["leaf", true],
      ]);
      // A Product put straight into the seeded group by slug works too.
      await db.execute(sql`TRUNCATE products, categories RESTART IDENTITY CASCADE`);
      await loadCatalog(db, seeded);
      await loadCatalog(db, {
        vendors: [],
        categories: [],
        products: [{ ...aProduct().named("Q").build(), categories: ["mid"] }],
      });
      expect((await snapshot()).categories.map((c) => [c.slug, c.active])).toEqual([
        ["top", true],
        ["mid", true],
      ]);
    });

    test("before any section exists, a named parentless Category is switched on when filled", async () => {
      const web = aCategory().named("Web Servers").active(false).build();
      await loadCatalog(db, { vendors: [], categories: [web], products: [] });
      await loadCatalog(db, {
        vendors: [],
        categories: [],
        products: [{ ...aProduct().named("nginx").build(), categories: ["web-servers"] }],
      });
      expect((await snapshot()).categories.map((c) => [c.slug, c.active])).toEqual([
        ["web-servers", true],
      ]);
    });

    test("a Category hidden although it has content stays hidden", async () => {
      const hiddenMid = {
        ...mid,
        links: [{ label: "x", url: "https://example.org" }],
        description: "d",
      };
      await loadCatalog(db, { vendors: [], categories: [top, hiddenMid], products: [] });
      await loadCatalog(db, {
        vendors: [],
        categories: [],
        products: [{ ...aProduct().named("Q").build(), categories: ["mid"] }],
      });
      expect((await snapshot()).categories.map((c) => [c.slug, c.active])).toEqual([
        ["top", false],
        ["mid", false],
      ]);
    });

    test("the depth check counts the database's levels above a named parent", async () => {
      const low = aCategory().named("Low").under(mid).active(false).build();
      await loadCatalog(db, { vendors: [], categories: [top, mid, low], products: [] });
      const tooDeep = aCategory().named("Deep").under(low).build();
      await expect(
        loadCatalog(db, { vendors: [], categories: [tooDeep], products: [] }),
      ).rejects.toThrow('Category "deep" is 4 levels deep');
    });
  });
});

describe("loading Vendors", () => {
  const microsoft = aVendor()
    .named("Microsoft")
    .knownAs(
      { kind: "cpe-vendor", value: "microsoft" },
      { kind: "cve-vendor", value: "Microsoft" },
    );

  test("links a Product to a Vendor from the same file, and is idempotent", async () => {
    const catalog = aCatalog()
      .withVendor(microsoft)
      .withProduct(aProduct().named("Windows").byVendor("microsoft"))
      .build();
    const first = await loadCatalog(db, catalog);
    expect(first.vendors).toEqual({ created: 1, updated: 0, unchanged: 0 });
    const before = {
      ...(await snapshot()),
      vendors: await db.select().from(schema.vendors),
      names: await db.select().from(schema.vendorNames),
    };
    const second = await loadCatalog(db, catalog);
    expect(second.vendors).toEqual({ created: 0, updated: 0, unchanged: 1 });
    expect({
      ...(await snapshot()),
      vendors: await db.select().from(schema.vendors),
      names: await db.select().from(schema.vendorNames),
    }).toEqual(before);
    const [vendor] = before.vendors;
    expect(before.products[0]?.vendorId).toBe(vendor?.id ?? -1);
    expect(before.names.map((n) => `${n.kind}:${n.value}`).sort()).toEqual([
      "cpe-vendor:microsoft",
      "cve-vendor:Microsoft",
    ]);
  });

  test("a later file links Products to a Vendor already in the database", async () => {
    await loadCatalog(db, aCatalog().withVendor(microsoft).build());
    await loadCatalog(
      db,
      aCatalog().withProduct(aProduct().named("Office").byVendor("microsoft")).build(),
    );
    const [product] = (await snapshot()).products;
    expect(product?.vendorId).not.toBeNull();
  });

  test("refuses, writing nothing, a Product whose Vendor is nowhere", async () => {
    const before = await snapshot();
    await expect(
      loadCatalog(db, aCatalog().withProduct(aProduct().named("X").byVendor("nobody")).build()),
    ).rejects.toThrow('Product "X" has Vendor "nobody", which is not in this file or the database');
    expect(await snapshot()).toEqual(before);
  });

  test("refuses a Vendor name already held under another slug", async () => {
    await loadCatalog(db, aCatalog().withVendor(microsoft).build());
    const renamed = aVendor().named("Microsoft").withSlug("msft");
    await expect(loadCatalog(db, aCatalog().withVendor(renamed).build())).rejects.toThrow(
      'Vendor "Microsoft" already exists with slug "microsoft"',
    );
  });

  test("refuses a name another Vendor holds, even spelt differently", async () => {
    await loadCatalog(db, aCatalog().withVendor(microsoft).build());
    const copy = aVendor()
      .named("Microsoft Corp")
      .knownAs({ kind: "cve-vendor", value: "microsoft" });
    await expect(loadCatalog(db, aCatalog().withVendor(copy).build())).rejects.toBeInstanceOf(
      CatalogConflictError,
    );
  });

  test("a Vendor's names follow the file, and a Product left without a Vendor loses it", async () => {
    await loadCatalog(
      db,
      aCatalog()
        .withVendor(microsoft)
        .withProduct(aProduct().named("Edge").withSlug("edge").byVendor("microsoft"))
        .build(),
    );
    await loadCatalog(
      db,
      aCatalog()
        .withVendor(
          aVendor().named("Microsoft").knownAs({ kind: "cpe-vendor", value: "microsoft" }),
        )
        .withProduct(aProduct().named("Edge").withSlug("edge"))
        .build(),
    );
    expect((await db.select().from(schema.vendorNames)).map((n) => n.value)).toEqual(["microsoft"]);
    expect((await snapshot()).products[0]?.vendorId).toBeNull();
  });
});

describe("loading Category feeds", () => {
  const CISA = "https://www.cisa.gov/news.xml";
  const NCSC = "https://www.ncsc.gov.uk/api/1/services/v1/all-rss-feed.xml";
  const feed = (url: string, publisher: string) => ({
    url,
    publisher,
    publisherKind: "official" as const,
    terms: null,
  });
  const feedRows = () =>
    db
      .select({
        url: schema.categoryFeeds.url,
        sourceId: schema.categoryFeeds.sourceId,
        publisher: schema.categoryFeeds.publisher,
      })
      .from(schema.categoryFeeds)
      .orderBy(asc(schema.categoryFeeds.url));

  test("a Category's feeds follow the file, make it active, and repeat safely", async () => {
    const news = aCategory().named("News").ofKind("feed");
    const first = await loadCatalog(
      db,
      aCatalog()
        .withCategory(news.withFeeds(feed(CISA, "CISA")))
        .build(),
    );
    expect(first.categoryFeeds).toEqual({ added: 1, removed: 0 });
    expect(await feedRows()).toEqual([
      { url: CISA, sourceId: "feed:www.cisa.gov/news.xml", publisher: "CISA" },
    ]);
    expect((await snapshot()).categories.map((c) => c.active)).toEqual([true]);

    const again = await loadCatalog(db, aCatalog().withCategory(news).build());
    expect(again.categoryFeeds).toEqual({ added: 0, removed: 0 });

    const swapped = await loadCatalog(
      db,
      aCatalog()
        .withCategory(news.withFeeds(feed(NCSC, "NCSC")))
        .build(),
    );
    expect(swapped.categoryFeeds).toEqual({ added: 1, removed: 1 });
    expect((await feedRows()).map((f) => f.publisher)).toEqual(["NCSC"]);
  });

  test("refuses a feed a Product owns, and a Product feed a Category owns", async () => {
    await loadCatalog(
      db,
      aCatalog().withProduct(aProduct().named("CISA site").withFeed(CISA)).build(),
    );
    await expect(
      loadCatalog(
        db,
        aCatalog()
          .withCategory(aCategory().named("News").withFeeds(feed(CISA, "CISA")))
          .build(),
      ),
    ).rejects.toThrow(CatalogConflictError);
    await loadCatalog(
      db,
      aCatalog()
        .withCategory(aCategory().named("News").withFeeds(feed(NCSC, "NCSC")))
        .build(),
    );
    await expect(
      loadCatalog(db, aCatalog().withProduct(aProduct().named("NCSC site").withFeed(NCSC)).build()),
    ).rejects.toThrow('already belongs to Category "News"');
  });

  test("refuses a feed another Category in the database describes differently", async () => {
    await loadCatalog(
      db,
      aCatalog()
        .withCategory(aCategory().named("A").withFeeds(feed(CISA, "CISA")))
        .build(),
    );
    await expect(
      loadCatalog(
        db,
        aCatalog()
          .withCategory(aCategory().named("B").withFeeds(feed(CISA, "US-CERT")))
          .build(),
      ),
    ).rejects.toThrow('Category "A" in the database lists it with another publisher or terms');
    await loadCatalog(
      db,
      aCatalog()
        .withCategory(aCategory().named("B").withFeeds(feed(CISA, "CISA")))
        .build(),
    );
    expect(await feedRows()).toHaveLength(2);
  });

  test("accepts a feed another Category lists with the same terms, whatever their key order", async () => {
    const terms = {
      termsUrl: "https://www.cisa.gov/notification",
      credit: "CISA",
      store: "full",
      display: "excerpt",
      redistribute: "allowed",
      commercial: "allowed",
      logos: "not-allowed",
      reviewedAt: "2026-12-24",
      review: "reviewed",
      caveats: "",
    } as const;
    const termed = { ...feed(CISA, "CISA"), terms };
    await loadCatalog(
      db,
      aCatalog().withCategory(aCategory().named("A").withFeeds(termed)).build(),
    );
    await loadCatalog(
      db,
      aCatalog().withCategory(aCategory().named("B").withFeeds(termed)).build(),
    );
    expect(await feedRows()).toHaveLength(2);
  });

  test("refuses a Product's feed spelled another way", async () => {
    await loadCatalog(
      db,
      aCatalog().withProduct(aProduct().named("CISA site").withFeed(CISA)).build(),
    );
    await expect(
      loadCatalog(
        db,
        aCatalog()
          .withCategory(
            aCategory().named("News").withFeeds(feed("https://WWW.CISA.gov/news.xml", "CISA")),
          )
          .build(),
      ),
    ).rejects.toThrow('already belongs to Product "CISA site"');
  });

  test("one file can move a feed from a Product to a Category", async () => {
    const site = aProduct().named("CISA site");
    await loadCatalog(db, aCatalog().withProduct(site.withFeed(CISA)).build());
    const moved = await loadCatalog(db, {
      vendors: [],
      categories: [aCategory().named("News").withFeeds(feed(CISA, "CISA")).build()],
      products: [aProduct().named("CISA site").build()],
    });
    expect(moved.categoryFeeds).toEqual({ added: 1, removed: 0 });
    expect(moved.feeds).toEqual({ added: 0, removed: 1 });
  });

  test("a Category with feeds hidden on purpose stays hidden when a Product names it", async () => {
    await loadCatalog(
      db,
      aCatalog()
        .withCategory(aCategory().named("News").active(false).withFeeds(feed(CISA, "CISA")))
        .build(),
    );
    await loadCatalog(db, {
      vendors: [],
      categories: [],
      products: [{ ...aProduct().named("P").build(), categories: ["news"] }],
    });
    expect((await snapshot()).categories.map((c) => c.active)).toEqual([false]);
  });

  test("a Category with feeds is not hidden when the file empties it of Products", async () => {
    const news = aCategory().named("News").withFeeds(feed(CISA, "CISA")).build();
    await loadCatalog(db, {
      vendors: [],
      categories: [news],
      products: [aProduct().named("P").inCategories(news).build()],
    });
    await loadCatalog(db, {
      vendors: [],
      categories: [],
      products: [aProduct().named("P").build()],
    });
    expect((await snapshot()).categories.map((c) => c.active)).toEqual([true]);
  });
});

describe("keeping only new catalog entries", () => {
  test("drops entries the database holds by slug or Identifier, so the Admin's edits stay", async () => {
    const acme = aVendor().named("Acme");
    await loadCatalog(
      db,
      aCatalog()
        .withVendor(acme)
        .withCategory(aCategory().named("CMS"))
        .withProduct(
          aProduct().named("Old").byVendor("acme").withIdentifier(cpe("cpe:2.3:a:x:old")),
        )
        .build(),
    );
    // The Admin renames the Category and the Product.
    await db.update(schema.categories).set({ name: "Edited CMS" });
    await db.update(schema.products).set({ name: "Edited" });

    const file = aCatalog()
      .withVendor(acme, aVendor().named("Beta"))
      .withCategory(aCategory().named("CMS"), aCategory().named("Shops"))
      .withProduct(
        aProduct().named("Old").byVendor("acme"),
        aProduct().named("Renamed").withIdentifier(cpe("cpe:2.3:a:x:old")),
        aProduct().named("New").byVendor("acme").withIdentifier(keyword("new")),
      )
      .build();
    const { catalog: fresh, productsWithHeldIdentifiers } = await keepNewCatalogEntries(db, file);
    expect(fresh.vendors.map((v) => v.slug)).toEqual(["beta"]);
    expect(fresh.categories.map((c) => c.slug)).toEqual(["shops"]);
    expect(fresh.products.map((p) => p.slug)).toEqual(["new"]);
    expect(productsWithHeldIdentifiers).toEqual(["renamed"]);

    await loadCatalog(db, fresh);
    const after = await snapshot();
    expect(after.categories.map((c) => c.name).sort()).toEqual(["Edited CMS", "Shops"]);
    expect(after.products.map((p) => p.name).sort()).toEqual(["Edited", "New"]);
    // Nothing new: the result loads nothing.
    expect((await keepNewCatalogEntries(db, file)).catalog).toEqual({
      categories: [],
      vendors: [],
      products: [],
    });
  });

  test("leaves out the Products and Categories the Admin deleted", async () => {
    await db.insert(schema.adminAudit).values([
      { action: "catalog.delete", target: "product:gone" },
      { action: "catalog.delete", target: "category:old-cms" },
    ]);
    try {
      const file = aCatalog()
        .withCategory(aCategory().named("Old CMS"), aCategory().named("CMS"))
        .withProduct(aProduct().named("Gone"), aProduct().named("Kept"))
        .build();
      const { catalog } = await keepNewCatalogEntries(db, file);
      expect(catalog.categories.map((c) => c.slug)).toEqual(["cms"]);
      expect(catalog.products.map((p) => p.slug)).toEqual(["kept"]);
    } finally {
      await db.execute(sql`TRUNCATE admin_audit`);
    }
  });

  test("a held Category with no parent takes the file's parents and keeps the Admin's name", async () => {
    await loadCatalog(
      db,
      aCatalog().withCategory(aCategory().named("CMS")).withProduct(aProduct().named("P")).build(),
    );
    await db.update(schema.categories).set({ name: "Edited CMS" });
    const web = aCategory().named("Web").asSection();
    const file = aCatalog().withCategory(web, aCategory().named("CMS").under("web")).build();

    await loadCatalog(db, (await keepNewCatalogEntries(db, file)).catalog);
    const tree = await readCatalogFromDb(db);
    const cms = tree.categories.find((c) => c.slug === "cms");
    expect(cms?.name).toBe("Edited CMS");
    expect(cms?.parents.map((p) => p.slug)).toEqual(["web"]);
  });

  test("once sections exist, a Category the Admin took out of the tree stays out", async () => {
    const web = aCategory().named("Web").asSection();
    await loadCatalog(
      db,
      aCatalog()
        .withCategory(web, aCategory().named("CMS").under("web"))
        .withProduct(aProduct().named("P").inCategories("cms"))
        .build(),
    );
    await db.execute(sql`DELETE FROM category_parents`);
    const file = aCatalog().withCategory(web, aCategory().named("CMS").under("web")).build();
    expect((await keepNewCatalogEntries(db, file)).catalog.categories).toEqual([]);
  });
});
