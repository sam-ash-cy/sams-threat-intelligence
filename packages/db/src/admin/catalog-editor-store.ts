import { type Catalog, CatalogError, catalogToFile } from "@sti/core";
import { eq } from "drizzle-orm";
import { lockRebuild } from "../advisories/mark-records-pending.ts";
import {
  CatalogConflictError,
  findProductsByIdentifiers,
  loadCatalog,
} from "../catalog/load-catalog-into-db.ts";
import { parseCatalogYaml } from "../catalog/read-catalog-file.ts";
import { readCatalogFromDb } from "../catalog/read-catalog-from-db.ts";
import { countAdvisories } from "../catalog/read-catalog-pages.ts";
import type { Database } from "../open-db.ts";
import {
  categories,
  categoryParents,
  matchDecisions,
  productCategories,
  products,
} from "../schema.ts";
import { recordAdminAudit } from "./admin-audit-store.ts";

/**
 * The Admin's Catalog editor (ADR-0051). The database is the Catalog's source
 * of truth (ADR-0017, ADR-0036), so an edit is written there, never to the
 * files in catalog/: an entry is shown and edited as catalog-file YAML and
 * saved by `loadCatalog`, the importer of `catalog:load`, with the same
 * validation, tree checks and re-matching. Each save is one `admin_audit` row.
 */

const EDIT_FILE = "edit";
const VENDORS_REFUSED = "(file): Vendors are not edited here; import them with catalog:load";

export type CatalogEntryKind = "product" | "category";

type Refused = { result: "invalid"; problems: string[] };

/**
 * One Product or Category as catalog-file YAML, or null if there is none.
 * Other Categories are named by slug, which the importer resolves without the
 * file declaring them.
 */
export async function readCatalogEntryYaml(
  db: Database,
  kind: CatalogEntryKind,
  slug: string,
): Promise<string | null> {
  // shortcut: reads the whole Catalog for one entry; fine for a few thousand Products, a per-entry read if it grows.
  const catalog = await readCatalogFromDb(db);
  const file = kind === "product" ? productFile(catalog, slug) : categoryFile(catalog, slug);
  return file === null ? null : Bun.YAML.stringify(file, null, 2);
}

/** Validates the YAML and saves it as `catalog:load` would, with its audit row. */
export async function saveCatalogEdit(
  db: Database,
  yaml: string,
  now: Date,
): Promise<{ result: "saved"; products: string[]; categories: string[] } | Refused> {
  const parsed = parseEdit(yaml);
  if ("result" in parsed) return parsed;
  const productSlugs = parsed.products.map((p) => p.slug);
  const categorySlugs = parsed.categories.map((c) => c.slug);

  const stored = await readCatalogFromDb(db);
  const before = catalogToFile({
    vendors: [],
    categories: stored.categories.filter((c) => categorySlugs.includes(c.slug)),
    products: stored.products.filter((p) => productSlugs.includes(p.slug)),
  });
  try {
    await db.transaction(async (tx) => {
      // The importer would move a Product with a new slug onto the one owning its
      // Identifiers; in the editor that hides an overwrite, so it is refused.
      const resolved = (await findProductsByIdentifiers(tx, parsed)).catalog.products;
      parsed.products.forEach((p, i) => {
        const owner = resolved[i]?.slug;
        if (owner !== undefined && owner !== p.slug) {
          throw new CatalogConflictError(
            `Product "${p.name}": its Identifiers belong to Product "${owner}"; open "${owner}" to edit it, or change the Identifiers`,
          );
        }
      });
      await loadCatalog(tx, parsed);
      await recordAdminAudit(tx, {
        at: now,
        action: "catalog.save",
        target: [
          ...productSlugs.map((s) => `product:${s}`),
          ...categorySlugs.map((s) => `category:${s}`),
        ].join(" "),
        before,
        after: catalogToFile(parsed),
      });
    });
  } catch (error) {
    if (error instanceof CatalogConflictError)
      return { result: "invalid", problems: [error.message] };
    throw error;
  }
  return { result: "saved", products: productSlugs, categories: categorySlugs };
}

