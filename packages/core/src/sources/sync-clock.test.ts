import { expect, test } from "bun:test";
import { systemClock } from "./sync-clock.ts";

test("the system clock tells the time and sleeps for real", async () => {
  const before = Date.now();
  await systemClock.sleep(5);
  expect(systemClock.now().getTime()).toBeGreaterThanOrEqual(before + 4);
});
