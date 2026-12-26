import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Secret, type Source, type SyncClock } from "@sti/core";
import {
  acquireSyncLease,
  type Database,
  type DbHandle,
  loadCatalog,
  openDb,
  readSourceSkips,
  schema,
} from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import {
  aCatalog,
  aProduct,
  captureLogMessages,
  createFakeFetch,
  EXAMPLE_SOURCE_HOST,
  exampleChangesUrl,
  exampleSource,
  type FakeRoute,
  fakeResolveHostAddresses,
  jsonResponse,
  pkg,
  readExampleFixture,
} from "@sti/testing";
import { SQL } from "bun";
import { eq, sql } from "drizzle-orm";
import { createSyncRunner, groupBySharedHost, type SyncRunnerDeps } from "./create-sync-runner.ts";

const NOW = new Date("2026-12-19T12:00:00Z");
const FIRST_SINCE = "2025-12-19T12:00:00.000Z"; // 365 days before NOW
const LATER_SINCE = "2026-12-05T16:45:00Z"; // newest `modified` in the first Sync

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

beforeEach(async () => {
  await db.execute(sql`TRUNCATE sources, products, categories RESTART IDENTITY CASCADE`);
});

const fixture = async (name: string) => jsonResponse(await readExampleFixture(name));
const firstSyncRoutes = async (): Promise<Record<string, FakeRoute>> => ({
  [exampleChangesUrl(FIRST_SINCE, 1)]: await fixture("changes-page-1.json"),
  [exampleChangesUrl(FIRST_SINCE, 2)]: await fixture("changes-page-2.json"),
});

function clockAt(start: Date): SyncClock & { advance(ms: number): void } {
  let time = start.getTime();
  return {
    now: () => new Date(time),
    sleep: async (ms) => {
      time += ms;
    },
    advance: (ms) => {
      time += ms;
    },
  };
}

function runnerFor(routes: Record<string, FakeRoute>, overrides: Partial<SyncRunnerDeps> = {}) {
  const { fetch, calls } = createFakeFetch(routes);
  const { logger, messages: lines } = captureLogMessages();
  const runner = createSyncRunner({
    db,
    fetch,
    resolveHostAddresses: fakeResolveHostAddresses(),
    clock: clockAt(NOW),
    keys: new Map(),
    settings: { timeoutMs: 200, retry: { maxRetries: 1, baseDelayMs: 10, maxRetryWaitMs: 1_000 } },
    log: logger,
    ...overrides,
  });
  return { runner, calls, lines };
}

const cursorRow = async (sourceId = "example", on: Database = db) =>
  (await on.select().from(schema.syncCursors).where(eq(schema.syncCursors.sourceId, sourceId)))[0];
const recordRows = async (on: Database = db) =>
  on.select().from(schema.sourceRecords).orderBy(schema.sourceRecords.externalId);

