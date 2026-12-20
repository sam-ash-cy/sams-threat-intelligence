import { afterAll, beforeEach, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { sourceRecords } from "../schema.ts";
import { createTestDb } from "../test-database.ts";
import {
  type CheckedSourceRecord,
  hashPayload,
  storeSourceRecords,
} from "./store-source-records.ts";
import { registerSource } from "./sync-state-store.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());
beforeEach(async () => {
  await db.execute(sql`TRUNCATE sources RESTART IDENTITY CASCADE`);
  await registerSource(db, { id: "example", route: "aggregator" });
});

const record = (externalId: string, payload: object): CheckedSourceRecord => ({
  externalId,
  payload,
  payloadJson: JSON.stringify(payload),
  modifiedAt: null,
});
const NOW = new Date("2026-12-19T12:00:00Z");

test("inserts, then skips unchanged records and updates changed ones", async () => {
  expect(
    await storeSourceRecords(db, "example", [record("a", { v: 1 }), record("b", { v: 1 })], NOW),
  ).toEqual({
    inserted: 2,
    updated: 0,
    unchanged: 0,
  });
  const later = new Date(NOW.getTime() + 60_000);
  expect(
    await storeSourceRecords(db, "example", [record("a", { v: 1 }), record("b", { v: 2 })], later),
  ).toEqual({
    inserted: 0,
    updated: 1,
    unchanged: 1,
  });
  const rows = await db.select().from(sourceRecords).orderBy(sourceRecords.externalId);
  expect(rows.map((r) => [r.externalId, r.payload, r.fetchedAt])).toEqual([
    ["a", { v: 1 }, NOW],
    ["b", { v: 2 }, later],
  ]);
  expect(rows[1]?.contentHash).toBe(hashPayload('{"v":2}'));
});

test("a record repeated within one batch is stored once, with its last payload", async () => {
  const counts = await storeSourceRecords(
    db,
    "example",
    [record("a", { v: 1 }), record("a", { v: 2 })],
    NOW,
  );
  expect(counts).toEqual({ inserted: 1, updated: 0, unchanged: 1 });
  const rows = await db.select().from(sourceRecords);
  expect(rows.map((r) => r.payload)).toEqual([{ v: 2 }]);
});

test("an empty batch stores nothing", async () => {
  expect(await storeSourceRecords(db, "example", [], NOW)).toEqual({
    inserted: 0,
    updated: 0,
    unchanged: 0,
  });
});

test("stores a modified date outside years 1 to 9999 as unknown", async () => {
  const farFuture = new Date(Date.UTC(10_000, 0, 1));
  await storeSourceRecords(db, "example", [{ ...record("a", {}), modifiedAt: farFuture }], NOW);
  const [row] = await db.select().from(sourceRecords);
  expect(row?.modifiedAt).toBeNull();
});

test("migration 0008 clears out-of-range dates stored before the clamp", async () => {
  await storeSourceRecords(db, "example", [record("a", {})], NOW);
  await db.execute(sql`UPDATE source_records SET modified_at = '10000-01-01 00:00:00+00'`);
  const migration = await Bun.file(
    `${import.meta.dir}/../../migrations/0008_repair_out_of_range_dates.sql`,
  ).text();
  for (const statement of migration.split("--> statement-breakpoint")) {
    await db.execute(sql.raw(statement));
  }
  const [row] = await db.select().from(sourceRecords);
  expect(row?.modifiedAt).toBeNull();
});
