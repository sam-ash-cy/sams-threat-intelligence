import { expect, test } from "bun:test";
import {
  cveListSource,
  githubAdvisoriesSource,
  mispGalaxySource,
  mitreAttackSource,
  nvdSource,
  osvSource,
  type Source,
  wordfenceSource,
} from "@sti/core";
import { captureLogMessages, exampleSource } from "@sti/testing";
import type { SyncOutcome } from "./create-sync-runner.ts";
import { type ScheduleTimers, startSyncSchedule } from "./start-sync-schedule.ts";

/** Timers that fire only when the test says so. */
function manualTimers() {
  let next = 1;
  const pending = new Map<number, { callback: () => void; ms: number }>();
  const timers: ScheduleTimers = {
    setTimeout: (callback, ms) => {
      const handle = next++;
      pending.set(handle, { callback, ms });
      return handle;
    },
    clearTimeout: (handle) => {
      pending.delete(handle as number);
    },
  };
  const fireAll = () => {
    const due = [...pending.entries()];
    pending.clear();
    for (const [, timer] of due) timer.callback();
  };
  return { timers, pending, fireAll };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const source = (id: string, syncIntervalMinutes?: number): Source => ({
  ...exampleSource,
  id,
  ...(syncIntervalMinutes === undefined ? {} : { syncIntervalMinutes }),
});

test("runs each Source on its own timer, first runs spaced out, timed from the end of its last run", async () => {
  const { timers, pending, fireAll } = manualTimers();
  const ran: string[] = [];
  const schedule = startSyncSchedule({
    sources: [source("a"), source("b", 5)],
    runSource: async (s) => {
      ran.push(s.id);
      return { sourceId: s.id, result: "needs-key" } satisfies SyncOutcome;
    },
    defaultIntervalMinutes: 60,
    firstRunDelayMs: 1_000,
    timers,
  });
  expect([...pending.values()].map((t) => t.ms)).toEqual([1_000, 1_250]);
  fireAll();
  await settle();
  expect(ran).toEqual(["a", "b"]);
  expect([...pending.values()].map((t) => t.ms).sort((x, y) => x - y)).toEqual([
    5 * 60_000,
    60 * 60_000,
  ]);
  await schedule.stop();
  expect(pending.size).toBe(0);
});

test("never passes setTimeout a delay long enough to overflow", async () => {
  const { timers, pending, fireAll } = manualTimers();
  const schedule = startSyncSchedule({
    sources: [source("monthly", 43_200)],
    runSource: async (s) => ({ sourceId: s.id, result: "needs-key" }),
    defaultIntervalMinutes: 60,
    timers,
  });
  fireAll();
  await settle();
  expect([...pending.values()].map((t) => t.ms)).toEqual([2 ** 31 - 1]);
  await schedule.stop();
});

test("a Sync that throws is logged and the Source stays scheduled", async () => {
  const { timers, pending, fireAll } = manualTimers();
  const { logger, messages: lines } = captureLogMessages();
  const schedule = startSyncSchedule({
    sources: [source("a")],
    runSource: async () => {
      throw new TypeError("db down");
    },
    defaultIntervalMinutes: 1,
    timers,
    log: logger,
  });
  fireAll();
  await settle();
  expect(lines).toContain("a: Sync failed (TypeError)");
  expect(pending.size).toBe(1);
  await schedule.stop();
});

test("stop waits for a Sync in progress and schedules nothing after it", async () => {
  const { timers, pending, fireAll } = manualTimers();
  let finish: () => void = () => {};
  const schedule = startSyncSchedule({
    sources: [source("a")],
    runSource: () =>
      new Promise<SyncOutcome>((resolve) => {
        finish = () => resolve({ sourceId: "a", result: "already-running" });
      }),
    defaultIntervalMinutes: 1,
    timers,
  });
  fireAll();
  let stopped = false;
  const stopping = schedule.stop().then(() => {
    stopped = true;
  });
  await settle();
  expect(stopped).toBeFalse();
  finish();
  await stopping;
  expect(pending.size).toBe(0);
});

test("stop asks a running Sync to stop, and gives up waiting after the timeout", async () => {
  let signal: AbortSignal | undefined;
  const schedule = startSyncSchedule({
    sources: [source("stuck")],
    // Never finishes, like a Sync waiting out a long Retry-After.
    runSource: (_, options) => {
      signal = options.signal;
      return new Promise<SyncOutcome>(() => {});
    },
    defaultIntervalMinutes: 1,
    firstRunDelayMs: 0,
    stopTimeoutMs: 20,
  });
  await Bun.sleep(5);
  await schedule.stop();
  expect(signal?.aborted).toBeTrue();
});

test("with no Sources it schedules nothing and works with real timers", async () => {
  const schedule = startSyncSchedule({
    sources: [],
    runSource: async () => ({ sourceId: "x", result: "needs-key" }),
    defaultIntervalMinutes: 60,
  });
  await schedule.stop();
});

/** Starts every Source's timer at once; `finish` ends one running Sync. */
function startAllAtOnce(sources: readonly Source[]) {
  const { timers, pending, fireAll } = manualTimers();
  const running = new Map<string, () => void>();
  const started: string[] = [];
  const schedule = startSyncSchedule({
    sources,
    runSource: (s) =>
      new Promise<SyncOutcome>((resolve) => {
        started.push(s.id);
        running.set(s.id, () => {
          running.delete(s.id);
          resolve({ sourceId: s.id, result: "needs-key" });
        });
      }),
    defaultIntervalMinutes: 60,
    timers,
  });
  fireAll();
  const finish = async (id: string) => {
    running.get(id)?.();
    await settle();
  };
  return { schedule, running, started, pending, finish };
}

const onHost = (id: string, host = `${id}.example`): Source => ({
  ...source(id),
  allowedHosts: [host],
});

test("at most four Sources run together, and the next starts when one ends", async () => {
  const run = startAllAtOnce(["a", "b", "c", "d", "e", "f"].map((id) => onHost(id)));
  expect([...run.running.keys()]).toEqual(["a", "b", "c", "d"]);
  await run.finish("b");
  expect([...run.running.keys()]).toEqual(["a", "c", "d", "e"]);
  for (const id of ["a", "c", "d", "e", "f"]) await run.finish(id);
  expect(run.started).toEqual(["a", "b", "c", "d", "e", "f"]);
  // Every one is timed again, from its own end.
  expect(run.pending.size).toBe(6);
  await run.schedule.stop();
});

test("two Sources on one host never run together, and others pass the one that waits", async () => {
  const run = startAllAtOnce([
    onHost("a", "shared.example"),
    onHost("b", "shared.example"),
    onHost("c"),
  ]);
  expect([...run.running.keys()]).toEqual(["a", "c"]);
  await run.finish("a");
  expect([...run.running.keys()]).toEqual(["c", "b"]);
  await run.finish("b");
  await run.finish("c");
  await run.schedule.stop();
});

test("bulk exports leave places for the short ones, and NVD and GitHub Advisories hold none", async () => {
  const run = startAllAtOnce([
    nvdSource,
    githubAdvisoriesSource,
    cveListSource,
    osvSource,
    wordfenceSource,
    onHost("a"),
    onHost("b"),
  ]);
  const together = ["nvd", "github-advisories", "cve-list", "osv", "a", "b"];
  expect([...run.running.keys()]).toEqual(together);
  await run.finish("a");
  expect(run.running.has("wordfence")).toBeFalse();
  await run.finish("osv");
  expect(run.running.has("wordfence")).toBeTrue();
  for (const id of [...together, "wordfence"]) await run.finish(id);
  await run.schedule.stop();
});

test("a long CVE List Sync does not hold up the small Sources on GitHub's hosts", async () => {
  const run = startAllAtOnce([cveListSource, mitreAttackSource, mispGalaxySource]);
  // ATT&CK and MISP still take turns on their host.
  expect([...run.running.keys()]).toEqual(["cve-list", "mitre-attack"]);
  for (const id of ["mitre-attack", "misp-galaxy", "cve-list"]) await run.finish(id);
  await run.schedule.stop();
});

test("stop drops the Sources still waiting for their turn", async () => {
  const run = startAllAtOnce([onHost("a", "shared.example"), onHost("b", "shared.example")]);
  const stopping = run.schedule.stop();
  await run.finish("a");
  await stopping;
  expect(run.started).toEqual(["a"]);
  expect(run.pending.size).toBe(0);
});

test("a Sync asked for waits for a place, goes first, and replaces its own timed run", async () => {
  const run = startAllAtOnce(["a", "b", "c", "d", "e", "f"].map((id) => onHost(id)));
  expect([...run.running.keys()]).toEqual(["a", "b", "c", "d"]);
  // Read afresh from the Catalog, so not the same object as the scheduled one.
  const asked = run.schedule.runNow(onHost("f"));
  expect(asked.queued).toBeTrue();
  expect([...run.schedule.askedRuns()]).toEqual([["f", "waiting"]]);
  // Asked for twice, it still runs once.
  expect(run.schedule.runNow(onHost("f")).done).toBe(asked.done);
  await run.finish("a");
  expect([...run.running.keys()]).toEqual(["b", "c", "d", "f"]);
  expect([...run.schedule.askedRuns()]).toEqual([["f", "running"]]);
  await run.finish("f");
  expect((await asked.done).sourceId).toBe("f");
  expect(run.schedule.askedRuns().size).toBe(0);
  for (const id of ["b", "c", "d", "e"]) await run.finish(id);
  expect(run.started).toEqual(["a", "b", "c", "d", "f", "e"]);
  // Each Source has one next run.
  expect(run.pending.size).toBe(6);
  await run.schedule.stop();
});

test("a Source asked for while it runs goes again after, and is timed once", async () => {
  const run = startAllAtOnce([onHost("a")]);
  expect(run.schedule.runNow(onHost("a")).queued).toBeTrue();
  await run.finish("a");
  expect(run.started).toEqual(["a", "a"]);
  expect(run.pending.size).toBe(0);
  await run.finish("a");
  expect(run.pending.size).toBe(1);
  await run.schedule.stop();
});

test("a Source off the schedule runs once at once, and stop answers those still waiting", async () => {
  const run = startAllAtOnce([]);
  expect(run.schedule.runNow(onHost("a", "shared.example")).queued).toBeFalse();
  const waiting = run.schedule.runNow(onHost("b", "shared.example"));
  expect(waiting.queued).toBeTrue();
  const stopping = run.schedule.stop();
  expect(await waiting.done).toEqual({ sourceId: "b", result: "not-started" });
  await run.finish("a");
  await stopping;
  expect(run.started).toEqual(["a"]);
  expect(run.pending.size).toBe(0);
  const late = run.schedule.runNow(onHost("c"));
  expect(await late.done).toEqual({ sourceId: "c", result: "not-started" });
});
