import type { Catalog, Identifier, ProductFeed } from "@sti/core";
import {
  categoryHasContent,
  describeIdentifier,
  ENDOFLIFE_DATE_SOURCE_ID,
  feedSourceId,
  findCategoryTreeProblems,
  identifierKey,
  MAX_CATEGORY_DEPTH,
  vendorNameKey,
} from "@sti/core";
import { and, eq, inArray, ne, notInArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { lockRebuild, markRecordsPending } from "../advisories/mark-records-pending.ts";
import type { Database } from "../open-db.ts";
import {
  adminAudit,
  categories,
  categoryFeeds,
  categoryParents,
  categoryRelated,
  identifiers,
  productCategories,
  productFeeds,
  products,
  vendorNames,
  vendors,
} from "../schema.ts";
import { splitIntoBatches } from "../split-into-batches.ts";
import { storeLifecyclesFromRecords } from "../sync/store-lifecycles-from-records.ts";
import { readCatalogFromDb } from "./read-catalog-from-db.ts";

/**
 * Writes a Catalog into the database. Idempotent: loading the same
 * Catalog twice leaves every row, ID and timestamp as it was.
 *
 * Categories are upserted by slug. A Product is found by its slug, or else by
 * its exact or name Identifiers: a file entry with a new
 * slug whose Identifiers belong to a Product the file does not name updates
 * that Product, which keeps its slug. Each loaded Product's Categories,
 * Identifiers and feeds are made to equal the file: new ones are added,
 * removed ones deleted, unchanged ones untouched (so the IDs that Matches point
 * at stay stable). Products and Categories missing from the file are left
 * alone: pruning is a deliberate Admin action, never a load.
 */

export interface LoadCounts {
  readonly created: number;
  readonly updated: number;
  readonly unchanged: number;
}

export interface LoadSummary {
  readonly vendors: LoadCounts;
  /** Vendors' outside names, which the Vendor counts leave out. */
  readonly vendorNames: { readonly added: number; readonly removed: number };
  readonly categories: LoadCounts;
  readonly products: LoadCounts;
  /** Products found by their Identifiers rather than their slug. */
  readonly productsFoundByIdentifiers: number;
  readonly identifiers: { readonly added: number; readonly removed: number };
  readonly feeds: { readonly added: number; readonly removed: number };
  /** Feeds the file's Categories own. */
  readonly categoryFeeds: { readonly added: number; readonly removed: number };
  readonly links: { readonly added: number; readonly removed: number };
}

export class CatalogConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CatalogConflictError";
  }
}

/** `xmax = 0` is true for a row this statement inserted, false for one it updated. */
const insertedFlag = sql<boolean>`(xmax = 0)`;

function counts(total: number, rows: readonly { inserted: boolean }[]): LoadCounts {
  const created = rows.filter((r) => r.inserted).length;
  const updated = rows.length - created;
  return { created, updated, unchanged: total - created - updated };
}

const keyOf = (kind: string, value: string) => `${kind}\u0000${value}`;

/**
 * Postgres allows at most 65,535 bind parameters per statement, so large
 * Catalogs are written and looked up in slices (at most 7 parameters per row).
 */
const ROWS_PER_STATEMENT = 1_000;
const KEYS_PER_LOOKUP = 10_000;

/** Runs `query` once per slice of `keys` and concatenates the results. */
async function inSlices<K, R>(
  keys: readonly K[],
  size: number,
  query: (slice: K[]) => Promise<R[]>,
): Promise<R[]> {
  const results: R[] = [];
  for (const slice of splitIntoBatches(keys, size)) results.push(...(await query(slice)));
  return results;
}

function identifierData(identifier: Identifier): Record<string, string> {
  const { kind: _kind, ...data } = identifier;
  return data;
}

/**
 * Gives each file Product whose slug is not in the database the slug of the
 * Product that already owns its exact or name Identifiers, so importing a file
 * again updates Products instead of duplicating them. A Product the
 * file also names by slug is not taken over: the file is moving Identifiers
 * between its own Products.
 */
export async function findProductsByIdentifiers(
  tx: Database,
  catalog: Catalog,
): Promise<{ catalog: Catalog; found: number }> {
  const fileSlugs = new Set(catalog.products.map((p) => p.slug));
  const known = new Set(
    (
      await inSlices([...fileSlugs], KEYS_PER_LOOKUP, (slugs) =>
        tx.select({ slug: products.slug }).from(products).where(inArray(products.slug, slugs)),
      )
    ).map((r) => r.slug),
  );
  const unknown = catalog.products.filter((p) => !known.has(p.slug));
  const values = [
    ...new Set(
      unknown.flatMap((p) =>
        p.identifiers.filter((i) => i.kind !== "keyword").map((i) => identifierKey(i)),
      ),
    ),
  ];
  if (values.length === 0) return { catalog, found: 0 };
  const owned = await inSlices(values, KEYS_PER_LOOKUP, (slice) =>
    tx
      .select({ kind: identifiers.kind, value: identifiers.value, slug: products.slug })
      .from(identifiers)
      .innerJoin(products, eq(products.id, identifiers.productId))
      .where(and(ne(identifiers.kind, "keyword"), inArray(identifiers.value, slice))),
  );
  const ownerSlug = new Map(owned.map((o) => [keyOf(o.kind, o.value), o.slug]));

  const takenBy = new Map<string, string>();
  let found = 0;
  const resolved = catalog.products.map((product) => {
    if (known.has(product.slug)) return product;
    const owners = new Set<string>();
    for (const identifier of product.identifiers) {
      const owner = ownerSlug.get(keyOf(identifier.kind, identifierKey(identifier)));
      if (owner !== undefined && !fileSlugs.has(owner)) owners.add(owner);
    }
    if (owners.size === 0) return product;
    if (owners.size > 1) {
      throw new CatalogConflictError(
        `Product "${product.name}": its Identifiers belong to ${owners.size} Products in the database ` +
          `(${[...owners].map((o) => `"${o}"`).join(", ")}); give it the slug of the one it is`,
      );
    }
    const slug = [...owners][0] as string;
    const earlier = takenBy.get(slug);
    if (earlier !== undefined) {
      throw new CatalogConflictError(
        `Products "${earlier}" and "${product.name}" both have Identifiers of Product "${slug}" in the database`,
      );
    }
    takenBy.set(slug, product.name);
    found++;
    return { ...product, slug };
  });
  return { catalog: { ...catalog, products: resolved }, found };
}

export interface NewCatalogEntries {
  readonly catalog: Catalog;
  /** New Products left out because an Identifier of theirs belongs to a Product in the database. */
  readonly productsWithHeldIdentifiers: readonly string[];
}

