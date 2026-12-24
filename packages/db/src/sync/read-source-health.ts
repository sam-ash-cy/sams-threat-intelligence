import type { CoverageStatus, Route } from "@sti/core";
import { asc, eq } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { sources, syncCursors } from "../schema.ts";

/** One Source's health as last recorded by the runner (ADR-0008). */
export interface SourceHealth {
  readonly sourceId: string;
  readonly route: Route;
  /** Null until the Source has been synced once. */
  readonly status: CoverageStatus | null;
  readonly lastAttemptAt: Date | null;
  readonly lastSuccessAt: Date | null;
  /** The runner's own short summary; never raw upstream text (ADR-0022). */
  readonly lastError: string | null;
  /** When the current run of failures began; null while working (ADR-0051). */
  readonly failingSince: Date | null;
  readonly syncing: boolean;
}

export async function readSourceHealth(db: Database, now = new Date()): Promise<SourceHealth[]> {
  const rows = await db
    .select({
      sourceId: sources.id,
      route: sources.route,
      status: syncCursors.status,
      lastAttemptAt: syncCursors.lastAttemptAt,
      lastSuccessAt: syncCursors.lastSuccessAt,
      lastError: syncCursors.lastError,
      failingSince: syncCursors.failingSince,
      lockedUntil: syncCursors.lockedUntil,
    })
    .from(sources)
    .leftJoin(syncCursors, eq(syncCursors.sourceId, sources.id))
    .orderBy(asc(sources.id));
  return rows.map(({ lockedUntil, ...row }) => ({
    ...row,
    syncing: lockedUntil !== null && lockedUntil > now,
  }));
}
