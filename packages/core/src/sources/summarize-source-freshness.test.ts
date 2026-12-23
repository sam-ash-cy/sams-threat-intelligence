import { describe, expect, test } from "bun:test";
import {
  type SourceFreshnessInput,
  summarizeSourceFreshness,
} from "./summarize-source-freshness.ts";

const NOW = new Date("2026-12-19T12:00:00Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
const source = (over: Partial<SourceFreshnessInput> = {}): SourceFreshnessInput => ({
  status: "working",
  lastSuccessAt: ago(30),
  syncIntervalMinutes: 60,
  ...over,
});
const of = (...sources: SourceFreshnessInput[]) => summarizeSourceFreshness(sources, NOW);

describe("summarizeSourceFreshness", () => {
  test("current when every Source is within twice its interval", () => {
    expect(of(source(), source({ lastSuccessAt: ago(120) }))).toEqual({
      freshness: "current",
      sourcesBehind: 0,
    });
  });

  test("partial when some Source is failing or overdue, by its own interval", () => {
    const daily = source({ syncIntervalMinutes: 1440, lastSuccessAt: ago(2000) });
    expect(of(source(), daily)).toEqual({ freshness: "current", sourcesBehind: 0 });
    expect(of(source(), source({ lastSuccessAt: ago(121) }))).toEqual({
      freshness: "partial",
      sourcesBehind: 1,
    });
    expect(of(source(), source({ status: "failing", lastSuccessAt: null }))).toEqual({
      freshness: "partial",
      sourcesBehind: 1,
    });
  });

  test("stale when the newest success is itself overdue", () => {
    expect(of(source({ lastSuccessAt: ago(121) }), source({ lastSuccessAt: ago(500) }))).toEqual({
      freshness: "stale",
      sourcesBehind: 2,
    });
  });

  test("Sources without a key or on their first Sync do not count", () => {
    expect(
      of(
        source(),
        source({ status: "needs-key", lastSuccessAt: null }),
        source({ status: null, lastSuccessAt: null }),
      ),
    ).toEqual({ freshness: "current", sourcesBehind: 0 });
  });

  test("unknown with nothing to judge by", () => {
    expect(of()).toEqual({ freshness: "unknown", sourcesBehind: 0 });
    expect(of(source({ syncIntervalMinutes: null }))).toEqual({
      freshness: "unknown",
      sourcesBehind: 0,
    });
    // No schedule, but a failure is still a known fact.
    expect(of(source({ syncIntervalMinutes: null, status: "failing" })).freshness).toBe("partial");
  });
});
