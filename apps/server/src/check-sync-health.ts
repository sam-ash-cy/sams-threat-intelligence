import { type SourceFreshnessInput, summarizeSourceFreshness } from "@sti/core";
import { type Database, readSourceHealth } from "@sti/db";
import { readSourcesToRun } from "@sti/sync";

/** A Source failing this long is worth an alert (ADR-0055). */
const FAILING_TOO_LONG_MS = 24 * 3_600_000;

export interface SyncHealth {
  /** False when a Source has failed for over a day or the newest Sync is twice its interval old. */
  readonly healthy: boolean;
  readonly freshness: ReturnType<typeof summarizeSourceFreshness>["freshness"];
  /** IDs of the Sources failing for over a day. */
  readonly failingOverADay: string[];
}

/** The alert rule of ADR-0055, on Sources' health as the runner recorded it. */
export function judgeSyncHealth(
  sources: readonly (SourceFreshnessInput & { id: string; failingSince: Date | null })[],
  now: Date,
): SyncHealth {
  const { freshness } = summarizeSourceFreshness(sources, now);
  const failingOverADay = sources
    .filter(
      (s) =>
        s.status === "failing" &&
        s.failingSince !== null &&
        now.getTime() - s.failingSince.getTime() > FAILING_TOO_LONG_MS,
    )
    .map((s) => s.id);
  return {
    healthy: freshness !== "stale" && failingOverADay.length === 0,
    freshness,
    failingOverADay,
  };
}

/** Reads every registered Source's health; retired Sources never sync again, so they do not count. */
export async function checkSyncHealth(
  db: Database,
  syncIntervalMinutes: number,
  now = new Date(),
): Promise<SyncHealth> {
  const [health, toRun] = await Promise.all([readSourceHealth(db, now), readSourcesToRun(db)]);
  const intervals = new Map(toRun.map((s) => [s.id, s.syncIntervalMinutes ?? syncIntervalMinutes]));
  return judgeSyncHealth(
    health.flatMap((h) => {
      const interval = intervals.get(h.sourceId);
      if (interval === undefined) return [];
      return [
        { ...h, id: h.sourceId, syncIntervalMinutes: syncIntervalMinutes === 0 ? null : interval },
      ];
    }),
    now,
  );
}
