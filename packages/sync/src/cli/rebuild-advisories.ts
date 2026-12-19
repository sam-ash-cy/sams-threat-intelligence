// `bun run rebuild-advisories`: rebuilds every Advisory and Match from the stored Source Records (ADR-0007, ADR-0026).
import { loadEnv, systemClock } from "@sti/core";
import { dbConfigFromEnv, describeRebuild, openDb } from "@sti/db";
import { createAdvisoryRebuilder } from "../create-advisory-rebuilder.ts";
import { registeredAdvisoryDraftReaders } from "../registered-advisory-draft-readers.ts";

const env = loadEnv(process.env);
const handle = await openDb(dbConfigFromEnv(env));
try {
  await handle.migrate();
  const rebuilder = createAdvisoryRebuilder({
    db: handle.db,
    readers: registeredAdvisoryDraftReaders(),
    clock: systemClock,
  });
  console.log(describeRebuild(await rebuilder.rebuild()));
} catch (error) {
  // The error name only: a database error could quote record text (ADR-0022).
  console.log(`Rebuilding Advisories FAILED (${(error as Error).name})`);
  process.exitCode = 1;
} finally {
  await handle.close();
}
