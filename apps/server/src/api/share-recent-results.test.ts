import { expect, test } from "bun:test";
import { STALE_MS, shareRecentResults } from "./share-recent-results.ts";

test("computes once per key within the time, again after it, and never keeps a failure", async () => {
  let clock = 0;
  let runs = 0;
  const share = shareRecentResults<number>(60_000, 2, () => clock);
  const compute = async () => ++runs;
  expect(await Promise.all([share("a", compute), share("a", compute)])).toEqual([1, 1]);
  expect(await share("b", compute)).toBe(2);
  clock = 60_000 + STALE_MS;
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

test("answers a just expired result at once and computes the new one once, behind it", async () => {
  let clock = 0;
  let runs = 0;
  const share = shareRecentResults<string>(60_000, 10, () => clock);
  expect(await share("a", async () => "old")).toBe("old");
  clock = 60_000;
  let finish: (value: string) => void = () => {};
  const refresh = () => {
    runs++;
    return new Promise<string>((resolve) => (finish = resolve));
  };
  expect(await Promise.all([share("a", refresh), share("a", refresh)])).toEqual(["old", "old"]);
  expect(runs).toBe(1);
  finish("new");
  await Bun.sleep(0);
  expect(await share("a", refresh)).toBe("new");
  // The new result is fresh for a whole ttl, counted from when its computation began.
  clock = 119_999;
  expect(await share("a", refresh)).toBe("new");
  expect(runs).toBe(1);
});

test("a failed refresh keeps the old result until its limit, then the failure shows", async () => {
  let clock = 0;
  let runs = 0;
  const share = shareRecentResults<string>(60_000, 10, () => clock);
  const fail = () => {
    runs++;
    return Promise.reject(new Error("db down"));
  };
  await share("a", async () => "old");
  clock = 60_000;
  expect(await share("a", fail)).toBe("old");
  await Bun.sleep(0);
  // Bun fails this test if the refresh above was an unhandled rejection.
  clock = 60_000 + STALE_MS - 1;
  expect(await share("a", fail)).toBe("old");
  await Bun.sleep(0);
  expect(runs).toBe(2);
  clock = 60_000 + STALE_MS;
  await expect(share("a", fail)).rejects.toThrow("db down");
});

test("when full, drops entries past their limit, then only the oldest", async () => {
  let clock = 0;
  const share = shareRecentResults<string>(60_000, 2, () => clock);
  const kept = async (key: string) => (await share(key, async () => "computed")) === "first";
  await share("a", async () => "first");
  clock = 1_000;
  await share("b", async () => "first");
  await share("c", async () => "first");
  expect(await kept("b")).toBe(true);
  expect(await kept("c")).toBe(true);
  expect(await kept("a")).toBe(false);
});

test("with no stale time, an expired result is computed again before the answer", async () => {
  let clock = 0;
  let runs = 0;
  const share = shareRecentResults<number>(60_000, 10, () => clock, 0);
  expect(await share("a", async () => ++runs)).toBe(1);
  clock = 60_000;
  expect(await share("a", async () => ++runs)).toBe(2);
});
