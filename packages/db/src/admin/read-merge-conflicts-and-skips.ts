import { asc, desc } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { mergeConflicts, sourceSkips } from "../schema.ts";

/**
 * The review queue's read-only lists (ADR-0051): merge conflicts (ADR-0026)
 * and what Syncs skipped (ADR-0024). Neither has an Admin action: a conflict
 * goes once its Sources stop disagreeing, and a skip waits for a reload.
 */

/** Merge conflicts, oldest first: the longest-standing need a look first. */
export async function readMergeConflicts(db: Database, limit = 200) {
  const rows = await db
    .select()
    .from(mergeConflicts)
    .orderBy(asc(mergeConflicts.firstDetectedAt), asc(mergeConflicts.id))
    .limit(limit);
  return rows.map((c) => ({
    cveIds: c.cveIds as string[],
    sharedAliases: c.sharedAliases as string[],
    recordCount: (c.sourceRecordIds as number[]).length,
    heldBackCount: (c.heldBackSourceRecordIds as number[]).length,
    firstDetectedAt: c.firstDetectedAt,
    updatedAt: c.updatedAt,
  }));
}

/** Every Source's skips, most recently seen first. */
export async function readAllSourceSkips(db: Database, limit = 200) {
  return db
    .select({
      sourceId: sourceSkips.sourceId,
      kind: sourceSkips.kind,
      key: sourceSkips.key,
      reason: sourceSkips.reason,
      firstSeenAt: sourceSkips.firstSeenAt,
      lastSeenAt: sourceSkips.lastSeenAt,
    })
    .from(sourceSkips)
    .orderBy(desc(sourceSkips.lastSeenAt), asc(sourceSkips.id))
    .limit(limit);
}
