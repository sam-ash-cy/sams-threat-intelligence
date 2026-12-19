import { expect, test } from "bun:test";
import { loadEnv } from "@sti/core";
import { dbConfigFromEnv } from "./open-db.ts";

test("uses PGlite when no DATABASE_URL is set (ADR-0020)", () => {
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
