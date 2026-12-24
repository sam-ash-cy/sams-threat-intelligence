import type { CatalogFeed } from "@sti/core";
import { asc, eq } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { categoryFeeds, productFeeds, products } from "../schema.ts";

/**
 * Every RSS or Atom feed in the Catalog: each Product feed with the Product
 * that lists it (ADR-0012), then each feed Categories own, once, with no
 * Product (ADR-0042). Each becomes its own feed Source.
 */
export async function readCatalogFeeds(db: Database): Promise<CatalogFeed[]> {
  const [productRows, categoryRows] = await Promise.all([
    db
      .select({
        productSlug: products.slug,
        url: productFeeds.url,
        publisher: productFeeds.publisher,
        publisherKind: productFeeds.publisherKind,
        terms: productFeeds.terms,
      })
      .from(productFeeds)
      .innerJoin(products, eq(products.id, productFeeds.productId))
      .orderBy(asc(productFeeds.url)),
    // The import keeps one description per feed URL, so any row of it will do.
    db
      .selectDistinctOn([categoryFeeds.url], {
        url: categoryFeeds.url,
        publisher: categoryFeeds.publisher,
        publisherKind: categoryFeeds.publisherKind,
        terms: categoryFeeds.terms,
      })
      .from(categoryFeeds)
      .orderBy(asc(categoryFeeds.url), asc(categoryFeeds.id)),
  ]);
  return [...productRows, ...categoryRows.map((row) => ({ ...row, productSlug: null }))];
}
