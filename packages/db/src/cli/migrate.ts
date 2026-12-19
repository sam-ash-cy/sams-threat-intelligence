// `bun run db:migrate`: applies committed SQL migrations to the configured database.
import { loadEnv } from "@sti/core";
import { dbConfigFromEnv, openDb } from "../open-db.ts";

const env = loadEnv(process.env);
const handle = await openDb(dbConfigFromEnv(env));
try {
  await handle.migrate();
  console.log(`Migrations applied (${handle.kind}).`);
} finally {
  await handle.close();
}
