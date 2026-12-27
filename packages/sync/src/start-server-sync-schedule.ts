import { type Env, type Logger, type Source, silentLogger, systemClock } from "@sti/core";
import { type Database, deleteOldDecidedSuggestions } from "@sti/db";
import { createAdvisoryRebuilder } from "./create-advisory-rebuilder.ts";
import { createSyncRunner, type SyncOutcome } from "./create-sync-runner.ts";
import { hashMergeCode } from "./hash-merge-code.ts";
import { readSourcesToRun } from "./read-sources-to-run.ts";
import { registeredAdvisoryDraftReaders } from "./registered-advisory-draft-readers.ts";
import { resolveHostAddresses } from "./resolve-host-addresses.ts";
import { sourceKeysFromEnv } from "./source-keys-from-env.ts";
import { startSyncSchedule } from "./start-sync-schedule.ts";

/** The server's Syncs: the schedule, and the Admin's "Sync now". */
export interface ServerSyncs {
  /**
   * Starts one Source's Sync now, on the same runner, lease and rebuilder as
   * the schedule, and resolves as soon as it started: `done` ends with the
   * Sync and its rebuild. Undefined for a Source this server does not run.
   */
  syncSourceNow(sourceId: string): Promise<{ done: Promise<SyncOutcome> } | undefined>;
  /** Stops the schedule and any Sync it or the Admin started. */
  stop(): Promise<void>;
}

/**
 * The hook `apps/server` calls at start-up: every registered Source,
 * and one feed Source per Catalog feed, each on its timer, with the real fetch,
 * DNS and clock, and Advisories rebuilt after Syncs that stored new Advisory
 * records, at most once every 5 minutes. `SYNC_INTERVAL_MINUTES=0`
 * turns the schedule off; `bun run sync` and the Admin's "Sync now" still work.
 */
export async function startServerSyncSchedule(
  db: Database,
  env: Env,
  logger: Logger = silentLogger,
): Promise<ServerSyncs> {
  const log = logger.child({ component: "sync" });
  const runner = createSyncRunner({
    db,
    fetch: (url, init) => fetch(url, init),
    resolveHostAddresses,
    clock: systemClock,
    keys: sourceKeysFromEnv(env),
    log,
  });
  const readers = registeredAdvisoryDraftReaders();
  const rebuilder = createAdvisoryRebuilder({
    db,
    readers,
    clock: systemClock,
    log,
    // Catch up on records a restart left unmerged, and on an update of the code.
    pendingAtStart: true,
    // Hashed now: an update can change the files while this process runs the old code.
    mergeCodeVersion: await hashMergeCode(readers.map((r) => r.sourceId)),
    minRebuildGapMs: 5 * 60_000,
  });
  // Old decided Suggestions go on the Sync path, at most once a day.
  let lastCleanupAt = 0;
  const deleteOldSuggestions = async () => {
    const now = systemClock.now().getTime();
    if (now - lastCleanupAt < 86_400_000) return;
    lastCleanupAt = now;
    try {
      const deleted = await deleteOldDecidedSuggestions(db, new Date(now));
      if (deleted > 0) log.info("Deleted old decided Suggestions", { deleted });
    } catch (error) {
      log.error("Old decided Suggestions not deleted; tried again tomorrow", { error });
    }
  };
  const runSource = async (source: Source, options: { signal: AbortSignal }) => {
    const outcome = await runner.runSource(source, options);
    await deleteOldSuggestions();
    // Shutting down: never start a rebuild that cannot finish. The next start catches up.
    if (options.signal.aborted) rebuilder.markPending();
    else await rebuilder.afterSync(outcome);
    return outcome;
  };
  const schedule =
    env.SYNC_INTERVAL_MINUTES === 0
      ? undefined
      : startSyncSchedule({
          sources: await readSourcesToRun(db, log),
          runSource,
          defaultIntervalMinutes: env.SYNC_INTERVAL_MINUTES,
          log,
        });

  const stopping = new AbortController();
  const running = new Set<Promise<unknown>>();
  return {
    async syncSourceNow(sourceId) {
      if (stopping.signal.aborted) return undefined;
      // Read now, so a feed added to the Catalog since start-up can be synced.
      const source = (await readSourcesToRun(db)).find((s) => s.id === sourceId);
      if (source === undefined) return undefined;
      const run = runSource(source, { signal: stopping.signal });
      running.add(run);
      return { done: run.finally(() => running.delete(run)) };
    },
    async stop() {
      stopping.abort();
      // One 5 s wait for both, inside Docker's 10 s grace; the schedule bounds its own.
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        Promise.allSettled([schedule?.stop(), ...running]),
        new Promise((resolve) => {
          timer = setTimeout(resolve, 5_000);
        }),
      ]);
      clearTimeout(timer);
    },
  };
}
