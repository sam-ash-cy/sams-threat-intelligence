import { afterAll, beforeEach, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createTestDb } from "../test-database.ts";
import { readSourceSkips, recordSourceSkips } from "./record-source-skips.ts";
import { registerSource } from "./sync-state-store.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());
beforeEach(async () => {
  await db.execute(sql`TRUNCATE sources RESTART IDENTITY CASCADE`);
  await registerSource(db, { id: "example", route: "aggregator" });
  await registerSource(db, { id: "other", route: "aggregator" });
});

const NOW = new Date("2026-12-19T12:00:00Z");
const LATER = new Date("2026-12-20T12:00:00Z");

test("stores gaps and skipped records by Source", async () => {
  await recordSourceSkips(
    db,
    "example",
    [
      { kind: "gap", key: "2026-12-18", reason: "too-large" },
      { kind: "skipped-record", key: "CVE-2026-0001", reason: "unreadable" },
    ],
    NOW,
  );
  await recordSourceSkips(db, "other", [{ kind: "gap", key: "2026-12-18", reason: "x" }], NOW);
  expect(await readSourceSkips(db, "example")).toEqual([
    { kind: "gap", key: "2026-12-18", reason: "too-large", firstSeenAt: NOW, lastSeenAt: NOW },
    {
      kind: "skipped-record",
      key: "CVE-2026-0001",
      reason: "unreadable",
      firstSeenAt: NOW,
      lastSeenAt: NOW,
    },
  ]);
});

test("a skip seen again keeps first_seen_at and takes the newest reason", async () => {
  await recordSourceSkips(db, "example", [{ kind: "gap", key: "2026-12-18", reason: "a" }], NOW);
  await recordSourceSkips(
    db,
    "example",
    [
      { kind: "gap", key: "2026-12-18", reason: "b" },
      { kind: "gap", key: "2026-12-18", reason: "c" },
    ],
    LATER,
  );
  expect(await readSourceSkips(db, "example")).toEqual([
    { kind: "gap", key: "2026-12-18", reason: "c", firstSeenAt: NOW, lastSeenAt: LATER },
  ]);
});

test("nothing to store is a no-op, and the table refuses unknown kinds", async () => {
  await recordSourceSkips(db, "example", [], NOW);
  expect(await readSourceSkips(db, "example")).toEqual([]);
  await expect(
    db.execute(
      sql`INSERT INTO source_skips (source_id, kind, key, reason) VALUES ('example', 'other', 'k', 'r')`,
    ),
  ).rejects.toThrow();
});
