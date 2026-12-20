import type { Database } from "@sti/db";
import { schema } from "@sti/db";
import { asc, eq } from "drizzle-orm";

/** One Category and the Products in it, for the catalog overview page. */
export interface CategoryWithProducts {
  readonly slug: string;
  readonly name: string;
  readonly products: readonly { readonly slug: string; readonly name: string }[];
}

/**
 * Reads every active Category (ADR-0039) with its Products, both sorted by name. Categories with
 * no Products (a directory, say) are included.
 */
export async function readCatalogOverview(db: Database): Promise<CategoryWithProducts[]> {
  const { categories, productCategories, products } = schema;
  const rows = await db
    .select({
      categorySlug: categories.slug,
      categoryName: categories.name,
      productSlug: products.slug,
      productName: products.name,
    })
    .from(categories)
    .leftJoin(productCategories, eq(productCategories.categoryId, categories.id))
    .leftJoin(products, eq(products.id, productCategories.productId))
    .where(eq(categories.active, true))
    .orderBy(asc(categories.name), asc(products.name));

  const byCategory = new Map<
    string,
    { slug: string; name: string; products: { slug: string; name: string }[] }
  >();
  for (const row of rows) {
    let category = byCategory.get(row.categorySlug);
    if (category === undefined) {
      category = { slug: row.categorySlug, name: row.categoryName, products: [] };
      byCategory.set(row.categorySlug, category);
    }
    if (row.productSlug !== null && row.productName !== null) {
      category.products.push({ slug: row.productSlug, name: row.productName });
    }
  }
  return [...byCategory.values()];
}
