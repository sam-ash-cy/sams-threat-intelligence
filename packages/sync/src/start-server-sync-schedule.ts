import { type Env, systemClock } from "@sti/core";
import type { Database } from "@sti/db";
import { createSyncRunner } from "./create-sync-runner.ts";
import { readSourcesToRun } from "./read-sources-to-run.ts";
import { resolveHostAddresses } from "./resolve-host-addresses.ts";
import { sourceKeysFromEnv } from "./source-keys-from-env.ts";
import { type SyncSchedule, startSyncSchedule } from "./start-sync-schedule.ts";

/**
 * The hook `apps/server` calls at start-up (ADR-0008): every registered Source,
 * and one feed Source per Catalog feed, each on its timer, with the real fetch, DNS and clock. `SYNC_INTERVAL_MINUTES=0`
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
  return startSyncSchedule({
    sources: await readSourcesToRun(db, log),
    runSource: runner.runSource,
    defaultIntervalMinutes: env.SYNC_INTERVAL_MINUTES,
    log,
  });
}
