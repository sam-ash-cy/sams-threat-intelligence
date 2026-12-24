import { afterAll, beforeEach, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createTestDb } from "../test-database.ts";
import {
  clearRateLimit,
  countRateLimitHit,
  deleteEndedRateLimits,
  takeBackRateLimitHit,
} from "./rate-limit-store.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());
beforeEach(() => db.execute(sql`TRUNCATE rate_limits`));

test("counts hits in a fixed window and starts again when it ends", async () => {
  expect(await countRateLimitHit(db, "k", 1000, 0)).toEqual({ count: 1, windowEndsAt: 1000 });
  expect(await countRateLimitHit(db, "k", 1000, 999)).toEqual({ count: 2, windowEndsAt: 1000 });
  expect(await countRateLimitHit(db, "other", 1000, 999)).toEqual({ count: 1, windowEndsAt: 1999 });
  expect(await countRateLimitHit(db, "k", 1000, 1000)).toEqual({ count: 1, windowEndsAt: 2000 });
});

test("hits sent together each get their own count", async () => {
  const counts = await Promise.all(
    Array.from({ length: 5 }, () => countRateLimitHit(db, "k", 1000, 0)),
  );
  expect(counts.map((c) => c.count).sort()).toEqual([1, 2, 3, 4, 5]);
});

test("takes back a hit, clears a key and deletes ended windows", async () => {
  await countRateLimitHit(db, "k", 1000, 0);
  await countRateLimitHit(db, "k", 1000, 0);
  await takeBackRateLimitHit(db, "k");
  expect((await countRateLimitHit(db, "k", 1000, 0)).count).toBe(2);
  await clearRateLimit(db, "k");
  expect((await countRateLimitHit(db, "k", 1000, 0)).count).toBe(1);

  await countRateLimitHit(db, "later", 5000, 0);
  await deleteEndedRateLimits(db, 1000);
  const keys = await db.execute(sql`SELECT key FROM rate_limits`);
  expect((keys as unknown as { rows: { key: string }[] }).rows.map((r) => r.key)).toEqual([
    "later",
  ]);
});

test("the table is UNLOGGED", async () => {
  const result = await db.execute(
    sql`SELECT relpersistence FROM pg_class WHERE relname = 'rate_limits'`,
  );
  expect((result as unknown as { rows: unknown[] }).rows).toEqual([{ relpersistence: "u" }]);
});
