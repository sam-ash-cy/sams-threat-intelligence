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

test("a slow failure that outlived its time does not drop the newer result", async () => {
  let clock = 0;
  let runs = 0;
  const share = shareRecentResults<number>(60_000, 10, () => clock);
  let fail: (error: Error) => void = () => {};
  const slow = share("a", () => new Promise<number>((_, reject) => (fail = reject)));
  clock = 60_000;
  expect(await share("a", async () => ++runs)).toBe(1);
  fail(new Error("timed out"));
  await expect(slow).rejects.toThrow();
  expect(await share("a", async () => ++runs)).toBe(1);
});
