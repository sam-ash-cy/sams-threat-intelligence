import { expect, test } from "bun:test";
import { parseRetryAfter } from "./parse-retry-after.ts";

const now = new Date("2026-12-19T12:00:00Z");

test("reads seconds", () => {
  expect(parseRetryAfter("30", now)).toBe(30_000);
  expect(parseRetryAfter(" 0 ", now)).toBe(0);
});

test("reads an HTTP date, and treats a past date as now", () => {
  expect(parseRetryAfter("Sat, 19 Dec 2026 12:01:30 GMT", now)).toBe(90_000);
  expect(parseRetryAfter("Fri, 18 Dec 2026 12:00:00 GMT", now)).toBe(0);
});

test("ignores a missing or unreadable header", () => {
  expect(parseRetryAfter(null, now)).toBeUndefined();
  expect(parseRetryAfter("soon", now)).toBeUndefined();
  expect(parseRetryAfter("-5", now)).toBeUndefined();
  expect(parseRetryAfter("1.5", now)).toBeUndefined();
  expect(parseRetryAfter("2026-12-19", now)).toBeUndefined();
  expect(parseRetryAfter("Sat, 99 Dec 2026 12:01:30 GMT", now)).toBeUndefined();
});
