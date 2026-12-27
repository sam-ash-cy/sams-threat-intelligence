import { afterAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { Secret } from "@sti/core";
import { SQL } from "bun";
import { count, sql } from "drizzle-orm";
import { loadCatalog } from "./catalog/load-catalog-into-db.ts";
import { readCatalogFile } from "./catalog/read-catalog-file.ts";
import { openDb } from "./open-db.ts";
import { products } from "./schema.ts";

const STARTER = `${import.meta.dir}/../../../catalog/starter.yaml`;

describe("PGlite on disk", () => {
  const dirs: string[] = [];
  afterAll(async () => {
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  });

  test("creates its folder, migrates repeatedly and keeps data across restarts", async () => {
    const dir = await mkdtemp(`${tmpdir()}/sti-pglite-`);
    dirs.push(dir);
    const dataDir = `${dir}/nested/pglite`;

    const first = await openDb({ kind: "pglite", dataDir });
    await first.migrate();
    await first.migrate();
    await loadCatalog(first.db, await readCatalogFile(STARTER));
    await first.close();

    const second = await openDb({ kind: "pglite", dataDir });
    const [row] = await second.db.select({ n: count() }).from(products);
    expect(row?.n).toBe(5);
    await second.close();
  }, 30_000);
});

/**
 * The hosted driver against a real Postgres server. Runs when TEST_DATABASE_URL
 * points at a server where the user may create databases (CI provides one).
 * Each run creates and drops its own database.
 */
const serverUrl = process.env["TEST_DATABASE_URL"];

describe.skipIf(serverUrl === undefined || serverUrl === "")("Postgres server via Bun.sql", () => {
  // Generated here, never from input, so it is safe in the DDL below.
  const name = `sti_test_${crypto.randomUUID().replaceAll("-", "")}`;
  const admin = new SQL(serverUrl ?? "");
  const url = new URL(serverUrl ?? "postgres://localhost");
  url.pathname = `/${name}`;

  afterAll(async () => {
    await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.close();
  });

  test("migrates and loads the starter catalog idempotently", async () => {
    await admin.unsafe(`CREATE DATABASE ${name}`);
    const handle = await openDb({
      kind: "postgres",
      url: new Secret(url.toString()),
      maxConnections: 2,
    });
    try {
      await handle.migrate();
      await handle.migrate();
      const catalog = await readCatalogFile(STARTER);
      await loadCatalog(handle.db, catalog);
      const second = await loadCatalog(handle.db, catalog);
      expect(second.products).toEqual({ created: 0, updated: 0, unchanged: 5 });
      const [row] = await handle.db.select({ n: count() }).from(products);
      expect(row?.n).toBe(5);
      // Bun.sql once stored JSONB as JSON text; jsonb-column.ts prevents it.
      const types = await handle.db.execute(
        sql`SELECT DISTINCT jsonb_typeof(data) AS t FROM identifiers`,
      );
      expect(types as unknown).toEqual([{ t: "object" }]);
    } finally {
      await handle.close();
    }
    // Migration 0026 turns JIT off for every new connection to the database.
    const fresh = await openDb({ kind: "postgres", url: new Secret(url.toString()) });
    try {
      expect((await fresh.db.execute(sql`SHOW jit`)) as unknown).toEqual([{ jit: "off" }]);
    } finally {
      await fresh.close();
    }
    const timed = await openDb({
      kind: "postgres",
      url: new Secret(url.toString()),
      statementTimeoutMs: 100,
    });
    try {
      const slow = await timed.db.execute(sql`SELECT pg_sleep(5)`).then(
        () => "finished",
        (error: Error) => String(error.cause ?? error),
      );
      expect(slow).toContain("statement timeout");
    } finally {
      await timed.close();
    }
  }, 30_000);
});
