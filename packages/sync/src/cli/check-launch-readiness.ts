// `bun run launch:check`: lists what still stops the public launch in this
// environment and database (docs/launch-checklist.md). Exits 1 while anything does.
// Run it where the site runs, e.g. `docker compose exec site bun run launch:check`.
import { loadEnv } from "@sti/core";
import { dbConfigFromEnv, openDb, readLastRestoreTestAt } from "@sti/db";
import { findLaunchProblems, restoreTestReminder } from "../find-launch-problems.ts";
import { readSourcesToRun } from "../read-sources-to-run.ts";

const env = loadEnv(process.env);
const handle = await openDb(dbConfigFromEnv(env));
try {
  await handle.migrate();
  const problems = findLaunchProblems(env, await readSourcesToRun(handle.db));
  for (const problem of problems) console.log(`- ${problem}`);
  if (env.TRUSTED_PROXY_IP_HEADER === undefined) {
    console.log("Note: TRUSTED_PROXY_IP_HEADER is not set; set it if a proxy or CDN is in front.");
  }
  const reminder = restoreTestReminder(await readLastRestoreTestAt(handle.db), new Date());
  if (reminder !== undefined) console.log(`Note: ${reminder}`);
  console.log(
    problems.length === 0 ? "Ready to launch." : `${problems.length} left before launch.`,
  );
  if (problems.length > 0) process.exitCode = 1;
} catch (error) {
  // The error name only: a database error could quote record text (ADR-0022).
  console.log(`Launch check FAILED (${(error as Error).name})`);
  process.exitCode = 1;
} finally {
  await handle.close();
}
