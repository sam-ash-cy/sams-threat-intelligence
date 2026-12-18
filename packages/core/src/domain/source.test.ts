import { expect, test } from "bun:test";
import { type Coverage, isCovered } from "./source.ts";

const c = (status: Coverage["status"]): Coverage => ({
  sourceId: "osv",
  status,
  lastSyncedAt: null,
});

test("a Product is covered when at least one Source works", () => {
  expect(isCovered([c("failing"), c("working")])).toBeTrue();
  expect(isCovered([c("failing"), c("needs-key")])).toBeFalse();
  expect(isCovered([])).toBeFalse();
});
