import { type Env, type Logger, systemClock } from "@sti/core";
import type { Database } from "@sti/db";
import { createSyncRunner } from "./create-sync-runner.ts";
import { resolveHostAddresses } from "./resolve-host-addresses.ts";
import { sourceKeysFromEnv } from "./source-keys-from-env.ts";

/** A Sync runner on the real network, DNS and clock, with the Source keys of `env`. */
export const createSyncRunnerFromEnv = (db: Database, env: Env, log: Logger) =>
  createSyncRunner({
    db,
    fetch: (url, init) => fetch(url, init),
    resolveHostAddresses,
    clock: systemClock,
    keys: sourceKeysFromEnv(env),
    log,
  });