/**
 * Keeps only the Categories, Vendors and Products the database does not hold
 * yet, so loading the result adds new catalog entries and never changes a row
 * the Admin may have edited. Entries the Admin deleted stay deleted. A Product
 * whose exact or name Identifier belongs to a Product in the database is left
 * out and named, since taking that Identifier would change the held Product.
 * One exception, before the database has any section: a held Category with no
 * parent takes the file's parents and keeps everything else, so a database
 * seeded before the taxonomy can load it.
 */
export async function keepNewCatalogEntries(
  tx: Database,
  catalog: Catalog,
): Promise<NewCatalogEntries> {
  const heldSlugs = async (
    table: typeof categories | typeof vendors | typeof products,
    slugs: readonly string[],
  ) =>
    new Set(
      (
        await inSlices(slugs, KEYS_PER_LOOKUP, (slice) =>
          tx.select({ slug: table.slug }).from(table).where(inArray(table.slug, slice)),
        )
      ).map((r) => r.slug),
    );
  const heldCategories = await heldSlugs(
    categories,
    catalog.categories.map((c) => c.slug),
  );
  const heldVendors = await heldSlugs(
    vendors,
    catalog.vendors.map((v) => v.slug),
  );
  const heldProducts = await heldSlugs(
    products,
    catalog.products.map((p) => p.slug),
  );
  const deleted = new Set(
    (
      await tx
        .select({ target: adminAudit.target })
        .from(adminAudit)
        .where(eq(adminAudit.action, "catalog.delete"))
    ).map((r) => r.target),
  );

  const unknown = catalog.products.filter(
    (p) => !heldProducts.has(p.slug) && !deleted.has(`product:${p.slug}`),
  );
  const matchable = (p: Catalog["products"][number]) =>
    p.identifiers.filter((i) => i.kind !== "keyword");
  const values = [...new Set(unknown.flatMap((p) => matchable(p).map((i) => identifierKey(i))))];
  const owned = new Set(
    (
      await inSlices(values, KEYS_PER_LOOKUP, (slice) =>
        tx
          .select({ kind: identifiers.kind, value: identifiers.value })
          .from(identifiers)
          .where(and(ne(identifiers.kind, "keyword"), inArray(identifiers.value, slice))),
      )
    ).map((o) => keyOf(o.kind, o.value)),
  );
  const holdsIdentifier = (p: Catalog["products"][number]) =>
    matchable(p).some((i) => owned.has(keyOf(i.kind, identifierKey(i))));

  const [section] = await tx
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.section, true))
    .limit(1);
  const child = alias(categories, "child");
  const withParent =
    section !== undefined
      ? heldCategories
      : new Set(
          (
            await inSlices([...heldCategories], KEYS_PER_LOOKUP, (slugs) =>
              tx
                .select({ slug: child.slug })
                .from(categoryParents)
                .innerJoin(child, eq(child.id, categoryParents.childId))
                .where(inArray(child.slug, slugs)),
            )
          ).map((r) => r.slug),
        );
  const orphans = catalog.categories.filter(
    (c) => heldCategories.has(c.slug) && !withParent.has(c.slug) && c.parents.length > 0,
  );
  const held = orphans.length === 0 ? [] : (await readCatalogFromDb(tx)).categories;
  const adopted = orphans.flatMap((c) => {
    const inDb = held.find((h) => h.slug === c.slug);
    return inDb === undefined ? [] : [{ ...inDb, parents: c.parents }];
  });
  return {
    catalog: {
      categories: [
        ...catalog.categories.filter(
          (c) => !heldCategories.has(c.slug) && !deleted.has(`category:${c.slug}`),
        ),
        ...adopted,
      ],
      vendors: catalog.vendors.filter((v) => !heldVendors.has(v.slug)),
      products: unknown.filter((p) => !holdsIdentifier(p)),
    },
    productsWithHeldIdentifiers: unknown.filter(holdsIdentifier).map((p) => p.slug),
  };
}

/** The SQL names of the Category columns a catalog file sets. */
const CATEGORY_COLUMNS = (
  [
    "name",
    "watchAll",
    "kind",
    "description",
    "icon",
    "seoTitle",
    "seoDescription",
    "active",
    "featured",
    "section",
    "position",
    "filter",
    "links",
  ] as const
).map((key) => [key, categories[key].name] as const);

/**
 * Gives each file Category that leaves `parents` or `related` out the ones it has in the
 * database, so the rest of the load treats them as the file's own.
 */
async function keepDatabaseLinks(tx: Database, file: Catalog): Promise<Catalog> {
  return keepDatabaseRelated(tx, await keepDatabaseParents(tx, file));
}

async function keepDatabaseRelated(tx: Database, catalog: Catalog): Promise<Catalog> {
  const keep = catalog.categories.filter((c) => c.keepsDatabaseRelated).map((c) => c.slug);
  if (keep.length === 0) return catalog;
  const other = alias(categories, "other");
  const links = await inSlices(keep, KEYS_PER_LOOKUP, (slugs) =>
    tx
      .select({ slug: categories.slug, related: other.slug })
      .from(categoryRelated)
      .innerJoin(categories, eq(categories.id, categoryRelated.categoryId))
      .innerJoin(other, eq(other.id, categoryRelated.relatedId))
      .where(inArray(categories.slug, slugs)),
  );
  if (links.length === 0) return catalog;
  return {
    ...catalog,
    categories: catalog.categories.map((c) =>
      c.keepsDatabaseRelated
        ? { ...c, related: links.filter((l) => l.slug === c.slug).map((l) => l.related) }
        : c,
    ),
  };
}

async function keepDatabaseParents(tx: Database, catalog: Catalog): Promise<Catalog> {
  const keep = catalog.categories.filter((c) => c.keepsDatabaseParents).map((c) => c.slug);
  if (keep.length === 0) return catalog;
  const child = alias(categories, "child");
  const edges = await inSlices(keep, KEYS_PER_LOOKUP, (slugs) =>
    tx
      .select({ child: child.slug, parent: categories.slug, position: categoryParents.position })
      .from(categoryParents)
      .innerJoin(child, eq(child.id, categoryParents.childId))
      .innerJoin(categories, eq(categories.id, categoryParents.parentId))
      .where(inArray(child.slug, slugs)),
  );
  if (edges.length === 0) return catalog;
  return {
    ...catalog,
    categories: catalog.categories.map((c) =>
      c.keepsDatabaseParents
        ? {
            ...c,
            parents: edges
              .filter((e) => e.child === c.slug)
              .map((e) => ({ slug: e.parent, position: e.position })),
          }
        : c,
    ),
  };
}

