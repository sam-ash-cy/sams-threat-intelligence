import { expect, test } from "bun:test";
import { judgeSyncHealth } from "./check-sync-health.ts";

const NOW = new Date("2026-12-24T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);
const working = {
  id: "nvd",
  status: "working" as const,
  failingSince: null,
  syncIntervalMinutes: 60,
};

test("healthy while the newest Sync is recent and nothing has failed for a day", () => {
  const failingAnHour = {
    ...working,
    id: "kev",
    status: "failing" as const,
    lastSuccessAt: hoursAgo(1),
    failingSince: hoursAgo(1),
  };
  expect(judgeSyncHealth([{ ...working, lastSuccessAt: hoursAgo(1) }, failingAnHour], NOW)).toEqual(
    {
      healthy: true,
      freshness: "partial",
      failingOverADay: [],
    },
  );
});

test("unhealthy when a Source has failed for over a day", () => {
  const failing = {
    ...working,
    status: "failing" as const,
    lastSuccessAt: null,
    failingSince: hoursAgo(25),
  };
  expect(judgeSyncHealth([failing], NOW)).toMatchObject({
    healthy: false,
    failingOverADay: ["nvd"],
  });
});

test("unhealthy when the newest Sync is twice its interval old", () => {
  expect(judgeSyncHealth([{ ...working, lastSuccessAt: hoursAgo(3) }], NOW)).toMatchObject({
    healthy: false,
    freshness: "stale",
  });
});
