import { type Env, systemClock } from "@sti/core";
import type { Database } from "@sti/db";
import { createAdvisoryRebuilder } from "./create-advisory-rebuilder.ts";
import { createSyncRunner } from "./create-sync-runner.ts";
import { registeredAdvisoryDraftReaders } from "./registered-advisory-draft-readers.ts";
import { registeredSources } from "./registered-sources.ts";
import { resolveHostAddresses } from "./resolve-host-addresses.ts";
import { sourceKeysFromEnv } from "./source-keys-from-env.ts";
import { type SyncSchedule, startSyncSchedule } from "./start-sync-schedule.ts";

/**
 * The hook `apps/server` calls at start-up (ADR-0008): every registered Source
 * on its timer, with the real fetch, DNS and clock, and Advisories rebuilt
 * after every Sync that stored something new (ADR-0026). `SYNC_INTERVAL_MINUTES=0`
 * turns the schedule off; `bun run sync` still works by hand.
 */
export function startServerSyncSchedule(db: Database, env: Env): SyncSchedule | undefined {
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
  });
  return startSyncSchedule({
    sources: registeredSources(),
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