/**
 * Refuses a load that would make the tree deeper than three or cyclic,
 * before anything is written: the file's Categories get the
 * file's parents, every other Category keeps the parents it has.
 */
async function refuseBadCategoryTree(tx: Database, catalog: Catalog): Promise<void> {
  const parentsOf = new Map(catalog.categories.map((c) => [c.slug, c.parents.map((p) => p.slug)]));
  const inFile = new Set(parentsOf.keys());
  const child = alias(categories, "child");
  const edges = await tx
    .select({ child: child.slug, parent: categories.slug })
    .from(categoryParents)
    .innerJoin(child, eq(child.id, categoryParents.childId))
    .innerJoin(categories, eq(categories.id, categoryParents.parentId));
  for (const edge of edges) {
    if (inFile.has(edge.child)) continue;
    parentsOf.set(edge.child, [...(parentsOf.get(edge.child) ?? []), edge.parent]);
  }
  const [problem] = findCategoryTreeProblems(parentsOf);
  if (problem !== undefined) {
    throw new CatalogConflictError(`Category "${problem.slug}" ${problem.message}`);
  }
}

/**
 * Whether each file Category is active once loaded. Content counts
 * the file's Products and those already in the database that the file leaves
 * alone. A left-out `active` follows the content; `true` with none is refused.
 */
async function settleCategoryActive(tx: Database, catalog: Catalog): Promise<Map<string, boolean>> {
  const fileProducts = new Set(catalog.products.map((p) => p.slug));
  const productCount = new Map<string, number>();
  const countOne = (slug: string) => productCount.set(slug, (productCount.get(slug) ?? 0) + 1);
  for (const product of catalog.products) product.categories.forEach(countOne);
  const held = await inSlices(
    catalog.categories.map((c) => c.slug),
    KEYS_PER_LOOKUP,
    (slugs) =>
      tx
        .select({ category: categories.slug, product: products.slug })
        .from(productCategories)
        .innerJoin(categories, eq(categories.id, productCategories.categoryId))
        .innerJoin(products, eq(products.id, productCategories.productId))
        .where(inArray(categories.slug, slugs)),
  );
  for (const row of held) if (!fileProducts.has(row.product)) countOne(row.category);

  // A section or group is filled by its active children: from the file, or
  // already in the database and left alone by the file.
  const fileSlugs = new Set(catalog.categories.map((c) => c.slug));
  const child = alias(categories, "child");
  const dbChildren = await inSlices([...fileSlugs], KEYS_PER_LOOKUP, (slugs) =>
    tx
      .select({ parent: categories.slug, child: child.slug, active: child.active })
      .from(categoryParents)
      .innerJoin(child, eq(child.id, categoryParents.childId))
      .innerJoin(categories, eq(categories.id, categoryParents.parentId))
      .where(inArray(categories.slug, slugs)),
  );
  const hasActiveDbChild = new Set(
    dbChildren.filter((e) => e.active && !fileSlugs.has(e.child)).map((e) => e.parent),
  );
  const fileChildren = new Map<string, string[]>();
  for (const c of catalog.categories) {
    for (const p of c.parents)
      fileChildren.set(p.slug, [...(fileChildren.get(p.slug) ?? []), c.slug]);
  }

  const active = new Map<string, boolean>();
  const hasContent = new Map<string, boolean>();
  // Leaves settle first, then their parents: one pass per level.
  for (let pass = 0; pass < MAX_CATEGORY_DEPTH; pass++) {
    for (const category of catalog.categories) {
      const filled =
        categoryHasContent(category, productCount.get(category.slug) ?? 0) ||
        hasActiveDbChild.has(category.slug) ||
        (fileChildren.get(category.slug) ?? []).some((slug) => active.get(slug) === true);
      hasContent.set(category.slug, filled);
      active.set(category.slug, category.active ?? filled);
    }
  }

  // Once there are sections, every other active Category sits under one.
  // Before then (Catalogs from before the taxonomy), parentless Categories are the top level.
  const sectionsInDb = await tx
    .select({ slug: categories.slug })
    .from(categories)
    .where(eq(categories.section, true));
  const sectionsExist =
    catalog.categories.some((c) => c.section) || sectionsInDb.some((s) => !fileSlugs.has(s.slug));

  for (const category of catalog.categories) {
    if (category.active === true && hasContent.get(category.slug) !== true) {
      throw new CatalogConflictError(
        `Category "${category.name}" cannot be active with nothing to show: add a Product, a filter, a description with a link, or an active child`,
      );
    }
    if (
      active.get(category.slug) &&
      sectionsExist &&
      !category.section &&
      category.parents.length === 0
    ) {
      throw new CatalogConflictError(
        `Category "${category.name}" is active but has no parent; put it under a section, or make it a section`,
      );
    }
  }
  if (sectionsExist) {
    const loose = await tx
      .select({ slug: categories.slug, name: categories.name })
      .from(categories)
      .where(
        and(
          eq(categories.active, true),
          eq(categories.section, false),
          sql`NOT EXISTS (SELECT 1 FROM category_parents cp WHERE cp.child_id = categories.id)`,
        ),
      );
    const [orphan] = loose.filter((c) => !fileSlugs.has(c.slug));
    if (orphan !== undefined) {
      throw new CatalogConflictError(
        `Category "${orphan.name}" in the database is active but has no parent, so it would not be shown under any section; give it a parent in this file, or set it inactive`,
      );
    }
  }
  return active;
}

/**
 * After a load moves Products out of Categories, hides those left with
 * nothing to show, so an active Category is never empty.
 * shortcut: one level only; a parent emptied by this stays active until its next load.
 */
async function hideEmptiedCategories(tx: Database, categoryIds: readonly number[]): Promise<void> {
  if (categoryIds.length === 0) return;
  await tx
    .update(categories)
    .set({ active: false, updatedAt: new Date() })
    .where(
      and(
        inArray(categories.id, [...categoryIds]),
        eq(categories.active, true),
        sql`${categories.filter} IS NULL`,
        sql`NOT (${categories.description} IS NOT NULL AND jsonb_array_length(${categories.links}) > 0)`,
        // Qualified by hand: an UPDATE's columns render unqualified, which a subquery would misread.
        sql`NOT EXISTS (SELECT 1 FROM product_categories pc WHERE pc.category_id = categories.id)`,
        sql`NOT EXISTS (SELECT 1 FROM category_feeds cf WHERE cf.category_id = categories.id)`,
        sql`NOT EXISTS (SELECT 1 FROM category_parents cp JOIN categories kid ON kid.id = cp.child_id WHERE cp.parent_id = categories.id AND kid.active)`,
      ),
    );
}

