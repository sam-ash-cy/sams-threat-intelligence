import { and, asc, count, eq } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { advisories, categories, products, vendors } from "../schema.ts";
import { categoryHasContent } from "./read-page-head-facts.ts";

/** The page kinds with a sitemap of their own (ADR-0050). */
export const SITEMAP_KINDS = ["products", "vendors", "categories", "advisories"] as const;
export type SitemapKind = (typeof SITEMAP_KINDS)[number];

/** The most URLs one sitemap may hold (sitemaps.org). */
export const SITEMAP_PAGE_SIZE = 50_000;

const listed = {
  products: { table: products, key: products.slug, id: products.id, where: undefined },
  vendors: { table: vendors, key: vendors.slug, id: vendors.id, where: undefined },
  categories: {
    table: categories,
    key: categories.slug,
    id: categories.id,
    where: and(eq(categories.active, true), categoryHasContent),
  },
  advisories: {
    table: advisories,
    key: advisories.displayId,
    id: advisories.id,
    where: undefined,
  },
} as const;

/** How many pages of `pageSize` URLs each kind fills; at least one, so every sitemap exists. */
export async function countSitemapPages(
  db: Database,
  pageSize = SITEMAP_PAGE_SIZE,
): Promise<Record<SitemapKind, number>> {
  const counts = await Promise.all(
    SITEMAP_KINDS.map(async (kind) => {
      const { table, where } = listed[kind];
      const [row] = await db.select({ n: count() }).from(table).where(where);
      return [kind, Math.max(1, Math.ceil((row?.n ?? 0) / pageSize))] as const;
    }),
  );
  return Object.fromEntries(counts) as Record<SitemapKind, number>;
}

/** One page (from 1) of a kind's URL keys (slug or display ID), with `updated_at` as lastmod. */
export function readSitemapUrls(
  db: Database,
  kind: SitemapKind,
  page: number,
  pageSize = SITEMAP_PAGE_SIZE,
): Promise<Array<{ key: string; updatedAt: Date }>> {
  const { table, key, id, where } = listed[kind];
  return db
    .select({ key, updatedAt: table.updatedAt })
    .from(table)
    .where(where)
    .orderBy(asc(id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
}