describe("a Sync of the example Source, end to end", () => {
  test("stores every record, saves the cursor and marks the Source working", async () => {
    const { runner, calls } = runnerFor(await firstSyncRoutes());
    const outcome = await runner.runSource(exampleSource);

    expect(outcome).toEqual({
      sourceId: "example",
      result: "succeeded",
      records: { inserted: 3, updated: 0, unchanged: 0 },
      requests: 2,
    });
    const records = await recordRows();
    expect(records.map((r) => r.externalId)).toEqual([
      "EXA-2026-0001",
      "EXA-2026-0002",
      "EXA-2026-0003",
    ]);
    expect(records[0]?.payload).toMatchObject({ id: "EXA-2026-0001", aliases: ["CVE-2026-10001"] });
    expect(records[2]?.modifiedAt).toEqual(new Date("2026-12-05T16:45:00Z"));
    expect(records[0]?.contentHash).toMatch(/^[0-9a-f]{64}$/);

    const cursor = await cursorRow();
    expect(cursor).toMatchObject({
      cursor: { since: LATER_SINCE },
      status: "working",
      lastSuccessAt: NOW,
      lastAttemptAt: NOW,
      lastError: null,
      lockedUntil: null,
      lockToken: null,
    });
    const [source] = await db.select().from(schema.sources);
    expect(source).toMatchObject({ id: "example", route: "aggregator" });
    // Every request carried our generic User-Agent, never a person's details.
    expect(calls.every((c) => c.headers.get("user-agent")?.startsWith("sti-sync/"))).toBeTrue();
  });

  test("the next Sync asks from the saved cursor and updates only what changed", async () => {
    await runnerFor(await firstSyncRoutes()).runner.runSource(exampleSource);
    const before = await recordRows();

    const { runner, calls } = runnerFor({
      [exampleChangesUrl(LATER_SINCE, 1)]: await fixture("changes-since-2026-12-05.json"),
    });
    const outcome = await runner.runSource(exampleSource);
    expect(outcome).toMatchObject({ result: "succeeded", records: { inserted: 0, updated: 1 } });
    expect(calls.map((c) => c.url)).toEqual([exampleChangesUrl(LATER_SINCE, 1)]);

    const after = await recordRows();
    expect(after).toHaveLength(3);
    const changed = after.find((r) => r.externalId === "EXA-2026-0002");
    expect(changed?.payload).toMatchObject({ aliases: ["CVE-2026-10002"] });
    // Row IDs stay stable across Syncs, so later Advisory links survive.
    expect(after.map((r) => r.id)).toEqual(before.map((r) => r.id));
    expect((await cursorRow())?.cursor).toEqual({ since: "2026-12-06T07:15:00Z" });
  });

  test("storing is idempotent: the same records again count as unchanged", async () => {
    const routes = await firstSyncRoutes();
    await runnerFor(routes).runner.runSource(exampleSource);
    // Reset the cursor so the same pages are fetched again.
    await db.update(schema.syncCursors).set({ cursor: null });
    const outcome = await runnerFor(routes).runner.runSource(exampleSource);
    expect(outcome).toMatchObject({ records: { inserted: 0, updated: 0, unchanged: 3 } });
    expect(await recordRows()).toHaveLength(3);
  });

  test("small batches give the same result and renew the lease as they go", async () => {
    const { runner } = runnerFor(await firstSyncRoutes(), { settings: { batchSize: 1 } });
    expect(await runner.runSource(exampleSource)).toMatchObject({
      records: { inserted: 3, updated: 0, unchanged: 0 },
    });
  });

  test("reads the Catalog's Identifiers only when the Source asks", async () => {
    await loadCatalog(
      db,
      aCatalog()
        .withProduct(
          aProduct().named("Widgets").withIdentifier(pkg("Packagist", "example/widgets")),
        )
        .build(),
    );
    let seen: unknown;
    const spy: Source = {
      ...exampleSource,
      id: "spy",
      async *sync({ readIdentifiers }) {
        seen = await readIdentifiers();
        yield* [];
        return undefined;
      },
    };
    const select = spyOn(db, "selectDistinct");
    try {
      const reads = async (source: Source) => {
        select.mockClear();
        await runnerFor({}).runner.runSource(source);
        return select.mock.calls.length;
      };
      const unasked = await reads({
        ...spy,
        async *sync() {
          yield* [];
          return undefined;
        },
      });
      expect(await reads(spy)).toBe(unasked + 1);
    } finally {
      select.mockRestore();
    }
    expect(seen).toEqual([{ kind: "package", ecosystem: "Packagist", name: "example/widgets" }]);
  });

  test("logs what a Source notes it left out, under the Source's ID", async () => {
    const noting: Source = {
      ...exampleSource,
      id: "noting",
      async *sync({ note }) {
        note?.("skipped 2026-12-18, too large to download");
        yield* [];
        return undefined;
      },
    };
    const { runner, lines } = runnerFor({});
    expect(await runner.runSource(noting)).toMatchObject({ result: "succeeded" });
    expect(lines).toContain("noting: skipped 2026-12-18, too large to download");
  });

  test("stores what a Source records as skipped, and refuses a skip that is not plain text", async () => {
    const skipping: Source = {
      ...exampleSource,
      id: "skipping",
      async *sync({ recordSkip }) {
        recordSkip?.({ kind: "gap", key: "2026-12-18", reason: "too-large" });
        recordSkip?.({ kind: "skipped-record", key: "EXA-1", reason: "line\nbreak" });
        yield* [];
        return undefined;
      },
    };
    const { runner, lines } = runnerFor({});
    expect(await runner.runSource(skipping)).toMatchObject({ result: "succeeded" });
    expect(await readSourceSkips(db, "skipping")).toEqual([
      { kind: "gap", key: "2026-12-18", reason: "too-large", firstSeenAt: NOW, lastSeenAt: NOW },
    ]);
    expect(lines).toContain("skipping: left out a skip it could not record");
  });

  test("keeps skips recorded before a Sync fails", async () => {
    const failing: Source = {
      ...exampleSource,
      id: "failing",
      async *sync({ recordSkip }) {
        recordSkip?.({ kind: "skipped-record", key: "EXA-2", reason: "unreadable" });
        yield* [];
        throw new Error("boom");
      },
    };
    expect(await runnerFor({}).runner.runSource(failing)).toMatchObject({ result: "failed" });
    expect((await readSourceSkips(db, "failing")).map((s) => s.key)).toEqual(["EXA-2"]);
  });
});

