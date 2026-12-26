import { type SourceFreshnessInput, summarizeSourceFreshness } from "@sti/core";
import { type Database, readSourceHealth } from "@sti/db";
import { registeredSources } from "@sti/sync";

/** A Source failing this long is worth an alert. */
const FAILING_TOO_LONG_MS = 24 * 3_600_000;

export interface SyncHealth {
  /** False when a Source has failed for over a day or the newest Sync is twice its interval old. */
  readonly healthy: boolean;
  readonly freshness: ReturnType<typeof summarizeSourceFreshness>["freshness"];
  /** IDs of the Sources failing for over a day. */
  readonly failingOverADay: string[];
}

/** The Sync alert rule, on Sources' health as the runner recorded it. */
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

/**
 * Reads the health of the Sources that ship with the site. A news feed is one of hundreds of
 * third-party sites, so one that dies shows on /status but does not count here; nor does a
 * retired Source, which never syncs again.
 */
export async function checkSyncHealth(
  db: Database,
  syncIntervalMinutes: number,
  now = new Date(),
): Promise<SyncHealth> {
  const health = await readSourceHealth(db, now);
  const intervals = new Map(
    registeredSources().map((s) => [s.id, s.syncIntervalMinutes ?? syncIntervalMinutes]),
  );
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
