import type { AdvisoryDraftReader, SyncClock } from "@sti/core";
import { type Database, describeRebuild, type RebuildSummary, rebuildAdvisories } from "@sti/db";
import type { SyncOutcome } from "./create-sync-runner.ts";

/**
 * Merges and matches after Syncs (ADR-0007, ADR-0026). The schedule and
 * `bun run sync` call `afterSync` with each outcome; when a Sync stored new
 * or changed Source Records, every Advisory and Match is rebuilt from the
 * database. Rebuilds in one process run one at a time, and the database lock
 * in `rebuildAdvisories` stops two processes overlapping.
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
  readonly log?: (line: string) => void;
  /** Rebuild after the first Sync even if it stored nothing new. */
  readonly pendingAtStart?: boolean;
}

export interface AdvisoryRebuilder {
  /** Rebuilds now. Throws if the rebuild fails. */
  rebuild(): Promise<RebuildSummary>;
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

export function createAdvisoryRebuilder(deps: AdvisoryRebuilderDeps): AdvisoryRebuilder {
  const log = deps.log ?? (() => {});
  let queue: Promise<unknown> = Promise.resolve();
  let pending = deps.pendingAtStart === true;

  const rebuild = (): Promise<RebuildSummary> => {
    const run = queue.then(() =>
      rebuildAdvisories(deps.db, { readers: deps.readers, now: deps.clock.now() }),
    );
    queue = run.catch(() => {});
    return run;
  };

  return {
    rebuild,
    markPending() {
      pending = true;
    },
    async afterSync(outcome) {
      if (!syncChangedRecords(outcome) && !pending) return undefined;
      pending = false;
      try {
        const summary = await rebuild();
        log(describeRebuild(summary));
        return summary;
      } catch (error) {
        pending = true;
        log(`Rebuilding Advisories failed (${(error as Error).name}); the next Sync tries again`);
        return undefined;
      }
    },
  };
}
