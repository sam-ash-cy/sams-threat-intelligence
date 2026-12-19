import { WATCH_ALL_KINDS, type WatchAllKind } from "@sti/core";
import { sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { categories } from "../schema.ts";

/**
 * The Identifier kinds any Catalog Category watches in full, once each and
 * sorted, for the `watchAll` a Source such as Wordfence reads (ADR-0027).
 */
export async function readCatalogWatchAll(db: Database): Promise<WatchAllKind[]> {
  const rows = await db
    .selectDistinct({ kind: sql<string>`unnest(${categories.watchAll})` })
    .from(categories);
  const found = new Set(rows.map((row) => row.kind));
  return WATCH_ALL_KINDS.filter((kind) => found.has(kind));
}
