import type { SourceSkipKind } from "@sti/core";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { lockRebuild } from "../advisories/mark-records-pending.ts";
import type { Database } from "../open-db.ts";
import { mergeConflicts, sourceRecords, sourceSkips } from "../schema.ts";
import { recordAdminAudit } from "./admin-audit-store.ts";

/**
 * The review queue's merge conflicts and what Syncs skipped, with the Admin's two actions on
 * each. Resolve acts: a conflict is deleted and its records merged again at the next rebuild,
 * which stores it anew if the Sources still disagree; a skip is deleted, and a Sync that skips
 * it again records it anew. Dismiss only hides it, until it changes.
 * Every action writes an audit row.
 */

/** Merge conflicts not dismissed, oldest first: the longest-standing need a look first. */
export async function readMergeConflicts(db: Database, limit = 200) {
  const rows = await db
    .select()
    .from(mergeConflicts)
    .where(isNull(mergeConflicts.dismissedAt))
    .orderBy(asc(mergeConflicts.firstDetectedAt), asc(mergeConflicts.id))
    .limit(limit);
  return rows.map((c) => ({
    key: c.key,
    cveIds: c.cveIds as string[],
    sharedAliases: c.sharedAliases as string[],
    recordCount: (c.sourceRecordIds as number[]).length,
    heldBackCount: (c.heldBackSourceRecordIds as number[]).length,
    firstDetectedAt: c.firstDetectedAt,
    updatedAt: c.updatedAt,
  }));
}

/** Every Source's skips not dismissed, most recently seen first. */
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
    .where(isNull(sourceSkips.dismissedAt))
    .orderBy(desc(sourceSkips.lastSeenAt), asc(sourceSkips.id))
    .limit(limit);
}

/**
 * Deletes the conflict and marks its records pending, under the rebuild lock, so the next
 * rebuild merges them again: it stays gone if the Sources stopped disagreeing, and comes back
 * if not. False when there is no such conflict.
 */
export async function resolveMergeConflict(
  db: Database,
  { key, now }: { key: string; now: Date },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lockRebuild(tx);
    const [conflict] = await tx.select().from(mergeConflicts).where(eq(mergeConflicts.key, key));
    if (conflict === undefined) return false;
    const recordIds = conflict.sourceRecordIds as number[];
    if (recordIds.length > 0) {
      await tx
        .update(sourceRecords)
        .set({ mergePending: true })
        .where(inArray(sourceRecords.id, recordIds));
    }
    await tx.delete(mergeConflicts).where(eq(mergeConflicts.id, conflict.id));
    await recordAdminAudit(tx, {
      at: now,
      action: "merge-conflict.resolve",
      target: key,
      before: { cveIds: conflict.cveIds },
      after: { recordsToMerge: recordIds.length },
    });
    return true;
  });
}

/** Hides the conflict until its records or CVE IDs change. False when none is shown. */
export async function dismissMergeConflict(
  db: Database,
  { key, now }: { key: string; now: Date },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const dismissed = await tx
      .update(mergeConflicts)
      .set({ dismissedAt: now })
      .where(and(eq(mergeConflicts.key, key), isNull(mergeConflicts.dismissedAt)))
      .returning({ cveIds: mergeConflicts.cveIds });
    if (dismissed.length === 0) return false;
    await recordAdminAudit(tx, {
      at: now,
      action: "merge-conflict.dismiss",
      target: key,
      before: { cveIds: dismissed[0]?.cveIds },
      after: { dismissed: true },
    });
    return true;
  });
}

type SkipTarget = { sourceId: string; kind: SourceSkipKind; key: string; now: Date };

const isSkip = ({ sourceId, kind, key }: SkipTarget) =>
  and(eq(sourceSkips.sourceId, sourceId), eq(sourceSkips.kind, kind), eq(sourceSkips.key, key));

/** Deletes the skip: the Admin reloaded it or it no longer matters. False when there is none. */
export async function resolveSourceSkip(db: Database, target: SkipTarget): Promise<boolean> {
  return db.transaction(async (tx) => {
    const deleted = await tx
      .delete(sourceSkips)
      .where(isSkip(target))
      .returning({ reason: sourceSkips.reason });
    if (deleted.length === 0) return false;
    await recordAdminAudit(tx, {
      at: target.now,
      action: "source-skip.resolve",
      target: `${target.sourceId} ${target.kind} ${target.key}`,
      before: { reason: deleted[0]?.reason },
      after: null,
    });
    return true;
  });
}

/** Hides the skip until a Sync skips it for another reason. False when none is shown. */
export async function dismissSourceSkip(db: Database, target: SkipTarget): Promise<boolean> {
  return db.transaction(async (tx) => {
    const dismissed = await tx
      .update(sourceSkips)
      .set({ dismissedAt: target.now })
      .where(and(isSkip(target), isNull(sourceSkips.dismissedAt)))
      .returning({ reason: sourceSkips.reason });
    if (dismissed.length === 0) return false;
    await recordAdminAudit(tx, {
      at: target.now,
      action: "source-skip.dismiss",
      target: `${target.sourceId} ${target.kind} ${target.key}`,
      before: { reason: dismissed[0]?.reason },
      after: { dismissed: true },
    });
    return true;
  });
}
