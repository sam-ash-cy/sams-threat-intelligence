import { afterAll, beforeEach, expect, test } from "bun:test";
import type { SyncClock } from "@sti/core";
import { type Database, loadCatalog, schema } from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import {
  aCatalog,
  aProduct,
  captureLogMessages,
  createFakeFetch,
  exampleAdvisoryDraftReader,
  exampleChangesUrl,
  exampleSource,
  fakeResolveHostAddresses,
  jsonResponse,
  pkg,
  readExampleFixture,
} from "@sti/testing";
import { asc, eq, sql } from "drizzle-orm";
import {
  createAdvisoryRebuilder,
  syncChangedAdvisoryRecords,
  syncChangedRecords,
} from "./create-advisory-rebuilder.ts";
import { createSyncRunner, type SyncOutcome } from "./create-sync-runner.ts";

const NOW = new Date("2026-12-19T12:00:00Z");
const FIRST_SINCE = "2025-12-19T12:00:00.000Z";
const clock: SyncClock = { now: () => NOW, sleep: async () => {} };

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE sources, advisories, merge_conflicts, merge_code_state, products, categories RESTART IDENTITY CASCADE`,
  );
});

async function syncExampleSource() {
  const { fetch } = createFakeFetch({
    [exampleChangesUrl(FIRST_SINCE, 1)]: jsonResponse(
      await readExampleFixture("changes-page-1.json"),
    ),
    [exampleChangesUrl(FIRST_SINCE, 2)]: jsonResponse(
      await readExampleFixture("changes-page-2.json"),
    ),
  });
  const runner = createSyncRunner({
    db,
    fetch,
    resolveHostAddresses: fakeResolveHostAddresses(),
    clock,
    keys: new Map(),
  });
  return runner.runSource(exampleSource);
}

test("a Sync that stores records is followed by a merge and match", async () => {
  await loadCatalog(
    db,
    aCatalog()
      .withProduct(aProduct().named("Widgets").withIdentifier(pkg("Packagist", "example/widgets")))
      .build(),
  );
  const { logger, messages: lines } = captureLogMessages();
  const rebuilder = createAdvisoryRebuilder({
    db,
    readers: [exampleAdvisoryDraftReader],
    clock,
    log: logger,
  });

  const outcome = await syncExampleSource();
  const summary = await rebuilder.afterSync(outcome);
  expect(summary?.advisories.created).toBe(3);
  expect(lines).toEqual([expect.stringContaining("Advisories: 3 new")]);

  const matched = await db
    .select({ displayId: schema.advisories.displayId, tier: schema.advisoryProducts.tier })
    .from(schema.advisoryProducts)
    .innerJoin(schema.advisories, eq(schema.advisories.id, schema.advisoryProducts.advisoryId));
  expect(matched).toEqual([{ displayId: "CVE-2026-10001", tier: "exact" }]);
  const shown = await db
    .select({ displayId: schema.advisories.displayId })
    .from(schema.advisories)
    .orderBy(asc(schema.advisories.displayId));
  expect(shown.map((r) => r.displayId)).toEqual([
    "CVE-2026-10001",
    "CVE-2026-10003",
    "EXA-2026-0002",
  ]);
});

test("a Sync that stored nothing new does not rebuild", async () => {
  const rebuilder = createAdvisoryRebuilder({ db, readers: [exampleAdvisoryDraftReader], clock });
  const unchanged: SyncOutcome = {
    sourceId: "example",
    result: "succeeded",
    records: { inserted: 0, updated: 0, unchanged: 3 },
    requests: 2,
  };
  expect(await rebuilder.afterSync(unchanged)).toBeUndefined();
  expect(await rebuilder.afterSync({ sourceId: "example", result: "needs-key" })).toBeUndefined();
});

test("records a Catalog load left pending are merged after the next Sync, even one that stored nothing", async () => {
  const rebuilder = createAdvisoryRebuilder({ db, readers: [exampleAdvisoryDraftReader], clock });
  await rebuilder.afterSync(await syncExampleSource());
  const unchanged: SyncOutcome = { sourceId: "example", result: "already-running" };
  expect(await rebuilder.afterSync(unchanged)).toBeUndefined();

  await loadCatalog(
    db,
    aCatalog()
      .withProduct(aProduct().named("Widgets").withIdentifier(pkg("Packagist", "example/widgets")))
      .build(),
  );
  expect((await rebuilder.afterSync(unchanged))?.matches.added).toBe(1);
  expect(await rebuilder.afterSync(unchanged)).toBeUndefined();
});

test("a failed rebuild is logged by name and never throws", async () => {
  const { logger, messages: lines } = captureLogMessages();
  const broken = {
    transaction: async () => {
      throw new TypeError("secret upstream text");
    },
  } as unknown as Database;
  const rebuilder = createAdvisoryRebuilder({
    db: broken,
    readers: [exampleAdvisoryDraftReader],
    clock,
    log: logger,
  });
  const failedSync: SyncOutcome = {
    sourceId: "example",
    result: "failed",
    error: "x",
    records: { inserted: 1, updated: 0, unchanged: 0 },
    requests: 1,
  };
  expect(await rebuilder.afterSync(failedSync)).toBeUndefined();
  expect(lines).toEqual(["Rebuilding Advisories failed; the next Sync tries again"]);
  // The queue recovers: a later rebuild still runs (and fails the same way here).
  await expect(rebuilder.rebuild()).rejects.toThrow(TypeError);
});

test("rebuilds asked for at once run one after another", async () => {
  const rebuilder = createAdvisoryRebuilder({ db, readers: [exampleAdvisoryDraftReader], clock });
  await syncExampleSource();
  const [a, b] = await Promise.all([rebuilder.rebuild(), rebuilder.rebuild()]);
  expect(a.advisories.created).toBe(3);
  expect(b.advisories).toEqual({ created: 0, updated: 0, deleted: 0, unchanged: 3 });
});

test("syncChangedRecords", () => {
  const counts = (inserted: number, updated: number) => ({ inserted, updated, unchanged: 0 });
  expect(
    syncChangedRecords({ sourceId: "x", result: "succeeded", records: counts(0, 1), requests: 1 }),
  ).toBe(true);
  expect(
    syncChangedRecords({ sourceId: "x", result: "succeeded", records: counts(0, 0), requests: 1 }),
  ).toBe(false);
  expect(syncChangedRecords({ sourceId: "x", result: "already-running" })).toBe(false);
});

test("after a failed rebuild, the next Sync rebuilds even if it stored nothing", async () => {
  let fail = true;
  const flaky = new Proxy(db, {
    get(target, prop, receiver) {
      if (prop === "transaction" && fail) {
        return async () => {
          throw new Error("transient");
        };
      }
      return Reflect.get(target, prop, receiver);
    },
  }) as Database;
  const rebuilder = createAdvisoryRebuilder({
    db: flaky,
    readers: [exampleAdvisoryDraftReader],
    clock,
  });
  const outcome = await syncExampleSource();
  expect(await rebuilder.afterSync(outcome)).toBeUndefined();

  fail = false;
  const nothingNew: SyncOutcome = {
    sourceId: "example",
    result: "succeeded",
    records: { inserted: 0, updated: 0, unchanged: 3 },
    requests: 2,
  };
  expect((await rebuilder.afterSync(nothingNew))?.advisories.created).toBe(3);
  // Caught up: nothing pending any more.
  expect(await rebuilder.afterSync(nothingNew)).toBeUndefined();
});

test("pendingAtStart and markPending rebuild at the next Sync whatever it stored", async () => {
  const nothingNew: SyncOutcome = { sourceId: "example", result: "already-running" };
  const atStart = createAdvisoryRebuilder({ db, readers: [], clock, pendingAtStart: true });
  expect(await atStart.afterSync(nothingNew)).toBeDefined();
  expect(await atStart.afterSync(nothingNew)).toBeUndefined();
  atStart.markPending();
  expect(await atStart.afterSync(nothingNew)).toBeDefined();
});

test("a restart merges everything again only when the merge code changed", async () => {
  const quiet: SyncOutcome = { sourceId: "example", result: "already-running" };
  const start = (version: string) =>
    createAdvisoryRebuilder({
      db,
      readers: [exampleAdvisoryDraftReader],
      clock,
      pendingAtStart: true,
      mergeCodeVersion: version,
    });
  await syncExampleSource();
  expect((await start("one").afterSync(quiet))?.records).toBe(3);
  expect((await start("one").afterSync(quiet))?.records).toBe(0);
  const updated = start("two");
  expect((await updated.afterSync(quiet))?.records).toBe(3);
  expect(await updated.afterSync(quiet)).toBeUndefined();
});

const changed = (sourceId: string): SyncOutcome => ({
  sourceId,
  result: "succeeded",
  records: { inserted: 1, updated: 0, unchanged: 0 },
  requests: 1,
});

test("only Syncs of a Source with a reader rebuild; a feed's never do", async () => {
  expect(syncChangedAdvisoryRecords(changed("example"), [exampleAdvisoryDraftReader])).toBe(true);
  expect(syncChangedAdvisoryRecords(changed("feed:x"), [exampleAdvisoryDraftReader])).toBe(false);
  const rebuilder = createAdvisoryRebuilder({ db, readers: [exampleAdvisoryDraftReader], clock });
  expect(await rebuilder.afterSync(changed("feed:https://example.com/rss"))).toBeUndefined();
  expect(await rebuilder.afterSync(changed("example"))).toBeDefined();
});

test("rebuilds are rationed: changes inside the gap wait for one later rebuild", async () => {
  let now = NOW.getTime();
  const rebuilder = createAdvisoryRebuilder({
    db,
    readers: [exampleAdvisoryDraftReader],
    clock: { now: () => new Date(now), sleep: async () => {} },
    minRebuildGapMs: 15 * 60_000,
  });
  expect(await rebuilder.afterSync(changed("example"))).toBeDefined();
  now += 5 * 60_000;
  expect(await rebuilder.afterSync(changed("example"))).toBeUndefined();
  const quiet: SyncOutcome = { sourceId: "example", result: "already-running" };
  now += 10 * 60_000;
  // The change held back earlier is still pending, so a quiet Sync now rebuilds.
  expect(await rebuilder.afterSync(quiet)).toBeDefined();
  expect(await rebuilder.afterSync(quiet)).toBeUndefined();
});

test("Syncs that finish during a rebuild share the next one", async () => {
  const rebuilder = createAdvisoryRebuilder({ db, readers: [exampleAdvisoryDraftReader], clock });
  const [first, second] = await Promise.all([
    rebuilder.afterSync(changed("example")),
    rebuilder.afterSync(changed("example")),
  ]);
  expect(first).toBeDefined();
  expect(second).toBeUndefined();
  const quiet: SyncOutcome = { sourceId: "example", result: "already-running" };
  expect(await rebuilder.afterSync(quiet)).toBeDefined();
});
