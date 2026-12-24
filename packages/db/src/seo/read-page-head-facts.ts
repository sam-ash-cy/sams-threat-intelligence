import { and, eq, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { findAdvisory } from "../advisories/read-advisory-page.ts";
import type { Database } from "../open-db.ts";
import {
  categories,
  categoryParents,
  productCategories,
  products,
  threatProfiles,
  vendors,
} from "../schema.ts";

/**
 * What a page's server-rendered `<head>` needs (ADR-0050): short reads of our
 * own database, one per page kind, each null when the page has nothing to show.
 */

const child = alias(categories, "child");

/**
 * A Category with something to show: any kind but `products`, or a
 * `products` one with a Product or an active child (ADR-0050: empty ones are
 * `noindex` and left out of the sitemap).
 */
export const categoryHasContent: SQL = sql`(${categories.kind} <> 'products'
  or exists (select 1 from ${productCategories} where ${productCategories.categoryId} = ${categories.id})
  or exists (select 1 from ${categoryParents} inner join ${categories} ${sql.identifier("child")} on ${child.id} = ${categoryParents.childId}
    where ${categoryParents.parentId} = ${categories.id} and ${child.active}))`;

export async function readProductHeadFacts(db: Database, slug: string) {
  const [row] = await db
    .select({ name: products.name, description: products.description, vendor: vendors.name })
    .from(products)
    .leftJoin(vendors, eq(vendors.id, products.vendorId))
    .where(eq(products.slug, slug));
  return row ?? null;
}

export async function readVendorHeadFacts(db: Database, slug: string) {
  const [row] = await db
    .select({ name: vendors.name, description: vendors.description })
    .from(vendors)
    .where(eq(vendors.slug, slug));
  return row ?? null;
}

/** An active Category's text and SEO fields (ADR-0039), and whether it has content. */
export async function readCategoryHeadFacts(db: Database, slug: string) {
  const [row] = await db
    .select({
      name: categories.name,
      description: categories.description,
      seoTitle: categories.seoTitle,
      seoDescription: categories.seoDescription,
      hasContent: sql<boolean>`${categoryHasContent}`,
    })
    .from(categories)
    .where(and(eq(categories.slug, slug), eq(categories.active, true)));
  return row ?? null;
}

/** The Advisory by display ID or Alias; its display ID is the canonical one. */
export async function readAdvisoryHeadFacts(db: Database, idOrAlias: string) {
  const advisory = await findAdvisory(db, idOrAlias);
  if (advisory === null) return null;
  const { displayId, title, description, publishedAt, modifiedAt } = advisory;
  return { displayId, title, description, publishedAt, modifiedAt };
}

/** A threat profile's name, kind and description (ADR-0052), or null. */
export async function readThreatProfileHeadFacts(
  db: Database,
  sourceId: string,
  externalId: string,
) {
  const [row] = await db
    .select({
      name: threatProfiles.name,
      kind: threatProfiles.kind,
      description: threatProfiles.description,
    })
    .from(threatProfiles)
    .where(and(eq(threatProfiles.sourceId, sourceId), eq(threatProfiles.externalId, externalId)));
  return row ?? null;
}
