import { buildCatalogMatchIndex, type CatalogMatchIndex, type Identifier } from "@sti/core";
import { asc, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { identifiers } from "../schema.ts";

export interface ReadCatalogMatchIndex {
  readonly version: string;
  readonly index: CatalogMatchIndex;
}

/**
 * Every Catalog Identifier with its Product and ID, indexed for matching. `last` is
 * returned as it is while the Catalog holds the same Identifiers: a full rebuild asks
 * once per batch, over a thousand times.
 */
export async function readCatalogMatchIndex(
  db: Database,
  last: ReadCatalogMatchIndex | null,
): Promise<ReadCatalogMatchIndex> {
  // Identifiers are only ever added and removed, and IDs never reused, so the two change together.
  const [found] = await db
    .select({ version: sql<string>`count(*) || ':' || coalesce(max(${identifiers.id}), 0)` })
    .from(identifiers);
  const version = found?.version ?? "";
  if (last?.version === version) return last;
  const rows = await db
    .select({
      id: identifiers.id,
      productId: identifiers.productId,
      kind: identifiers.kind,
      data: identifiers.data,
    })
    .from(identifiers)
    .orderBy(asc(identifiers.id));
  const index = buildCatalogMatchIndex(
    rows.map((row) => ({
      identifierId: row.id,
      productId: row.productId,
      identifier: { ...(row.data as object), kind: row.kind } as Identifier,
    })),
  );
  return { version, index };
}
