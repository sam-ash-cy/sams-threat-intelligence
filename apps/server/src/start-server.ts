// Starts the web server: `bun run dev` locally, or the `site` service in Docker.
// Reads settings from the environment, applies migrations, then listens.
import { loadEnv } from "@sti/core";
import { dbConfigFromEnv, openDb } from "@sti/db";
import { createApp } from "./create-app.ts";

const env = loadEnv(process.env);
const handle = await openDb(dbConfigFromEnv(env));
await handle.migrate();

const server = Bun.serve({
  hostname: env.HOST,
  port: env.PORT,
  fetch: createApp(handle.db).fetch,
});

console.log(`Server running on ${server.url} (database: ${handle.kind})`);

const shutDown = async () => {
  await server.stop();
  await handle.close();
  process.exit(0);
};
process.on("SIGINT", shutDown);
process.on("SIGTERM", shutDown);
