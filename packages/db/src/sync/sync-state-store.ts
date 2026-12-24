import type { ConditionalValidators, Route, SyncCursor } from "@sti/core";
import { and, eq, isNull, lte, or, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { sources, syncCursors } from "../schema.ts";

/**
 * Each Source's Sync state in `sync_cursors` (ADR-0008, ADR-0023): its cursor,
 * ETag / Last-Modified, health, and the lease that stops two runs syncing the
 * same Source at once. The lease is a row update, not a database lock, so it
 * works the same on PGlite and a Postgres server, across processes, and never
 * holds a transaction open while a Source is fetched.
 */

export interface StoredSyncState {
  readonly cursor: SyncCursor | null;
  readonly validators: ConditionalValidators;
}

/** Makes sure the Source and its Sync state row exist. Safe to repeat. */
export async function registerSource(
  db: Database,
  source: { readonly id: string; readonly route: Route },
): Promise<void> {
  await db
    .insert(sources)
    .values({ id: source.id, route: source.route })
    .onConflictDoUpdate({ target: sources.id, set: { route: source.route } });
  await db.insert(syncCursors).values({ sourceId: source.id }).onConflictDoNothing();
}

/**
 * Takes the Source's Sync lease until `now + ttlMs`. Returns false if another
 * run holds an unexpired lease. A crashed run's lease simply expires.
 */
export async function acquireSyncLease(
  db: Database,
  sourceId: string,
  token: string,
  now: Date,
  ttlMs: number,
): Promise<boolean> {
  const rows = await db
    .update(syncCursors)
    .set({ lockToken: token, lockedUntil: new Date(now.getTime() + ttlMs) })
    .where(
      and(
        eq(syncCursors.sourceId, sourceId),
        or(isNull(syncCursors.lockedUntil), lte(syncCursors.lockedUntil, now)),
      ),
    )
    .returning({ sourceId: syncCursors.sourceId });
  return rows.length === 1;
}

/** Pushes the lease forward while a long Sync is still working. False if it was lost. */
export async function extendSyncLease(
  db: Database,
  sourceId: string,
  token: string,
  now: Date,
  ttlMs: number,
): Promise<boolean> {
  const rows = await db
    .update(syncCursors)
    .set({ lockedUntil: new Date(now.getTime() + ttlMs) })
    .where(and(eq(syncCursors.sourceId, sourceId), eq(syncCursors.lockToken, token)))
    .returning({ sourceId: syncCursors.sourceId });
  return rows.length === 1;
}

export async function readSyncState(db: Database, sourceId: string): Promise<StoredSyncState> {
  const [row] = await db
    .select({
      cursor: syncCursors.cursor,
      etag: syncCursors.etag,
      lastModified: syncCursors.lastModified,
    })
    .from(syncCursors)
    .where(eq(syncCursors.sourceId, sourceId));
  return {
    cursor: (row?.cursor ?? null) as SyncCursor | null,
    validators: { etag: row?.etag ?? null, lastModified: row?.lastModified ?? null },
  };
}

/**
 * Saves a successful Sync: the new cursor and validators, "working" health,
 * and releases the lease, in one statement. Returns false, saving nothing, if
 * this run no longer holds the lease.
 */
export async function recordSyncSuccess(
  db: Database,
  input: {
    readonly sourceId: string;
    readonly token: string;
    readonly cursor: SyncCursor | null;
    readonly validators: ConditionalValidators;
    readonly now: Date;
  },
): Promise<boolean> {
  const rows = await db
    .update(syncCursors)
    .set({
      cursor: input.cursor,
      etag: input.validators.etag,
      lastModified: input.validators.lastModified,
      status: "working",
      lastAttemptAt: input.now,
      lastSuccessAt: input.now,
      lastError: null,
      failingSince: null,
      lockedUntil: null,
      lockToken: null,
      updatedAt: input.now,
    })
    .where(and(eq(syncCursors.sourceId, input.sourceId), eq(syncCursors.lockToken, input.token)))
    .returning({ sourceId: syncCursors.sourceId });
  return rows.length === 1;
}

/**
 * Saves a failed Sync: "failing" health, the error, and when the failures
 * began if this is the first. The cursor is left as it was.
 */
export async function recordSyncFailure(
  db: Database,
  input: {
    readonly sourceId: string;
    readonly token: string;
    readonly error: string;
    readonly now: Date;
  },
): Promise<void> {
  await db
    .update(syncCursors)
    .set({
      status: "failing",
      lastAttemptAt: input.now,
      lastError: input.error,
      // Kept from the first failure of a run, so pages can say "failing since 14:02".
      failingSince: sql`coalesce(${syncCursors.failingSince}, ${input.now.toISOString()}::timestamptz)`,
      lockedUntil: null,
      lockToken: null,
      updatedAt: input.now,
    })
    .where(and(eq(syncCursors.sourceId, input.sourceId), eq(syncCursors.lockToken, input.token)));
}

/** Marks a Source that needs a key nobody configured (ADR-0010). */
export async function recordSyncNeedsKey(db: Database, sourceId: string, now: Date): Promise<void> {
  await db
    .update(syncCursors)
    .set({
      status: "needs-key",
      lastAttemptAt: now,
      // Not failing: a later failure starts a new run of failures.
      failingSince: null,
      lastError: "Skipped: this Source needs an API key, and none is set",
      updatedAt: now,
    })
    .where(eq(syncCursors.sourceId, sourceId));
}
