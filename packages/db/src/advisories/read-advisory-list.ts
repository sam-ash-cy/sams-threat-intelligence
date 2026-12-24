import {
  type AdvisoryFilter,
  type AdvisoryListItem,
  type AdvisoryListQuery,
  type AdvisorySummary,
  type CvssVersion,
  type MatchTier,
  type PageCursor,
  parseAlias,
} from "@sti/core";
import { and, asc, eq, exists, gte, inArray, isNotNull, lte, or, type SQL, sql } from "drizzle-orm";
import { afterPageCursor } from "../after-page-cursor.ts";
import type { Database } from "../open-db.ts";
import {
  advisories,
  advisoryProducts,
  aliases,
  bulletins,
  categories,
  productCategories,
  products,
  sourceRecords,
  vendors,
} from "../schema.ts";
import { advisoryFilterCondition } from "./compile-advisory-filter.ts";

/**
 * The latest Advisories matched to the Catalog, newest published first,
 * with the filters and cursor of ADR-0029. Possible Matches count only when
 * asked for (ADR-0005). The order walks `advisories_published_id_idx`.
 */
export async function readAdvisoryList(
  db: Database,
  query: AdvisoryListQuery,
): Promise<{ items: AdvisoryListItem[]; next: PageCursor | null }> {
  const tiers: MatchTier[] =
    query.possible === true ? ["exact", "name", "possible"] : ["exact", "name"];
  // An advisory-filter Category is its filter, over every Advisory, not only
  // those Matched to the Catalog (ADR-0041); Product or Vendor still narrow it.
  const filter = query.category === undefined ? null : await readCategoryFilter(db, query.category);
  const conditions: (SQL | undefined)[] =
    filter === null
      ? [
          matchedToCatalog(db, {
            tiers,
            product: query.product,
            vendor: query.vendor,
            category: query.category,
          }),
        ]
      : [
          advisoryFilterCondition(db, filter),
          query.product === undefined && query.vendor === undefined
            ? undefined
            : matchedToCatalog(db, { tiers, product: query.product, vendor: query.vendor }),
        ];
  if (query.severity !== undefined) conditions.push(inArray(advisories.severity, query.severity));
  if (query.exploited === true) conditions.push(isNotNull(advisories.exploitedAt));
  if (query.exploited === false) conditions.push(sql`${advisories.exploitedAt} IS NULL`);
  if (query.publishedFrom !== undefined)
    conditions.push(gte(advisories.publishedAt, query.publishedFrom));
  if (query.publishedTo !== undefined)
    conditions.push(lte(advisories.publishedAt, query.publishedTo));
  if (query.source !== undefined) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(sourceRecords)
          .where(
            and(
              eq(sourceRecords.advisoryId, advisories.id),
              eq(sourceRecords.sourceId, query.source),
            ),
          ),
      ),
    );
  }
  if (query.q !== undefined) {
    conditions.push(
      or(
        advisoryTextMatches(query.q),
        inArray(
          advisories.id,
          db
            .select({ id: aliases.advisoryId })
            .from(aliases)
            .where(eq(aliases.alias, parseAlias(query.q).id)),
        ),
      ),
    );
  }
  if (query.cursor !== undefined) {
    conditions.push(afterPageCursor(query.cursor, advisories.publishedAt, advisories.id));
  }

  const rows = await db
    .select({
      id: advisories.id,
      displayId: advisories.displayId,
      title: advisories.title,
      severity: advisories.severity,
      cvssScore: advisories.cvssScore,
      cvssVersion: advisories.cvssVersion,
      publishedAt: advisories.publishedAt,
      exploitedAt: advisories.exploitedAt,
    })
    .from(advisories)
    .where(and(...conditions))
    .orderBy(sql`${advisories.publishedAt} DESC NULLS LAST`, sql`${advisories.id} DESC NULLS LAST`)
    .limit(query.limit + 1);

  const page = rows.slice(0, query.limit);
  const ids = page.map((r) => r.id);
  const [productsByAdvisory, bulletinCounts] = await Promise.all([
    readMatchedProducts(db, ids, tiers),
    readBulletinCounts(db, ids),
  ]);
  const last = page.at(-1);
  return {
    items: page.map((row) => ({
      id: row.displayId,
      title: row.title,
      severity: row.severity,
      cvssScore: row.cvssScore === null ? null : Number(row.cvssScore),
      cvssVersion: row.cvssVersion as CvssVersion | null,
      publishedAt: row.publishedAt,
      exploitedAt: row.exploitedAt,
      products: productsByAdvisory.get(row.id) ?? [],
      bulletinCount: bulletinCounts.get(row.id) ?? 0,
    })),
    next:
      rows.length > query.limit && last !== undefined
        ? { publishedAt: last.publishedAt, id: last.id }
        : null,
  };
}

/** An Advisory's words, as `advisories_text_search_idx` indexes them; queries must repeat it to use the index. */
export const advisoryTextVector = () =>
  sql`to_tsvector('english', ${advisories.title} || ' ' || ${advisories.description})`;

