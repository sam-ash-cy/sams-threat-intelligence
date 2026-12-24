import { afterAll, expect, test } from "bun:test";
import { loadEnv } from "@sti/core";
import { createTestDb } from "@sti/db/testing";
import { startServerSyncSchedule } from "./start-server-sync-schedule.ts";

const handle = await createTestDb();
afterAll(() => handle.close());

test("SYNC_INTERVAL_MINUTES=0 turns the schedule off, and stops cleanly", async () => {
  const syncs = await startServerSyncSchedule(handle.db, loadEnv({ SYNC_INTERVAL_MINUTES: "0" }));
  await syncs.stop();
});

test("otherwise starts a schedule that stops cleanly", async () => {
  const syncs = await startServerSyncSchedule(handle.db, loadEnv({}));
  await syncs.stop();
});

test("Sync now knows only the Sources this server runs, and nothing after stop", async () => {
  const syncs = await startServerSyncSchedule(handle.db, loadEnv({ SYNC_INTERVAL_MINUTES: "0" }));
  expect(await syncs.syncSourceNow("no-such-source")).toBeUndefined();
  await syncs.stop();
  expect(await syncs.syncSourceNow("osv")).toBeUndefined();
});
