import { expect, test } from "bun:test";
import type { Source } from "@sti/core";
import { captureLogMessages, exampleSource } from "@sti/testing";
import type { SyncOutcome } from "./create-sync-runner.ts";
import { type ScheduleTimers, startSyncSchedule } from "./start-sync-schedule.ts";

/** Timers that fire only when the test says so. */
function manualTimers() {
  let next = 1;
  const pending = new Map<number, { callback: () => void; ms: number }>();
  const timers: ScheduleTimers = {
    setTimeout: (callback, ms) => {
      const handle = next++;
      pending.set(handle, { callback, ms });
      return handle;
    },
    clearTimeout: (handle) => {
      pending.delete(handle as number);
    },
  };
  const fireAll = () => {
    const due = [...pending.entries()];
    pending.clear();
    for (const [, timer] of due) timer.callback();
  };
  return { timers, pending, fireAll };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const source = (id: string, syncIntervalMinutes?: number): Source => ({
  ...exampleSource,
  id,
  ...(syncIntervalMinutes === undefined ? {} : { syncIntervalMinutes }),
});

test("runs each Source on its own timer, first runs spaced out, timed from the end of its last run", async () => {
  const { timers, pending, fireAll } = manualTimers();
  const ran: string[] = [];
  const schedule = startSyncSchedule({
    sources: [source("a"), source("b", 5)],
    runSource: async (s) => {
      ran.push(s.id);
      return { sourceId: s.id, result: "needs-key" } satisfies SyncOutcome;
    },
    defaultIntervalMinutes: 60,
    firstRunDelayMs: 1_000,
    timers,
  });
  expect([...pending.values()].map((t) => t.ms)).toEqual([1_000, 1_250]);
  fireAll();
  await settle();
  expect(ran).toEqual(["a", "b"]);
  expect([...pending.values()].map((t) => t.ms).sort((x, y) => x - y)).toEqual([
    5 * 60_000,
    60 * 60_000,
  ]);
  await schedule.stop();
  expect(pending.size).toBe(0);
});

test("never passes setTimeout a delay long enough to overflow", async () => {
  const { timers, pending, fireAll } = manualTimers();
  const schedule = startSyncSchedule({
    sources: [source("monthly", 43_200)],
    runSource: async (s) => ({ sourceId: s.id, result: "needs-key" }),
    defaultIntervalMinutes: 60,
    timers,
  });
  fireAll();
  await settle();
  expect([...pending.values()].map((t) => t.ms)).toEqual([2 ** 31 - 1]);
  await schedule.stop();
});

test("a Sync that throws is logged and the Source stays scheduled", async () => {
  const { timers, pending, fireAll } = manualTimers();
  const { logger, messages: lines } = captureLogMessages();
  const schedule = startSyncSchedule({
    sources: [source("a")],
    runSource: async () => {
      throw new TypeError("db down");
    },
    defaultIntervalMinutes: 1,
    timers,
    log: logger,
  });
  fireAll();
  await settle();
  expect(lines).toContain("a: scheduled Sync failed (TypeError)");
  expect(pending.size).toBe(1);
  await schedule.stop();
});

test("stop waits for a Sync in progress and schedules nothing after it", async () => {
  const { timers, pending, fireAll } = manualTimers();
  let finish: () => void = () => {};
  const schedule = startSyncSchedule({
    sources: [source("a")],
    runSource: () =>
      new Promise<SyncOutcome>((resolve) => {
        finish = () => resolve({ sourceId: "a", result: "already-running" });
      }),
    defaultIntervalMinutes: 1,
    timers,
  });
  fireAll();
  let stopped = false;
  const stopping = schedule.stop().then(() => {
    stopped = true;
  });
  await settle();
  expect(stopped).toBeFalse();
  finish();
  await stopping;
  expect(pending.size).toBe(0);
});

test("stop asks a running Sync to stop, and gives up waiting after the timeout", async () => {
  let signal: AbortSignal | undefined;
  const schedule = startSyncSchedule({
    sources: [source("stuck")],
    // Never finishes, like a Sync waiting out a long Retry-After.
    runSource: (_, options) => {
      signal = options.signal;
      return new Promise<SyncOutcome>(() => {});
    },
    defaultIntervalMinutes: 1,
    firstRunDelayMs: 0,
    stopTimeoutMs: 20,
  });
  await Bun.sleep(5);
  await schedule.stop();
  expect(signal?.aborted).toBeTrue();
});

test("with no Sources it schedules nothing and works with real timers", async () => {
  const schedule = startSyncSchedule({
    sources: [],
    runSource: async () => ({ sourceId: "x", result: "needs-key" }),
    defaultIntervalMinutes: 60,
  });
  await schedule.stop();
});