describe("failures", () => {
  test("a page failing midway keeps stored records but does not move the cursor", async () => {
    await runnerFor(await firstSyncRoutes()).runner.runSource(exampleSource);
    const savedCursor = (await cursorRow())?.cursor;

    const { runner } = runnerFor({
      [exampleChangesUrl(LATER_SINCE, 1)]: jsonResponse({
        items: [
          {
            id: "EXA-2026-0004",
            aliases: [],
            summary: "new",
            package: { ecosystem: "npm", name: "x" },
            published: "2026-12-07T00:00:00Z",
            modified: "2026-12-07T00:00:00Z",
          },
        ],
        next_page: 2,
      }),
      [exampleChangesUrl(LATER_SINCE, 2)]: new Response("down", { status: 500 }),
    });
    const outcome = await runner.runSource(exampleSource);
    expect(outcome).toMatchObject({
      result: "failed",
      error: `${EXAMPLE_SOURCE_HOST}/v1/changes answered 500`,
    });

    const cursor = await cursorRow();
    expect(cursor?.cursor).toEqual(savedCursor);
    expect(cursor?.status).toBe("failing");
    expect(cursor?.lastError).toBe(`${EXAMPLE_SOURCE_HOST}/v1/changes answered 500`);
    expect(cursor?.lastSuccessAt).toEqual(NOW);
    expect(cursor?.lockToken).toBeNull();
    // Page 1's record was kept; the next Sync fetches it again harmlessly.
    expect((await recordRows()).map((r) => r.externalId)).toContain("EXA-2026-0004");
  });

  test("a response of the wrong shape fails without storing anything", async () => {
    const { runner } = runnerFor({
      [exampleChangesUrl(FIRST_SINCE, 1)]: jsonResponse({ items: [{ id: 5 }], next_page: null }),
    });
    const outcome = await runner.runSource(exampleSource);
    expect(outcome).toMatchObject({
      result: "failed",
      error: "The response did not have the shape this Source expects",
    });
    expect(await recordRows()).toHaveLength(0);
    expect((await cursorRow())?.cursor).toBeNull();
  });

  test("a timeout fails the Sync after retrying", async () => {
    const hang: FakeRoute = (call) =>
      new Promise((_, reject) => call.signal?.addEventListener("abort", () => reject(new Error())));
    const { runner, calls } = runnerFor({ [exampleChangesUrl(FIRST_SINCE, 1)]: hang });
    const outcome = await runner.runSource(exampleSource);
    expect(outcome).toMatchObject({ result: "failed", requests: 2 });
    expect(calls).toHaveLength(2);
    expect((await cursorRow())?.lastError).toContain("within 200 ms");
  });

  test("a 429 with Retry-After is waited out, then the Sync succeeds", async () => {
    const routes = await firstSyncRoutes();
    const page1 = routes[exampleChangesUrl(FIRST_SINCE, 1)] as Response;
    routes[exampleChangesUrl(FIRST_SINCE, 1)] = [
      new Response(null, { status: 429, headers: { "retry-after": "1" } }),
      page1,
    ];
    const { runner, calls } = runnerFor(routes);
    expect(await runner.runSource(exampleSource)).toMatchObject({ result: "succeeded" });
    expect(calls).toHaveLength(3);
  });

  test("a redirect to a private address is refused and recorded", async () => {
    const { runner, calls } = runnerFor(
      {
        [exampleChangesUrl(FIRST_SINCE, 1)]: new Response(null, {
          status: 302,
          headers: { location: `https://${EXAMPLE_SOURCE_HOST}/internal` },
        }),
      },
      {
        resolveHostAddresses: (() => {
          let first = true;
          // DNS rebinding: public on the first lookup, metadata on the second.
          return async () => {
            const answer = first ? ["93.184.215.14"] : ["169.254.169.254"];
            first = false;
            return answer;
          };
        })(),
      },
    );
    const outcome = await runner.runSource(exampleSource);
    expect(outcome).toMatchObject({ result: "failed" });
    expect((await cursorRow())?.lastError).toContain("private or local address");
    expect(calls).toHaveLength(1);
  });

  test("an oversized response fails the Sync", async () => {
    const { runner } = runnerFor(
      { [exampleChangesUrl(FIRST_SINCE, 1)]: new Response("x".repeat(2_000)) },
      { settings: { maxBodyBytes: 1_000 } },
    );
    expect(await runner.runSource(exampleSource)).toMatchObject({
      result: "failed",
      error: `Response from ${EXAMPLE_SOURCE_HOST}/v1/changes is larger than 1000 bytes`,
    });
  });

  test("a draft for another Source fails the Sync", async () => {
    const liar: Source = {
      ...exampleSource,
      id: "liar",
      async *sync() {
        yield { sourceId: "osv", externalId: "x", payload: {}, modifiedAt: null };
        return undefined;
      },
    };
    const outcome = await runnerFor({}).runner.runSource(liar);
    expect(outcome).toMatchObject({ result: "failed" });
    expect(await recordRows()).toHaveLength(0);
  });

  test("an unexpected error is recorded by name only, with the key redacted", async () => {
    const key = new Secret("secret-key-value");
    const leaky: Source = {
      ...exampleSource,
      id: "leaky",
      // biome-ignore lint/correctness/useYield: fails before yielding anything
      async *sync() {
        throw new Error("upstream said secret-key-value <script>");
      },
    };
    const outcome = await runnerFor({}, { keys: new Map([["leaky", key]]) }).runner.runSource(
      leaky,
    );
    expect(outcome).toMatchObject({ result: "failed", error: "Unexpected error (Error)" });
    expect(JSON.stringify(await cursorRow("leaky"))).not.toContain("secret-key-value");
  });

  test("one failing Source does not stop the others", async () => {
    const broken: Source = {
      ...exampleSource,
      id: "broken",
      // biome-ignore lint/correctness/useYield: fails before yielding anything
      async *sync() {
        throw new Error("boom");
      },
    };
    const invalid = { ...exampleSource, id: "bad id!" } as Source;
    const { runner } = runnerFor(await firstSyncRoutes());
    const outcomes = await runner.runSources([broken, invalid, exampleSource]);
    expect(outcomes.map((o) => [o.sourceId, o.result])).toEqual([
      ["broken", "failed"],
      ["bad id!", "failed"],
      ["example", "succeeded"],
    ]);
    expect((await cursorRow("broken"))?.status).toBe("failing");
    expect((await cursorRow("example"))?.status).toBe("working");
  });
});

