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
import { decidePossibleMatch, readPossibleMatches } from "./match-decisions-store.ts";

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
  expect(await readAdminAudit(db)).toEqual([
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
