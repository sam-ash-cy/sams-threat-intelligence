import { type Identifier, vendorNameKey, vendorsNamedInAffected } from "@sti/core";
import { and, desc, eq, gte, inArray, like, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { advisories, advisoryProducts, products, vendorNames, vendors } from "../schema.ts";
import { splitIntoBatches } from "../split-into-batches.ts";

/** A recent CVE that names a known Vendor but matched none of its Products. */
export interface CatalogGapAdvisory {
  readonly displayId: string;
  readonly title: string;
  readonly publishedAt: Date | null;
  /** The products it names under this Vendor, as written: what to add as a Product or Identifier. */
  readonly products: readonly string[];
}

export interface CatalogGap {
  readonly vendor: { readonly slug: string; readonly name: string };
  readonly advisories: readonly CatalogGapAdvisory[];
}

const ADVISORIES_PER_LOOKUP = 10_000;
/** Stands for a matched Product with no Vendor: it may be any Vendor's, so it covers them all. */
const NO_VENDOR = -1;

/**
 * The Catalog's gaps: CVEs published since `since`
 * whose CPE vendor or CVE vendor belongs to a known Vendor, but which have no
 * exact or name Match to any of that Vendor's Products, nor to a Product with
 * no Vendor (whose maker is unknown, so it may be one). Grouped by Vendor, by
 * name; newest CVE first. A Vendor name never makes a Match; it only points
 * the Admin at a Product or Identifier to add.
 */
export async function findCatalogGaps(
  db: Database,
  { since }: { since: Date },
): Promise<CatalogGap[]> {
  const names = await db
    .select({
      vendorId: vendorNames.vendorId,
      kind: vendorNames.kind,
      value: vendorNames.value,
      slug: vendors.slug,
      vendor: vendors.name,
    })
    .from(vendorNames)
    .innerJoin(vendors, eq(vendors.id, vendorNames.vendorId));
  if (names.length === 0) return [];
  const vendorOf = new Map(
    names.map((n) => [
      `${n.kind}\u0000${vendorNameKey(n)}`,
      { id: n.vendorId, slug: n.slug, name: n.vendor },
    ]),
  );

  const rows = await db
    .select({
      id: advisories.id,
      displayId: advisories.displayId,
      title: advisories.title,
      publishedAt: advisories.publishedAt,
      affected: advisories.affected,
    })
    .from(advisories)
    .where(
      and(
        like(advisories.displayId, "CVE-%"),
        gte(sql`coalesce(${advisories.publishedAt}, ${advisories.firstSeenAt})`, since),
        sql`(${advisories.affected} @> '[{"identifier":{"kind":"cpe"}}]' OR ${advisories.affected} @> '[{"identifier":{"kind":"cve-name"}}]')`,
      ),
    )
    .orderBy(sql`${advisories.publishedAt} DESC NULLS LAST`, desc(advisories.id));

  const matchedVendors = new Map<number, Set<number>>();
  for (const slice of splitIntoBatches(rows, ADVISORIES_PER_LOOKUP)) {
    const ids = slice.map((r) => r.id);
    const matches = await db
      .select({ advisoryId: advisoryProducts.advisoryId, vendorId: products.vendorId })
      .from(advisoryProducts)
      .innerJoin(products, eq(products.id, advisoryProducts.productId))
      .where(
        and(
          inArray(advisoryProducts.advisoryId, ids),
          inArray(advisoryProducts.tier, ["exact", "name"]),
        ),
      );
    for (const m of matches) {
      const set = matchedVendors.get(m.advisoryId) ?? new Set();
      set.add(m.vendorId ?? NO_VENDOR);
      matchedVendors.set(m.advisoryId, set);
    }
  }

  const gaps = new Map<
    number,
    { vendor: CatalogGap["vendor"]; advisories: CatalogGapAdvisory[] }
  >();
  for (const row of rows) {
    const affected = (row.affected as { identifier: Identifier }[]) ?? [];
    const matched = matchedVendors.get(row.id);
    if (matched?.has(NO_VENDOR)) continue;
    const named = new Map<number, Set<string>>();
    for (const { vendor, product } of vendorsNamedInAffected(affected)) {
      const owner = vendorOf.get(`${vendor.kind}\u0000${vendorNameKey(vendor)}`);
      if (owner === undefined || matched?.has(owner.id)) continue;
      const list = named.get(owner.id) ?? new Set();
      list.add(product);
      named.set(owner.id, list);
      if (!gaps.has(owner.id)) {
        gaps.set(owner.id, { vendor: { slug: owner.slug, name: owner.name }, advisories: [] });
      }
    }
    for (const [vendorId, productNames] of named) {
      gaps.get(vendorId)?.advisories.push({
        displayId: row.displayId,
        title: row.title,
        publishedAt: row.publishedAt,
        products: [...productNames].sort(),
      });
    }
  }
  return [...gaps.values()].sort((a, b) => a.vendor.name.localeCompare(b.vendor.name));
}
