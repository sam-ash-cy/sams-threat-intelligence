import { expect, test } from "bun:test";
import { relativeTimeText } from "./relative-time.tsx";

test("relative time picks the largest whole unit", () => {
  const now = Date.parse("2026-12-19T12:00:00Z");
  expect(relativeTimeText("2026-12-19T11:59:50Z", now)).toBe("just now");
  expect(relativeTimeText("2026-12-19T10:00:00Z", now)).toBe("2 hr. ago");
  expect(relativeTimeText("2026-12-18T12:00:00Z", now)).toBe("yesterday");
  expect(relativeTimeText("2026-11-19T12:00:00Z", now)).toBe("last mo.");
});
