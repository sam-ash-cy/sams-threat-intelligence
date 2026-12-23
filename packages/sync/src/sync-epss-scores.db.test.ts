import { afterAll, expect, test } from "bun:test";
import { EPSS_URL, epssSource, type SyncClock } from "@sti/core";
import { readAdvisoryPage, schema } from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import { createFakeFetch, fakeResolveHostAddresses } from "@sti/testing";
import { asc } from "drizzle-orm";
import { createSyncRunner } from "./create-sync-runner.ts";

/** The EPSS Source through the real runner and database (ADR-0044). */

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const clock: SyncClock = { now: () => new Date("2026-12-23T18:00:00Z"), sleep: async () => {} };

function sync(date: string, rows: string[]) {
  const csv = [`#model_version:v1,score_date:${date}T12:00:00Z`, "cve,epss,percentile", ...rows];
  const { fetch } = createFakeFetch({
    [EPSS_URL]: new Response(Bun.gzipSync(new TextEncoder().encode(csv.join("\n")))),
  });
  return createSyncRunner({
    db,
    fetch,
    resolveHostAddresses: fakeResolveHostAddresses(),
    clock,
    keys: new Map(),
  }).runSource(epssSource);
}

const scores = () => db.select().from(schema.epssScores).orderBy(asc(schema.epssScores.cveId));

test("keeps only the latest score per CVE, and shows it on the CVE's Advisory", async () => {
  const first = ["CVE-2026-10001,0.1,0.5", "CVE-2026-10002,0.2,0.6", "CVE-2026-10003,bad,0.6"];
  expect(await sync("2026-12-22", first)).toMatchObject({
    result: "succeeded",
    records: { inserted: 2, updated: 0, unchanged: 0 },
  });
  expect(await sync("2026-12-22", first)).toMatchObject({
    records: { inserted: 0, updated: 0, unchanged: 2 },
  });
  expect(await sync("2026-12-23", ["CVE-2026-10001,0.3,0.7"])).toMatchObject({
    records: { updated: 1 },
  });
  // An older file never replaces a newer score.
  expect(await sync("2026-12-21", ["CVE-2026-10001,0.9,0.9"])).toMatchObject({
    records: { updated: 0, unchanged: 1 },
  });
  expect((await scores()).map((s) => [s.cveId, s.score, s.scoreDate])).toEqual([
    ["CVE-2026-10001", 0.3, "2026-12-23"],
    ["CVE-2026-10002", 0.2, "2026-12-22"],
  ]);
  expect(await db.select().from(schema.sourceRecords)).toEqual([]);
  expect((await db.select().from(schema.sourceSkips)).map((s) => s.key)).toEqual([
    "CVE-2026-10003",
  ]);

  // A score waits for its Advisory, which is found by any Alias.
  const [advisory] = await db
    .insert(schema.advisories)
    .values({ displayId: "CVE-2026-10001", title: "t" })
    .returning();
  await db
    .insert(schema.aliases)
    .values({ alias: "CVE-2026-10001", advisoryId: advisory?.id ?? 0, kind: "CVE" });
  const page = await readAdvisoryPage(db, "CVE-2026-10001", {
    readers: [],
    attributionFor: () => undefined,
  });
  expect(page?.epss).toEqual({
    cveId: "CVE-2026-10001",
    score: 0.3,
    percentile: 0.7,
    scoreDate: "2026-12-23",
    modelVersion: "v1",
  });
});