describe("several Sources at once", () => {
  // A Source that fetches nothing and notes how many Syncs, and Syncs per host, overlap.
  function overlapTracker() {
    const running: string[] = [];
    let most = 0;
    let mostOnOneHost = 0;
    const source = (id: string, host: string, waitMs = 5): Source => ({
      ...exampleSource,
      id,
      allowedHosts: [host],
      async *sync() {
        running.push(host);
        most = Math.max(most, running.length);
        mostOnOneHost = Math.max(mostOnOneHost, running.filter((h) => h === host).length);
        await Bun.sleep(waitMs);
        running.splice(running.indexOf(host), 1);
        return undefined;
      },
    });
    return { source, most: () => most, mostOnOneHost: () => mostOnOneHost };
  }

  test("runs at most `concurrency` Sources at once, and returns outcomes in input order", async () => {
    const t = overlapTracker();
    // The first Sources take longest, so they finish last.
    const sources = [30, 25, 20, 15, 10, 5].map((ms, i) => t.source(`s${i}`, `h${i}.test`, ms));
    const { runner } = runnerFor({}, { settings: { concurrency: 2 } });
    const outcomes = await runner.runSources(sources);
    expect(t.most()).toBe(2);
    expect(outcomes.map((o) => [o.sourceId, o.result])).toEqual(
      sources.map((s) => [s.id, "succeeded"]),
    );
  });

  test("Sources that share a host never run at the same time", async () => {
    const t = overlapTracker();
    const sources = [
      t.source("a1", "shared.test"),
      t.source("b", "other.test"),
      t.source("a2", "shared.test"),
      t.source("a3", "shared.test"),
    ];
    const outcomes = await runnerFor({}).runner.runSources(sources);
    expect(t.mostOnOneHost()).toBe(1);
    expect(t.most()).toBe(2);
    expect(outcomes.map((o) => o.result)).toEqual(Array(4).fill("succeeded"));
  });

  test("a failing Source among concurrent ones fails alone", async () => {
    const t = overlapTracker();
    const broken: Source = {
      ...t.source("broken", "broken.test"),
      // biome-ignore lint/correctness/useYield: fails before yielding anything
      async *sync() {
        await Bun.sleep(1);
        throw new Error("boom");
      },
    };
    const outcomes = await runnerFor({}).runner.runSources([
      t.source("a", "a.test"),
      broken,
      t.source("b", "b.test"),
    ]);
    expect(outcomes.map((o) => [o.sourceId, o.result])).toEqual([
      ["a", "succeeded"],
      ["broken", "failed"],
      ["b", "succeeded"],
    ]);
  });

  test("groups Sources that share a host, even through a third Source", () => {
    const at = (...allowedHosts: string[]) => ({ ...exampleSource, allowedHosts });
    expect(
      groupBySharedHost([at("a"), at("b"), at("c"), at("b", "a"), at("d", "c"), at("e")]),
    ).toEqual([[0, 1, 3], [2, 4], [5]]);
  });

  test("a long Sync logs its progress, with counts only", async () => {
    const clock = clockAt(NOW);
    const slow = (response: Response) => () => {
      clock.advance(20_000);
      return response;
    };
    const { runner, lines } = runnerFor(
      {
        [exampleChangesUrl(FIRST_SINCE, 1)]: slow(await fixture("changes-page-1.json")),
        [exampleChangesUrl(FIRST_SINCE, 2)]: slow(await fixture("changes-page-2.json")),
      },
      { clock, settings: { progressEveryMs: 30_000 } },
    );
    await runner.runSource(exampleSource);
    expect(lines.filter((l) => l.includes("running"))).toEqual([
      "example: running, 2 requests, 0 records stored, 40 s",
    ]);
  });
});

