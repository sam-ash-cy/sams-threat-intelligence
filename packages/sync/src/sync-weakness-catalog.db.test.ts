import { afterAll, expect, test } from "bun:test";
import {
  CAPEC_XML_URL,
  CWE_ZIP_URL,
  cweCapecSource,
  readCweCatalogXml,
  type SyncClock,
  type WeaknessCatalogEntry,
} from "@sti/core";
import { readAdvisoryPage, schema, storeWeaknessCatalog } from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import { createFakeFetch, fakeResolveHostAddresses } from "@sti/testing";
import { asc } from "drizzle-orm";
import { createSyncRunner } from "./create-sync-runner.ts";

/** The CWE and CAPEC Source through the real runner and database (ADR-0044). */

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const clock: SyncClock = { now: () => new Date("2026-12-23T18:00:00Z"), sleep: async () => {} };
const fixture = (name: string) =>
  Bun.file(
    new URL(`../../core/src/sources/adapters/cwe-capec/fixtures/${name}`, import.meta.url),
  ).text();

/** A Sync where the CWE zip is unchanged (its reading is tested in `@sti/core`). */
function sync(capecXml: string) {
  const { fetch } = createFakeFetch({
    [CWE_ZIP_URL]: new Response(null, { status: 304 }),
    [CAPEC_XML_URL]: new Response(capecXml),
  });
  return createSyncRunner({
    db,
    fetch,
    resolveHostAddresses: fakeResolveHostAddresses(),
    clock,
    keys: new Map(),
  }).runSource(cweCapecSource);
}

test("keeps one row per CAPEC and CWE entry, and names an Advisory's weaknesses", async () => {
  const capec = await fixture("capec-sample.xml");
  expect(await sync(capec)).toMatchObject({
    result: "succeeded",
    records: { inserted: 2, updated: 0, unchanged: 0 },
  });
  expect(await sync(capec)).toMatchObject({ records: { inserted: 0, unchanged: 2 } });
  expect(
    await sync(capec.replace('Name="SQL Injection"', 'Name="SQL Injection (renamed)"')),
  ).toMatchObject({ records: { updated: 1, unchanged: 1 } });

  const capecRows = await db
    .select()
    .from(schema.capecEntries)
    .orderBy(asc(schema.capecEntries.id));
  expect(capecRows.map((r) => [r.id, r.name, r.cweIds])).toEqual([
    ["CAPEC-63", "Cross-Site Scripting (XSS)", ["CWE-20", "CWE-79"]],
    ["CAPEC-66", "SQL Injection (renamed)", ["CWE-1286", "CWE-89"]],
  ]);
  expect(await db.select().from(schema.sourceRecords)).toEqual([]);

  const cwes = readCweCatalogXml(await fixture("cwec-sample.xml")) as WeaknessCatalogEntry[];
  expect(await storeWeaknessCatalog(db, cwes)).toEqual({ inserted: 3, updated: 0, unchanged: 0 });
  expect(await storeWeaknessCatalog(db, cwes)).toEqual({ inserted: 0, updated: 0, unchanged: 3 });

  const [advisory] = await db
    .insert(schema.advisories)
    .values({ displayId: "CVE-2026-20001", title: "t" })
    .returning();
  const advisoryId = advisory?.id ?? 0;
  await db.insert(schema.aliases).values({ alias: "CVE-2026-20001", advisoryId, kind: "CVE" });
  await db.insert(schema.advisoryWeaknesses).values([
    { advisoryId, cweId: "CWE-89", sources: ["nvd"] },
    { advisoryId, cweId: "CWE-1286", sources: ["nvd"] },
  ]);
  const page = await readAdvisoryPage(db, "CVE-2026-20001", {
    readers: [],
    attributionFor: () => undefined,
  });
  expect(page?.weaknesses.map((w) => [w.cweId, w.name])).toEqual([
    [
      "CWE-89",
      "Improper Neutralization of Special Elements used in an SQL Command ('SQL Injection')",
    ],
    // Not in the catalogue yet: no name, never a guess.
    ["CWE-1286", null],
  ]);
});
