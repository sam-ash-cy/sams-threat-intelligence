import { expect, test } from "bun:test";
import { createSourceRateLimiter } from "./source-rate-limiter.ts";
import type { SyncClock } from "./sync-clock.ts";

/** A clock that only moves when something sleeps, and records each sleep. */
function fakeClock(start = 0) {
  let time = start;
  const sleeps: number[] = [];
  const clock: SyncClock = {
    now: () => new Date(time),
    sleep: async (ms) => {
      sleeps.push(ms);
      time += ms;
    },
  };
  return { clock, sleeps, at: () => time };
}

test("lets the first requests through, then waits for the window to move", async () => {
  const { clock, sleeps, at } = fakeClock();
  const limiter = createSourceRateLimiter({ requests: 2, perSeconds: 10 }, clock);
  const times: number[] = [];
  for (let i = 0; i < 5; i += 1) {
    await limiter.waitForTurn();
    times.push(at());
  }
  expect(times).toEqual([0, 0, 10_000, 10_000, 20_000]);
  expect(sleeps).toEqual([10_000, 10_000]);
});

test("serves callers waiting at the same time in order", async () => {
  const { clock, at } = fakeClock();
  const limiter = createSourceRateLimiter({ requests: 1, perSeconds: 1 }, clock);
  const order: string[] = [];
  await Promise.all(
    ["a", "b", "c"].map(async (name) => {
      await limiter.waitForTurn();
      order.push(`${name}@${at()}`);
    }),
  );
  expect(order).toEqual(["a@0", "b@1000", "c@2000"]);
});

test("pauseUntil holds every request back, as after a 429", async () => {
  const { clock, at } = fakeClock(1_000);
  const limiter = createSourceRateLimiter({ requests: 100, perSeconds: 1 }, clock);
  limiter.pauseUntil(new Date(31_000));
  limiter.pauseUntil(new Date(5_000)); // an earlier pause never shortens a later one
  await limiter.waitForTurn();
  expect(at()).toBe(31_000);
});
