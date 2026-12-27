// Starts the web server: `bun run dev` locally, or the `site` service in Docker.
// Reads settings from the environment, applies migrations, starts the Sync
// schedule, then listens.
import { createLoggerFromEnv, type LogEntry, loadEnv, PRIVACY_EMAIL } from "@sti/core";
import { dbConfigFromEnv, deleteOldAdminSignIns, openDb } from "@sti/db";
import { startServerSyncSchedule } from "@sti/sync";
import { createApp } from "./create-app.ts";
import { createErrorSender } from "./logging/send-errors-to-dsn.ts";
import { shutDownServer } from "./shut-down-server.ts";
import { readEnvLogo } from "./site/read-env-logo.ts";

const env = loadEnv(process.env);
// A bad SITE_LOGO_PATH file stops the start, like any other bad setting.
const envLogo =
  env.SITE_LOGO_PATH === undefined ? undefined : await readEnvLogo(env.SITE_LOGO_PATH);
const quietLog = createLoggerFromEnv(env).child({ component: "error-reporting" });
// Error reporting is off unless ERROR_REPORTING_DSN is set.
const errorSender = (maxPerMinute: number) =>
  env.ERROR_REPORTING_DSN === undefined
    ? undefined
    : createErrorSender({
        dsn: env.ERROR_REPORTING_DSN,
        environment: env.NODE_ENV,
        maxPerMinute,
        // Its own failures go to stdout only, never back to the sender.
        onSendFailure: (reason) => quietLog.warn("Error report not sent", { reason }),
      });
const sendServerError = errorSender(30);
// Visitors' browser errors get their own small budget, so fake ones cannot crowd out ours.
const sendWebsiteError = errorSender(10);
const sendError =
  sendServerError === undefined
    ? undefined
    : (entry: LogEntry) =>
        (entry.fields["component"] === "website" ? sendWebsiteError : sendServerError)?.(entry);
const log = createLoggerFromEnv(env, sendError);
const serverLog = log.child({ component: "server" });

// Exit after a crash, with a moment for its error report to be sent.
const exitAfterCrash = () => setTimeout(() => process.exit(1), sendError === undefined ? 0 : 2_000);
process.on("unhandledRejection", (error) => {
  serverLog.error("Unhandled promise rejection, exiting", { error });
  exitAfterCrash();
});
process.on("uncaughtException", (error) => {
  serverLog.error("Uncaught exception, exiting", { error });
  exitAfterCrash();
});

serverLog.info("Server starting", {
  nodeEnv: env.NODE_ENV,
  logLevel: env.LOG_LEVEL,
  database: env.DATABASE_URL === undefined ? "pglite" : "postgres",
  syncIntervalMinutes: env.SYNC_INTERVAL_MINUTES,
  apiRequestsPerMinute: env.API_REQUESTS_PER_MINUTE,
  trustedProxyIpHeader: env.TRUSTED_PROXY_IP_HEADER ?? "none",
  siteIndexing: env.SITE_INDEXING,
  adminLogin: env.ADMIN_PASSWORD_HASH !== undefined,
  errorReporting: sendError !== undefined,
  siteNameFromEnv: env.SITE_NAME !== undefined,
  siteLogoFromEnv: envLogo !== undefined,
});

const dbConfig = dbConfigFromEnv(env);
const handle = await openDb(dbConfig).catch((error: unknown) => {
  serverLog.error("Database did not open", { error });
  throw error;
});
serverLog.info("Database opened", { database: handle.kind });
await handle.migrate().catch((error: unknown) => {
  serverLog.error("Migrations failed", { error });
  throw error;
});
serverLog.info("Migrations applied");

// Visitors' requests get their own connections, and Postgres cancels a statement that
// runs over 10 seconds, so costly reads cannot starve the Syncs, rebuilds and the Admin,
// which keep `handle` and no time limit. PGlite allows one handle per folder.
const visitorHandle =
  dbConfig.kind === "postgres" ? await openDb({ ...dbConfig, statementTimeoutMs: 10_000 }) : handle;

// Sources sync on a timer inside the server, never when a page loads;
// the Admin's "Sync now" uses the same runner.
const syncs = await startServerSyncSchedule(handle.db, env, log);

// The sign-in log keeps 180 days: purged at start and daily, even if the Admin never signs in.
const purgeOldSignIns = () =>
  deleteOldAdminSignIns(handle.db, new Date()).catch((error: unknown) =>
    serverLog.error("Sign-in log purge failed", { error }),
  );
await purgeOldSignIns();
const signInPurge = setInterval(() => void purgeOldSignIns(), 86_400_000);

const server = Bun.serve({
  hostname: env.HOST,
  port: env.PORT,
  fetch: createApp(visitorHandle.db, {
    adminDb: handle.db,
    logger: log,
    syncIntervalMinutes: env.SYNC_INTERVAL_MINUTES,
    searchEngines: {
      siteUrl: env.SITE_URL ?? `http://localhost:${env.PORT}`,
      indexing: env.SITE_INDEXING,
      privacyEmail: env.PRIVACY_CONTACT_EMAIL ?? PRIVACY_EMAIL,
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
    siteIdentity: { name: env.SITE_NAME, logo: envLogo },
  }).fetch,
});

serverLog.info(`Server running on ${server.url}`, { database: handle.kind });
if (env.ADMIN_PASSWORD_HASH !== undefined && env.TRUSTED_PROXY_IP_HEADER === undefined) {
  // Behind a proxy every client shares its address, so one bad actor's lockout locks everyone.
  serverLog.warn(
    "Admin login lockout counts per socket address: behind a proxy or CDN, set TRUSTED_PROXY_IP_HEADER.",
  );
}
if (env.ADMIN_PASSWORD_HASH === undefined) {
  serverLog.info(
    "Admin login is off: ADMIN_PASSWORD_HASH is not set (bun run admin:hash-password).",
  );
}

let shuttingDown = false;
const shutDown = async (signal: string) => {
  // A second Ctrl-C or SIGTERM must not start over.
  if (shuttingDown) return;
  shuttingDown = true;
  serverLog.info("Shutting down", { signal });
  try {
    clearInterval(signInPurge);
    const databases = visitorHandle === handle ? [handle] : [visitorHandle, handle];
    await shutDownServer({ server, syncs, databases });
  } catch (error) {
    serverLog.error("Shutdown failed", { error });
    process.exit(1);
  }
  serverLog.info("Stopped");
  process.exit(0);
};
process.on("SIGINT", () => void shutDown("SIGINT"));
process.on("SIGTERM", () => void shutDown("SIGTERM"));