/**
 * A file may name a Category it does not declare, as a parent, a related
 * Category or a Product's Category: it refers to one already in the database
 * by slug. Refuses the load if any is missing, before anything is written.
 * Returns those of them, and their ancestors, that are hidden only for being
 * empty, so `showNamedCategoriesNowFilled` can switch them on after the load.
 * One hidden although it has content was hidden on purpose, and stays hidden.
 */
async function findNamedCategories(tx: Database, catalog: Catalog): Promise<number[]> {
  const declared = new Set(catalog.categories.map((c) => c.slug));
  const named = [
    ...new Set([
      ...catalog.categories.flatMap((c) => [...c.parents.map((p) => p.slug), ...c.related]),
      ...catalog.products.flatMap((p) => p.categories),
    ]),
  ].filter((slug) => !declared.has(slug));
  if (named.length === 0) return [];
  const found = new Set(
    (
      await inSlices(named, KEYS_PER_LOOKUP, (slugs) =>
        tx
          .select({ slug: categories.slug })
          .from(categories)
          .where(inArray(categories.slug, slugs)),
      )
    ).map((r) => r.slug),
  );
  const missing = named.filter((slug) => !found.has(slug));
  if (missing.length > 0) {
    throw new CatalogConflictError(
      `Category ${missing.map((m) => `"${m}"`).join(", ")} is not declared in the file and not in the database; declare it under categories, or load the file that does first`,
    );
  }
  // The named Categories and their ancestors, at most MAX_CATEGORY_DEPTH levels up.
  const ids = new Set(
    (
      await inSlices(named, KEYS_PER_LOOKUP, (slugs) =>
        tx.select({ id: categories.id }).from(categories).where(inArray(categories.slug, slugs)),
      )
    ).map((r) => r.id),
  );
  let frontier = [...ids];
  for (let level = 1; level < MAX_CATEGORY_DEPTH && frontier.length > 0; level++) {
    const up = await inSlices(frontier, KEYS_PER_LOOKUP, (slice) =>
      tx
        .select({ id: categoryParents.parentId })
        .from(categoryParents)
        .where(inArray(categoryParents.childId, slice)),
    );
    frontier = up.map((r) => r.id).filter((id) => !ids.has(id));
    for (const id of frontier) ids.add(id);
  }
  const hidden = await inSlices([...ids], KEYS_PER_LOOKUP, (slice) =>
    tx
      .select({ id: categories.id, slug: categories.slug })
      .from(categories)
      .where(
        and(
          inArray(categories.id, slice),
          eq(categories.active, false),
          sql`${categories.filter} IS NULL`,
          sql`NOT (${categories.description} IS NOT NULL AND jsonb_array_length(${categories.links}) > 0)`,
          sql`NOT EXISTS (SELECT 1 FROM product_categories pc WHERE pc.category_id = ${categories.id})`,
          sql`NOT EXISTS (SELECT 1 FROM category_feeds cf WHERE cf.category_id = ${categories.id})`,
          sql`NOT EXISTS (SELECT 1 FROM category_parents cp JOIN categories kid ON kid.id = cp.child_id WHERE cp.parent_id = ${categories.id} AND kid.active)`,
        ),
      ),
  );
  // An explicit `active: false` in the file keeps a declared ancestor hidden.
  const keptHidden = new Set(
    catalog.categories.filter((c) => c.active === false).map((c) => c.slug),
  );
  return hidden.filter((r) => !keptHidden.has(r.slug)).map((r) => r.id);
}

/**
 * Switches on the Categories `findNamedCategories` found hidden only for being
 * empty, once the load gave them a Product or an active child, so
 * a file can fill a seeded section or group without declaring it again.
 * Only those under a parent, or sections, so none shows outside the tree;
 * before any section exists, parentless Categories are the top level.
 */
async function showNamedCategoriesNowFilled(tx: Database, ids: readonly number[]): Promise<void> {
  if (ids.length === 0) return;
  // Leaves first, then their parents: one pass per level.
  for (let pass = 0; pass < MAX_CATEGORY_DEPTH; pass++) {
    await tx
      .update(categories)
      .set({ active: true, updatedAt: new Date() })
      .where(
        and(
          inArray(categories.id, [...ids]),
          eq(categories.active, false),
          // Qualified by hand: an UPDATE's columns render unqualified, which a subquery would misread.
          sql`(${categories.section} OR EXISTS (SELECT 1 FROM category_parents cp WHERE cp.child_id = categories.id) OR NOT EXISTS (SELECT 1 FROM categories s WHERE s.section))`,
          sql`(EXISTS (SELECT 1 FROM product_categories pc WHERE pc.category_id = categories.id) OR EXISTS (SELECT 1 FROM category_parents cp JOIN categories kid ON kid.id = cp.child_id WHERE cp.parent_id = categories.id AND kid.active))`,
        ),
      );
  }
}

/**
 * Makes each file Category's feeds equal the file's. A feed URL a
 * Product owns is refused, and so is one another Category in the database
 * lists with a different publisher or terms: one URL is one Source.
 */
/** Terms compared by value: jsonb hands keys back in its own order. */
function sameTerms(a: object | null, b: object | null): boolean {
  if (a === null || b === null) return a === b;
  const keys = (o: object) => Object.keys(o).sort();
  return JSON.stringify(a, keys(a)) === JSON.stringify(b, keys(b));
}

