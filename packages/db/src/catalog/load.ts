import type { Catalog, Identifier } from "@sti/core";
import { describeIdentifier, identifierKey } from "@sti/core";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { categories, identifiers, productCategories, productFeeds, products } from "../schema.ts";

/**
 * Writes a Catalog into the database (ADR-0004). Idempotent: loading the same
 * Catalog twice leaves every row, ID and timestamp as it was.
 *
 * Categories and Products are upserted by slug. Each loaded Product's
 * Categories, Identifiers and feeds are made to equal the file: new ones are
 * added, removed ones deleted, unchanged ones untouched (so the IDs that
 * Matches point at stay stable). Products and Categories missing from the file
 * are left alone; pruning is a deliberate Admin action for a later wave.
 */

export interface LoadCounts {
  readonly created: number;
  readonly updated: number;
  readonly unchanged: number;
}

export interface LoadSummary {
  readonly categories: LoadCounts;
  readonly products: LoadCounts;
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

function identifierData(identifier: Identifier): Record<string, string> {
  const { kind: _kind, ...data } = identifier;
  return data;
}

export async function loadCatalog(db: Database, catalog: Catalog): Promise<LoadSummary> {
  return db.transaction(async (tx) => {
    const now = new Date();

    // Categories, by slug. Only rows whose name changed are touched.
    const categoryRows =
      catalog.categories.length === 0
        ? []
        : await tx
            .insert(categories)
            .values(catalog.categories.map((c) => ({ slug: c.slug, name: c.name })))
            .onConflictDoUpdate({
              target: categories.slug,
              set: { name: sql`excluded.name`, updatedAt: now },
              setWhere: sql`${categories.name} IS DISTINCT FROM excluded.name`,
            })
            .returning({ inserted: insertedFlag });

    // Products, by slug.
    const productRows =
      catalog.products.length === 0
        ? []
        : await tx
            .insert(products)
            .values(catalog.products.map((p) => ({ slug: p.slug, name: p.name })))
            .onConflictDoUpdate({
              target: products.slug,
              set: { name: sql`excluded.name`, updatedAt: now },
              setWhere: sql`${products.name} IS DISTINCT FROM excluded.name`,
            })
            .returning({ inserted: insertedFlag });

    const summary = {
      categories: counts(catalog.categories.length, categoryRows),
      products: counts(catalog.products.length, productRows),
      identifiers: { added: 0, removed: 0 },
      feeds: { added: 0, removed: 0 },
      links: { added: 0, removed: 0 },
    };
    if (catalog.products.length === 0) return summary;

    const productIds = new Map(
      (
        await tx
          .select({ id: products.id, slug: products.slug })
          .from(products)
          .where(
            inArray(
              products.slug,
              catalog.products.map((p) => p.slug),
            ),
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
      wantedCategorySlugs.length === 0
        ? []
        : (
            await tx
              .select({ id: categories.id, slug: categories.slug })
              .from(categories)
              .where(inArray(categories.slug, wantedCategorySlugs))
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
    const existingLinks = await tx
      .select()
      .from(productCategories)
      .where(inArray(productCategories.productId, ids));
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
    if (newLinks.length > 0) await tx.insert(productCategories).values(newLinks);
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
    const existingIdentifiers = await tx
      .select({
        id: identifiers.id,
        productId: identifiers.productId,
        kind: identifiers.kind,
        value: identifiers.value,
      })
      .from(identifiers)
      .where(inArray(identifiers.productId, ids));
    const staleIdentifierIds = existingIdentifiers
      .filter((i) => !wantedIdentifiers.has(`${i.productId}:${keyOf(i.kind, i.value)}`))
      .map((i) => i.id);
    if (staleIdentifierIds.length > 0) {
      await tx.delete(identifiers).where(inArray(identifiers.id, staleIdentifierIds));
    }

    // An exact or name Identifier can belong to one Product only (ADR-0005).
    const wanted = [...wantedIdentifiers.values()];
    const exclusive = wanted.filter((i) => i.kind !== "keyword");
    if (exclusive.length > 0) {
      const owned = await tx
        .select({
          kind: identifiers.kind,
          value: identifiers.value,
          productId: identifiers.productId,
          product: products.name,
        })
        .from(identifiers)
        .innerJoin(products, eq(products.id, identifiers.productId))
        .where(
          and(
            ne(identifiers.kind, "keyword"),
            inArray(
              identifiers.value,
              exclusive.map((i) => i.value),
            ),
          ),
        );
      for (const want of exclusive) {
        const clash = owned.find(
          (o) => o.kind === want.kind && o.value === want.value && o.productId !== want.productId,
        );
        if (clash !== undefined) {
          throw new CatalogConflictError(
            `${want.label}: already belongs to Product "${clash.product}" in the database`,
          );
        }
      }
    }

    const existingIdentifierKeys = new Set(
      existingIdentifiers.map((i) => `${i.productId}:${keyOf(i.kind, i.value)}`),
    );
    if (wanted.length > 0) {
      // Upsert so a change in how an Identifier is written (its `data`) is kept.
      await tx
        .insert(identifiers)
        .values(wanted.map(({ label: _label, ...row }) => row))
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
    const existingFeeds = await tx
      .select({ id: productFeeds.id, productId: productFeeds.productId, url: productFeeds.url })
      .from(productFeeds)
      .where(inArray(productFeeds.productId, ids));
    const staleFeedIds = existingFeeds
      .filter((f) => wantedFeeds.get(f.url)?.productId !== f.productId)
      .map((f) => f.id);
    if (staleFeedIds.length > 0) {
      await tx.delete(productFeeds).where(inArray(productFeeds.id, staleFeedIds));
    }
    const keptFeedUrls = new Set(
      existingFeeds.filter((f) => !staleFeedIds.includes(f.id)).map((f) => f.url),
    );
    const newFeeds = [...wantedFeeds.values()].filter((f) => !keptFeedUrls.has(f.url));
    if (newFeeds.length > 0) {
      const owned = await tx
        .select({ url: productFeeds.url, product: products.name })
        .from(productFeeds)
        .innerJoin(products, eq(products.id, productFeeds.productId))
        .where(
          inArray(
            productFeeds.url,
            newFeeds.map((f) => f.url),
          ),
        );
      const [clash] = owned;
      if (clash !== undefined) {
        throw new CatalogConflictError(
          `feed ${clash.url}: already belongs to Product "${clash.product}" in the database`,
        );
      }
      await tx
        .insert(productFeeds)
        .values(newFeeds.map(({ productId, url }) => ({ productId, url })));
    }
    summary.feeds = { added: newFeeds.length, removed: staleFeedIds.length };

    return summary;
  });
}
