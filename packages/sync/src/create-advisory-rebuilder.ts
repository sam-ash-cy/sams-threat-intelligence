import { type AdvisoryDraftReader, type Logger, type SyncClock, silentLogger } from "@sti/core";
import {
  type Database,
  describeRebuild,
  hasRecordsToMerge,
  type RebuildSummary,
  rebuildAdvisories,
} from "@sti/db";
import type { SyncOutcome } from "./create-sync-runner.ts";

/**
 * Merges and matches after Syncs (ADR-0007, ADR-0026). The schedule calls
 * `afterSync` with each outcome; when a Source that has a reader stored new
 * or changed Source Records, every Advisory and Match is rebuilt from the
 * database. A feed of Bulletins has no reader, so its Syncs never rebuild.
 * Rebuilds in one process run one at a time, and the database lock in
 * `rebuildAdvisories` stops two processes overlapping.
 *
 * After a Sync, only the records it changed, and those related to them, are
 * merged again (ADR-0028); `rebuild()` and the first rebuild of a rebuilder
 * made with `pendingAtStart` merge and match everything, which also picks up
 * Catalog changes. Changes that arrive while one runs, or within
 * `minRebuildGapMs` of the last start, wait as "pending" and are all taken by
 * one rebuild after the next Sync.
 *
 * A Sync that stored nothing also rebuilds when records of a Source with a
 * reader are pending in the database, e.g. after a Catalog load changed
 * Identifiers, so existing Advisories are matched again without a refetch.
 *
 * A failed rebuild is logged by error name only and never fails the Sync: the
 * records are stored, and the rebuilder stays "pending", so the next
 * `afterSync` rebuilds even if that Sync stored nothing new. A rebuilder made
 * with `pendingAtStart` rebuilds after its first Sync whatever it stored,
 * which catches up records left unmerged by a restart, and Catalog changes.
 */

export interface AdvisoryRebuilderDeps {
  readonly db: Database;
  readonly readers: readonly AdvisoryDraftReader[];
  readonly clock: SyncClock;
  readonly log?: Logger;
  /** Rebuild after the first Sync even if it stored nothing new. */
  readonly pendingAtStart?: boolean;
  /** The least time from the start of one `afterSync` rebuild to the next, failed ones included. */
  readonly minRebuildGapMs?: number;
}

export interface AdvisoryRebuilder {
  /** Rebuilds now: everything, or with `onlyChanged` the records changed since the last one. Throws if it fails. */
  rebuild(options?: { onlyChanged?: boolean }): Promise<RebuildSummary>;
  /** Rebuilds if the Sync stored anything new or changed, or a rebuild is pending. Never throws. */
  afterSync(outcome: SyncOutcome): Promise<RebuildSummary | undefined>;
  /** Asks for a rebuild at the next `afterSync`, e.g. when shutdown skipped one. */
  markPending(): void;
}

/** True when a Sync stored new or changed Source Records, even if it then failed. */
export function syncChangedRecords(outcome: SyncOutcome): boolean {
  if (outcome.result !== "succeeded" && outcome.result !== "failed") return false;
  return outcome.records.inserted + outcome.records.updated > 0;
}

/** True when a Sync changed records that some reader turns into Advisories. */
export function syncChangedAdvisoryRecords(
  outcome: SyncOutcome,
  readers: readonly AdvisoryDraftReader[],
): boolean {
  return syncChangedRecords(outcome) && readers.some((r) => r.sourceId === outcome.sourceId);
}

export function createAdvisoryRebuilder(deps: AdvisoryRebuilderDeps): AdvisoryRebuilder {
  const log = deps.log ?? silentLogger;
  let queue: Promise<unknown> = Promise.resolve();
  let pending = deps.pendingAtStart === true;
  // The first rebuild after start merges everything, catching up on Catalog changes.
  let fullNext = deps.pendingAtStart === true;
  let rebuilding = false;
  let lastStartedAt = Number.NEGATIVE_INFINITY;
  const minGapMs = deps.minRebuildGapMs ?? 0;

  const rebuild = (onlyChanged = false): Promise<RebuildSummary> => {
    const run = queue.then(() =>
      rebuildAdvisories(deps.db, { readers: deps.readers, now: deps.clock.now(), onlyChanged }),
    );
    queue = run.catch(() => {});
    return run;
  };

  return {
    rebuild: (options) => rebuild(options?.onlyChanged === true),
    markPending() {
      pending = true;
    },
    async afterSync(outcome) {
      if (syncChangedAdvisoryRecords(outcome, deps.readers)) pending = true;
      // A Catalog load, or another process, can leave records waiting (ADR-0028).
      else if (!pending && !rebuilding) {
        pending = await hasRecordsToMerge(deps.db, deps.readers).catch(() => false);
      }
      const startedAt = deps.clock.now().getTime();
      if (!pending || rebuilding || startedAt - lastStartedAt < minGapMs) return undefined;
      pending = false;
      rebuilding = true;
      lastStartedAt = startedAt;
      try {
        const summary = await rebuild(!fullNext);
        fullNext = false;
        log.info(describeRebuild(summary), {
          ...summary,
          durationMs: deps.clock.now().getTime() - startedAt,
        });
        return summary;
      } catch (error) {
        pending = true;
        // The name only: a database error could quote record text (ADR-0022).
        log.error("Rebuilding Advisories failed; the next Sync tries again", {
          error: { name: (error as Error).name },
        });
        return undefined;
      } finally {
        rebuilding = false;
      }
    },
  };
}
