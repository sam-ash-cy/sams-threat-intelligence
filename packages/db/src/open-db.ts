import { mkdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import type { Env } from "@sti/core";
import { Secret } from "@sti/core";
import { SQL } from "bun";
import { drizzle as drizzleBunSql } from "drizzle-orm/bun-sql";
import { migrate as migrateBunSql } from "drizzle-orm/bun-sql/migrator";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { claimPgliteDataDir } from "./claim-pglite-data-dir.ts";
import * as schema from "./schema.ts";

/**
 * Database access for both targets: PGlite in-process for local runs
 * and tests, a Postgres server through Bun's built-in `Bun.sql` when hosted.
 * Callers only see `Database`, so code never branches on the target.
 */

export type Schema = typeof schema;
export type Database = PgDatabase<PgQueryResultHKT, Schema>;

export const MIGRATIONS_DIR = `${import.meta.dir}/../migrations`;

export type DbConfig =
  | { readonly kind: "pglite"; readonly dataDir?: string; readonly client?: PGlite }
  | {
      readonly kind: "postgres";
      readonly url: Secret;
      readonly maxConnections?: number;
      /** Postgres cancels any statement that runs longer; unset, none is cancelled. */
      readonly statementTimeoutMs?: number;
    };

export interface DbHandle {
  readonly kind: DbConfig["kind"];
  readonly db: Database;
  /** Applies committed SQL migrations; safe to run repeatedly. */
  migrate(): Promise<void>;
  close(): Promise<void>;
}

export function dbConfigFromEnv(env: Env): DbConfig {
  return env.DATABASE_URL === undefined
    ? { kind: "pglite", dataDir: env.PGLITE_DATA_DIR }
    : { kind: "postgres", url: env.DATABASE_URL };
}

export async function openDb(config: DbConfig): Promise<DbHandle> {
  if (config.kind === "pglite") {
    let release = async () => {};
    if (config.client === undefined && config.dataDir !== undefined) {
      await mkdir(config.dataDir, { recursive: true });
      // One process per PGlite folder, or the data can be corrupted.
      release = await claimPgliteDataDir(config.dataDir);
    }
    let client: PGlite;
    try {
      client = config.client ?? new PGlite(config.dataDir);
      await client.waitReady;
    } catch (error) {
      await release();
      throw error;
    }
    const db = drizzlePglite({ client, schema });
    return {
      kind: "pglite",
      db: db as unknown as Database,
      migrate: () => migratePglite(db, { migrationsFolder: MIGRATIONS_DIR }),
      close: async () => {
        await client.close();
        await release();
      },
    };
  }
  // The URL is revealed only here, never logged.
  const client = new SQL(config.url.reveal(), {
    max: config.maxConnections ?? 10,
    ...(config.statementTimeoutMs !== undefined && {
      connection: { statement_timeout: config.statementTimeoutMs },
    }),
  });
  const db = drizzleBunSql({ client, schema });
  return {
    kind: "postgres",
    db: db as unknown as Database,
    migrate: () => migrateBunSql(db, { migrationsFolder: MIGRATIONS_DIR }),
    close: () => client.close(),
  };
}

export { Secret };
