import type { CatalogFeed } from "@sti/core";
import { asc, eq } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { productFeeds, products } from "../schema.ts";

/**
 * Every RSS or Atom feed in the Catalog, with the Product that lists it
 * (ADR-0012). Each becomes its own feed Source.
 */
export async function readCatalogFeeds(db: Database): Promise<CatalogFeed[]> {
  return db
    .select({ productSlug: products.slug, url: productFeeds.url })
    .from(productFeeds)
    .innerJoin(products, eq(products.id, productFeeds.productId))
    .orderBy(asc(productFeeds.url));
}
