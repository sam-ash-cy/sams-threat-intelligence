import { type Env, systemClock } from "@sti/core";
import type { Database } from "@sti/db";
import { createAdvisoryRebuilder } from "./create-advisory-rebuilder.ts";
import { createSyncRunner } from "./create-sync-runner.ts";
import { readSourcesToRun } from "./read-sources-to-run.ts";
import { registeredAdvisoryDraftReaders } from "./registered-advisory-draft-readers.ts";
import { resolveHostAddresses } from "./resolve-host-addresses.ts";
import { sourceKeysFromEnv } from "./source-keys-from-env.ts";
import { type SyncSchedule, startSyncSchedule } from "./start-sync-schedule.ts";

/**
 * The hook `apps/server` calls at start-up (ADR-0008): every registered Source,
 * and one feed Source per Catalog feed, each on its timer, with the real fetch,
 * DNS and clock, and Advisories rebuilt after Syncs that stored new Advisory
 * records, at most once every 5 minutes (ADR-0026, ADR-0028). `SYNC_INTERVAL_MINUTES=0`
 * turns the schedule off; `bun run sync` still works by hand.
 */
export async function startServerSyncSchedule(
  db: Database,
  env: Env,
): Promise<SyncSchedule | undefined> {
  if (env.SYNC_INTERVAL_MINUTES === 0) return undefined;
  const log = (line: string) => console.log(`[sync] ${line}`);
  const runner = createSyncRunner({
    db,
    fetch: (url, init) => fetch(url, init),
    resolveHostAddresses,
    clock: systemClock,
    keys: sourceKeysFromEnv(env),
    log,
  });
  const rebuilder = createAdvisoryRebuilder({
    db,
    readers: registeredAdvisoryDraftReaders(),
    clock: systemClock,
    log,
    // Catch up on records a restart left unmerged, and on Catalog changes.
    pendingAtStart: true,
    minRebuildGapMs: 5 * 60_000,
  });
  return startSyncSchedule({
    sources: await readSourcesToRun(db, log),
    runSource: async (source, options) => {
      const outcome = await runner.runSource(source, options);
      // Shutting down: never start a rebuild that cannot finish. The next start catches up.
      if (options.signal.aborted) rebuilder.markPending();
      else await rebuilder.afterSync(outcome);
      return outcome;
    },
    defaultIntervalMinutes: env.SYNC_INTERVAL_MINUTES,
    log,
  });
}
