import { type AdvisoryDraftReader, type Logger, type SyncClock, silentLogger } from "@sti/core";
import {
  type Database,
  describeRebuild,
  hasRecordsToMerge,
  markRecordsPendingIfCodeChanged,
  type RebuildSummary,
  rebuildAdvisories,
} from "@sti/db";
import type { SyncOutcome } from "./create-sync-runner.ts";

/**
 * Merges and matches after Syncs. The schedule calls
 * `afterSync` with each outcome; when a Source that has a reader stored new
 * or changed Source Records, every Advisory and Match is rebuilt from the
 * database. A feed of Bulletins has no reader, so its Syncs never rebuild.
 * Rebuilds in one process run one at a time, and the database lock in
 * `rebuildAdvisories` stops two processes overlapping.
 *
 * After a Sync, only the records it changed, and those related to them, are
 * merged again; `rebuild()` merges and matches everything. So does the first
 * rebuild of a rebuilder given a `mergeCodeVersion` other than the stored one,
 * i.e. after an update that may read, merge or match records differently. A
 * plain restart merges only what is pending: Catalog and Admin changes mark
 * the records they affect. Changes that arrive while one runs, or within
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
 * which catches up records left unmerged by a restart.
 */

export interface AdvisoryRebuilderDeps {
  readonly db: Database;
  readonly readers: readonly AdvisoryDraftReader[];
  readonly clock: SyncClock;
  readonly log?: Logger;
  /** Rebuild after the first Sync even if it stored nothing new. */
  readonly pendingAtStart?: boolean;
  /** The version of the merge and match code: a new one merges every record again, once. */
  readonly mergeCodeVersion?: string;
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
  let codeChecked = deps.mergeCodeVersion === undefined;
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
      // A Catalog load, or another process, can leave records waiting.
      else if (!pending && !rebuilding) {
        pending = await hasRecordsToMerge(deps.db, deps.readers).catch(() => false);
      }
      const startedAt = deps.clock.now().getTime();
      if (!pending || rebuilding || startedAt - lastStartedAt < minGapMs) return undefined;
      pending = false;
      rebuilding = true;
      lastStartedAt = startedAt;
      try {
        if (!codeChecked && deps.mergeCodeVersion !== undefined) {
          const sourceIds = deps.readers.map((r) => r.sourceId);
          await markRecordsPendingIfCodeChanged(deps.db, deps.mergeCodeVersion, sourceIds);
          codeChecked = true;
        }
        const summary = await rebuild(true);
        log.info(describeRebuild(summary), {
          ...summary,
          durationMs: deps.clock.now().getTime() - startedAt,
        });
        return summary;
      } catch (error) {
        pending = true;
        // The name only: a database error could quote record text.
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