describe("keys", () => {
  const keyed: Source = {
    ...exampleSource,
    id: "keyed",
    key: "required",
    keyPlacement: { header: "x-api-key" },
  };

  test("a Source that requires a missing key is marked needs-key and never fetched", async () => {
    const { runner, calls } = runnerFor({});
    expect(await runner.runSource(keyed)).toEqual({ sourceId: "keyed", result: "needs-key" });
    expect(calls).toHaveLength(0);
    expect(await cursorRow("keyed")).toMatchObject({ status: "needs-key", lastAttemptAt: NOW });
  });

  test("a configured key is sent in the Source's header", async () => {
    const { runner, calls } = runnerFor(await firstSyncRoutes(), {
      keys: new Map([["example", new Secret("k-1")]]),
    });
    expect(await runner.runSource(exampleSource)).toMatchObject({ result: "succeeded" });
    expect(calls[0]?.headers.get("x-api-key")).toBe("k-1");
  });

  test("an optional key may be missing", async () => {
    const { runner, calls } = runnerFor(await firstSyncRoutes());
    expect(await runner.runSource(exampleSource)).toMatchObject({ result: "succeeded" });
    expect(calls[0]?.headers.get("x-api-key")).toBeNull();
  });

  test("a key that raises the limit gives the faster limit, and none the slower", async () => {
    const throttled: Source = {
      ...exampleSource,
      rateLimit: { requests: 1, perSeconds: 60 },
      rateLimitWithKey: { requests: 10, perSeconds: 1 },
    };
    const elapsed = async (keys: Map<string, Secret>) => {
      await db.execute(sql`TRUNCATE sources RESTART IDENTITY CASCADE`);
      const clock = clockAt(NOW);
      const { runner } = runnerFor(await firstSyncRoutes(), { keys, clock });
      expect(await runner.runSource(throttled)).toMatchObject({ result: "succeeded" });
      return clock.now().getTime() - NOW.getTime();
    };
    expect(await elapsed(new Map())).toBe(60_000);
    expect(await elapsed(new Map([["example", new Secret("k")]]))).toBe(0);
  });
});