/** How many Advisories each filter in the YAML would show (ADR-0041), saving nothing. */
export async function previewCatalogFilters(
  db: Database,
  yaml: string,
): Promise<{ result: "valid"; filters: { slug: string; advisoryCount: number }[] } | Refused> {
  const parsed = parseEdit(yaml);
  if ("result" in parsed) return parsed;
  const filters = [];
  for (const c of parsed.categories) {
    if (c.filter !== null) {
      filters.push({ slug: c.slug, advisoryCount: await countAdvisories(db, c.filter) });
    }
  }
  return { result: "valid", filters };
}

/**
 * Deletes one Product or Category, with its audit row holding the entry as it
 * was, so it can be pasted back. A Product's Identifiers, feeds, Matches and
 * Match decisions go with it, so a Product added back later under the same
 * slug starts afresh. A Category that still has child Categories or Products
 * is refused.
 */
export async function deleteCatalogEntry(
  db: Database,
  kind: CatalogEntryKind,
  slug: string,
  now: Date,
): Promise<{ result: "deleted" } | { result: "not-found" } | Refused> {
  const catalog = await readCatalogFromDb(db);
  const before = kind === "product" ? productFile(catalog, slug) : categoryFile(catalog, slug);
  if (before === null) return { result: "not-found" };
  return db.transaction(async (tx) => {
    // A rebuild batch reads the Products, then writes Matches: never delete in between.
    await lockRebuild(tx);
    if (kind === "product") {
      await tx.delete(products).where(eq(products.slug, slug));
      await tx.delete(matchDecisions).where(eq(matchDecisions.productSlug, slug));
    } else {
      const [category] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.slug, slug))
        .for("update");
      if (category === undefined) return { result: "not-found" as const };
      const [child] = await tx
        .select({ id: categoryParents.childId })
        .from(categoryParents)
        .where(eq(categoryParents.parentId, category.id))
        .limit(1);
      const [product] = await tx
        .select({ id: productCategories.productId })
        .from(productCategories)
        .where(eq(productCategories.categoryId, category.id))
        .limit(1);
      const problems = [
        ...(child === undefined
          ? []
          : [`Category "${slug}" still has child Categories; move or delete them first`]),
        ...(product === undefined
          ? []
          : [`Category "${slug}" still has Products; move them to another Category first`]),
      ];
      if (problems.length > 0) return { result: "invalid" as const, problems };
      await tx.delete(categories).where(eq(categories.id, category.id));
    }
    await recordAdminAudit(tx, {
      at: now,
      action: "catalog.delete",
      target: `${kind}:${slug}`,
      before,
      after: null,
    });
    return { result: "deleted" as const };
  });
}

function parseEdit(yaml: string): Catalog | Refused {
  try {
    const catalog = parseCatalogYaml(yaml, EDIT_FILE);
    return catalog.vendors.length > 0
      ? { result: "invalid", problems: [VENDORS_REFUSED] }
      : catalog;
  } catch (error) {
    if (!(error instanceof CatalogError)) throw error;
    return { result: "invalid", problems: error.issues.map((i) => `${i.at}: ${i.message}`) };
  }
}

function productFile(catalog: Catalog, slug: string) {
  const product = catalog.products.find((p) => p.slug === slug);
  return product === undefined
    ? null
    : catalogToFile({ vendors: [], categories: [], products: [product] });
}

function categoryFile(catalog: Catalog, slug: string) {
  const index = catalog.categories.findIndex((c) => c.slug === slug);
  if (index === -1) return null;
  // The whole Catalog, so `active` is written as the export writes it; the
  // other Categories renamed to their slugs, so parents and related name slugs.
  const file = catalogToFile({
    ...catalog,
    vendors: [],
    categories: catalog.categories.map((c) => (c.slug === slug ? c : { ...c, name: c.slug })),
  }) as { categories: unknown[] };
  return { categories: [file.categories[index]], products: [] };
}
