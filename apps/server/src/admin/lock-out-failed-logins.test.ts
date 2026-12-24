import { expect, test } from "bun:test";
import { lockOutFailedLogins } from "./lock-out-failed-logins.ts";

test("locks a client out after five failures until the window ends", () => {
  let time = 0;
  const lockout = lockOutFailedLogins({ now: () => time });
  for (let i = 0; i < 4; i++) lockout.recordFailure("1.2.3.4");
  expect(lockout.secondsLocked("1.2.3.4")).toBe(0);
  lockout.recordFailure("1.2.3.4");
  expect(lockout.secondsLocked("1.2.3.4")).toBe(900);
  expect(lockout.secondsLocked("5.6.7.8")).toBe(0);
  time = 15 * 60_000;
  expect(lockout.secondsLocked("1.2.3.4")).toBe(0);
});

test("a success clears the count", () => {
  const lockout = lockOutFailedLogins({ maxFailures: 2 });
  lockout.recordFailure("a");
  lockout.clear("a");
  lockout.recordFailure("a");
  expect(lockout.secondsLocked("a")).toBe(0);
});
