import type { CoverageStatus } from "../domain/source.ts";

/** How fresh the site's data is (ADR-0057). The server decides; the browser only shows it. */
export const FRESHNESS_STATES = ["current", "partial", "stale", "unknown"] as const;
export type Freshness = (typeof FRESHNESS_STATES)[number];

export interface SourceFreshnessInput {
  /** Null until the first Sync attempt has finished. */
  readonly status: CoverageStatus | null;
  readonly lastSuccessAt: Date | null;
  /** How often the schedule runs the Source; null when it does not run it. */
  readonly syncIntervalMinutes: number | null;
}

/** A Source is overdue, and the newest Sync stale, past twice its interval (ADR-0016). */
const isOverdue = (source: SourceFreshnessInput, now: Date) =>
  source.lastSuccessAt !== null &&
  source.syncIntervalMinutes !== null &&
  now.getTime() - source.lastSuccessAt.getTime() > 2 * source.syncIntervalMinutes * 60_000;

/** Failing or overdue. A Source with no key set, or on its first Sync, is neither. */
export const isSourceBehind = (source: SourceFreshnessInput, now: Date) =>
  source.status === "failing" || (source.status === "working" && isOverdue(source, now));

/**
 * `stale`: the newest successful Sync is itself overdue. `partial`: some Source is
 * failing or overdue. `unknown`: nothing to judge by (never synced, or no schedule
 * and nothing failing). A Source with no key set, or still on its first Sync, does
 * not count: it was never expected to have data.
 */
export function summarizeSourceFreshness(
  sources: readonly SourceFreshnessInput[],
  now: Date,
): { freshness: Freshness; sourcesBehind: number } {
  const expected = sources.filter((s) => s.status !== null && s.status !== "needs-key");
  const sourcesBehind = expected.filter((s) => isSourceBehind(s, now)).length;
  const newest = expected
    .filter((s) => s.lastSuccessAt !== null)
    .sort((a, b) => (b.lastSuccessAt as Date).getTime() - (a.lastSuccessAt as Date).getTime())[0];
  const freshness: Freshness =
    newest !== undefined && isOverdue(newest, now)
      ? "stale"
      : sourcesBehind > 0
        ? "partial"
        : newest === undefined || newest.syncIntervalMinutes === null
          ? "unknown"
          : "current";
  return { freshness, sourcesBehind };
}
