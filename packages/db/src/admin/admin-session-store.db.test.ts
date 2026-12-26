import { afterAll, beforeEach, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createTestDb } from "../test-database.ts";
import {
  deleteAdminSession,
  deleteEndedAdminSessions,
  saveAdminSession,
  useLiveAdminSession,
} from "./admin-session-store.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());
beforeEach(() => db.execute(sql`TRUNCATE admin_sessions, admin_sign_in`));

const LIMITS = { idleMs: 30 * 60_000, maxAgeMs: 8 * 3_600_000 };
const NOW = new Date("2026-12-24T09:00:00Z");
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const ID = "a".repeat(64);

test("a live session gives its CSRF token and stays live while used", async () => {
  await saveAdminSession(db, { idHash: ID, csrfToken: "token", now: NOW });
  expect(await useLiveAdminSession(db, ID, at(29), LIMITS)).toEqual({ csrfToken: "token" });
  // Used at 29 minutes, so idle time counts from there.
  expect(await useLiveAdminSession(db, ID, at(58), LIMITS)).toEqual({ csrfToken: "token" });
});

test("an idle session ends and is deleted", async () => {
  await saveAdminSession(db, { idHash: ID, csrfToken: "token", now: NOW });
  expect(await useLiveAdminSession(db, ID, at(30), LIMITS)).toBe("ended");
  expect(await useLiveAdminSession(db, ID, at(1), LIMITS)).toBeNull();
});

test("a busy session still ends at its fixed lifetime", async () => {
  await saveAdminSession(db, { idHash: ID, csrfToken: "token", now: NOW });
  for (let minutes = 20; minutes < 480; minutes += 20) {
    expect(await useLiveAdminSession(db, ID, at(minutes), LIMITS)).not.toBeNull();
  }
  expect(await useLiveAdminSession(db, ID, at(480), LIMITS)).toBe("ended");
});

test("logging out and clearing ended sessions delete rows", async () => {
  const other = "b".repeat(64);
  await saveAdminSession(db, { idHash: ID, csrfToken: "t1", now: NOW });
  await saveAdminSession(db, { idHash: other, csrfToken: "t2", now: at(40) });
  await deleteEndedAdminSessions(db, at(45), LIMITS);
  expect(await useLiveAdminSession(db, other, at(45), LIMITS)).toEqual({ csrfToken: "t2" });
  await deleteAdminSession(db, other);
  expect(await db.execute(sql`SELECT count(*)::int AS n FROM admin_sessions`)).toMatchObject({
    rows: [{ n: 0 }],
  });
});

test("only a SHA-256 hex digest can be stored as the ID", async () => {
  await expect(
    saveAdminSession(db, { idHash: "raw-session-id", csrfToken: "t", now: NOW }),
  ).rejects.toThrow();
});
