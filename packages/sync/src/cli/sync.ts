// `bun run sync [sourceId]`: runs a Sync of every registered Source, or one, now (ADR-0008).
import { loadEnv, systemClock } from "@sti/core";
import { dbConfigFromEnv, openDb } from "@sti/db";
import { createSyncRunner } from "../create-sync-runner.ts";
import { readSourcesToRun } from "../read-sources-to-run.ts";
import { resolveHostAddresses } from "../resolve-host-addresses.ts";
import { runSyncCommand } from "../run-sync-command.ts";
import { sourceKeysFromEnv } from "../source-keys-from-env.ts";

const env = loadEnv(process.env);
const handle = await openDb(dbConfigFromEnv(env));
try {
  await handle.migrate();
  const runner = createSyncRunner({
    db: handle.db,
    fetch: (url, init) => fetch(url, init),
    resolveHostAddresses,
    clock: systemClock,
    keys: sourceKeysFromEnv(env),
  });
  process.exitCode = await runSyncCommand({
    args: process.argv.slice(2),
    sources: await readSourcesToRun(handle.db, (line) => console.log(line)),
    runner,
    print: (line) => console.log(line),
  });
} finally {
  await handle.close();
}
