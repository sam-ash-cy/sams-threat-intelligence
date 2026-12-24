import { afterAll, beforeEach, expect, test } from "bun:test";
import { pkg } from "@sti/testing";
import { sql } from "drizzle-orm";
import { loadCatalog } from "../catalog/load-catalog-into-db.ts";
import { createTestDb } from "../test-database.ts";
import { readCatalogIdentifiers } from "./read-catalog-identifiers.ts";
import { readSourceHealth } from "./read-source-health.ts";
import {
  acquireSyncLease,
  extendSyncLease,
  readSyncState,
  recordSyncFailure,
  recordSyncNeedsKey,
  recordSyncSuccess,
  registerSource,
} from "./sync-state-store.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());
beforeEach(async () => {
  await db.execute(sql`TRUNCATE sources, products, categories RESTART IDENTITY CASCADE`);
});

const T0 = new Date("2026-12-19T12:00:00Z");
const at = (ms: number) => new Date(T0.getTime() + ms);

test("a new Source starts with no cursor, no validators and no health", async () => {
  await registerSource(db, { id: "osv", route: "aggregator" });
  await registerSource(db, { id: "osv", route: "aggregator" });
  expect(await readSyncState(db, "osv")).toEqual({
    cursor: null,
    validators: { etag: null, lastModified: null },
  });
  expect(await readSourceHealth(db, T0)).toEqual([
    {
      sourceId: "osv",
      route: "aggregator",
      status: null,
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastError: null,
      failingSince: null,
      syncing: false,
    },
  ]);
});

test("the lease admits one run until it is released or expires", async () => {
  await registerSource(db, { id: "osv", route: "aggregator" });
  expect(await acquireSyncLease(db, "osv", "run-1", T0, 1_000)).toBeTrue();
  expect(await acquireSyncLease(db, "osv", "run-2", at(500), 1_000)).toBeFalse();
  expect((await readSourceHealth(db, at(500)))[0]?.syncing).toBeTrue();
  expect(await extendSyncLease(db, "osv", "run-1", at(900), 1_000)).toBeTrue();
  expect(await acquireSyncLease(db, "osv", "run-2", at(1_500), 1_000)).toBeFalse();
  // Expired: run-2 takes over, and run-1 can no longer extend or save.
  expect(await acquireSyncLease(db, "osv", "run-2", at(1_900), 1_000)).toBeTrue();
  expect(await extendSyncLease(db, "osv", "run-1", at(2_000), 1_000)).toBeFalse();
  const success = {
    sourceId: "osv",
    cursor: { page: 2 },
    validators: { etag: '"e"', lastModified: null },
    now: at(2_000),
  };
  expect(await recordSyncSuccess(db, { ...success, token: "run-1" })).toBeFalse();
  expect((await readSyncState(db, "osv")).cursor).toBeNull();
  expect(await recordSyncSuccess(db, { ...success, token: "run-2" })).toBeTrue();
  expect(await readSyncState(db, "osv")).toEqual({
    cursor: { page: 2 },
    validators: { etag: '"e"', lastModified: null },
  });
  expect(await acquireSyncLease(db, "osv", "run-3", at(2_001), 1_000)).toBeTrue();
});

test("a failure keeps the cursor and last success, and releases the lease", async () => {
  await registerSource(db, { id: "osv", route: "aggregator" });
  await acquireSyncLease(db, "osv", "a", T0, 1_000);
  await recordSyncSuccess(db, {
    sourceId: "osv",
    token: "a",
    cursor: { since: "x" },
    validators: { etag: null, lastModified: null },
    now: T0,
  });
  await acquireSyncLease(db, "osv", "b", at(10), 1_000);
  await recordSyncFailure(db, {
    sourceId: "osv",
    token: "b",
    error: "osv.dev/x answered 500",
    now: at(20),
  });
  expect((await readSyncState(db, "osv")).cursor).toEqual({ since: "x" });
  expect((await readSourceHealth(db, at(20)))[0]).toMatchObject({
    status: "failing",
    lastSuccessAt: T0,
    lastAttemptAt: at(20),
    lastError: "osv.dev/x answered 500",
    failingSince: at(20),
    syncing: false,
  });

  // A second failure keeps when the failures began; a success clears it (ADR-0051).
  await acquireSyncLease(db, "osv", "c", at(30), 1_000);
  await recordSyncFailure(db, { sourceId: "osv", token: "c", error: "again", now: at(40) });
  expect((await readSourceHealth(db, at(40)))[0]?.failingSince).toEqual(at(20));
  await acquireSyncLease(db, "osv", "d", at(50), 1_000);
  await recordSyncSuccess(db, {
    sourceId: "osv",
    token: "d",
    cursor: null,
    validators: { etag: null, lastModified: null },
    now: at(60),
  });
  expect((await readSourceHealth(db, at(60)))[0]?.failingSince).toBeNull();

  // Needing a key is not failing: it ends the run of failures too.
  await acquireSyncLease(db, "osv", "e", at(70), 1_000);
  await recordSyncFailure(db, { sourceId: "osv", token: "e", error: "x", now: at(80) });
  await recordSyncNeedsKey(db, "osv", at(90));
  expect((await readSourceHealth(db, at(90)))[0]?.failingSince).toBeNull();
});

test("reads each Catalog Identifier once, as an Identifier", async () => {
  await loadCatalog(db, {
    categories: [],
    vendors: [],
    products: [
      {
        name: "Laravel",
        slug: "laravel",
        categories: [],
        identifiers: [pkg("Packagist", "laravel/framework"), { kind: "keyword", keyword: "php" }],
        feeds: [],
        vendor: null,
        description: null,
        website: null,
      },
      {
        name: "PHP",
        slug: "php",
        categories: [],
        identifiers: [{ kind: "keyword", keyword: "php" }],
        feeds: [],
        vendor: null,
        description: null,
        website: null,
      },
    ],
  });
  expect(await readCatalogIdentifiers(db)).toEqual([
    { kind: "keyword", keyword: "php" },
    { kind: "package", ecosystem: "Packagist", name: "laravel/framework" },
  ]);
});
