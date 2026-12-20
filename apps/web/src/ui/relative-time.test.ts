import { expect, test } from "bun:test";
import { relativeTimeText } from "./relative-time.tsx";

// Compare against Intl itself: its exact wording ("2 hr. ago" vs "2h ago") varies by ICU version.
const intl = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "narrow" });

test("relative time picks the largest whole unit", () => {
  const now = Date.parse("2026-12-19T12:00:00Z");
  expect(relativeTimeText("2026-12-19T11:59:50Z", now)).toBe("just now");
  expect(relativeTimeText("2026-12-19T10:00:00Z", now)).toBe(intl.format(-2, "hour"));
  expect(relativeTimeText("2026-12-18T12:00:00Z", now)).toBe(intl.format(-1, "day"));
  expect(relativeTimeText("2026-11-19T12:00:00Z", now)).toBe(intl.format(-1, "month"));
});
