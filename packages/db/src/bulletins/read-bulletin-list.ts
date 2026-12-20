import type { BulletinListQuery, BulletinSummary, PageCursor } from "@sti/core";
import { and, eq, inArray, type SQL, sql } from "drizzle-orm";
import { afterPageCursor } from "../after-page-cursor.ts";
import type { Database } from "../open-db.ts";
import { bulletins, categories, productCategories, products } from "../schema.ts";

/**
 * The latest Bulletins, newest published first, for a Category or some
 * Products, with the cursor of ADR-0029. `sourceName` names each feed in our
 * own words (ADR-0014).
 */
export async function readBulletinList(
  db: Database,
  query: BulletinListQuery,
  sourceName: (sourceId: string) => string,
): Promise<{ items: BulletinSummary[]; next: PageCursor | null }> {
  const conditions: (SQL | undefined)[] = [];
  if (query.product !== undefined) conditions.push(inArray(products.slug, query.product));
  if (query.category !== undefined) {
    conditions.push(
      inArray(
        bulletins.productId,
        db
          .select({ id: productCategories.productId })
          .from(productCategories)
          .innerJoin(categories, eq(categories.id, productCategories.categoryId))
          .where(eq(categories.slug, query.category)),
      ),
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
    .innerJoin(products, eq(products.id, bulletins.productId))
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
      product: { slug: r.productSlug, name: r.productName },
      source: { id: r.sourceId, name: sourceName(r.sourceId) },
    })),
    next:
      rows.length > query.limit && last !== undefined
        ? { publishedAt: last.publishedAt, id: last.id }
        : null,
  };
}
