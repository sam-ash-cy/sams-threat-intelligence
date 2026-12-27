import { afterAll, expect, spyOn, test } from "bun:test";
import { createLogger, Secret } from "@sti/core";
import type { DbConfig, DbHandle } from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import { openVisitorDb } from "./open-visitor-db.ts";

const main = await createTestDb();
afterAll(() => main.close());
const config: DbConfig = { kind: "postgres", url: new Secret("postgres://db.invalid/sti") };
const log = createLogger({ level: "error" });

test("opens its own connections with a time limit, and shares PGlite's one handle", async () => {
  const opened: DbConfig[] = [];
  const own: DbHandle = { ...main };
  const open = async (c: DbConfig) => {
    opened.push(c);
    return own;
  };
  expect(await openVisitorDb(config, main, log, open)).toBe(own);
  expect(opened).toEqual([{ ...config, statementTimeoutMs: 10_000 }]);
  expect(await openVisitorDb({ kind: "pglite" }, main, log, open)).toBe(main);
});

test("a pooler that refuses the limit gets connections without it, and a warning", async () => {
  const warn = spyOn(log, "warn");
  let closed = 0;
  const plain: DbHandle = { ...main };
  const refused = {
    ...main,
    db: { execute: () => Promise.reject(new Error("unsupported startup parameter")) },
    close: async () => void closed++,
  } as unknown as DbHandle;
  const open = async (c: DbConfig) =>
    c.kind === "postgres" && c.statementTimeoutMs !== undefined ? refused : plain;
  expect(await openVisitorDb(config, main, log, open)).toBe(plain);
  expect(closed).toBe(1);
  expect(warn).toHaveBeenCalledTimes(1);
});
