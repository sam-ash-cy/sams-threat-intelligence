// Starts the web server: `bun run dev` locally, or the `site` service in Docker.
// Reads settings from the environment, applies migrations, starts the Sync
// schedule, then listens.
import { loadEnv } from "@sti/core";
import { dbConfigFromEnv, openDb } from "@sti/db";
import { startServerSyncSchedule } from "@sti/sync";
import { createApp } from "./create-app.ts";

const env = loadEnv(process.env);
const handle = await openDb(dbConfigFromEnv(env));
await handle.migrate();

// Sources sync on a timer inside the server, never when a page loads (ADR-0008);
// the Admin's "Sync now" uses the same runner (ADR-0063).
const syncs = await startServerSyncSchedule(handle.db, env);

const server = Bun.serve({
  hostname: env.HOST,
  port: env.PORT,
  fetch: createApp(handle.db, {
    syncIntervalMinutes: env.SYNC_INTERVAL_MINUTES,
    searchEngines: {
      siteUrl: env.SITE_URL ?? `http://localhost:${env.PORT}`,
      indexing: env.SITE_INDEXING,
    },
    admin: {
      passwordHash: env.ADMIN_PASSWORD_HASH,
      cookieSecure: env.ADMIN_COOKIE_SECURE,
      syncs,
    },
    rateLimit: {
      requestsPerMinute: env.API_REQUESTS_PER_MINUTE,
      trustedProxyIpHeader: env.TRUSTED_PROXY_IP_HEADER,
    },
  }).fetch,
});

console.log(`Server running on ${server.url} (database: ${handle.kind})`);
if (env.ADMIN_PASSWORD_HASH !== undefined && env.TRUSTED_PROXY_IP_HEADER === undefined) {
  // Behind a proxy every client shares its address, so one bad actor's lockout locks everyone.
  console.log(
    "Admin login lockout counts per socket address: behind a proxy or CDN, set TRUSTED_PROXY_IP_HEADER.",
  );
}
if (env.ADMIN_PASSWORD_HASH === undefined) {
  console.log("Admin login is off: ADMIN_PASSWORD_HASH is not set (bun run admin:hash-password).");
}

const shutDown = async () => {
  await server.stop();
  await syncs.stop();
  await handle.close();
  process.exit(0);
};
process.on("SIGINT", shutDown);
process.on("SIGTERM", shutDown);
