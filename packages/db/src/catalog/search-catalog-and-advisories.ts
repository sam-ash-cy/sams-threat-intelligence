import { parseAlias, type SearchResponse } from "@sti/core";
import { and, asc, eq, ilike, or } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { advisories, aliases, categories, products } from "../schema.ts";

const MATCHES_PER_KIND = 10;

/**
 * The header search (ADR-0016, ADR-0029): Products and Categories whose name
 * or slug contains the text, and the Advisory with that exact display ID or
 * Alias. `%`, `_` and `\` in the text are matched literally.
 */
export async function searchCatalogAndAdvisories(
  db: Database,
  text: string,
): Promise<SearchResponse> {
  const pattern = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
  const id = parseAlias(text).id;
  const [advisoryRows, productRows, categoryRows] = await Promise.all([
    db
      .select({ id: advisories.displayId, title: advisories.title, severity: advisories.severity })
      .from(advisories)
      .leftJoin(aliases, eq(aliases.advisoryId, advisories.id))
      .where(or(eq(advisories.displayId, id), eq(aliases.alias, id)))
      .limit(1),
    db
      .select({ slug: products.slug, name: products.name })
      .from(products)
      .where(or(ilike(products.name, pattern), ilike(products.slug, pattern)))
      .orderBy(asc(products.name))
      .limit(MATCHES_PER_KIND),
    db
      .select({ slug: categories.slug, name: categories.name })
      .from(categories)
      .where(
        and(
          eq(categories.active, true),
          or(ilike(categories.name, pattern), ilike(categories.slug, pattern)),
        ),
      )
      .orderBy(asc(categories.name))
      .limit(MATCHES_PER_KIND),
  ]);
  return { advisories: advisoryRows, products: productRows, categories: categoryRows };
}
