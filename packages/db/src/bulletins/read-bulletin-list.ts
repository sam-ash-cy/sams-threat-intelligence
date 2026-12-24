import type { BulletinListQuery, BulletinSummary, PageCursor } from "@sti/core";
import { and, eq, inArray, or, type SQL, sql } from "drizzle-orm";
import { productIdsChosen, productIdsInCategory } from "../advisories/read-advisory-list.ts";
import { afterPageCursor } from "../after-page-cursor.ts";
import type { Database } from "../open-db.ts";
import { bulletins, categories, categoryFeeds, products } from "../schema.ts";

/**
 * The Bulletins of a Category: its Products' and its own feeds' (ADR-0042).
 * A Category feed's Bulletin is stored once, however many Categories use the feed.
 */
export function bulletinsInCategory(db: Database, slug: string): SQL | undefined {
  return or(
    inArray(bulletins.productId, productIdsInCategory(db, slug)),
    inArray(
      bulletins.sourceId,
      db
        .select({ id: categoryFeeds.sourceId })
        .from(categoryFeeds)
        .innerJoin(categories, eq(categories.id, categoryFeeds.categoryId))
        .where(eq(categories.slug, slug)),
    ),
  );
}

/**
 * The latest Bulletins, newest published first, for a Category or some
 * Products, with the cursor of ADR-0029. `sourceName` names each feed in our
 * own words (ADR-0014). A Category feed's Bulletin has no Product (ADR-0042);
 * the caller cuts its summary to what the feed's terms allow.
 */
export async function readBulletinList(
  db: Database,
  query: BulletinListQuery,
  sourceName: (sourceId: string) => string,
): Promise<{ items: BulletinSummary[]; next: PageCursor | null }> {
  const conditions: (SQL | undefined)[] = [];
  const chosen = productIdsChosen(db, query);
  if (chosen !== undefined) conditions.push(inArray(bulletins.productId, chosen));
  if (query.category !== undefined) {
    conditions.push(bulletinsInCategory(db, query.category));
  }
  if (query.q !== undefined) {
    // Must repeat the expression of `bulletins_title_search_idx` to use it.
    conditions.push(
      sql`to_tsvector('english', ${bulletins.title}) @@ websearch_to_tsquery('english', ${query.q})`,
    );
  }
  if (query.cursor !== undefined) {
    conditions.push(afterPageCursor(query.cursor, bulletins.publishedAt, bulletins.id));
  }
  const rows = await db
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
    .limit(query.limit + 1);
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
      source: { id: r.sourceId, name: sourceName(r.sourceId) },
    })),
    next:
      rows.length > query.limit && last !== undefined
        ? { publishedAt: last.publishedAt, id: last.id }
        : null,
  };
}
