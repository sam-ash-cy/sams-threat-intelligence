import type { Identifier } from "@sti/core";
import { asc } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { identifiers } from "../schema.ts";

/**
 * Every Identifier in the Catalog, once each, for the `identifiers` a
 * per-Product Source queries by (ADR-0013). Rebuilt from the stored kind and
 * `data`, which is the Identifier without its kind.
 */
export async function readCatalogIdentifiers(db: Database): Promise<Identifier[]> {
  const rows = await db
    .selectDistinct({ kind: identifiers.kind, value: identifiers.value, data: identifiers.data })
    .from(identifiers)
    .orderBy(asc(identifiers.kind), asc(identifiers.value));
  const seen = new Set<string>();
  const out: Identifier[] = [];
  for (const row of rows) {
    const key = `${row.kind}\u0000${row.value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...(row.data as object), kind: row.kind } as Identifier);
  }
  return out;
}
