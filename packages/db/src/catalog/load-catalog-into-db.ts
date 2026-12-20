import type { Catalog, Identifier } from "@sti/core";
import { describeIdentifier, identifierKey } from "@sti/core";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { lockRebuild, markRecordsPending } from "../advisories/mark-records-pending.ts";
import type { Database } from "../open-db.ts";
import { categories, identifiers, productCategories, productFeeds, products } from "../schema.ts";

/**
 * Writes a Catalog into the database (ADR-0004). Idempotent: loading the same
 * Catalog twice leaves every row, ID and timestamp as it was.
 *
 * Categories are upserted by slug. A Product is found by its slug, or else by
 * its exact or name Identifiers (ADR-0017, ADR-0036): a file entry with a new
 * slug whose Identifiers belong to a Product the file does not name updates
 * that Product, which keeps its slug. Each loaded Product's Categories,
 * Identifiers and feeds are made to equal the file: new ones are added,
 * removed ones deleted, unchanged ones untouched (so the IDs that Matches point
 * at stay stable). Products and Categories missing from the file are left
 * alone; pruning is a deliberate Admin action for a later wave.
 */

export interface LoadCounts {
  readonly created: number;
  readonly updated: number;
  readonly unchanged: number;
}

export interface LoadSummary {
  readonly categories: LoadCounts;
  readonly products: LoadCounts;
  /** Products found by their Identifiers rather than their slug. */
  readonly productsFoundByIdentifiers: number;
  readonly identifiers: { readonly added: number; readonly removed: number };
  readonly feeds: { readonly added: number; readonly removed: number };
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

export function splitIntoBatches<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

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
 * again updates Products instead of duplicating them (ADR-0017). A Product the
 * file also names by slug is not taken over: the file is moving Identifiers
 * between its own Products.
 */
async function findProductsByIdentifiers(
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

export async function loadCatalog(db: Database, file: Catalog): Promise<LoadSummary> {
  return db.transaction(async (tx) => {
    // First, before any row lock: a rebuild batch running now finishes, and
    // none starts until this Catalog is committed (ADR-0035).
    await lockRebuild(tx);
    const now = new Date();
    const { catalog, found } = await findProductsByIdentifiers(tx, file);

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

    // Categories, by slug. Only rows whose name changed are touched.
    const categoryRows = await inSlices(catalog.categories, ROWS_PER_STATEMENT, (slice) =>
      tx
        .insert(categories)
        .values(slice.map((c) => ({ slug: c.slug, name: c.name, watchAll: [...c.watchAll] })))
        .onConflictDoUpdate({
          target: categories.slug,
          set: { name: sql`excluded.name`, watchAll: sql`excluded.watch_all`, updatedAt: now },
          setWhere: sql`${categories.name} IS DISTINCT FROM excluded.name OR ${categories.watchAll} IS DISTINCT FROM excluded.watch_all`,
        })
        .returning({ inserted: insertedFlag }),
    );

    // Products, by slug.
    const productRows = await inSlices(catalog.products, ROWS_PER_STATEMENT, (slice) =>
      tx
        .insert(products)
        .values(slice.map((p) => ({ slug: p.slug, name: p.name })))
        .onConflictDoUpdate({
          target: products.slug,
          set: { name: sql`excluded.name`, updatedAt: now },
          setWhere: sql`${products.name} IS DISTINCT FROM excluded.name`,
        })
        .returning({ inserted: insertedFlag }),
    );

    const summary = {
      categories: counts(catalog.categories.length, categoryRows),
      products: counts(catalog.products.length, productRows),
      productsFoundByIdentifiers: found,
      identifiers: { added: 0, removed: 0 },
      feeds: { added: 0, removed: 0 },
      links: { added: 0, removed: 0 },
    };
    if (catalog.products.length === 0) return summary;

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

    // An exact or name Identifier can belong to one Product only (ADR-0005).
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
    const wantedFeeds = new Map<string, { productId: number; url: string; product: string }>();
    for (const product of catalog.products) {
      for (const url of product.feeds) {
        wantedFeeds.set(url, { productId: idOf(product.slug), url, product: product.name });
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
      for (const slice of splitIntoBatches(newFeeds, ROWS_PER_STATEMENT)) {
        await tx
          .insert(productFeeds)
          .values(slice.map(({ productId, url }) => ({ productId, url })));
      }
    }
    summary.feeds = { added: newFeeds.length, removed: staleFeedIds.length };

    // Matches come from Identifiers only: re-match every Advisory at the next
    // rebuild (ADR-0035). Last, so its row locks are held only until commit.
    if (summary.identifiers.added + summary.identifiers.removed > 0) await markRecordsPending(tx);
    return summary;
  });
}
