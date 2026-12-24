import { expect, test } from "bun:test";
import { shareRecentResults } from "./share-recent-results.ts";

test("computes once per key within the time, again after it, and never keeps a failure", async () => {
  let clock = 0;
  let runs = 0;
  const share = shareRecentResults<number>(60_000, 2, () => clock);
  const compute = async () => ++runs;
  expect(await Promise.all([share("a", compute), share("a", compute)])).toEqual([1, 1]);
  expect(await share("b", compute)).toBe(2);
  clock = 60_000;
  expect(await share("a", compute)).toBe(3);
  await expect(share("c", () => Promise.reject(new Error("db down")))).rejects.toThrow();
  expect(await share("c", compute)).toBe(4);
});
