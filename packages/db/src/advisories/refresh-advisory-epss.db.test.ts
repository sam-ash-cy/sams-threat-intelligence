import { afterAll, beforeEach, expect, test } from "bun:test";
import type { EpssScore } from "@sti/core";
import { fixtureAdvisoryDraftReaders, readAdvisoryFixture } from "@sti/testing";
import { eq, sql } from "drizzle-orm";
import { schema } from "../index.ts";
import { storeEpssScores } from "../sync/store-epss-scores.ts";
import { storeSourceRecords } from "../sync/store-source-records.ts";
import { registerSource } from "../sync/sync-state-store.ts";
import { createTestDb } from "../test-database.ts";
import { rebuildAdvisories } from "./rebuild-advisories.ts";

/** `advisory_epss` follows both of its writers: new scores, and Aliases a rebuild changes. */

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

beforeEach(async () => {
  await db.execute(sql`TRUNCATE sources, advisories, epss_scores RESTART IDENTITY CASCADE`);
});

const GHSA = "GHSA-x7p5-p2c9-phvg";
const CVE = "CVE-2021-21263";

const score = (cveId: string, value: number, scoreDate = "2026-12-22"): EpssScore => ({
  cveId,
  score: value,
  percentile: 0.5,
  scoreDate,
  modelVersion: "v1",
});

/** Stores the recorded GHSA, with its CVE or without, and rebuilds. */
async function mergeGhsa({ withCve }: { withCve: boolean }) {
  const recorded = (await readAdvisoryFixture(`github-advisories-${GHSA}.json`)) as object;
  const payload = withCve
    ? recorded
    : { ...recorded, cve_id: null, identifiers: [{ type: "GHSA", value: GHSA }] };
  await registerSource(db, { id: "github-advisories", route: "keyed" });
  await storeSourceRecords(
    db,
    "github-advisories",
    [{ externalId: GHSA, payload, payloadJson: JSON.stringify(payload), modifiedAt: null }],
    new Date("2026-12-19T12:00:00Z"),
  );
  await rebuildAdvisories(db, { readers: fixtureAdvisoryDraftReaders, now: new Date() });
}

/** Every stored highest score, by the Advisory's display ID. */
const stored = async () =>
  (
    await db
      .select({ id: schema.advisories.displayId, score: schema.advisoryEpss.score })
      .from(schema.advisoryEpss)
      .innerJoin(schema.advisories, eq(schema.advisories.id, schema.advisoryEpss.advisoryId))
      .orderBy(schema.advisories.displayId)
  ).map((r) => [r.id, r.score]);

test("a new score reaches the Advisory already stored, and an older file does not", async () => {
  await mergeGhsa({ withCve: true });
  expect(await stored()).toEqual([]);
  await storeEpssScores(db, [score(CVE, 0.2), score("CVE-2026-0001", 0.9)]);
  expect(await stored()).toEqual([[CVE, 0.2]]);
  await storeEpssScores(db, [score(CVE, 0.05, "2026-12-23")]);
  expect(await stored()).toEqual([[CVE, 0.05]]);
  await storeEpssScores(db, [score(CVE, 0.7, "2026-12-01")]);
  expect(await stored()).toEqual([[CVE, 0.05]]);
});

test("a new date with the same score leaves the Advisory alone", async () => {
  await mergeGhsa({ withCve: true });
  await storeEpssScores(db, [score(CVE, 0.2)]);
  // A value no refresh would leave in place.
  await db.update(schema.advisoryEpss).set({ score: 0.99 });
  const counts = await storeEpssScores(db, [score(CVE, 0.2, "2026-12-23")]);
  expect(counts).toEqual({ inserted: 0, updated: 1, unchanged: 0 });
  expect(await stored()).toEqual([[CVE, 0.99]]);
});

test("the highest score among an Advisory's Aliases counts", async () => {
  await mergeGhsa({ withCve: true });
  const [advisory] = await db.select().from(schema.advisories);
  await db
    .insert(schema.aliases)
    .values({ alias: "CVE-2021-99999", advisoryId: advisory?.id ?? 0, kind: "CVE" });
  await storeEpssScores(db, [score(CVE, 0.2), score("CVE-2021-99999", 0.6)]);
  expect(await stored()).toEqual([[CVE, 0.6]]);
  await storeEpssScores(db, [score("CVE-2021-99999", 0.1, "2026-12-23")]);
  expect(await stored()).toEqual([[CVE, 0.2]]);
});

test("an Advisory gets a waiting score with its CVE, and loses it with the CVE", async () => {
  await storeEpssScores(db, [score(CVE, 0.4)]);
  await mergeGhsa({ withCve: false });
  expect(await stored()).toEqual([]);
  await mergeGhsa({ withCve: true });
  expect(await stored()).toEqual([[CVE, 0.4]]);
  await mergeGhsa({ withCve: false });
  expect(await stored()).toEqual([]);
});
