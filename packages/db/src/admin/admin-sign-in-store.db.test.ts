import { afterAll, beforeEach, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createTestDb } from "../test-database.ts";
import { deleteEndedAdminSessions, saveAdminSession } from "./admin-session-store.ts";
import {
  ADMIN_SIGN_IN_KEEP_DAYS,
  type AdminSignInRow,
  deleteOldAdminSignIns,
  readAdminSignInSummary,
  readAdminSignIns,
  recordAdminSignIn,
} from "./admin-sign-in-store.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());
beforeEach(() => db.execute(sql`TRUNCATE admin_sign_in, admin_sessions`));

const NOW = new Date("2026-12-24T09:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const row = (over: Partial<AdminSignInRow>): AdminSignInRow => ({
  at: NOW,
  event: "login-success",
  ip: "203.0.113.7",
  userAgent: "Firefox",
  acceptLanguage: "en-GB",
  country: "GB",
  cfRay: null,
  method: "POST",
  path: "/api/admin/login",
  sessionRef: null,
  failureCount: null,
  ...over,
});

test("flags a sign-in from an IP not seen succeeding in the last 30 days", async () => {
  await recordAdminSignIn(db, row({ at: daysAgo(40) }));
  await recordAdminSignIn(db, row({ at: daysAgo(10) }));
  await recordAdminSignIn(db, row({ at: daysAgo(5), ip: "198.51.100.1" }));
  await recordAdminSignIn(db, row({ at: daysAgo(1), event: "login-failure", ip: "192.0.2.9" }));
  const { items, total } = await readAdminSignIns(db, { limit: 25 });
  expect(total).toBe(4);
  expect(items.map((r) => [r.ip, r.newIp])).toEqual([
    ["192.0.2.9", false],
    ["198.51.100.1", true],
    // Seen 30 days before it, at day 40.
    ["203.0.113.7", false],
    ["203.0.113.7", true],
  ]);
});

test("filters by event, IP text, country and date range", async () => {
  await recordAdminSignIn(db, row({ at: daysAgo(3), event: "login-failure", country: "NL" }));
  await recordAdminSignIn(db, row({ at: daysAgo(1), ip: "198.51.100.1" }));
  const count = async (q: Parameters<typeof readAdminSignIns>[1]) =>
    (await readAdminSignIns(db, q)).total;
  expect(await count({ limit: 25, event: "login-failure" })).toBe(1);
  expect(await count({ limit: 25, ip: "198.51" })).toBe(1);
  expect(await count({ limit: 25, country: "nl" })).toBe(1);
  expect(await count({ limit: 25, from: daysAgo(2) })).toBe(1);
  expect(await count({ limit: 25, to: daysAgo(2) })).toBe(1);
});

test("the summary gives the sign-in before this session's and the failures since", async () => {
  await recordAdminSignIn(db, row({ at: daysAgo(3), event: "login-failure" }));
  await recordAdminSignIn(db, row({ at: daysAgo(2), sessionRef: "aaaaaaaaaaaa" }));
  await recordAdminSignIn(db, row({ at: daysAgo(1), event: "login-blocked" }));
  await recordAdminSignIn(db, row({ at: daysAgo(1), event: "login-failure" }));
  await recordAdminSignIn(db, row({ at: NOW, sessionRef: "bbbbbbbbbbbb", ip: "198.51.100.1" }));
  expect(await readAdminSignInSummary(db, "bbbbbbbbbbbb")).toEqual({
    last: { at: daysAgo(2), ip: "203.0.113.7", country: "GB" },
    failedSince: 2,
  });
  await db.execute(sql`TRUNCATE admin_sign_in`);
  await recordAdminSignIn(db, row({ at: daysAgo(1), event: "login-failure" }));
  await recordAdminSignIn(db, row({ sessionRef: "bbbbbbbbbbbb" }));
  expect(await readAdminSignInSummary(db, "bbbbbbbbbbbb")).toEqual({ last: null, failedSince: 1 });
});

test(`rows older than ${ADMIN_SIGN_IN_KEEP_DAYS} days are deleted`, async () => {
  await recordAdminSignIn(db, row({ at: daysAgo(ADMIN_SIGN_IN_KEEP_DAYS + 1) }));
  await recordAdminSignIn(db, row({ at: daysAgo(ADMIN_SIGN_IN_KEEP_DAYS - 1) }));
  await deleteOldAdminSignIns(db, NOW);
  expect((await readAdminSignIns(db, { limit: 25 })).total).toBe(1);
});

test("the session cleanup records each ended session and deletes old rows", async () => {
  await recordAdminSignIn(db, row({ at: daysAgo(ADMIN_SIGN_IN_KEEP_DAYS + 1) }));
  await saveAdminSession(db, { idHash: "c".repeat(64), csrfToken: "t", now: daysAgo(1) });
  await deleteEndedAdminSessions(db, NOW, { idleMs: 60_000, maxAgeMs: 3_600_000 });
  const { items } = await readAdminSignIns(db, { limit: 25 });
  expect(items.map((r) => [r.event, r.sessionRef, r.ip])).toEqual([
    ["session-ended", "cccccccccccc", null],
  ]);
});