describe("overlapping runs", () => {
  test("a second run while the first holds the lease is skipped", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const slow: Source = {
      ...exampleSource,
      id: "slow",
      async *sync() {
        await gate;
        yield { sourceId: "slow", externalId: "one", payload: { n: 1 }, modifiedAt: null };
        return { done: true };
      },
    };
    const { runner } = runnerFor({});
    const first = runner.runSource(slow);
    await Bun.sleep(20);
    expect(await runner.runSource(slow)).toEqual({ sourceId: "slow", result: "already-running" });
    release();
    expect(await first).toMatchObject({ result: "succeeded" });
    expect((await runner.runSource(slow)).result).toBe("succeeded");
  });

  test("an expired lease, left by a crashed run, is taken over", async () => {
    await runnerFor({}).runner.runSource({
      ...exampleSource,
      id: "crashy",
      async *sync() {
        yield* [];
        return undefined;
      },
    });
    await db
      .update(schema.syncCursors)
      .set({ lockToken: "crashed", lockedUntil: new Date(NOW.getTime() - 1) })
      .where(eq(schema.syncCursors.sourceId, "crashy"));
    const outcome = await runnerFor({}).runner.runSource({
      ...exampleSource,
      id: "crashy",
      async *sync() {
        yield* [];
        return undefined;
      },
    });
    expect(outcome.result).toBe("succeeded");
  });

  test("a run that outlives its lease saves nothing", async () => {
    const clock = clockAt(NOW);
    const overrun: Source = {
      ...exampleSource,
      id: "overrun",
      async *sync() {
        yield* [];
        clock.advance(60_000);
        // Another run takes the expired lease meanwhile.
        await db
          .update(schema.syncCursors)
          .set({ lockToken: "other-run" })
          .where(eq(schema.syncCursors.sourceId, "overrun"));
        return { moved: true };
      },
    };
    const { runner } = runnerFor({}, { clock, settings: { leaseMs: 1_000 } });
    const outcome = await runner.runSource(overrun);
    expect(outcome).toMatchObject({ result: "failed" });
    expect(outcome.result === "failed" && outcome.error).toContain("took over the Sync lease");
    expect((await cursorRow("overrun"))?.cursor).toBeNull();
  });
});

