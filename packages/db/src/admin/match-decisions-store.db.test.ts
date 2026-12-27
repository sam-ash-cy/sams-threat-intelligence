import { afterAll, beforeEach, expect, test } from "bun:test";
import {
  aCatalog,
  aProduct,
  fixtureAdvisoryDraftReaders,
  keyword,
  readAdvisoryFixture,
} from "@sti/testing";
import { asc, eq, sql } from "drizzle-orm";
import { rebuildAdvisories } from "../advisories/rebuild-advisories.ts";
import { loadCatalog } from "../catalog/load-catalog-into-db.ts";
import { schema } from "../index.ts";
import { storeSourceRecords } from "../sync/store-source-records.ts";
import { registerSource } from "../sync/sync-state-store.ts";
import { createTestDb } from "../test-database.ts";
import { readAdminAudit } from "./admin-audit-store.ts";
import {
  decidePossibleMatch,
  readMatchDecisions,
  readPossibleMatches,
  undoMatchDecision,
} from "./match-decisions-store.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const NOW = new Date("2026-12-19T12:00:00Z");
const CVE = "CVE-2026-10003";

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE sources, advisories, products, categories, match_decisions, admin_audit RESTART IDENTITY CASCADE`,
  );
  // Two keyword Products the fixture's "cross-site scripting" text matches, both possible.
  await loadCatalog(
    db,
    aCatalog()
      .withProduct(
        aProduct().named("Page builders").withIdentifier(keyword("cross-site scripting")),
        aProduct().named("Form plugins").withIdentifier(keyword("cross-site scripting")),
      )
      .build(),
  );
  const payload = await readAdvisoryFixture(`cve-list-${CVE}.json`);
  await registerSource(db, { id: "cve-list", route: "aggregator" });
  await storeSourceRecords(
    db,
    "cve-list",
    [{ externalId: CVE, payload, payloadJson: JSON.stringify(payload), modifiedAt: null }],
    NOW,
  );
  await rebuild();
});

const rebuild = () => rebuildAdvisories(db, { readers: fixtureAdvisoryDraftReaders, now: NOW });

async function tiers() {
  const rows = await db
    .select({ product: schema.products.slug, tier: schema.advisoryProducts.tier })
    .from(schema.advisoryProducts)
    .innerJoin(schema.products, eq(schema.products.id, schema.advisoryProducts.productId))
    .orderBy(asc(schema.products.slug));
  return Object.fromEntries(rows.map((r) => [r.product, r.tier]));
}

test("the review queue lists possible Matches", async () => {
  expect((await readPossibleMatches(db)).map((m) => [m.advisoryDisplayId, m.productSlug])).toEqual([
    [CVE, "form-plugins"],
    [CVE, "page-builders"],
  ]);
});

test("a decision applies at once, survives a full rebuild, and is audited", async () => {
  const decide = (productSlug: string, decision: "confirmed" | "rejected") =>
    decidePossibleMatch(db, { advisoryDisplayId: CVE, productSlug, decision, now: NOW });
  expect(await decide("page-builders", "confirmed")).toBeTrue();
  expect(await decide("form-plugins", "rejected")).toBeTrue();
  expect(await tiers()).toEqual({ "page-builders": "name" });
  expect(await readPossibleMatches(db)).toEqual([]);

  // A rebuild recreates every Match from scratch; the decisions still hold.
  await rebuild();
  expect(await tiers()).toEqual({ "page-builders": "name" });

  // Already decided: nothing to decide, nothing logged.
  expect(await decide("page-builders", "rejected")).toBeFalse();
  expect((await readAdminAudit(db, { limit: 100 })).items).toEqual([
    {
      id: 2,
      at: NOW,
      action: "match.decide",
      target: `${CVE} form-plugins`,
      before: { tier: "possible" },
      after: { decision: "rejected" },
    },
    {
      id: 1,
      at: NOW,
      action: "match.decide",
      target: `${CVE} page-builders`,
      before: { tier: "possible" },
      after: { decision: "confirmed" },
    },
  ]);
});

test("undoing a decision makes the Match possible again at the next rebuild, and is audited", async () => {
  const decide = (productSlug: string, decision: "confirmed" | "rejected") =>
    decidePossibleMatch(db, { advisoryDisplayId: CVE, productSlug, decision, now: NOW });
  const undo = (productSlug: string) =>
    undoMatchDecision(db, { advisoryDisplayId: CVE, productSlug, now: NOW });
  await decide("page-builders", "confirmed");
  await decide("form-plugins", "rejected");
  expect((await readMatchDecisions(db)).map((d) => [d.productSlug, d.decision]).sort()).toEqual([
    ["form-plugins", "rejected"],
    ["page-builders", "confirmed"],
  ]);

  expect(await undo("page-builders")).toBeTrue();
  expect(await undo("form-plugins")).toBeTrue();
  // Unchanged until the rebuild, which matches the pending Advisory afresh.
  expect(await tiers()).toEqual({ "page-builders": "name" });
  expect(await readMatchDecisions(db)).toEqual([]);
  const pending = await db
    .select({ pending: schema.sourceRecords.mergePending })
    .from(schema.sourceRecords);
  expect(pending).toEqual([{ pending: true }]);

  await rebuild();
  expect(await tiers()).toEqual({ "form-plugins": "possible", "page-builders": "possible" });
  // Nothing left to undo: nothing changes, nothing logged.
  expect(await undo("page-builders")).toBeFalse();
  const audit = (await readAdminAudit(db, { limit: 100 })).items;
  expect(audit.map((a) => [a.action, a.target, a.before])).toEqual([
    ["match.undo", `${CVE} form-plugins`, { decision: "rejected" }],
    ["match.undo", `${CVE} page-builders`, { decision: "confirmed" }],
    ["match.decide", `${CVE} form-plugins`, { tier: "possible" }],
    ["match.decide", `${CVE} page-builders`, { tier: "possible" }],
  ]);
});

test("decisions stay, and can be undone, when the Advisory's display ID changes", async () => {
  const GHSA = "GHSA-2222-3333-4444";
  const fixture = (await readAdvisoryFixture(`github-advisories-${GHSA}.json`)) as object;
  await registerSource(db, { id: "github-advisories", route: "aggregator" });
  const store = async (cve: string | null) => {
    const payload = {
      ...fixture,
      summary: "Stored cross-site scripting",
      cve_id: cve,
      identifiers: [
        { type: "GHSA", value: GHSA },
        ...(cve === null ? [] : [{ type: "CVE", value: cve }]),
      ],
    };
    const record = { externalId: GHSA, payload, payloadJson: JSON.stringify(payload) };
    await storeSourceRecords(db, "github-advisories", [{ ...record, modifiedAt: null }], NOW);
    await rebuild();
  };
  const tiersOf = async (displayId: string) => {
    const rows = await db
      .select({ product: schema.products.slug, tier: schema.advisoryProducts.tier })
      .from(schema.advisoryProducts)
      .innerJoin(schema.products, eq(schema.products.id, schema.advisoryProducts.productId))
      .innerJoin(schema.advisories, eq(schema.advisories.id, schema.advisoryProducts.advisoryId))
      .where(eq(schema.advisories.displayId, displayId));
    return Object.fromEntries(rows.map((r) => [r.product, r.tier]));
  };
  const NEW_CVE = "CVE-2026-20001";

  await store(null);
  const decide = (productSlug: string, decision: "confirmed" | "rejected") =>
    decidePossibleMatch(db, { advisoryDisplayId: GHSA, productSlug, decision, now: NOW });
  expect(await decide("page-builders", "confirmed")).toBeTrue();
  expect(await decide("form-plugins", "rejected")).toBeTrue();

  await store(NEW_CVE);
  expect(await tiersOf(NEW_CVE)).toEqual({ "page-builders": "name" });

  // The list of decisions still names the old ID, so Undo sends that one.
  const undo = { advisoryDisplayId: GHSA, productSlug: "form-plugins", now: NOW };
  expect(await undoMatchDecision(db, undo)).toBeTrue();
  await rebuildAdvisories(db, {
    readers: fixtureAdvisoryDraftReaders,
    now: NOW,
    onlyChanged: true,
  });
  expect(await tiersOf(NEW_CVE)).toEqual({ "form-plugins": "possible", "page-builders": "name" });
});

test("undoing records every decision it removes, the newest as the one in force", async () => {
  const GHSA = "GHSA-2222-3333-4444";
  const [advisory] = await db.select({ id: schema.advisories.id }).from(schema.advisories);
  await db
    .insert(schema.aliases)
    .values({ alias: GHSA, kind: "ghsa", advisoryId: advisory?.id ?? -1 });
  const older = { decision: "rejected" as const, decidedAt: new Date("2026-12-01T12:00:00Z") };
  await db
    .insert(schema.matchDecisions)
    .values({ advisoryDisplayId: GHSA, productSlug: "form-plugins", ...older });
  const pair = { advisoryDisplayId: CVE, productSlug: "form-plugins", now: NOW };
  expect(await decidePossibleMatch(db, { ...pair, decision: "confirmed" })).toBeTrue();

  expect(await undoMatchDecision(db, pair)).toBeTrue();
  expect(await readMatchDecisions(db)).toEqual([]);
  expect((await readAdminAudit(db, { limit: 1 })).items[0]?.before).toEqual({
    decision: "confirmed",
    older: [{ id: GHSA, decision: "rejected" }],
  });
});