/** The Advisory's title or description has these words (`websearch_to_tsquery` syntax). */
export const advisoryTextMatches = (q: string) =>
  sql`${advisoryTextVector()} @@ websearch_to_tsquery('english', ${q})`;

/**
 * An Advisory has a Match at one of `tiers`, for one of `product` or a
 * Product of one of `vendor`, and in `category` when given; all apply to the
 * same Match (ADR-0029, ADR-0060).
 */
export function matchedToCatalog(
  db: Database,
  filter: {
    tiers: MatchTier[];
    product?: string[] | undefined;
    vendor?: string[] | undefined;
    category?: string | undefined;
  },
): SQL {
  const matchConditions: SQL[] = [
    eq(advisoryProducts.advisoryId, advisories.id),
    inArray(advisoryProducts.tier, filter.tiers),
  ];
  const chosen = productIdsChosen(db, filter);
  if (chosen !== undefined) matchConditions.push(inArray(advisoryProducts.productId, chosen));
  if (filter.category !== undefined) {
    matchConditions.push(
      inArray(advisoryProducts.productId, productIdsInCategory(db, filter.category)),
    );
  }
  return exists(
    db
      .select({ one: sql`1` })
      .from(advisoryProducts)
      .where(and(...matchConditions)),
  );
}

/**
 * The IDs of the Products named in `product` or made by a Vendor in
 * `vendor`, as a subquery; undefined when neither is given (ADR-0060).
 */
export function productIdsChosen(
  db: Database,
  filter: { product?: string[] | undefined; vendor?: string[] | undefined },
) {
  const either: SQL[] = [];
  if (filter.product !== undefined) either.push(inArray(products.slug, filter.product));
  if (filter.vendor !== undefined) {
    either.push(
      inArray(
        products.vendorId,
        db.select({ id: vendors.id }).from(vendors).where(inArray(vendors.slug, filter.vendor)),
      ),
    );
  }
  if (either.length === 0) return undefined;
  return db
    .select({ id: products.id })
    .from(products)
    .where(or(...either));
}

/** The saved filter of an advisory-filter Category, or null for any other Category (ADR-0041). */
export async function readCategoryFilter(
  db: Database,
  slug: string,
): Promise<AdvisoryFilter | null> {
  const [row] = await db
    .select({ filter: categories.filter })
    .from(categories)
    .where(and(eq(categories.slug, slug), eq(categories.kind, "advisory-filter")));
  return row?.filter ?? null;
}

/** The IDs of the Products in a Category, as a subquery. */
export const productIdsInCategory = (db: Database, slug: string) =>
  db
    .select({ id: productCategories.productId })
    .from(productCategories)
    .innerJoin(categories, eq(categories.id, productCategories.categoryId))
    .where(eq(categories.slug, slug));

const TIER_ORDER: Record<MatchTier, number> = { exact: 0, name: 1, possible: 2 };

/** Each Advisory's Matched Products at the given tiers, surest first, then by name. */
export async function readMatchedProducts(db: Database, advisoryIds: number[], tiers: MatchTier[]) {
  const byAdvisory = new Map<number, AdvisorySummary["products"]>();
  if (advisoryIds.length === 0) return byAdvisory;
  const rows = await db
    .select({
      advisoryId: advisoryProducts.advisoryId,
      slug: products.slug,
      name: products.name,
      tier: advisoryProducts.tier,
    })
    .from(advisoryProducts)
    .innerJoin(products, eq(products.id, advisoryProducts.productId))
    .where(
      and(inArray(advisoryProducts.advisoryId, advisoryIds), inArray(advisoryProducts.tier, tiers)),
    )
    .orderBy(asc(products.name));
  for (const { advisoryId, ...product } of rows) {
    const list = byAdvisory.get(advisoryId) ?? [];
    list.push(product);
    byAdvisory.set(advisoryId, list);
  }
  for (const list of byAdvisory.values())
    list.sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier]);
  return byAdvisory;
}

/**
 * How many Bulletins name an Alias of each Advisory, one link from several
 * feeds once: those its page lists (ADR-0042).
 */
async function readBulletinCounts(
  db: Database,
  advisoryIds: number[],
): Promise<Map<number, number>> {
  if (advisoryIds.length === 0) return new Map();
  const rows = await db
    .select({
      advisoryId: aliases.advisoryId,
      n: sql<number>`count(distinct coalesce(nullif(${bulletins.linkKey}, ''), 'id:' || ${bulletins.id}))::int`,
    })
    .from(aliases)
    .innerJoin(bulletins, sql`${bulletins.aliases} @> ARRAY[${aliases.alias}]`)
    .where(inArray(aliases.advisoryId, advisoryIds))
    .groupBy(aliases.advisoryId);
  return new Map(rows.map((r) => [r.advisoryId, r.n]));
}