describe("keeping the lease during a long Sync", () => {
  test("slow requests that store few records still renew the lease", async () => {
    const clock = clockAt(NOW);
    const FILE = `https://${EXAMPLE_SOURCE_HOST}/slow.json`;
    let competitor: boolean | undefined;
    const slowPaged: Source = {
      ...exampleSource,
      id: "slow-paged",
      async *sync({ request }) {
        for (let page = 0; page < 4; page += 1) {
          await request.fetch(FILE);
          clock.advance(400); // each request takes 0.4 of the 1 s lease
        }
        // 1.6 s have passed: without renewal the lease would have expired.
        competitor = await acquireSyncLease(db, "slow-paged", "competitor", clock.now(), 1_000);
        yield* [];
        return { done: true };
      },
    };
    const { runner } = runnerFor(
      { [FILE]: jsonResponse([]) },
      { clock, settings: { leaseMs: 1_000 } },
    );
    expect(await runner.runSource(slowPaged)).toMatchObject({ result: "succeeded" });
    expect(competitor).toBeFalse();
    expect((await cursorRow("slow-paged"))?.cursor).toEqual({ done: true });
  });

  test("an aborted signal stops the Sync, records it as failed and frees the lease", async () => {
    const controller = new AbortController();
    const FILE = `https://${EXAMPLE_SOURCE_HOST}/a.json`;
    const stoppable: Source = {
      ...exampleSource,
      id: "stoppable",
      async *sync({ request }) {
        yield { sourceId: "stoppable", externalId: "one", payload: { n: 1 }, modifiedAt: null };
        controller.abort();
        await request.fetch(FILE);
        return { never: true };
      },
    };
    const { runner, calls } = runnerFor({ [FILE]: jsonResponse([]) });
    const outcome = await runner.runSource(stoppable, { signal: controller.signal });
    expect(outcome).toMatchObject({ result: "failed" });
    expect(outcome.result === "failed" && outcome.error).toContain("shutting down");
    expect(calls).toHaveLength(0);
    const cursor = await cursorRow("stoppable");
    expect(cursor).toMatchObject({ cursor: null, status: "failing", lockToken: null });
    expect((await recordRows()).map((r) => r.externalId)).toEqual(["one"]);
  });
});

test("a Source whose turn comes after the stop is not started and keeps its state", async () => {
  const controller = new AbortController();
  controller.abort();
  const { runner, calls } = runnerFor({});
  const queued: Source = { ...exampleSource, id: "queued" };
  expect(await runner.runSources([queued], { signal: controller.signal })).toEqual([
    { sourceId: "queued", result: "not-started" },
  ]);
  expect(calls).toHaveLength(0);
  expect(await cursorRow("queued")).toBeUndefined();
});

