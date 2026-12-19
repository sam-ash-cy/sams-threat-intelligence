import { expect, test } from "bun:test";
import { coverageTotals, formatLcov, mergeLcov } from "./merge-coverage.ts";

const shardA = "TN:\nSF:a.ts\nFNF:2\nFNH:1\nDA:1,1\nDA:2,0\nLF:2\nLH:1\nend_of_record\n";
const shardB =
  "TN:\nSF:a.ts\nFNF:2\nFNH:2\nDA:1,0\nDA:2,3\nend_of_record\nSF:b.ts\nFNF:1\nFNH:0\nDA:1,0\nend_of_record\n";

test("a line is covered if any shard ran it", () => {
  const merged = mergeLcov([shardA, shardB]);
  expect([...(merged.get("a.ts")?.lines ?? [])]).toEqual([
    [1, 1],
    [2, 3],
  ]);
  expect(coverageTotals(merged)).toEqual({ lines: 2 / 3, functions: 2 / 3 });
});

test("writes merged lcov", () => {
  const out = formatLcov(mergeLcov([shardA, shardB]));
  expect(out).toContain("SF:a.ts\nFNF:2\nFNH:2\nDA:1,1\nDA:2,3\nLF:2\nLH:2\nend_of_record");
});

test("no data counts as fully covered", () => {
  expect(coverageTotals(mergeLcov([""]))).toEqual({ lines: 1, functions: 1 });
});