async function writeCategoryFeeds(
  tx: Database,
  catalog: Catalog,
): Promise<{ added: number; removed: number }> {
  if (catalog.categories.length === 0) return { added: 0, removed: 0 };
  const idOf = new Map(
    (
      await inSlices(
        catalog.categories.map((c) => c.slug),
        KEYS_PER_LOOKUP,
        (slugs) =>
          tx
            .select({ id: categories.id, slug: categories.slug })
            .from(categories)
            .where(inArray(categories.slug, slugs)),
      )
    ).map((r) => [r.slug, r.id]),
  );
  const wanted = catalog.categories.flatMap((c) =>
    c.feeds.map((f) => ({
      categoryId: idOf.get(c.slug) as number,
      category: c.name,
      url: f.url,
      sourceId: feedSourceId(f.url),
      publisher: f.publisher,
      publisherKind: f.publisherKind,
      terms: f.terms,
    })),
  );
  const fileCategoryIds = [...idOf.values()];

  if (wanted.length > 0) {
    // By Source ID, as the reverse check does: two spellings of one URL are one Source.
    // The file's own Products are left out: their feeds follow the file, which
    // validateCatalog already checked, so one file can move a feed across.
    const wantedIds = new Set(wanted.map((f) => f.sourceId));
    const fileProductSlugs = catalog.products.map((p) => p.slug);
    const productClash = (
      await tx
        .select({ url: productFeeds.url, product: products.name })
        .from(productFeeds)
        .innerJoin(products, eq(products.id, productFeeds.productId))
        .where(
          fileProductSlugs.length > 0 ? notInArray(products.slug, fileProductSlugs) : undefined,
        )
    ).find((row) => wantedIds.has(feedSourceId(row.url)));
    if (productClash !== undefined) {
      throw new CatalogConflictError(
        `feed ${productClash.url}: already belongs to Product "${productClash.product}" in the database; a feed is owned by Products or Categories, never both`,
      );
    }
    const others = await inSlices(
      [...new Set(wanted.map((f) => f.sourceId))],
      KEYS_PER_LOOKUP,
      (ids) =>
        tx
          .select({
            sourceId: categoryFeeds.sourceId,
            publisher: categoryFeeds.publisher,
            publisherKind: categoryFeeds.publisherKind,
            terms: categoryFeeds.terms,
            category: categories.name,
          })
          .from(categoryFeeds)
          .innerJoin(categories, eq(categories.id, categoryFeeds.categoryId))
          .where(
            and(
              inArray(categoryFeeds.sourceId, ids),
              notInArray(categoryFeeds.categoryId, fileCategoryIds),
            ),
          ),
    );
    for (const other of others) {
      const feed = wanted.find((f) => f.sourceId === other.sourceId);
      if (
        feed !== undefined &&
        (feed.publisher !== other.publisher ||
          feed.publisherKind !== other.publisherKind ||
          !sameTerms(feed.terms, other.terms))
      ) {
        throw new CatalogConflictError(
          `feed ${feed.url}: Category "${other.category}" in the database lists it with another publisher or terms; one feed has one description`,
        );
      }
    }
  }

  const existing = await inSlices(fileCategoryIds, KEYS_PER_LOOKUP, (ids) =>
    tx
      .select({
        id: categoryFeeds.id,
        categoryId: categoryFeeds.categoryId,
        url: categoryFeeds.url,
      })
      .from(categoryFeeds)
      .where(inArray(categoryFeeds.categoryId, ids)),
  );
  const wantedKeys = new Set(wanted.map((f) => `${f.categoryId} ${f.url}`));
  const existingKeys = new Set(existing.map((f) => `${f.categoryId} ${f.url}`));
  const stale = existing
    .filter((f) => !wantedKeys.has(`${f.categoryId} ${f.url}`))
    .map((f) => f.id);
  for (const slice of splitIntoBatches(stale, KEYS_PER_LOOKUP)) {
    await tx.delete(categoryFeeds).where(inArray(categoryFeeds.id, slice));
  }
  for (const slice of splitIntoBatches(wanted, ROWS_PER_STATEMENT)) {
    await tx
      .insert(categoryFeeds)
      .values(slice.map(({ category: _category, ...row }) => row))
      .onConflictDoUpdate({
        target: [categoryFeeds.categoryId, categoryFeeds.url],
        set: {
          sourceId: sql`excluded.source_id`,
          publisher: sql`excluded.publisher`,
          publisherKind: sql`excluded.publisher_kind`,
          terms: sql`excluded.terms`,
        },
        setWhere: sql`(${categoryFeeds.sourceId}, ${categoryFeeds.publisher}, ${categoryFeeds.publisherKind}, ${categoryFeeds.terms}) IS DISTINCT FROM (excluded.source_id, excluded.publisher, excluded.publisher_kind, excluded.terms)`,
      });
  }
  return {
    added: wanted.filter((f) => !existingKeys.has(`${f.categoryId} ${f.url}`)).length,
    removed: stale.length,
  };
}

/** Makes each file Category's parents and related Categories equal the file's. */
async function writeCategoryTree(tx: Database, catalog: Catalog): Promise<void> {
  if (catalog.categories.length === 0) return;
  const idOf = new Map(
    (
      await inSlices(
        [
          ...new Set(
            catalog.categories.flatMap((c) => [
              c.slug,
              ...c.parents.map((p) => p.slug),
              ...c.related,
            ]),
          ),
        ],
        KEYS_PER_LOOKUP,
        (slugs) =>
          tx
            .select({ id: categories.id, slug: categories.slug })
            .from(categories)
            .where(inArray(categories.slug, slugs)),
      )
    ).map((r) => [r.slug, r.id]),
  );
  const id = (slug: string): number => {
    const found = idOf.get(slug);
    if (found === undefined) throw new CatalogConflictError(`Category "${slug}" does not exist`);
    return found;
  };
  const childIds = catalog.categories.map((c) => id(c.slug));
  const parents = catalog.categories.flatMap((c) =>
    c.parents.map((p) => ({ childId: id(c.slug), parentId: id(p.slug), position: p.position })),
  );
  const related = catalog.categories.flatMap((c) =>
    c.related.map((slug) => ({ categoryId: id(c.slug), relatedId: id(slug) })),
  );

  const existingParents = await inSlices(childIds, KEYS_PER_LOOKUP, (slice) =>
    tx.select().from(categoryParents).where(inArray(categoryParents.childId, slice)),
  );
  const wantedParents = new Set(parents.map((p) => `${p.childId}:${p.parentId}`));
  for (const stale of existingParents.filter(
    (p) => !wantedParents.has(`${p.childId}:${p.parentId}`),
  )) {
    await tx
      .delete(categoryParents)
      .where(
        and(
          eq(categoryParents.childId, stale.childId),
          eq(categoryParents.parentId, stale.parentId),
        ),
      );
  }
  for (const slice of splitIntoBatches(parents, ROWS_PER_STATEMENT)) {
    await tx
      .insert(categoryParents)
      .values(slice)
      .onConflictDoUpdate({
        target: [categoryParents.childId, categoryParents.parentId],
        set: { position: sql`excluded.position` },
        setWhere: sql`${categoryParents.position} IS DISTINCT FROM excluded.position`,
      });
  }

  const existingRelated = await inSlices(childIds, KEYS_PER_LOOKUP, (slice) =>
    tx.select().from(categoryRelated).where(inArray(categoryRelated.categoryId, slice)),
  );
  const wantedRelated = new Set(related.map((r) => `${r.categoryId}:${r.relatedId}`));
  for (const stale of existingRelated.filter(
    (r) => !wantedRelated.has(`${r.categoryId}:${r.relatedId}`),
  )) {
    await tx
      .delete(categoryRelated)
      .where(
        and(
          eq(categoryRelated.categoryId, stale.categoryId),
          eq(categoryRelated.relatedId, stale.relatedId),
        ),
      );
  }
  for (const slice of splitIntoBatches(related, ROWS_PER_STATEMENT)) {
    await tx.insert(categoryRelated).values(slice).onConflictDoNothing();
  }
}

