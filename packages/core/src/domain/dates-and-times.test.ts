import { expect, test } from "bun:test";
import { daysBefore, utcDay } from "./dates-and-times.ts";

test("counts whole days back and writes the UTC day", () => {
  const now = new Date("2026-03-01T23:30:00-05:00");
  expect(utcDay(now)).toBe("2026-03-02");
  expect(utcDay(daysBefore(now, 2))).toBe("2026-02-28");
});
