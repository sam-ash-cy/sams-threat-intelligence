import { buildCatalogMatchIndex, type CatalogMatchIndex, type Identifier } from "@sti/core";
import { asc } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { identifiers } from "../schema.ts";

/** Every Catalog Identifier with its Product and ID, indexed for matching (ADR-0005). */
export async function readCatalogMatchIndex(db: Database): Promise<CatalogMatchIndex> {
  const rows = await db
    .select({
      id: identifiers.id,
      productId: identifiers.productId,
      kind: identifiers.kind,
      data: identifiers.data,
    })
    .from(identifiers)
    .orderBy(asc(identifiers.id));
  return buildCatalogMatchIndex(
    rows.map((row) => ({
      identifierId: row.id,
      productId: row.productId,
      identifier: { ...(row.data as object), kind: row.kind } as Identifier,
    })),
  );
}
