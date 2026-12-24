import type { Catalog, Category, Identifier, Product, ProductFeed, Vendor } from "@sti/core";
import { knownCategoryIcon } from "@sti/core";
import { asc } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import {
  categories,
  categoryFeeds,
  categoryParents,
  categoryRelated,
  identifiers,
  productCategories,
  productFeeds,
  products,
  vendorNames,
  vendors,
} from "../schema.ts";

/** True when the database holds no Category, Product or Vendor yet, so it can be seeded. */
export async function catalogIsEmpty(db: Database): Promise<boolean> {
  const [category] = await db.select({ id: categories.id }).from(categories).limit(1);
  const [product] = await db.select({ id: products.id }).from(products).limit(1);
  const [vendor] = await db.select({ id: vendors.id }).from(vendors).limit(1);
  return category === undefined && product === undefined && vendor === undefined;
}

/**
 * Reads the whole Catalog from the database, its source of truth (ADR-0017),
 * for export. Categories and Products are sorted by name, the rest by ID.
 */
export async function readCatalogFromDb(db: Database): Promise<Catalog> {
  // One snapshot for every read, so a load committing meanwhile is in or out whole.
  return db.transaction((tx) => readCatalogRows(tx), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}

async function readCatalogRows(db: Database): Promise<Catalog> {
  const categoryRows = await db.select().from(categories).orderBy(asc(categories.name));
  const productRows = await db.select().from(products).orderBy(asc(products.name));
  const vendorRows = await db.select().from(vendors).orderBy(asc(vendors.name));
  const slugOfVendor = new Map(vendorRows.map((v) => [v.id, v.slug]));
  const namesOf = Map.groupBy(
    await db
      .select()
      .from(vendorNames)
      .orderBy(asc(vendorNames.vendorId), asc(vendorNames.kind), asc(vendorNames.value)),
    (n) => n.vendorId,
  );
  const slugOfCategory = new Map(categoryRows.map((c) => [c.id, c.slug]));
  const tree = new Map(
    categoryRows.map((c) => [
      c.id,
      { parents: [] as Category["parents"][number][], related: [] as string[] },
    ]),
  );
  const parentRows = await db
    .select()
    .from(categoryParents)
    .orderBy(asc(categoryParents.childId), asc(categoryParents.parentId));
  for (const row of parentRows) {
    const slug = slugOfCategory.get(row.parentId);
    if (slug !== undefined) tree.get(row.childId)?.parents.push({ slug, position: row.position });
  }
  const relatedRows = await db
    .select()
    .from(categoryRelated)
    .orderBy(asc(categoryRelated.categoryId), asc(categoryRelated.relatedId));
  for (const row of relatedRows) {
    const slug = slugOfCategory.get(row.relatedId);
    if (slug !== undefined) tree.get(row.categoryId)?.related.push(slug);
  }

  const feedsOf = Map.groupBy(
    await db
      .select()
      .from(categoryFeeds)
      .orderBy(asc(categoryFeeds.categoryId), asc(categoryFeeds.id)),
    (f) => f.categoryId,
  );

  const byProduct = new Map(
    productRows.map((p) => [
      p.id,
      { categories: [] as string[], identifiers: [] as Identifier[], feeds: [] as ProductFeed[] },
    ]),
  );
  const links = await db
    .select()
    .from(productCategories)
    .orderBy(asc(productCategories.productId), asc(productCategories.categoryId));
  for (const link of links) {
    const slug = slugOfCategory.get(link.categoryId);
    if (slug !== undefined) byProduct.get(link.productId)?.categories.push(slug);
  }
  for (const row of await db.select().from(identifiers).orderBy(asc(identifiers.id))) {
    // `data` is the Identifier as written, without its kind (load-catalog-into-db.ts).
    const identifier = { kind: row.kind, ...(row.data as object) } as Identifier;
    byProduct.get(row.productId)?.identifiers.push(identifier);
  }
  for (const feed of await db.select().from(productFeeds).orderBy(asc(productFeeds.id))) {
    const { url, publisher, publisherKind, terms } = feed;
    byProduct.get(feed.productId)?.feeds.push({ url, publisher, publisherKind, terms });
  }

  return {
    categories: categoryRows.map(
      (c): Category => ({
        slug: c.slug,
        name: c.name,
        watchAll: c.watchAll as Category["watchAll"],
        kind: c.kind,
        description: c.description,
        icon: knownCategoryIcon(c.icon),
        seoTitle: c.seoTitle,
        seoDescription: c.seoDescription,
        active: c.active,
        featured: c.featured,
        section: c.section,
        filter: c.filter,
        links: c.links,
        feeds: (feedsOf.get(c.id) ?? []).map((f) => ({
          url: f.url,
          publisher: f.publisher,
          publisherKind: f.publisherKind,
          terms: f.terms,
        })),
        parents: tree.get(c.id)?.parents ?? [],
        related: tree.get(c.id)?.related ?? [],
      }),
    ),
    products: productRows.map(
      (p): Product => ({
        slug: p.slug,
        name: p.name,
        ...(byProduct.get(p.id) as Pick<Product, "categories" | "identifiers" | "feeds">),
        vendor: p.vendorId === null ? null : (slugOfVendor.get(p.vendorId) ?? null),
        description: p.description,
        website: p.website,
      }),
    ),
    vendors: vendorRows.map(
      (v): Vendor => ({
        slug: v.slug,
        name: v.name,
        description: v.description,
        website: v.website,
        securityUrl: v.securityUrl,
        names: (namesOf.get(v.id) ?? []).map((n) => ({ kind: n.kind, value: n.value })),
      }),
    ),
  };
}
