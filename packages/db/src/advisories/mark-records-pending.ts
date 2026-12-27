import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { mergeCodeState, sourceRecords } from "../schema.ts";

/** An arbitrary constant naming the rebuild lock: "STIA" in ASCII. */
const REBUILD_LOCK_KEY = 0x53544941;

/**
 * Holds the rebuild lock until the transaction ends, so no rebuild batch runs
 * alongside it, in this process or another.
 */
export async function lockRebuild(tx: Database): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${REBUILD_LOCK_KEY})`);
}

/**
 * Marks Source Records pending under the rebuild lock, so the next rebuild,
 * even a changed-only one, merges and matches them again: every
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

/**
 * Marks every record of `sourceIds` pending if the merge and match code is not
 * the version that last did so, and remembers it. Both happen in one
 * transaction, so a restart part-way through the rebuild carries on with the
 * records still pending. Returns true when it marked them.
 */
export async function markRecordsPendingIfCodeChanged(
  db: Database,
  version: string,
  sourceIds: readonly string[],
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lockRebuild(tx);
    const [stored] = await tx.select({ version: mergeCodeState.version }).from(mergeCodeState);
    if (stored?.version === version) return false;
    await markRecordsPending(tx, sourceIds);
    await tx
      .insert(mergeCodeState)
      .values({ version })
      .onConflictDoUpdate({ target: mergeCodeState.id, set: { version } });
    return true;
  });
}