describe("a streamed response when the Sync is stopped", () => {
  test("a stop that arrives with the headers cancels the body at once", async () => {
    const controller = new AbortController();
    const FILE = `https://${EXAMPLE_SOURCE_HOST}/big.json`;
    let bodyCancelled = false;
    let sourceGotResponse = false;
    const streaming: Source = {
      ...exampleSource,
      id: "streaming",
      async *sync({ request }) {
        await request.fetch(FILE, { stream: true });
        sourceGotResponse = true;
        yield* [];
        return { never: true };
      },
    };
    const { runner } = runnerFor({
      [FILE]: () => {
        controller.abort(); // The server shuts down as the headers arrive.
        return new Response(
          new ReadableStream<Uint8Array>({
            pull(c) {
              c.enqueue(new Uint8Array(1));
            },
            cancel() {
              bodyCancelled = true;
            },
          }),
        );
      },
    });
    const outcome = await runner.runSource(streaming, { signal: controller.signal });
    expect(outcome).toMatchObject({ result: "failed" });
    expect(sourceGotResponse).toBeFalse();
    expect(bodyCancelled).toBeTrue();
  });
});

describe("conditional requests", () => {
  const FILE = `https://${EXAMPLE_SOURCE_HOST}/catalog.json`;
  const bulkFile: Source = {
    ...exampleSource,
    id: "bulk-file",
    async *sync({ request }) {
      const response = await request.fetch(FILE, { conditional: true });
      if (response.notModified) return undefined;
      for (const item of response.json() as { id: string }[]) {
        yield { sourceId: "bulk-file", externalId: item.id, payload: item, modifiedAt: null };
      }
      return undefined;
    },
  };

  test("saves the ETag, sends it next time, and a 304 changes nothing", async () => {
    await runnerFor({
      [FILE]: jsonResponse([{ id: "a" }], { headers: { etag: '"v1"' } }),
    }).runner.runSource(bulkFile);
    expect((await cursorRow("bulk-file"))?.etag).toBe('"v1"');

    const { runner, calls } = runnerFor({ [FILE]: new Response(null, { status: 304 }) });
    expect(await runner.runSource(bulkFile)).toMatchObject({
      result: "succeeded",
      records: { inserted: 0, updated: 0, unchanged: 0 },
    });
    expect(calls[0]?.headers.get("if-none-match")).toBe('"v1"');
    expect((await cursorRow("bulk-file"))?.etag).toBe('"v1"');
  });
});

/**
 * The same pipeline against a real Postgres server through Bun.sql,
 * when TEST_DATABASE_URL is set (CI provides one; locally `bun run pg:up`).
 */
const serverUrl = process.env["TEST_DATABASE_URL"];

describe.skipIf(serverUrl === undefined || serverUrl === "")("on a Postgres server", () => {
  const name = `sti_test_${crypto.randomUUID().replaceAll("-", "")}`;
  const admin = new SQL(serverUrl ?? "");
  const url = new URL(serverUrl ?? "postgres://localhost");
  url.pathname = `/${name}`;
  let pg: DbHandle | undefined;

  afterAll(async () => {
    await pg?.close();
    await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.close();
  });

  test("syncs, stores JSONB payloads, and lets only one of two parallel runs in", async () => {
    await admin.unsafe(`CREATE DATABASE ${name}`);
    pg = await openDb({ kind: "postgres", url: new Secret(url.toString()), maxConnections: 4 });
    await pg.migrate();
    const routes = await firstSyncRoutes();
    const deps = { db: pg.db };
    const [a, b] = await Promise.all([
      runnerFor(routes, deps).runner.runSource(exampleSource),
      runnerFor(routes, deps).runner.runSource(exampleSource),
    ]);
    expect([a?.result, b?.result].sort()).toEqual(["already-running", "succeeded"]);

    const records = await recordRows(pg.db);
    expect(records).toHaveLength(3);
    // Stored as a JSON object, not a JSON string, so it can be queried.
    const rows = (await pg.db.execute(
      sql`SELECT payload->>'id' AS id FROM source_records ORDER BY external_id LIMIT 1`,
    )) as unknown as Array<{ id: string }> | { rows: Array<{ id: string }> };
    const first = Array.isArray(rows) ? rows[0] : rows.rows[0];
    expect(first?.id).toBe("EXA-2026-0001");
    expect((await cursorRow("example", pg.db))?.cursor).toEqual({ since: LATER_SINCE });
  }, 30_000);
});
