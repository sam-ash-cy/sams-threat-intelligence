import {
  type CategoryListResponse,
  type CategoryPageResponse,
  describeIdentifier,
  type Identifier,
  type ProductListResponse,
  type ProductPageResponse,
} from "@sti/core";
import { asc, count, eq, inArray } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { categories, identifiers, productCategories, productFeeds, products } from "../schema.ts";

/** Every Category with how many Products it holds, by name (ADR-0029). */
export async function readCategoryList(db: Database): Promise<CategoryListResponse> {
  const items = await db
    .select({
      slug: categories.slug,
      name: categories.name,
      productCount: count(productCategories.productId),
    })
    .from(categories)
    .leftJoin(productCategories, eq(productCategories.categoryId, categories.id))
    .groupBy(categories.id)
    .orderBy(asc(categories.name));
  return { items };
}

/** One Category and its Products by name, or null when there is none with that slug. */
export async function readCategoryPage(
  db: Database,
  slug: string,
): Promise<CategoryPageResponse | null> {
  const [category] = await db
    .select({ id: categories.id, slug: categories.slug, name: categories.name })
    .from(categories)
    .where(eq(categories.slug, slug));
  if (category === undefined) return null;
  const items = await db
    .select({ slug: products.slug, name: products.name })
    .from(productCategories)
    .innerJoin(products, eq(products.id, productCategories.productId))
    .where(eq(productCategories.categoryId, category.id))
    .orderBy(asc(products.name));
  return { slug: category.slug, name: category.name, products: items };
}

/** The Products with these slugs, by name. Slugs not in the Catalog are left out. */
export async function readProductList(
  db: Database,
  slugs: readonly string[],
): Promise<ProductListResponse> {
  const items = await db
    .select({ slug: products.slug, name: products.name })
    .from(products)
    .where(inArray(products.slug, [...slugs]))
    .orderBy(asc(products.name));
  return { items };
}

/**
 * One Product with its Categories, Identifiers and feeds, or null when there
 * is none. Its Coverage needs the Source definitions, so the caller adds it.
 */
export async function readProductPage(
  db: Database,
  slug: string,
): Promise<Omit<ProductPageResponse, "coverage"> | null> {
  const [product] = await db
    .select({ id: products.id, slug: products.slug, name: products.name })
    .from(products)
    .where(eq(products.slug, slug));
  if (product === undefined) return null;
  const [categoryRows, identifierRows, feedRows] = await Promise.all([
    db
      .select({ slug: categories.slug, name: categories.name })
      .from(productCategories)
      .innerJoin(categories, eq(categories.id, productCategories.categoryId))
      .where(eq(productCategories.productId, product.id))
      .orderBy(asc(categories.name)),
    db
      .select({ kind: identifiers.kind, data: identifiers.data })
      .from(identifiers)
      .where(eq(identifiers.productId, product.id))
      .orderBy(asc(identifiers.id)),
    db
      .select({ url: productFeeds.url })
      .from(productFeeds)
      .where(eq(productFeeds.productId, product.id))
      .orderBy(asc(productFeeds.url)),
  ]);
  return {
    slug: product.slug,
    name: product.name,
    categories: categoryRows,
    identifiers: identifierRows.map((i) => ({
      kind: i.kind,
      label: describeIdentifier({ ...(i.data as object), kind: i.kind } as Identifier),
    })),
    feeds: feedRows.map((f) => f.url),
  };
}
