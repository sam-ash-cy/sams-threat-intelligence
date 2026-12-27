// `bun run sync [sourceId]`: runs a Sync of every registered Source, or one, now.
import { createLoggerFromEnv, loadEnv, systemClock } from "@sti/core";
import { dbConfigFromEnv, describeRebuild, hasRecordsToMerge, openDb } from "@sti/db";
import {
  createAdvisoryRebuilder,
  syncChangedAdvisoryRecords,
} from "../create-advisory-rebuilder.ts";
import { createSyncRunnerFromEnv } from "../create-sync-runner-from-env.ts";
import { readSourcesToRun } from "../read-sources-to-run.ts";
import { registeredAdvisoryDraftReaders } from "../registered-advisory-draft-readers.ts";
import { runSyncCommand } from "../run-sync-command.ts";

// A stopped or killed run must free its Sources' leases, or the next run skips
// them until the leases expire. A second Ctrl-C or SIGTERM quits at once.
const stopping = new AbortController();
const stop = () => {
  console.log("Stopping: each running Sync ends at its next request or record.");
  stopping.abort();
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);

const env = loadEnv(process.env);
const log = createLoggerFromEnv(env).child({ component: "sync" });
const handle = await openDb(dbConfigFromEnv(env));
try {
  await handle.migrate();
  // It logs progress while Sources run; the summary below comes once all are done.
  const runner = createSyncRunnerFromEnv(handle.db, env, log);
  const readers = registeredAdvisoryDraftReaders();
  const rebuilder = createAdvisoryRebuilder({
    db: handle.db,
    readers,
    clock: systemClock,
    log,
  });
  process.exitCode = await runSyncCommand({
    args: process.argv.slice(2),
    sources: await readSourcesToRun(handle.db, log),
    runner,
    print: (line) => console.log(line),
    signal: stopping.signal,
    rebuildAdvisories: async (outcomes) =>
      outcomes.some((o) => syncChangedAdvisoryRecords(o, readers)) ||
      (await hasRecordsToMerge(handle.db, readers))
        ? describeRebuild(await rebuilder.rebuild({ onlyChanged: true }))
        : undefined,
  });
} finally {
  await handle.close();
}
