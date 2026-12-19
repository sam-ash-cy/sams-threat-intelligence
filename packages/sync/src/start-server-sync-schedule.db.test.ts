import { afterAll, expect, test } from "bun:test";
import { loadEnv } from "@sti/core";
import { createTestDb } from "@sti/db/testing";
import { startServerSyncSchedule } from "./start-server-sync-schedule.ts";

const handle = await createTestDb();
afterAll(() => handle.close());

test("SYNC_INTERVAL_MINUTES=0 turns the schedule off", async () => {
  expect(
    await startServerSyncSchedule(handle.db, loadEnv({ SYNC_INTERVAL_MINUTES: "0" })),
  ).toBeUndefined();
});

test("otherwise starts a schedule that stops cleanly", async () => {
  const schedule = await startServerSyncSchedule(handle.db, loadEnv({}));
  expect(schedule).toBeDefined();
  await schedule?.stop();
});
