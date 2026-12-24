import { expect, test } from "bun:test";
import { defaultFeedTerms, MAX_NEWS_EXCERPT_LENGTH, shownNewsExcerpt } from "./source-terms.ts";

test("a news excerpt is shown only when the terms were read and allow more than a link (ADR-0042)", () => {
  const long = "word ".repeat(100);
  const reviewed = { review: "reviewed", display: "excerpt" } as const;
  const shown = shownNewsExcerpt(long, reviewed);
  expect([...shown].length).toBeLessThanOrEqual(MAX_NEWS_EXCERPT_LENGTH);
  expect(shown.endsWith("…")).toBe(true);
  expect(shownNewsExcerpt("Short.", { review: "reviewed", display: "full" })).toBe("Short.");
  expect(shownNewsExcerpt("Short.", { review: "reviewed", display: "link-only" })).toBe("");
  // Unknown is not permission (ADR-0043).
  expect(shownNewsExcerpt("Short.", { review: "needs-review", display: "excerpt" })).toBe("");
  expect(shownNewsExcerpt("Short.", defaultFeedTerms("news.example.org"))).toBe("");
  expect(shownNewsExcerpt("Short.", undefined)).toBe("");
});
