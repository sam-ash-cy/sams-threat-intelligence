import type { SourceSkip } from "@sti/core";
import { asc, eq, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { sourceSkips } from "../schema.ts";

/**
 * Stores what a Sync left out: days not read and records not
 * stored, by Source, so they can be queried and reloaded later. Only the key
 * and a short reason the runner checked with `isValidSourceSkip`, never record
 * text. A skip seen again keeps its `first_seen_at` and moves
 * `last_seen_at` and its reason.
 */
export async function recordSourceSkips(
  db: Database,
  sourceId: string,
  skips: readonly SourceSkip[],
  now: Date,
): Promise<void> {
  // One statement cannot upsert the same row twice: keep the last of any repeats.
  const unique = [...new Map(skips.map((s) => [`${s.kind}\u0000${s.key}`, s])).values()];
  if (unique.length === 0) return;
  await db
    .insert(sourceSkips)
    .values(
      unique.map((s) => ({
        sourceId,
        kind: s.kind,
        key: s.key,
        reason: s.reason,
        firstSeenAt: now,
        lastSeenAt: now,
      })),
    )
    .onConflictDoUpdate({
      target: [sourceSkips.sourceId, sourceSkips.kind, sourceSkips.key],
      set: {
        reason: sql`excluded.reason`,
        lastSeenAt: sql`excluded.last_seen_at`,
        // Skipped again for another reason: show it again even if it was dismissed.
        dismissedAt: sql`CASE WHEN ${sourceSkips.reason} = excluded.reason THEN ${sourceSkips.dismissedAt} END`,
      },
    });
}

export interface StoredSourceSkip extends SourceSkip {
  readonly firstSeenAt: Date;
  readonly lastSeenAt: Date;
}

/** What a skip's readers show of it. */
export const sourceSkipColumns = {
  kind: sourceSkips.kind,
  key: sourceSkips.key,
  reason: sourceSkips.reason,
  firstSeenAt: sourceSkips.firstSeenAt,
  lastSeenAt: sourceSkips.lastSeenAt,
};

/** A Source's skips, oldest first. */
export async function readSourceSkips(db: Database, sourceId: string): Promise<StoredSourceSkip[]> {
  return db
    .select(sourceSkipColumns)
    .from(sourceSkips)
    .where(eq(sourceSkips.sourceId, sourceId))
    .orderBy(asc(sourceSkips.firstSeenAt), asc(sourceSkips.id));
}
