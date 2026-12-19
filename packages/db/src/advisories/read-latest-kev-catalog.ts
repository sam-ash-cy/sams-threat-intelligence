import { CISA_KEV_CATALOG_LIST_ID, CISA_KEV_SOURCE_ID, cveIdsInLatestKevCatalog } from "@sti/core";
import { and, eq } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { sourceRecords } from "../schema.ts";

/**
 * The CVEs of the latest CISA KEV catalog download, from the stored KEV list
 * record (ADR-0026). With no list stored yet, none: nothing is Exploited.
 */
export async function readLatestKevCatalog(db: Database): Promise<ReadonlySet<string>> {
  const [row] = await db
    .select({ payload: sourceRecords.payload })
    .from(sourceRecords)
    .where(
      and(
        eq(sourceRecords.sourceId, CISA_KEV_SOURCE_ID),
        eq(sourceRecords.externalId, CISA_KEV_CATALOG_LIST_ID),
      ),
    );
  return cveIdsInLatestKevCatalog(row?.payload);
}
