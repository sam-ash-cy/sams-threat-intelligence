import {
  type CategoryListResponse,
  type CategoryPageResponse,
  describeAdvisoryFilter,
  describeIdentifier,
  type Identifier,
  knownCategoryIcon,
  type ProductListResponse,
  type ProductPageResponse,
  SEVERITIES,
  type VendorListResponse,
} from "@sti/core";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { advisoryFilterCondition } from "../advisories/compile-advisory-filter.ts";
import type { Database } from "../open-db.ts";
import {
  advisories,
  advisoryProducts,
  categories,
  categoryFeeds,
  categoryParents,
  categoryRelated,
  identifiers,
  productCategories,
  productFeeds,
  productLifecycles,
  productReleases,
  products,
  vendors,
} from "../schema.ts";

const RECENT_RELEASES = 10;

/** By release date, undated last; then by version as numbers, so 26 comes before 9. */
const newestFirst =
  <T extends { releasedOn: string | null }>(version: (row: T) => string) =>
  (a: T, b: T) =>
    (b.releasedOn ?? "").localeCompare(a.releasedOn ?? "") ||
    version(b).localeCompare(version(a), "en", { numeric: true });

/** The other end of a Category-to-Category link: a parent, child or related Category. */
const other = alias(categories, "other");

const labelIdentifier = <K extends Identifier["kind"]>(row: { kind: K; data: unknown }) => ({
  kind: row.kind,
  label: describeIdentifier({ ...(row.data as object), kind: row.kind } as Identifier),
});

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
 * feeds by publisher, its children in order, its parents, related Categories, text and links. Null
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
  const filter = category.kind === "advisory-filter" ? category.filter : null;
  const [items, parents, children, related, counted, feeds] = await Promise.all([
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
    // The same condition the Advisory list uses, so the count is the list's (ADR-0041).
    filter === null
      ? Promise.resolve(null)
      : db.select({ n: count() }).from(advisories).where(advisoryFilterCondition(db, filter)),
    db
      .select({
        url: categoryFeeds.url,
        publisher: categoryFeeds.publisher,
        publisherKind: categoryFeeds.publisherKind,
      })
      .from(categoryFeeds)
      .where(eq(categoryFeeds.categoryId, category.id))
      .orderBy(asc(categoryFeeds.publisher), asc(categoryFeeds.url)),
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
    feeds,
    filterRule: filter === null ? null : describeAdvisoryFilter(filter),
    advisoryCount: counted?.[0]?.n ?? null,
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
): Promise<Omit<ProductPageResponse, "coverage" | "lifecycleSource"> | null> {
  const [product] = await db
    .select({
      id: products.id,
      slug: products.slug,
      name: products.name,
      description: products.description,
      website: products.website,
      vendorSlug: vendors.slug,
      vendorName: vendors.name,
    })
    .from(products)
    .leftJoin(vendors, eq(vendors.id, products.vendorId))
    .where(eq(products.slug, slug));
  if (product === undefined) return null;
  const [categoryRows, identifierRows, feedRows, lifecycle, releases, stats] = await Promise.all([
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
    db
      .select({
        cycle: productLifecycles.cycle,
        releasedOn: productLifecycles.releasedOn,
        latestVersion: productLifecycles.latestVersion,
        latestOn: productLifecycles.latestOn,
        supportUntil: productLifecycles.supportUntil,
        eol: productLifecycles.eol,
        lts: productLifecycles.lts,
      })
      .from(productLifecycles)
      .where(eq(productLifecycles.productId, product.id)),
    db
      .select({
        version: productReleases.version,
        releasedOn: productReleases.releasedOn,
        url: productReleases.url,
      })
      .from(productReleases)
      .where(eq(productReleases.productId, product.id)),
    readProductStats(db, product.id),
  ]);
  return {
    slug: product.slug,
    name: product.name,
    vendor:
      product.vendorSlug === null || product.vendorName === null
        ? null
        : { slug: product.vendorSlug, name: product.vendorName },
    description: product.description,
    website: product.website,
    categories: categoryRows,
    identifiers: identifierRows.map(labelIdentifier),
    feeds: feedRows.map((f) => f.url),
    lifecycle: lifecycle.sort(newestFirst((c) => c.cycle)),
    releases: releases.sort(newestFirst((r) => r.version)).slice(0, RECENT_RELEASES),
    stats,
  };
}

/**
 * A Product's Advisories counted, from exact and name Matches only, as Fix
 * this first ranks them: possible (keyword) Matches may not affect it.
 */
async function readProductStats(
  db: Database,
  productId: number,
): Promise<ProductPageResponse["stats"]> {
  const year = sql<number>`extract(year from coalesce(${advisories.publishedAt}, ${advisories.firstSeenAt}))::int`;
  const rows = await db
    .select({
      year,
      severity: advisories.severity,
      advisories: count(),
      exploited: count(advisories.exploitedAt),
    })
    .from(advisoryProducts)
    .innerJoin(advisories, eq(advisories.id, advisoryProducts.advisoryId))
    .where(
      and(
        eq(advisoryProducts.productId, productId),
        inArray(advisoryProducts.tier, ["exact", "name"]),
      ),
    )
    .groupBy(year, advisories.severity);
  const bySeverity = Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as Record<
    (typeof SEVERITIES)[number],
    number
  >;
  const byYear = new Map<number, { year: number; advisories: number; exploited: number }>();
  let total = 0;
  let exploited = 0;
  for (const r of rows) {
    total += r.advisories;
    exploited += r.exploited;
    bySeverity[r.severity] += r.advisories;
    const y = byYear.get(r.year) ?? { year: r.year, advisories: 0, exploited: 0 };
    y.advisories += r.advisories;
    y.exploited += r.exploited;
    byYear.set(r.year, y);
  }
  return {
    advisories: total,
    exploited,
    bySeverity,
    byYear: [...byYear.values()].sort((a, b) => a.year - b.year),
  };
}

/** Every Vendor, or those with these slugs, by name, each with its Products' slugs. */
export async function readVendorList(
  db: Database,
  slugs?: readonly string[],
): Promise<VendorListResponse> {
  const rows = await db
    .select({ slug: vendors.slug, name: vendors.name, product: products.slug })
    .from(vendors)
    .leftJoin(products, eq(products.vendorId, vendors.id))
    .where(slugs === undefined ? undefined : inArray(vendors.slug, [...slugs]))
    .orderBy(asc(vendors.name), asc(vendors.slug), asc(products.slug));
  const items: VendorListResponse["items"] = [];
  for (const row of rows) {
    let item = items.at(-1);
    if (item?.slug !== row.slug) {
      item = { slug: row.slug, name: row.name, productSlugs: [] };
      items.push(item);
    }
    if (row.product !== null) item.productSlugs.push(row.product);
  }
  return { items };
}

/**
 * One Vendor with its text, links and Products by name, or null when there is
 * none. Each Product carries its Identifiers and feeds, from which the caller
 * works out Coverage, as for the Product page.
 */
export async function readVendorPage(db: Database, slug: string) {
  const [vendor] = await db.select().from(vendors).where(eq(vendors.slug, slug));
  if (vendor === undefined) return null;
  const items = await db
    .select({ id: products.id, slug: products.slug, name: products.name })
    .from(products)
    .where(eq(products.vendorId, vendor.id))
    .orderBy(asc(products.name));
  const ids = items.map((p) => p.id);
  const [identifierRows, feedRows] = await Promise.all([
    db
      .select({ productId: identifiers.productId, kind: identifiers.kind, data: identifiers.data })
      .from(identifiers)
      .where(inArray(identifiers.productId, ids))
      .orderBy(asc(identifiers.id)),
    db
      .select({ productId: productFeeds.productId, url: productFeeds.url })
      .from(productFeeds)
      .where(inArray(productFeeds.productId, ids))
      .orderBy(asc(productFeeds.url)),
  ]);
  const identifiersOf = Map.groupBy(identifierRows, (i) => i.productId);
  const feedsOf = Map.groupBy(feedRows, (f) => f.productId);
  return {
    slug: vendor.slug,
    name: vendor.name,
    description: vendor.description,
    website: vendor.website,
    securityUrl: vendor.securityUrl,
    products: items.map(({ id, slug, name }) => ({
      slug,
      name,
      identifiers: (identifiersOf.get(id) ?? []).map(labelIdentifier),
      feeds: (feedsOf.get(id) ?? []).map((f) => f.url),
    })),
  };
}
