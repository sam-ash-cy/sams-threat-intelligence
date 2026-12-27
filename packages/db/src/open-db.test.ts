import { expect, test } from "bun:test";
import { loadEnv, Secret } from "@sti/core";
import { sql } from "drizzle-orm";
import { dbConfigFromEnv, openDb } from "./open-db.ts";

test("uses PGlite when no DATABASE_URL is set", () => {
  expect(dbConfigFromEnv(loadEnv({ PGLITE_DATA_DIR: "/tmp/x" }))).toEqual({
    kind: "pglite",
    dataDir: "/tmp/x",
  });
});

test("uses the Postgres server through Bun.sql when DATABASE_URL is set", () => {
  const config = dbConfigFromEnv(loadEnv({ DATABASE_URL: "postgres://u:p@db.example.org/sti" }));
  expect(config.kind).toBe("postgres");
  // The URL stays wrapped, so printing the config cannot leak the password.
  expect(JSON.stringify(config)).not.toContain("u:p@");
});

test("asks Postgres for a statement timeout only on a handle opened with one", async () => {
  // Not a real Postgres server: it notes what a connection asks for, then refuses it.
  const reason = "SFATAL\0C28000\0Mrefused\0\0";
  const refusal = Buffer.from(`E\0\0\0${String.fromCharCode(reason.length + 4)}${reason}`);
  const asked: string[] = [];
  const server = Bun.listen({
    hostname: "127.0.0.1",
    port: 0,
    socket: {
      data(socket, bytes) {
        asked.push(bytes.toString("latin1"));
        socket.end(refusal);
      },
    },
  });
  const settingsAskedFor = async (timeout: { statementTimeoutMs?: number }) => {
    asked.length = 0;
    const url = new Secret(`postgres://u:p@127.0.0.1:${server.port}/x`);
    const handle = await openDb({ kind: "postgres", url, maxConnections: 1, ...timeout });
    await handle.db.execute(sql`select 1`).catch(() => {});
    await handle.close();
    return asked[0];
  };
  try {
    expect(await settingsAskedFor({ statementTimeoutMs: 10_000 })).toContain(
      "statement_timeout\x0010000\0",
    );
    expect(await settingsAskedFor({})).not.toContain("statement_timeout");
  } finally {
    server.stop(true);
  }
});
