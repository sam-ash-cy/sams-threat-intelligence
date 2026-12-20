import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { sourceRecords } from "../schema.ts";

/** An arbitrary constant naming the rebuild lock: "STIA" in ASCII. */
const REBUILD_LOCK_KEY = 0x53544941;

/**
 * Holds the rebuild lock until the transaction ends, so no rebuild batch runs
 * alongside it, in this process or another (ADR-0026, ADR-0028).
 */
export async function lockRebuild(tx: Database): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${REBUILD_LOCK_KEY})`);
}

/**
 * Marks Source Records pending under the rebuild lock, so the next rebuild,
 * even a changed-only one, merges and matches them again (ADR-0028): every
 * record, or only those of `sourceIds`. Call it inside a transaction.
 */
export async function markRecordsPending(
  tx: Database,
  sourceIds?: readonly string[],
): Promise<void> {
  await lockRebuild(tx);
  if (sourceIds?.length === 0) return;
  await tx
    .update(sourceRecords)
    .set({ mergePending: true })
    .where(
      and(
        eq(sourceRecords.mergePending, false),
        sourceIds === undefined ? undefined : inArray(sourceRecords.sourceId, [...sourceIds]),
      ),
    );
}
