import { expect, test } from "bun:test";
import type { Source } from "@sti/core";
import { exampleSource } from "@sti/testing";
import type { SyncOutcome, SyncRunner } from "./create-sync-runner.ts";
import { describeSyncOutcome, runSyncCommand } from "./run-sync-command.ts";

const other: Source = { ...exampleSource, id: "other" };

function fakeRunner(result: (s: Source) => SyncOutcome): SyncRunner & { ran: string[] } {
  const ran: string[] = [];
  const runSource = async (s: Source) => {
    ran.push(s.id);
    return result(s);
  };
  return {
    ran,
    runSource,
    runSources: async (sources) => Promise.all(sources.map(runSource)),
  };
}

const ok = (s: Source): SyncOutcome => ({
  sourceId: s.id,
  result: "succeeded",
  records: { inserted: 2, updated: 1, unchanged: 0 },
  requests: 1,
});

test("runs every Source and exits 0 when all succeed", async () => {
  const runner = fakeRunner(ok);
  const lines: string[] = [];
  const code = await runSyncCommand({
    args: [],
    sources: [exampleSource, other],
    runner,
    print: (l) => lines.push(l),
  });
  expect(code).toBe(0);
  expect(runner.ran).toEqual(["example", "other"]);
  expect(lines).toEqual([
    "example: ok, 2 new, 1 changed, 0 unchanged",
    "other: ok, 2 new, 1 changed, 0 unchanged",
  ]);
});

test("an ID ending in * runs every Source it starts", async () => {
  const runner = fakeRunner(ok);
  const feedA: Source = { ...exampleSource, id: "feed:a.example.org/rss" };
  const feedB: Source = { ...exampleSource, id: "feed:b.example.org/atom" };
  const code = await runSyncCommand({
    args: ["feed:*"],
    sources: [exampleSource, feedA, feedB],
    runner,
    print: () => {},
  });
  expect(code).toBe(0);
  expect(runner.ran).toEqual([feedA.id, feedB.id]);
});

test("runs only the named Source", async () => {
  const runner = fakeRunner(ok);
  await runSyncCommand({
    args: ["other"],
    sources: [exampleSource, other],
    runner,
    print: () => {},
  });
  expect(runner.ran).toEqual(["other"]);
});

test("exits 1 when a Sync fails and 2 for an unknown Source", async () => {
  const failing = fakeRunner((s) => ({
    sourceId: s.id,
    result: "failed",
    error: "x answered 500",
    records: { inserted: 0, updated: 0, unchanged: 0 },
    requests: 1,
  }));
  const lines: string[] = [];
  const print = (l: string) => lines.push(l);
  expect(await runSyncCommand({ args: [], sources: [other], runner: failing, print })).toBe(1);
  expect(await runSyncCommand({ args: ["nvd"], sources: [other], runner: failing, print })).toBe(2);
  expect(lines).toEqual([
    "other: FAILED, x answered 500",
    'Unknown Source "nvd". Known Sources: other',
  ]);
});

test("says so when no Sources are registered", async () => {
  const lines: string[] = [];
  const code = await runSyncCommand({
    args: [],
    sources: [],
    runner: fakeRunner(ok),
    print: (l) => lines.push(l),
  });
  expect(code).toBe(0);
  expect(lines[0]).toContain("No Sources are registered yet");
  expect(
    await runSyncCommand({ args: ["osv"], sources: [], runner: fakeRunner(ok), print: () => {} }),
  ).toBe(2);
});

test("describes skipped Syncs", () => {
  expect(describeSyncOutcome({ sourceId: "w", result: "needs-key" })).toBe(
    "w: skipped, needs an API key",
  );
  expect(describeSyncOutcome({ sourceId: "w", result: "already-running" })).toBe(
    "w: skipped, already being synced",
  );
});

test("rebuilds Advisories after the Syncs and prints the result", async () => {
  const lines: string[] = [];
  let given: readonly SyncOutcome[] = [];
  const code = await runSyncCommand({
    args: [],
    sources: [exampleSource],
    runner: fakeRunner(ok),
    print: (l) => lines.push(l),
    rebuildAdvisories: async (outcomes) => {
      given = outcomes;
      return "Advisories: 2 new";
    },
  });
  expect(code).toBe(0);
  expect(given.map((o) => o.sourceId)).toEqual(["example"]);
  expect(lines.at(-1)).toBe("Advisories: 2 new");
});

test("a failed rebuild prints only the error name and exits 1", async () => {
  const lines: string[] = [];
  const code = await runSyncCommand({
    args: [],
    sources: [exampleSource],
    runner: fakeRunner(ok),
    print: (l) => lines.push(l),
    rebuildAdvisories: async () => {
      throw new RangeError("record text");
    },
  });
  expect(code).toBe(1);
  expect(lines.at(-1)).toBe("Rebuilding Advisories FAILED (RangeError)");
});

test("prints nothing more when there was nothing to rebuild", async () => {
  const lines: string[] = [];
  await runSyncCommand({
    args: [],
    sources: [exampleSource],
    runner: fakeRunner(ok),
    print: (l) => lines.push(l),
    rebuildAdvisories: async () => undefined,
  });
  expect(lines).toHaveLength(1);
});

test("passes the stop signal to the Syncs and skips the rebuild once stopped", async () => {
  const stopping = new AbortController();
  let given: AbortSignal | undefined;
  const runner: SyncRunner = {
    runSource: async (s) => ok(s),
    runSources: async (sources, options) => {
      given = options?.signal;
      stopping.abort(); // Ctrl-C while the Syncs run
      return sources.map(ok);
    },
  };
  let rebuilt = false;
  const lines: string[] = [];
  const code = await runSyncCommand({
    args: [],
    sources: [exampleSource],
    runner,
    print: (l) => lines.push(l),
    signal: stopping.signal,
    rebuildAdvisories: async () => {
      rebuilt = true;
      return "Advisories: 2 new";
    },
  });
  expect(given).toBe(stopping.signal);
  expect(rebuilt).toBe(false);
  expect(code).toBe(1);
  expect(lines.at(-1)).toContain("Stopped before rebuilding Advisories");
});

test("does not start any Sync when stopped before the run begins", async () => {
  const stopping = new AbortController();
  stopping.abort();
  const runner = fakeRunner(ok);
  const lines: string[] = [];
  const code = await runSyncCommand({
    args: [],
    sources: [exampleSource],
    runner,
    print: (l) => lines.push(l),
    signal: stopping.signal,
  });
  expect(code).toBe(1);
  expect(runner.ran).toEqual([]);
  expect(lines).toEqual(["Stopped before any Sync started."]);
  expect(describeSyncOutcome({ sourceId: "q", result: "not-started" })).toBe(
    "q: not started, the run was stopped",
  );
});
