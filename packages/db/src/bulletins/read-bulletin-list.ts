import type { BulletinListQuery, BulletinSummary, PageCursor, PublisherKind } from "@sti/core";
import { and, eq, exists, gte, inArray, or, type SQL, sql } from "drizzle-orm";
import { type AnyPgColumn, alias } from "drizzle-orm/pg-core";
import {
  categoryIdsUnder,
  productIdsChosen,
  productIdsInCategory,
} from "../advisories/read-advisory-list.ts";
import { afterPageCursor } from "../after-page-cursor.ts";
import type { Database } from "../open-db.ts";
import {
  advisories,
  aliases,
  bulletins,
  categories,
  categoryFeeds,
  products,
  sources,
} from "../schema.ts";

/** `bulletins` or an alias of it: the columns a filter reads. */
type BulletinsTable = Record<
  "productId" | "sourceId" | "aliases" | "publishedAt" | "title",
  AnyPgColumn
>;

/**
 * The Bulletins of a Category: its Products' and its feeds', and those of every
 * Category under it.
 * A Category feed's Bulletin is stored once, however many Categories use the feed.
 */
export function bulletinsInCategory(
  db: Database,
  slug: string,
  table: BulletinsTable = bulletins,
): SQL | undefined {
  return or(
    inArray(table.productId, productIdsInCategory(slug)),
    inArray(
      table.sourceId,
      sql`(SELECT ${categoryFeeds.sourceId} FROM ${categoryFeeds}
      WHERE ${categoryFeeds.categoryId} IN ${categoryIdsUnder(slug)})`,
    ),
  );
}

/** Bulletins naming any Alias of the Advisory known by `id`, its display ID or an Alias. */
function bulletinsAboutAdvisory(db: Database, id: string, table: BulletinsTable): SQL {
  const advisoryIds = db
    .select({ id: advisories.id })
    .from(advisories)
    .leftJoin(aliases, eq(aliases.advisoryId, advisories.id))
    .where(or(eq(advisories.displayId, id), eq(aliases.alias, id)));
  const named = db
    .select({ alias: aliases.alias })
    .from(aliases)
    .where(inArray(aliases.advisoryId, advisoryIds));
  return sql`${table.aliases} && ARRAY(${named})`;
}

/** The Breaking strip: official and vendor feeds' Bulletins since `since`. */
export interface BreakingScope {
  readonly sourceIds: readonly string[];
  readonly since: Date;
}

/** Every filter of the list, on `table`, so a second copy of the table can be scoped the same. */
function scopeOf(
  db: Database,
  query: BulletinListQuery,
  breaking: BreakingScope | undefined,
  table: BulletinsTable,
  fromSources: readonly string[] | undefined,
): (SQL | undefined)[] {
  const conditions: (SQL | undefined)[] = [];
  if (fromSources !== undefined) {
    conditions.push(
      fromSources.length === 0 ? sql`false` : inArray(table.sourceId, [...fromSources]),
    );
  }
  const chosen = productIdsChosen(db, query);
  if (chosen !== undefined) conditions.push(inArray(table.productId, chosen));
  if (query.category !== undefined) conditions.push(bulletinsInCategory(db, query.category, table));
  if (query.advisory !== undefined) {
    conditions.push(bulletinsAboutAdvisory(db, query.advisory, table));
  }
  if (query.q !== undefined) {
    // Must repeat the expression of `bulletins_title_search_idx` to use it.
    conditions.push(
      sql`to_tsvector('english', ${table.title}) @@ websearch_to_tsquery('english', ${query.q})`,
    );
  }
  if (query.publishedFrom !== undefined)
    conditions.push(gte(table.publishedAt, query.publishedFrom));
  if (breaking !== undefined) {
    conditions.push(
      breaking.sourceIds.length === 0
        ? sql`false`
        : inArray(table.sourceId, [...breaking.sourceIds]),
      gte(table.publishedAt, breaking.since),
    );
  }
  return conditions;
}

/**
 * The latest Bulletins, newest published first, for a Category, some
 * Products, an Advisory or the Breaking strip, with the page cursor.
 * `feedOf` names each feed in our own words and gives its
 * publisher kind. A Category feed's Bulletin has no Product; the
 * caller cuts its summary to what the feed's terms allow.
 *
 * One item published by several feeds (the same link key) is shown once: the
 * copy stored first among those in scope.
 */
export async function readBulletinList(
  db: Database,
  query: BulletinListQuery,
  feedOf: (sourceId: string) => { name: string; publisherKind: PublisherKind | null },
  breaking?: BreakingScope,
  /** Only these feeds: the caller turns `query.publisher` into their Source IDs. */
  fromSources?: readonly string[],
  /** May hand back a recent count of the same list, so each page does not count it again. */
  shareCount: (count: () => Promise<number>) => Promise<number> = (count) => count(),
): Promise<{ items: BulletinSummary[]; total: number; next: PageCursor | null }> {
  const earlier = alias(bulletins, "earlier");
  const conditions = scopeOf(db, query, breaking, bulletins, fromSources);
  conditions.push(
    sql`(${bulletins.linkKey} = '' OR NOT EXISTS (${db
      .select({ one: sql`1` })
      .from(earlier)
      .where(
        and(
          eq(earlier.linkKey, bulletins.linkKey),
          sql`${earlier.id} < ${bulletins.id}`,
          ...scopeOf(db, query, breaking, earlier, fromSources),
        ),
      )}))`,
  );
  // Counted before the cursor narrows it: the count is of the whole list.
  const counted = db
    .select({ n: sql<number>`count(*)::int` })
    .from(bulletins)
    .where(and(...conditions));
  if (query.cursor !== undefined) {
    conditions.push(
      afterPageCursor(
        query.cursor.publishedAt,
        query.cursor.id,
        bulletins.publishedAt,
        bulletins.id,
      ),
    );
  }
  const rowsQuery = db
    .select({
      id: bulletins.id,
      title: bulletins.title,
      url: bulletins.url,
      summary: bulletins.summary,
      publishedAt: bulletins.publishedAt,
      sourceId: bulletins.sourceId,
      productSlug: products.slug,
      productName: products.name,
    })
    .from(bulletins)
    .leftJoin(products, eq(products.id, bulletins.productId))
    .where(and(...conditions))
    .orderBy(sql`${bulletins.publishedAt} DESC NULLS LAST`, sql`${bulletins.id} DESC NULLS LAST`)
    .limit(query.limit + 1)
    .offset(query.offset ?? 0);
  const [rows, total] = await Promise.all([
    rowsQuery.execute(),
    shareCount(async () => (await counted.execute())[0]?.n ?? 0),
  ]);
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    items: page.map((r) => ({
      title: r.title,
      url: r.url,
      summary: r.summary,
      publishedAt: r.publishedAt,
      product:
        r.productSlug === null || r.productName === null
          ? null
          : { slug: r.productSlug, name: r.productName },
      source: { id: r.sourceId, ...feedOf(r.sourceId) },
    })),
    total,
    next:
      rows.length > query.limit && last !== undefined
        ? { publishedAt: last.publishedAt, id: last.id }
        : null,
  };
}

/** The IDs of the Sources holding at least one Bulletin: one index probe per Source. */
export async function readSourceIdsWithBulletins(db: Database): Promise<string[]> {
  const rows = await db
    .select({ id: sources.id })
    .from(sources)
    .where(
      exists(db.select({ one: sql`1` }).from(bulletins).where(eq(bulletins.sourceId, sources.id))),
    );
  return rows.map((r) => r.id);
}