/**
 * Upserts the file's Vendors by slug and makes each one's outside names equal
 * the file's. Refuses a name that another Vendor already holds.
 * Returns every Vendor ID by slug, for the Products' `vendor`.
 */
async function writeVendors(
  tx: Database,
  catalog: Catalog,
  now: Date,
): Promise<{
  rows: { inserted: boolean }[];
  idOf: Map<string, number>;
  names: { added: number; removed: number };
}> {
  // Names are unique too: a name held under another slug cannot be upserted by slug.
  const sameName = await inSlices(
    catalog.vendors.map((v) => v.name),
    KEYS_PER_LOOKUP,
    (names) =>
      tx
        .select({ slug: vendors.slug, name: vendors.name })
        .from(vendors)
        .where(inArray(vendors.name, names)),
  );
  for (const existing of sameName) {
    const wanted = catalog.vendors.find((v) => v.name === existing.name);
    if (wanted !== undefined && wanted.slug !== existing.slug) {
      throw new CatalogConflictError(
        `Vendor "${existing.name}" already exists with slug "${existing.slug}", ` +
          `but the file gives it slug "${wanted.slug}". Keep the slug, or rename it in a separate load first`,
      );
    }
  }
  const rows = await inSlices(catalog.vendors, ROWS_PER_STATEMENT, (slice) =>
    tx
      .insert(vendors)
      .values(
        slice.map((v) => ({
          slug: v.slug,
          name: v.name,
          description: v.description,
          website: v.website,
          securityUrl: v.securityUrl,
        })),
      )
      .onConflictDoUpdate({
        target: vendors.slug,
        set: {
          name: sql`excluded.name`,
          description: sql`excluded.description`,
          website: sql`excluded.website`,
          securityUrl: sql`excluded.security_url`,
          updatedAt: now,
        },
        setWhere: sql`(${vendors.name}, ${vendors.description}, ${vendors.website}, ${vendors.securityUrl}) IS DISTINCT FROM (excluded.name, excluded.description, excluded.website, excluded.security_url)`,
      })
      .returning({ inserted: insertedFlag }),
  );
  const wantedSlugs = [
    ...new Set([
      ...catalog.vendors.map((v) => v.slug),
      ...catalog.products.flatMap((p) => (p.vendor === null ? [] : [p.vendor])),
    ]),
  ];
  const idOf = new Map(
    (
      await inSlices(wantedSlugs, KEYS_PER_LOOKUP, (slugs) =>
        tx
          .select({ id: vendors.id, slug: vendors.slug })
          .from(vendors)
          .where(inArray(vendors.slug, slugs)),
      )
    ).map((r) => [r.slug, r.id]),
  );
  if (catalog.vendors.length === 0) return { rows, idOf, names: { added: 0, removed: 0 } };

  // A few hundred Vendors with a handful of names each: read them all and compare normalised.
  const existing = await tx
    .select({
      vendorId: vendorNames.vendorId,
      kind: vendorNames.kind,
      value: vendorNames.value,
      vendor: vendors.name,
    })
    .from(vendorNames)
    .innerJoin(vendors, eq(vendors.id, vendorNames.vendorId));
  const fileIds = new Set(catalog.vendors.map((v) => idOf.get(v.slug)));
  const heldElsewhere = new Map(
    existing
      .filter((n) => !fileIds.has(n.vendorId))
      .map((n) => [keyOf(n.kind, vendorNameKey(n)), n.vendor]),
  );
  const wanted = catalog.vendors.flatMap((v) => {
    const vendorId = idOf.get(v.slug) as number;
    return v.names.map((n) => {
      const owner = heldElsewhere.get(keyOf(n.kind, vendorNameKey(n)));
      if (owner !== undefined) {
        throw new CatalogConflictError(
          `Vendor "${v.name}": ${n.kind} "${n.value}" already belongs to Vendor "${owner}" in the database`,
        );
      }
      return { vendorId, kind: n.kind, value: n.value };
    });
  });
  const wantedKeys = new Set(wanted.map((n) => `${n.vendorId}:${keyOf(n.kind, n.value)}`));
  const existingKeys = new Set(existing.map((n) => `${n.vendorId}:${keyOf(n.kind, n.value)}`));
  const staleNames = existing.filter(
    (n) => fileIds.has(n.vendorId) && !wantedKeys.has(`${n.vendorId}:${keyOf(n.kind, n.value)}`),
  );
  for (const stale of staleNames) {
    await tx
      .delete(vendorNames)
      .where(
        and(
          eq(vendorNames.vendorId, stale.vendorId),
          eq(vendorNames.kind, stale.kind),
          eq(vendorNames.value, stale.value),
        ),
      );
  }
  for (const slice of splitIntoBatches(wanted, ROWS_PER_STATEMENT)) {
    await tx.insert(vendorNames).values(slice).onConflictDoNothing();
  }
  const names = {
    added: [...wantedKeys].filter((k) => !existingKeys.has(k)).length,
    removed: staleNames.length,
  };
  return { rows, idOf, names };
}

export async function loadCatalog(db: Database, file: Catalog): Promise<LoadSummary> {
  const summary = await importCatalog(db, file);
  // Lifecycles follow their Identifier at once, not at the next daily Sync.
  if (summary.identifiers.added + summary.identifiers.removed > 0) {
    await storeLifecyclesFromRecords(db, ENDOFLIFE_DATE_SOURCE_ID);
  }
  return summary;
}

