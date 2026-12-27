import type { Logger } from "@sti/core";
import { type DbConfig, type DbHandle, openDb } from "@sti/db";
import { sql } from "drizzle-orm";

/**
 * Visitors' requests get their own connections, and Postgres cancels a statement that
 * runs over 10 seconds, so costly reads cannot starve the Syncs, rebuilds and the Admin,
 * which keep `main` and no time limit. PGlite allows one handle per folder, so it shares
 * `main`. A pooler that refuses the limit gets connections without it, and a warning.
 */
export async function openVisitorDb(
  config: DbConfig,
  main: DbHandle,
  log: Logger,
  open: typeof openDb = openDb,
): Promise<DbHandle> {
  if (config.kind !== "postgres") return main;
  const limited = await open({ ...config, statementTimeoutMs: 10_000 });
  try {
    // Connections open on first use: without this, a refusal would fail every page instead.
    await limited.db.execute(sql`select 1`);
    return limited;
  } catch (error) {
    log.warn(
      "Database refused the 10-second limit on visitors' requests, running without it (see Postgres settings in docs/operations.md)",
      { error },
    );
    await limited.close().catch(() => {});
    return open(config);
  }
}
