import { CISA_KEV_CATALOG_LIST_ID, CISA_KEV_SOURCE_ID, cveIdsInLatestKevCatalog } from "@sti/core";
import { and, eq } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { sourceRecords } from "../schema.ts";

export interface LatestKevCatalog {
  /** The CVEs in it. With no list stored yet, none: nothing is Exploited. */
  readonly cveIds: ReadonlySet<string>;
  /** The stored list record, if any: whether it waits to be merged, and the hash it was read at. */
  readonly record?: { readonly id: number; readonly hash: string; readonly pending: boolean };
}

/**
 * The latest CISA KEV catalog download, from the stored KEV list record
 * (ADR-0026), read in one query so its CVEs and hash always agree (ADR-0028).
 */
export async function readLatestKevCatalog(db: Database): Promise<LatestKevCatalog> {
  const [row] = await db
    .select({
      id: sourceRecords.id,
      hash: sourceRecords.contentHash,
      pending: sourceRecords.mergePending,
      payload: sourceRecords.payload,
    })
    .from(sourceRecords)
    .where(
      and(
        eq(sourceRecords.sourceId, CISA_KEV_SOURCE_ID),
        eq(sourceRecords.externalId, CISA_KEV_CATALOG_LIST_ID),
      ),
    );
  if (row === undefined) return { cveIds: cveIdsInLatestKevCatalog(undefined) };
  const { payload, ...record } = row;
  return { cveIds: cveIdsInLatestKevCatalog(payload), record };
}