function importCatalog(db: Database, file: Catalog): Promise<LoadSummary> {
  return db.transaction(async (tx) => {
    // First, before any row lock: a rebuild batch running now finishes, and
    // none starts until this Catalog is committed.
    await lockRebuild(tx);
    const now = new Date();
    const byIdentifiers = await findProductsByIdentifiers(tx, file);
    const catalog = await keepDatabaseLinks(tx, byIdentifiers.catalog);
    const found = byIdentifiers.found;

    // Category names are unique too. A name already held under another slug
    // (a changed slug, or two names swapped) cannot be upserted by slug.
    const sameName = await inSlices(
      catalog.categories.map((c) => c.name),
      KEYS_PER_LOOKUP,
      (names) =>
        tx
          .select({ slug: categories.slug, name: categories.name })
          .from(categories)
          .where(inArray(categories.name, names)),
    );
    for (const existing of sameName) {
      const wanted = catalog.categories.find((c) => c.name === existing.name);
      if (wanted !== undefined && wanted.slug !== existing.slug) {
        throw new CatalogConflictError(
          `Category "${existing.name}" already exists with slug "${existing.slug}", ` +
            `but the file gives it slug "${wanted.slug}". Keep the slug, or rename it in a separate load first`,
        );
      }
    }

    const namedHiddenEmpty = await findNamedCategories(tx, catalog);
    await refuseBadCategoryTree(tx, catalog);
    const active = await settleCategoryActive(tx, catalog);

    // Categories, by slug. Only rows that changed are touched.
    const categoryRows = await inSlices(catalog.categories, ROWS_PER_STATEMENT, (slice) =>
      tx
        .insert(categories)
        .values(
          slice.map((c) => ({
            slug: c.slug,
            name: c.name,
            watchAll: [...c.watchAll],
            kind: c.kind,
            description: c.description,
            icon: c.icon,
            seoTitle: c.seoTitle,
            seoDescription: c.seoDescription,
            active: active.get(c.slug) ?? false,
            featured: c.featured,
            section: c.section,
            position: c.position,
            filter: c.filter,
            links: c.links.map((l) => ({ label: l.label, url: l.url })),
          })),
        )
        .onConflictDoUpdate({
          target: categories.slug,
          set: {
            ...Object.fromEntries(
              CATEGORY_COLUMNS.map(([key, column]) => [key, sql.raw(`excluded.${column}`)]),
            ),
            updatedAt: now,
          },
          setWhere: sql.raw(
            `(${CATEGORY_COLUMNS.map(([, c]) => `categories.${c}`).join(", ")}) IS DISTINCT FROM (${CATEGORY_COLUMNS.map(([, c]) => `excluded.${c}`).join(", ")})`,
          ),
        })
        .returning({ inserted: insertedFlag }),
    );
    await writeCategoryTree(tx, catalog);
    const categoryFeedCounts = await writeCategoryFeeds(tx, catalog);
    const vendorWrite = await writeVendors(tx, catalog, now);
    const vendorIdOf = (product: Catalog["products"][number]): number | null => {
      if (product.vendor === null) return null;
      const id = vendorWrite.idOf.get(product.vendor);
      if (id === undefined) {
        throw new CatalogConflictError(
          `Product "${product.name}" has Vendor "${product.vendor}", which is not in this file or the database`,
        );
      }
      return id;
    };

    // Products, by slug.
    const productRows = await inSlices(catalog.products, ROWS_PER_STATEMENT, (slice) =>
      tx
        .insert(products)
        .values(
          slice.map((p) => ({
            slug: p.slug,
            name: p.name,
            vendorId: vendorIdOf(p),
            description: p.description,
            website: p.website,
          })),
        )
        .onConflictDoUpdate({
          target: products.slug,
          set: {
            name: sql`excluded.name`,
            vendorId: sql`excluded.vendor_id`,
            description: sql`excluded.description`,
            website: sql`excluded.website`,
            updatedAt: now,
          },
          setWhere: sql`(${products.name}, ${products.vendorId}, ${products.description}, ${products.website}) IS DISTINCT FROM (excluded.name, excluded.vendor_id, excluded.description, excluded.website)`,
        })
        .returning({ inserted: insertedFlag }),
    );

    const summary = {
      vendors: counts(catalog.vendors.length, vendorWrite.rows),
      vendorNames: vendorWrite.names,
      categories: counts(catalog.categories.length, categoryRows),
      products: counts(catalog.products.length, productRows),
      productsFoundByIdentifiers: found,
      identifiers: { added: 0, removed: 0 },
      feeds: { added: 0, removed: 0 },
      categoryFeeds: categoryFeedCounts,
      links: { added: 0, removed: 0 },
    };
    if (catalog.products.length === 0) {
      await showNamedCategoriesNowFilled(tx, namedHiddenEmpty);
      return summary;
    }

    const productIds = new Map(
      (
        await inSlices(
          catalog.products.map((p) => p.slug),
          KEYS_PER_LOOKUP,
          (slugs) =>
            tx
              .select({ id: products.id, slug: products.slug })
              .from(products)
              .where(inArray(products.slug, slugs)),
        )
      ).map((r) => [r.slug, r.id]),
    );
    const idOf = (slug: string): number => {
      const id = productIds.get(slug);
      if (id === undefined) throw new Error(`Product "${slug}" was not saved`);
      return id;
    };
    const ids = [...productIds.values()];

    const wantedCategorySlugs = [...new Set(catalog.products.flatMap((p) => p.categories))];
    const categoryIds = new Map(
      (
        await inSlices(wantedCategorySlugs, KEYS_PER_LOOKUP, (slugs) =>
          tx
            .select({ id: categories.id, slug: categories.slug })
            .from(categories)
            .where(inArray(categories.slug, slugs)),
        )
      ).map((r) => [r.slug, r.id]),
    );

    // ---- Category links
    const wantedLinks = new Map<string, { productId: number; categoryId: number }>();
    for (const product of catalog.products) {
      for (const slug of product.categories) {
        const categoryId = categoryIds.get(slug);
        if (categoryId === undefined) {
          throw new CatalogConflictError(
            `Product "${product.name}" is in Category "${slug}", which does not exist`,
          );
        }
        const productId = idOf(product.slug);
        wantedLinks.set(`${productId}:${categoryId}`, { productId, categoryId });
      }
    }
    const existingLinks = await inSlices(ids, KEYS_PER_LOOKUP, (slice) =>
      tx.select().from(productCategories).where(inArray(productCategories.productId, slice)),
    );
    const staleLinks = existingLinks.filter(
      (l) => !wantedLinks.has(`${l.productId}:${l.categoryId}`),
    );
    for (const link of staleLinks) {
      await tx
        .delete(productCategories)
        .where(
          and(
            eq(productCategories.productId, link.productId),
            eq(productCategories.categoryId, link.categoryId),
          ),
        );
    }
    const existingLinkKeys = new Set(existingLinks.map((l) => `${l.productId}:${l.categoryId}`));
    const newLinks = [...wantedLinks.entries()]
      .filter(([key]) => !existingLinkKeys.has(key))
      .map(([, link]) => link);
    for (const slice of splitIntoBatches(newLinks, ROWS_PER_STATEMENT)) {
      await tx.insert(productCategories).values(slice);
    }
    summary.links = { added: newLinks.length, removed: staleLinks.length };
    await hideEmptiedCategories(tx, [...new Set(staleLinks.map((l) => l.categoryId))]);
    await showNamedCategoriesNowFilled(tx, namedHiddenEmpty);

    // ---- Identifiers
    const wantedIdentifiers = new Map<
      string,
      { productId: number; kind: Identifier["kind"]; value: string; data: object; label: string }
    >();
    for (const product of catalog.products) {
      const productId = idOf(product.slug);
      for (const identifier of product.identifiers) {
        const value = identifierKey(identifier);
        wantedIdentifiers.set(`${productId}:${keyOf(identifier.kind, value)}`, {
          productId,
          kind: identifier.kind,
          value,
          data: identifierData(identifier),
          label: `${describeIdentifier(identifier)} on Product "${product.name}"`,
        });
      }
    }
    const existingIdentifiers = await inSlices(ids, KEYS_PER_LOOKUP, (slice) =>
      tx
        .select({
          id: identifiers.id,
          productId: identifiers.productId,
          kind: identifiers.kind,
          value: identifiers.value,
        })
        .from(identifiers)
        .where(inArray(identifiers.productId, slice)),
    );
    const staleIdentifierIds = existingIdentifiers
      .filter((i) => !wantedIdentifiers.has(`${i.productId}:${keyOf(i.kind, i.value)}`))
      .map((i) => i.id);
    for (const slice of splitIntoBatches(staleIdentifierIds, KEYS_PER_LOOKUP)) {
      await tx.delete(identifiers).where(inArray(identifiers.id, slice));
    }

    // An exact or name Identifier can belong to one Product only.
    const wanted = [...wantedIdentifiers.values()];
    const exclusive = wanted.filter((i) => i.kind !== "keyword");
    if (exclusive.length > 0) {
      const owned = await inSlices(
        [...new Set(exclusive.map((i) => i.value))],
        KEYS_PER_LOOKUP,
        (values) =>
          tx
            .select({
              kind: identifiers.kind,
              value: identifiers.value,
              productId: identifiers.productId,
              product: products.name,
            })
            .from(identifiers)
            .innerJoin(products, eq(products.id, identifiers.productId))
            .where(and(ne(identifiers.kind, "keyword"), inArray(identifiers.value, values))),
      );
      const owners = new Map(owned.map((o) => [keyOf(o.kind, o.value), o]));
      for (const want of exclusive) {
        const clash = owners.get(keyOf(want.kind, want.value));
        if (clash !== undefined && clash.productId !== want.productId) {
          throw new CatalogConflictError(
            `${want.label}: already belongs to Product "${clash.product}" in the database`,
          );
        }
      }
    }

    const existingIdentifierKeys = new Set(
      existingIdentifiers.map((i) => `${i.productId}:${keyOf(i.kind, i.value)}`),
    );
    // Upsert so a change in how an Identifier is written (its `data`) is kept.
    for (const slice of splitIntoBatches(wanted, ROWS_PER_STATEMENT)) {
      await tx
        .insert(identifiers)
        .values(slice.map(({ label: _label, ...row }) => row))
        .onConflictDoUpdate({
          target: [identifiers.productId, identifiers.kind, identifiers.value],
          set: { data: sql`excluded.data` },
          setWhere: sql`${identifiers.data} IS DISTINCT FROM excluded.data`,
        });
    }
    summary.identifiers = {
      added: [...wantedIdentifiers.keys()].filter((k) => !existingIdentifierKeys.has(k)).length,
      removed: staleIdentifierIds.length,
    };

    // ---- Feeds
    const wantedFeeds = new Map<string, ProductFeed & { productId: number; product: string }>();
    for (const product of catalog.products) {
      for (const feed of product.feeds) {
        wantedFeeds.set(feed.url, {
          productId: idOf(product.slug),
          product: product.name,
          ...feed,
        });
      }
    }
    const existingFeeds = await inSlices(ids, KEYS_PER_LOOKUP, (slice) =>
      tx
        .select({ id: productFeeds.id, productId: productFeeds.productId, url: productFeeds.url })
        .from(productFeeds)
        .where(inArray(productFeeds.productId, slice)),
    );
    const staleFeedIds = existingFeeds
      .filter((f) => wantedFeeds.get(f.url)?.productId !== f.productId)
      .map((f) => f.id);
    for (const slice of splitIntoBatches(staleFeedIds, KEYS_PER_LOOKUP)) {
      await tx.delete(productFeeds).where(inArray(productFeeds.id, slice));
    }
    const staleFeedIdSet = new Set(staleFeedIds);
    const keptFeedUrls = new Set(
      existingFeeds.filter((f) => !staleFeedIdSet.has(f.id)).map((f) => f.url),
    );
    const newFeeds = [...wantedFeeds.values()].filter((f) => !keptFeedUrls.has(f.url));
    if (newFeeds.length > 0) {
      const owned = await inSlices(
        newFeeds.map((f) => f.url),
        KEYS_PER_LOOKUP,
        (urls) =>
          tx
            .select({ url: productFeeds.url, product: products.name })
            .from(productFeeds)
            .innerJoin(products, eq(products.id, productFeeds.productId))
            .where(inArray(productFeeds.url, urls)),
      );
      const [clash] = owned;
      if (clash !== undefined) {
        throw new CatalogConflictError(
          `feed ${clash.url}: already belongs to Product "${clash.product}" in the database`,
        );
      }
      const [categoryClash] = await inSlices(
        newFeeds.map((f) => feedSourceId(f.url)),
        KEYS_PER_LOOKUP,
        (ids) =>
          tx
            .select({ url: categoryFeeds.url, category: categories.name })
            .from(categoryFeeds)
            .innerJoin(categories, eq(categories.id, categoryFeeds.categoryId))
            .where(inArray(categoryFeeds.sourceId, ids)),
      );
      if (categoryClash !== undefined) {
        throw new CatalogConflictError(
          `feed ${categoryClash.url}: already belongs to Category "${categoryClash.category}"; a feed is owned by Products or Categories, never both`,
        );
      }
    }
    // New feeds are inserted; kept ones take the file's publisher, kind and terms.
    for (const slice of splitIntoBatches([...wantedFeeds.values()], ROWS_PER_STATEMENT)) {
      await tx
        .insert(productFeeds)
        .values(slice.map(({ product: _product, ...row }) => row))
        .onConflictDoUpdate({
          target: productFeeds.url,
          set: {
            publisher: sql`excluded.publisher`,
            publisherKind: sql`excluded.publisher_kind`,
            terms: sql`excluded.terms`,
          },
          setWhere: sql`(${productFeeds.publisher}, ${productFeeds.publisherKind}, ${productFeeds.terms}) IS DISTINCT FROM (excluded.publisher, excluded.publisher_kind, excluded.terms)`,
        });
    }
    summary.feeds = { added: newFeeds.length, removed: staleFeedIds.length };

    // Matches come from Identifiers only: re-match every Advisory at the next
    // rebuild. Last, so its row locks are held only until commit.
    if (summary.identifiers.added + summary.identifiers.removed > 0) await markRecordsPending(tx);
    return summary;
  });
}
