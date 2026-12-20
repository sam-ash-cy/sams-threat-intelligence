import {
  type CategoryListResponse,
  type CategoryPageResponse,
  describeIdentifier,
  type Identifier,
  knownCategoryIcon,
  type ProductListResponse,
  type ProductPageResponse,
} from "@sti/core";
import { and, asc, count, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Database } from "../open-db.ts";
import {
  categories,
  categoryParents,
  categoryRelated,
  identifiers,
  productCategories,
  productFeeds,
  products,
} from "../schema.ts";

/** The other end of a Category-to-Category link: a parent, child or related Category. */
const other = alias(categories, "other");

/** Every active Category with its kind, active parents and Product count, by name (ADR-0029, ADR-0039). */
export async function readCategoryList(db: Database): Promise<CategoryListResponse> {
  const [rows, parentRows] = await Promise.all([
    db
      .select({
        slug: categories.slug,
        name: categories.name,
        productCount: count(productCategories.productId),
        kind: categories.kind,
        icon: categories.icon,
        featured: categories.featured,
        section: categories.section,
      })
      .from(categories)
      .leftJoin(productCategories, eq(productCategories.categoryId, categories.id))
      .where(eq(categories.active, true))
      .groupBy(categories.id)
      .orderBy(asc(categories.name)),
    db
      .select({ child: categories.slug, slug: other.slug, position: categoryParents.position })
      .from(categoryParents)
      .innerJoin(categories, eq(categories.id, categoryParents.childId))
      .innerJoin(other, eq(other.id, categoryParents.parentId))
      .where(eq(other.active, true))
      .orderBy(asc(other.slug)),
  ]);
  const parentsOf = Map.groupBy(parentRows, (p) => p.child);
  return {
    items: rows.map((row) => ({
      ...row,
      icon: knownCategoryIcon(row.icon),
      parents: (parentsOf.get(row.slug) ?? []).map(({ slug, position }) => ({ slug, position })),
    })),
  };
}

/**
 * One active Category with what its kind needs: its Products by name, its
 * children in order, its parents, related Categories, text and links. Null
 * when there is no active Category with that slug.
 */
export async function readCategoryPage(
  db: Database,
  slug: string,
): Promise<CategoryPageResponse | null> {
  const [category] = await db
    .select()
    .from(categories)
    .where(and(eq(categories.slug, slug), eq(categories.active, true)));
  if (category === undefined) return null;
  const [items, parents, children, related] = await Promise.all([
    db
      .select({ slug: products.slug, name: products.name })
      .from(productCategories)
      .innerJoin(products, eq(products.id, productCategories.productId))
      .where(eq(productCategories.categoryId, category.id))
      .orderBy(asc(products.name)),
    db
      .select({ slug: other.slug, name: other.name })
      .from(categoryParents)
      .innerJoin(other, eq(other.id, categoryParents.parentId))
      .where(and(eq(categoryParents.childId, category.id), eq(other.active, true)))
      .orderBy(asc(other.name)),
    db
      .select({ slug: other.slug, name: other.name, kind: other.kind })
      .from(categoryParents)
      .innerJoin(other, eq(other.id, categoryParents.childId))
      .where(and(eq(categoryParents.parentId, category.id), eq(other.active, true)))
      .orderBy(asc(categoryParents.position), asc(other.name)),
    db
      .select({ slug: other.slug, name: other.name })
      .from(categoryRelated)
      .innerJoin(other, eq(other.id, categoryRelated.relatedId))
      .where(and(eq(categoryRelated.categoryId, category.id), eq(other.active, true)))
      .orderBy(asc(other.name)),
  ]);
  return {
    slug: category.slug,
    name: category.name,
    kind: category.kind,
    description: category.description,
    icon: knownCategoryIcon(category.icon),
    seoTitle: category.seoTitle,
    seoDescription: category.seoDescription,
    featured: category.featured,
    parents,
    children,
    related,
    links: category.links,
    products: items,
  };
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
      .where(and(eq(productCategories.productId, product.id), eq(categories.active, true)))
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
