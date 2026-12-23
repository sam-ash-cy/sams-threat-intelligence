import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { PGlite } from "@electric-sql/pglite";
import { type AdvisoryDraftReader, CISA_KEV_CATALOG_LIST_ID, type Route } from "@sti/core";
import {
  aCatalog,
  aProduct,
  cveName,
  fixtureAdvisoryDraftReaders,
  keyword,
  pkg,
  readAdvisoryFixture,
  wordpressPlugin,
} from "@sti/testing";
import { asc, eq, sql } from "drizzle-orm";
import { loadCatalog } from "../catalog/load-catalog-into-db.ts";
import { readCatalogFile } from "../catalog/read-catalog-file.ts";
import { schema } from "../index.ts";
import type { Database } from "../open-db.ts";
import { storeSourceRecords } from "../sync/store-source-records.ts";
import { registerSource } from "../sync/sync-state-store.ts";
import { createTestDb } from "../test-database.ts";
import { markRecordsMerged } from "./read-records-to-merge.ts";
import { describeRebuild, rebuildAdvisories } from "./rebuild-advisories.ts";

const handle = await createTestDb();
const db: Database = handle.db;
afterAll(() => handle.close());

const STARTER = `${import.meta.dir}/../../../../catalog/starter.yaml`;
const NOW = new Date("2026-12-19T12:00:00Z");
const LATER = new Date("2026-12-19T13:00:00Z");

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE sources, advisories, merge_conflicts, products, categories RESTART IDENTITY CASCADE`,
  );
  await loadCatalog(db, await readCatalogFile(STARTER));
});

const ROUTES: Record<string, Route> = {
  "cve-list": "aggregator",
  nvd: "keyed",
  "github-advisories": "keyed",
  osv: "aggregator",
  "cisa-kev": "feed",
};

/** Stores one record as the Sync runner would. */
async function store(sourceId: string, externalId: string, payload: unknown, fetchedAt = NOW) {
  await registerSource(db, { id: sourceId, route: ROUTES[sourceId] ?? "aggregator" });
  await storeSourceRecords(
    db,
    sourceId,
    [{ externalId, payload, payloadJson: JSON.stringify(payload), modifiedAt: null }],
    fetchedAt,
  );
}

async function storeFixture(sourceId: string, externalId: string, fetchedAt = NOW) {
  await store(
    sourceId,
    externalId,
    await readAdvisoryFixture(`${sourceId}-${externalId}.json`),
    fetchedAt,
  );
}

/** Stores the KEV adapter's list of the latest catalog's CVEs (ADR-0026). */
async function storeKevList(
  cveIds: readonly string[],
  fetchedAt = NOW,
  catalogVersion = "2026.12.19",
) {
  await store(
    "cisa-kev",
    CISA_KEV_CATALOG_LIST_ID,
    { catalogVersion, dateReleased: fetchedAt.toISOString(), cveIds },
    fetchedAt,
  );
}

const rebuild = (
  readers: readonly AdvisoryDraftReader[] = fixtureAdvisoryDraftReaders,
  now = NOW,
) => rebuildAdvisories(db, { readers, now });

/** Every row the rebuild writes, in a stable order. */
async function snapshot() {
  return {
    advisories: await db.select().from(schema.advisories).orderBy(asc(schema.advisories.id)),
    aliases: await db.select().from(schema.aliases).orderBy(asc(schema.aliases.alias)),
    matches: await db
      .select()
      .from(schema.advisoryProducts)
      .orderBy(asc(schema.advisoryProducts.advisoryId), asc(schema.advisoryProducts.productId)),
    records: await db
      .select({ id: schema.sourceRecords.id, advisoryId: schema.sourceRecords.advisoryId })
      .from(schema.sourceRecords)
      .orderBy(asc(schema.sourceRecords.id)),
    conflicts: await db.select().from(schema.mergeConflicts).orderBy(asc(schema.mergeConflicts.id)),
    weaknesses: await db
      .select()
      .from(schema.advisoryWeaknesses)
      .orderBy(asc(schema.advisoryWeaknesses.advisoryId), asc(schema.advisoryWeaknesses.cweId)),
    ssvc: await db.select().from(schema.advisorySsvc).orderBy(asc(schema.advisorySsvc.advisoryId)),
  };
}

async function advisory(displayId: string) {
  const [row] = await db
    .select()
    .from(schema.advisories)
    .where(eq(schema.advisories.displayId, displayId));
  return row;
}

/** Each Advisory's display ID with the slugs of the Products it matches and their tiers. */
async function matchesByAdvisory() {
  const rows = await db
    .select({
      displayId: schema.advisories.displayId,
      product: schema.products.slug,
      tier: schema.advisoryProducts.tier,
      identifierKind: schema.identifiers.kind,
    })
    .from(schema.advisoryProducts)
    .innerJoin(schema.advisories, eq(schema.advisories.id, schema.advisoryProducts.advisoryId))
    .innerJoin(schema.products, eq(schema.products.id, schema.advisoryProducts.productId))
    .leftJoin(schema.identifiers, eq(schema.identifiers.id, schema.advisoryProducts.identifierId))
    .orderBy(asc(schema.advisories.displayId), asc(schema.products.slug));
  return rows.map((r) => [r.displayId, r.product, r.tier, r.identifierKind]);
}

/**
 * Runs `query` inside the next rebuild transaction, just before it first marks
 * a record merged, as a Sync committing at that moment would. PGlite has one
 * connection, so the write has to go through the rebuild's own transaction.
 * Returns a function that stops it.
 */
function storeBeforeFirstMergedMark(query: { sql: string; params: unknown[] }): () => void {
  const client = (db as unknown as { $client: PGlite }).$client;
  const original = client.transaction.bind(client);
  let done = false;
  client.transaction = (callback) =>
    original((tx) =>
      callback(
        new Proxy(tx, {
          get(target, key) {
            const value = Reflect.get(target, key, target);
            if (key !== "query") return typeof value === "function" ? value.bind(target) : value;
            return async (text: string, params?: unknown[], options?: object) => {
              const clearsPending =
                /^\s*update/i.test(text) &&
                (/merge_pending = false/.test(text) || (params ?? []).includes(false));
              if (!done && clearsPending) {
                done = true;
                await target.query(query.sql, query.params);
              }
              return target.query(text, params, options);
            };
          },
        }),
      ),
    );
  return () => {
    client.transaction = original;
  };
}

async function storeAllFixtures() {
  await storeFixture("cve-list", "CVE-2024-4577");
  await storeFixture("nvd", "CVE-2024-4577");
  await storeFixture("cisa-kev", "CVE-2024-4577");
  await storeKevList(["CVE-2024-4577"]);
  await storeFixture("github-advisories", "GHSA-x7p5-p2c9-phvg");
  await storeFixture("osv", "GHSA-x7p5-p2c9-phvg");
  await storeFixture("cve-list", "CVE-2026-10002");
  await storeFixture("cve-list", "CVE-2026-10003");
}

describe("rebuilding from recorded CVE List, NVD, KEV, GitHub and OSV records", () => {
  test("merges each vulnerability into one Advisory and matches it to the starter Catalog", async () => {
    await storeAllFixtures();
    const summary = await rebuild();
    expect(summary).toMatchObject({
      records: 7,
      drafts: 7,
      skipped: 0,
      unreadable: {},
      advisories: { created: 4, updated: 0, deleted: 0, unchanged: 0 },
      conflicts: 0,
    });

    const php = await advisory("CVE-2024-4577");
    expect(php).toMatchObject({
      severity: "critical",
      cvssScore: "9.8",
      cvssVersion: "3.1",
      publishedAt: new Date("2024-06-09T19:52:00.000Z"),
      exploitedAt: new Date("2024-06-12T00:00:00.000Z"),
      firstSeenAt: NOW,
    });
    expect(php?.title).toStartWith("In PHP versions 8.1.* before 8.1.29");
    expect(php?.description).toStartWith("In PHP versions");

    const laravel = await advisory("CVE-2021-21263");
    expect(laravel).toMatchObject({
      title: "Unexpected bindings in QueryBuilder",
      severity: "medium",
      cvssScore: "4.8",
      exploitedAt: null,
    });
    const laravelAliases = await db
      .select({ alias: schema.aliases.alias, kind: schema.aliases.kind })
      .from(schema.aliases)
      .where(eq(schema.aliases.advisoryId, laravel?.id ?? -1))
      .orderBy(asc(schema.aliases.alias));
    expect(laravelAliases).toEqual([
      { alias: "CVE-2021-21263", kind: "CVE" },
      { alias: "GHSA-x7p5-p2c9-phvg", kind: "GHSA" },
    ]);

    expect(await matchesByAdvisory()).toEqual([
      ["CVE-2021-21263", "laravel", "exact", "package"],
      // NVD's CPE is exact; the CVE record's "PHP Group / PHP" would only be a name Match.
      ["CVE-2024-4577", "php", "exact", "cpe"],
      // Matched by the plugin slug in the CVE record's reference links.
      ["CVE-2026-10002", "elementor", "exact", "wordpress-plugin"],
      // "Royal Addons for Elementor" is not Elementor: no Match for CVE-2026-10003.
    ]);
    expect(describeRebuild(summary)).toContain("Advisories: 4 new");
  });

  test("keeps attribution: each Source Record points at its Advisory (ADR-0014)", async () => {
    await storeAllFixtures();
    await rebuild();
    const php = await advisory("CVE-2024-4577");
    const sources = await db
      .select({ sourceId: schema.sourceRecords.sourceId })
      .from(schema.sourceRecords)
      .where(eq(schema.sourceRecords.advisoryId, php?.id ?? -1))
      .orderBy(asc(schema.sourceRecords.sourceId));
    expect(sources.map((s) => s.sourceId)).toEqual(["cisa-kev", "cve-list", "nvd"]);
  });

  test("running it again changes nothing: no row, ID or timestamp", async () => {
    await storeAllFixtures();
    await rebuild();
    const before = await snapshot();
    const again = await rebuild(fixtureAdvisoryDraftReaders, LATER);
    expect(again.advisories).toEqual({ created: 0, updated: 0, deleted: 0, unchanged: 4 });
    expect(again.matches).toEqual({ added: 0, removed: 0, changed: 0, unchanged: 3 });
    expect(await snapshot()).toEqual(before);
  });
});

describe("enrichment from stored records (ADR-0044, ADR-0047)", () => {
  type CveRecord = { containers: Record<string, unknown> & { cna: Record<string, unknown> } };
  type NvdRecord = { cve: Record<string, unknown> };
  const cwe = (cweId: string) => [{ descriptions: [{ type: "CWE", cweId, lang: "en" }] }];
  const cisaAdp = {
    providerMetadata: { shortName: "CISA-ADP" },
    problemTypes: cwe("CWE-78"),
    metrics: [
      {
        other: {
          type: "ssvc",
          content: {
            timestamp: "2024-06-10T00:00:00Z",
            options: [
              { Exploitation: "active" },
              { Automatable: "yes" },
              { "Technical Impact": "total" },
            ],
          },
        },
      },
    ],
  };

  async function storeEnriched(withEnrichment: boolean, fetchedAt = NOW) {
    const cve = (await readAdvisoryFixture("cve-list-CVE-2024-4577.json")) as CveRecord;
    const nvd = (await readAdvisoryFixture("nvd-CVE-2024-4577.json")) as NvdRecord;
    const enriched = withEnrichment
      ? {
          ...cve,
          containers: {
            cna: { ...cve.containers.cna, problemTypes: cwe("CWE-78") },
            adp: [cisaAdp],
          },
        }
      : cve;
    const nvdWeaknesses = withEnrichment
      ? [
          {
            source: "nvd@nist.gov",
            type: "Primary",
            description: [{ lang: "en", value: "CWE-78" }],
          },
        ]
      : [];
    await store("cve-list", "CVE-2024-4577", enriched, fetchedAt);
    await store(
      "nvd",
      "CVE-2024-4577",
      { cve: { ...nvd.cve, weaknesses: nvdWeaknesses } },
      fetchedAt,
    );
    await storeFixture("cisa-kev", "CVE-2024-4577", fetchedAt);
    await storeKevList(["CVE-2024-4577"], fetchedAt);
  }

  test("stores CWE, vector, SSVC and ransomware use, and a second rebuild changes nothing", async () => {
    await storeEnriched(true);
    await rebuild();
    const php = await advisory("CVE-2024-4577");
    expect(php).toMatchObject({
      cvssVector: "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H",
      kevRansomwareUse: true,
      hasExploitReference: false,
    });
    const before = await snapshot();
    expect(before.weaknesses).toEqual([
      {
        advisoryId: php?.id as number,
        cweId: "CWE-78",
        sources: ["cve-list", "nvd"],
        fromCisaAdp: true,
      },
    ]);
    expect(before.ssvc).toEqual([
      {
        advisoryId: php?.id as number,
        exploitation: "active",
        automatable: true,
        technicalImpact: "total",
        assessedAt: new Date("2024-06-10T00:00:00Z"),
      },
    ]);
    const again = await rebuild(fixtureAdvisoryDraftReaders, LATER);
    expect(again.advisories).toMatchObject({ updated: 0, unchanged: 1 });
    expect(await snapshot()).toEqual(before);
  });

  test("a record that loses its CWE and SSVC loses them on the Advisory too", async () => {
    await storeEnriched(true);
    await rebuild();
    await storeEnriched(false, LATER);
    await rebuild(fixtureAdvisoryDraftReaders, LATER);
    const after = await snapshot();
    expect(after.weaknesses).toEqual([]);
    expect(after.ssvc).toEqual([]);
  });
});

describe("the KEV Exploited flag, whichever arrives first", () => {
  test("KEV after the Advisory: the same Advisory becomes Exploited", async () => {
    await storeFixture("nvd", "CVE-2024-4577");
    await rebuild();
    const before = await advisory("CVE-2024-4577");
    expect(before?.exploitedAt).toBeNull();

    await storeFixture("cisa-kev", "CVE-2024-4577", LATER);
    await storeKevList(["CVE-2024-4577"], LATER);
    const summary = await rebuild(fixtureAdvisoryDraftReaders, LATER);
    expect(summary.advisories).toMatchObject({ created: 0, updated: 1 });
    const after = await advisory("CVE-2024-4577");
    expect(after?.id).toBe(before?.id as number);
    expect(after?.exploitedAt).toEqual(new Date("2024-06-12T00:00:00Z"));
    expect(after?.firstSeenAt).toEqual(NOW);
    expect(after?.updatedAt).toEqual(LATER);
  });

  test("KEV before the Advisory: a KEV-only Advisory, later filled in by NVD", async () => {
    await storeFixture("cisa-kev", "CVE-2024-4577");
    await storeKevList(["CVE-2024-4577"]);
    await rebuild();
    const kevOnly = await advisory("CVE-2024-4577");
    expect(kevOnly).toMatchObject({ severity: "unscored", publishedAt: null });
    expect(kevOnly?.exploitedAt).toEqual(new Date("2024-06-12T00:00:00Z"));
    expect(kevOnly?.title).toStartWith("PHP, specifically Windows-based PHP");

    await storeFixture("nvd", "CVE-2024-4577", LATER);
    await rebuild(fixtureAdvisoryDraftReaders, LATER);
    const filled = await advisory("CVE-2024-4577");
    expect(filled?.id).toBe(kevOnly?.id as number);
    expect(filled).toMatchObject({ severity: "critical", cvssScore: "9.8" });
    expect(filled?.exploitedAt).toEqual(new Date("2024-06-12T00:00:00Z"));
    expect(filled?.title).toStartWith("In PHP versions");
  });
});

describe("Exploited follows the latest KEV catalog only (ADR-0026)", () => {
  test("a CVE in one catalog list and missing from the next stops being Exploited", async () => {
    await storeFixture("nvd", "CVE-2024-4577");
    await storeFixture("cisa-kev", "CVE-2024-4577");
    await storeKevList(["CVE-2024-4577", "CVE-2023-0001"], NOW, "2026.12.18");
    await rebuild();
    expect((await advisory("CVE-2024-4577"))?.exploitedAt).toEqual(
      new Date("2024-06-12T00:00:00Z"),
    );

    // CISA removes it: the next download's list no longer names it. Its own
    // KEV record stays stored, but no longer counts.
    await storeKevList(["CVE-2023-0001"], LATER, "2026.12.19");
    const summary = await rebuild(fixtureAdvisoryDraftReaders, LATER);
    expect(summary.advisories).toMatchObject({ updated: 1, deleted: 0 });
    const removed = await advisory("CVE-2024-4577");
    expect(removed?.exploitedAt).toBeNull();
    expect(removed?.severity).toBe("critical");

    // CISA adds it back: Exploited again, with its KEV date.
    await storeKevList(["CVE-2023-0001", "CVE-2024-4577"], LATER, "2026.12.20");
    await rebuild(fixtureAdvisoryDraftReaders, LATER);
    expect((await advisory("CVE-2024-4577"))?.exploitedAt).toEqual(
      new Date("2024-06-12T00:00:00Z"),
    );
  });

  test("with no catalog list stored, nothing is Exploited", async () => {
    await storeFixture("cisa-kev", "CVE-2024-4577");
    await rebuild();
    expect((await advisory("CVE-2024-4577"))?.exploitedAt).toBeNull();
  });

  test("the list record is never read as an Advisory record", async () => {
    let calls = 0;
    const counting: AdvisoryDraftReader = {
      sourceId: "cisa-kev",
      origin: "kev",
      read: (record) => {
        calls += 1;
        expect(record.externalId).not.toBe(CISA_KEV_CATALOG_LIST_ID);
        return null;
      },
    };
    await storeFixture("cisa-kev", "CVE-2024-4577");
    await storeKevList(["CVE-2024-4577"]);
    const summary = await rebuild([counting]);
    expect(calls).toBe(1);
    expect(summary.records).toBe(1);
    const [list] = await db
      .select({ advisoryId: schema.sourceRecords.advisoryId })
      .from(schema.sourceRecords)
      .where(eq(schema.sourceRecords.externalId, CISA_KEV_CATALOG_LIST_ID));
    expect(list?.advisoryId).toBeNull();
  });
});

describe("conflicting CVE IDs (ADR-0007)", () => {
  test("are flagged, not merged, and the flag clears when the Sources agree again", async () => {
    await storeFixture("cve-list", "CVE-2026-10002");
    await storeFixture("cve-list", "CVE-2026-10003");
    await storeFixture("github-advisories", "GHSA-2222-3333-4444");
    const summary = await rebuild();
    expect(summary.conflicts).toBe(1);
    expect((await snapshot()).advisories.map((a) => a.displayId)).toEqual([
      "CVE-2026-10002",
      "CVE-2026-10003",
    ]);
    const [conflict] = await db.select().from(schema.mergeConflicts);
    expect(conflict).toMatchObject({
      key: "CVE-2026-10002 CVE-2026-10003",
      cveIds: ["CVE-2026-10002", "CVE-2026-10003"],
      sharedAliases: [],
      sourceRecordIds: [1, 2, 3],
      heldBackSourceRecordIds: [3],
      firstDetectedAt: NOW,
    });
    const ghsaRecord = await db
      .select({ advisoryId: schema.sourceRecords.advisoryId })
      .from(schema.sourceRecords)
      .where(eq(schema.sourceRecords.externalId, "GHSA-2222-3333-4444"));
    expect(ghsaRecord).toEqual([{ advisoryId: null }]);
    const ghsaAlias = await db
      .select()
      .from(schema.aliases)
      .where(eq(schema.aliases.alias, "GHSA-2222-3333-4444"));
    expect(ghsaAlias).toEqual([]);

    // The same conflict on the next rebuild keeps its first-detected time.
    await rebuild(fixtureAdvisoryDraftReaders, LATER);
    expect((await db.select().from(schema.mergeConflicts))[0]?.firstDetectedAt).toEqual(NOW);

    // GitHub corrects its record to name one CVE: the GHSA joins it and the flag goes.
    const corrected = (await readAdvisoryFixture(
      "github-advisories-GHSA-2222-3333-4444.json",
    )) as Record<string, unknown>;
    await store("github-advisories", "GHSA-2222-3333-4444", {
      ...corrected,
      identifiers: [
        { type: "GHSA", value: "GHSA-2222-3333-4444" },
        { type: "CVE", value: "CVE-2026-10002" },
      ],
    });
    const fixed = await rebuild(fixtureAdvisoryDraftReaders, LATER);
    expect(fixed.conflicts).toBe(0);
    expect(await db.select().from(schema.mergeConflicts)).toEqual([]);
    const owner = await db
      .select({ displayId: schema.advisories.displayId })
      .from(schema.aliases)
      .innerJoin(schema.advisories, eq(schema.advisories.id, schema.aliases.advisoryId))
      .where(eq(schema.aliases.alias, "GHSA-2222-3333-4444"));
    expect(owner).toEqual([{ displayId: "CVE-2026-10002" }]);
  });
});

describe("Advisories keep their row as they change", () => {
  const ghsa = async () =>
    (await readAdvisoryFixture("github-advisories-GHSA-x7p5-p2c9-phvg.json")) as Record<
      string,
      unknown
    >;

  test("a GHSA that later gains a CVE keeps its ID and is shown under the CVE", async () => {
    await store("github-advisories", "GHSA-x7p5-p2c9-phvg", {
      ...(await ghsa()),
      cve_id: null,
      identifiers: [{ type: "GHSA", value: "GHSA-x7p5-p2c9-phvg" }],
    });
    await rebuild();
    const before = await advisory("GHSA-x7p5-p2c9-phvg");
    expect(before).toBeDefined();
    const matchesBefore = await matchesByAdvisory();

    await storeFixture("github-advisories", "GHSA-x7p5-p2c9-phvg", LATER);
    await rebuild(fixtureAdvisoryDraftReaders, LATER);
    expect(await advisory("GHSA-x7p5-p2c9-phvg")).toBeUndefined();
    expect((await advisory("CVE-2021-21263"))?.id).toBe(before?.id as number);
    expect((await matchesByAdvisory()).map((m) => m.slice(1))).toEqual(
      matchesBefore.map((m) => m.slice(1)),
    );
  });

  test("two Advisories joined by a new record become one, keeping the CVE's row", async () => {
    await storeFixture("nvd", "CVE-2024-4577");
    await store("osv", "PHP-1", { id: "PHP-1", modified: "2024-06-10T00:00:00Z", summary: "x" });
    await rebuild();
    const cve = await advisory("CVE-2024-4577");
    expect((await snapshot()).advisories).toHaveLength(2);

    await store("osv", "PHP-1", {
      id: "PHP-1",
      modified: "2024-06-11T00:00:00Z",
      aliases: ["CVE-2024-4577"],
    });
    const summary = await rebuild();
    expect(summary.advisories).toMatchObject({ deleted: 1, created: 0 });
    const rows = (await snapshot()).advisories;
    expect(rows.map((r) => [r.id, r.displayId])).toEqual([[cve?.id as number, "CVE-2024-4577"]]);
  });

  test("an Advisory whose last record is withdrawn is removed with its Matches", async () => {
    await storeFixture("osv", "GHSA-x7p5-p2c9-phvg");
    await rebuild();
    expect(await matchesByAdvisory()).toHaveLength(1);

    const osv = (await readAdvisoryFixture("osv-GHSA-x7p5-p2c9-phvg.json")) as object;
    await store("osv", "GHSA-x7p5-p2c9-phvg", { ...osv, withdrawn: "2024-02-01T00:00:00Z" });
    const summary = await rebuild();
    expect(summary).toMatchObject({ skipped: 1, advisories: { deleted: 1 } });
    expect(await snapshot()).toMatchObject({ advisories: [], aliases: [], matches: [] });
  });
});

describe("matching follows the Catalog", () => {
  test("a Catalog change is picked up by the next rebuild", async () => {
    await storeFixture("cve-list", "CVE-2026-10003");
    await rebuild();
    expect(await matchesByAdvisory()).toEqual([]);

    await loadCatalog(
      db,
      aCatalog()
        .withProduct(
          aProduct()
            .named("Royal Addons")
            .withIdentifier(cveName("wpdevteam", "Royal Addons for Elementor")),
          aProduct().named("Page builders").withIdentifier(keyword("cross-site scripting")),
          aProduct()
            .named("Laravel")
            .withSlug("laravel")
            .withIdentifier(pkg("Packagist", "laravel/framework")),
        )
        .build(),
    );
    const summary = await rebuild();
    expect(summary.matches).toEqual({ added: 2, removed: 0, changed: 0, unchanged: 0 });
    expect(await matchesByAdvisory()).toEqual([
      ["CVE-2026-10003", "page-builders", "possible", "keyword"],
      ["CVE-2026-10003", "royal-addons", "name", "cve-name"],
    ]);

    // Royal Addons gains an exact Identifier; the keyword Product's keyword no longer fits.
    await loadCatalog(
      db,
      aCatalog()
        .withProduct(
          aProduct()
            .named("Royal Addons")
            .withIdentifier(wordpressPlugin("royal-elementor-addons")),
          aProduct().named("Page builders").withIdentifier(keyword("sql injection")),
        )
        .build(),
    );
    const edited = await rebuild();
    expect(edited.matches).toEqual({ added: 0, removed: 1, changed: 1, unchanged: 0 });
    expect(await matchesByAdvisory()).toEqual([
      ["CVE-2026-10003", "royal-addons", "exact", "wordpress-plugin"],
    ]);
  });
});

describe("a Catalog load re-matches existing Advisories (ADR-0028)", () => {
  const royalAddons = () =>
    aCatalog()
      .withProduct(
        aProduct()
          .named("Royal Addons")
          .withIdentifier(cveName("wpdevteam", "Royal Addons for Elementor")),
      )
      .build();
  const changedOnly = () =>
    rebuildAdvisories(db, { readers: fixtureAdvisoryDraftReaders, now: LATER, onlyChanged: true });

  test("a new Identifier is matched by the next changed-only rebuild, with no record changing", async () => {
    await storeFixture("cve-list", "CVE-2026-10003");
    await rebuild();
    expect(await matchesByAdvisory()).toEqual([]);

    await loadCatalog(db, royalAddons());
    await changedOnly();
    expect(await matchesByAdvisory()).toEqual([
      ["CVE-2026-10003", "royal-addons", "name", "cve-name"],
    ]);
  });

  test("loading the same Catalog again merges nothing", async () => {
    await storeFixture("cve-list", "CVE-2026-10003");
    await loadCatalog(db, royalAddons());
    await rebuild();
    await loadCatalog(db, royalAddons());
    expect(await changedOnly()).toMatchObject({ records: 0 });
  });
});

describe("untrusted or unknown records", () => {
  test("a record its reader cannot read is counted and skipped; the rest still merge", async () => {
    await storeFixture("nvd", "CVE-2024-4577");
    await store("nvd", "CVE-2024-0000", { cve: { id: "<script>" } });
    const summary = await rebuild();
    expect(summary).toMatchObject({ records: 2, drafts: 1, unreadable: { nvd: 1 } });
    expect(describeRebuild(summary)).toContain("Unreadable records: nvd: 1.");
    expect(describeRebuild(summary)).not.toContain("script");
    expect((await snapshot()).advisories.map((a) => a.displayId)).toEqual(["CVE-2024-4577"]);
  });

  test("a reader whose draft fails the check is treated as unreadable", async () => {
    await storeFixture("nvd", "CVE-2024-4577");
    const broken: AdvisoryDraftReader = {
      sourceId: "nvd",
      origin: "nvd",
      read: () => ({ aliases: [] }) as never,
    };
    const summary = await rebuild([broken]);
    expect(summary).toMatchObject({ drafts: 0, unreadable: { nvd: 1 } });
  });

  test("records of Sources with no reader are left alone", async () => {
    await store("example", "EXA-1", { id: "EXA-1" });
    await storeFixture("nvd", "CVE-2024-4577");
    const summary = await rebuild();
    expect(summary.records).toBe(1);
    expect(await rebuild([])).toMatchObject({
      records: 0,
      advisories: { deleted: 1 },
    });
  });

  test("text from a record is stored as plain data, never as SQL", async () => {
    const hostile = "x'); DROP TABLE advisories; --";
    await store("osv", "OSV-1", {
      id: "OSV-1",
      modified: "2024-01-01T00:00:00Z",
      summary: hostile,
    });
    await rebuild();
    expect((await advisory("OSV-1"))?.title).toBe(hostile);
  });
});

describe("a reader that breaks never deletes Advisories", () => {
  test("Advisories of unreadable records stay, unchanged, with their Aliases and Matches", async () => {
    await storeAllFixtures();
    await rebuild();
    const before = await snapshot();

    const failingNvd: AdvisoryDraftReader = {
      sourceId: "nvd",
      origin: "nvd",
      read: () => {
        throw new Error("new upstream format");
      },
    };
    const failingCveList: AdvisoryDraftReader = {
      ...failingNvd,
      sourceId: "cve-list",
      origin: "cve-record",
    };
    const readers = fixtureAdvisoryDraftReaders.filter(
      (r) => r.sourceId !== "nvd" && r.sourceId !== "cve-list",
    );
    const summary = await rebuild([...readers, failingNvd, failingCveList], LATER);
    expect(summary.unreadable).toEqual({ nvd: 1, "cve-list": 3 });
    expect(summary.advisories.deleted).toBe(0);
    const during = await snapshot();
    // CVE-2026-10002 and -10003 come only from the CVE List: kept exactly as they were.
    for (const id of ["CVE-2026-10002", "CVE-2026-10003"]) {
      expect(during.advisories.find((a) => a.displayId === id)).toEqual(
        before.advisories.find((a) => a.displayId === id),
      );
    }
    expect(during.aliases).toEqual(before.aliases);
    expect(during.matches.map((m) => [m.advisoryId, m.productId])).toEqual(
      before.matches.map((m) => [m.advisoryId, m.productId]),
    );

    // Once the readers work again, everything is as before.
    await rebuild(fixtureAdvisoryDraftReaders, LATER);
    const after = await snapshot();
    expect(after.advisories.map((a) => [a.id, a.displayId, a.title, a.severity])).toEqual(
      before.advisories.map((a) => [a.id, a.displayId, a.title, a.severity]),
    );
    expect(after.matches).toEqual(before.matches);
  });
});

describe("merging only what changed (ADR-0028)", () => {
  const changedOnly = (now = LATER) =>
    rebuildAdvisories(db, { readers: fixtureAdvisoryDraftReaders, now, onlyChanged: true });

  const storeAll = async (fetchedAt: Date) => {
    for (const [sourceId, externalId] of [
      ["cve-list", "CVE-2024-4577"],
      ["github-advisories", "GHSA-x7p5-p2c9-phvg"],
      ["cve-list", "CVE-2026-10002"],
    ] as const) {
      await storeFixture(sourceId, externalId, fetchedAt);
    }
    await storeFixture("cisa-kev", "CVE-2024-4577", fetchedAt);
    await storeKevList(["CVE-2024-4577"], fetchedAt);
  };

  test("with nothing changed it reads nothing", async () => {
    await storeFixture("nvd", "CVE-2024-4577");
    await rebuild();
    expect(await changedOnly()).toMatchObject({ records: 0, drafts: 0 });
  });

  test("reads only the changed record and those sharing an Alias with it", async () => {
    await storeFixture("nvd", "CVE-2024-4577");
    await storeFixture("github-advisories", "GHSA-2222-3333-4444");
    await rebuild();
    await storeFixture("cve-list", "CVE-2024-4577", LATER);
    const summary = await changedOnly();
    // The new CVE List record and the NVD record of the same CVE; never the unrelated GHSA.
    expect(summary).toMatchObject({ records: 2, drafts: 2 });
    expect(summary.advisories).toMatchObject({ created: 0, updated: 1 });
  });

  test("merging step by step ends where a full rebuild does", async () => {
    await storeFixture("nvd", "CVE-2024-4577");
    await storeFixture("osv", "GHSA-x7p5-p2c9-phvg");
    await changedOnly(NOW);
    await storeAll(LATER);
    await changedOnly();
    const stepByStep = await snapshot();

    const full = await rebuild(fixtureAdvisoryDraftReaders, LATER);
    expect(full.advisories).toMatchObject({ created: 0, updated: 0, deleted: 0 });
    expect(full.matches).toMatchObject({ added: 0, removed: 0, changed: 0 });
    expect(await snapshot()).toEqual(stepByStep);
  });

  test("a new KEV catalog list changes Exploited without any CVE record changing", async () => {
    await storeFixture("nvd", "CVE-2024-4577");
    await storeFixture("cisa-kev", "CVE-2024-4577");
    await storeKevList(["CVE-2024-4577"]);
    await rebuild();
    expect((await advisory("CVE-2024-4577"))?.exploitedAt).not.toBeNull();

    await storeKevList([], LATER, "2026.12.20");
    await changedOnly();
    expect((await advisory("CVE-2024-4577"))?.exploitedAt).toBeNull();
    await storeKevList(["CVE-2024-4577"], LATER, "2026.12.21");
    await changedOnly();
    expect((await advisory("CVE-2024-4577"))?.exploitedAt).not.toBeNull();
  });

  test("a KEV list a Sync stores while the old one is being merged stays pending", async () => {
    await storeFixture("nvd", "CVE-2024-4577");
    await storeFixture("cisa-kev", "CVE-2024-4577");
    await storeKevList([]);
    await rebuild();
    await storeKevList([], LATER, "2026.12.20");

    // CISA adds the CVE, and the Sync stores that list just before the rebuild
    // marks the previous one merged.
    const racingList = {
      catalogVersion: "2026.12.21",
      dateReleased: LATER.toISOString(),
      cveIds: ["CVE-2024-4577"],
    };
    const stopRacing = storeBeforeFirstMergedMark(
      db
        .update(schema.sourceRecords)
        .set({ payload: racingList, contentHash: "racing list", mergePending: true })
        .where(eq(schema.sourceRecords.externalId, CISA_KEV_CATALOG_LIST_ID))
        .toSQL(),
    );
    try {
      await changedOnly();
    } finally {
      stopRacing();
    }
    await changedOnly();
    expect((await advisory("CVE-2024-4577"))?.exploitedAt).not.toBeNull();
  });

  test("a withdrawn record removes its Advisory and Matches without a full rebuild", async () => {
    await storeFixture("osv", "GHSA-x7p5-p2c9-phvg");
    await rebuild();
    expect(await matchesByAdvisory()).toHaveLength(1);
    const osv = (await readAdvisoryFixture("osv-GHSA-x7p5-p2c9-phvg.json")) as object;
    await store("osv", "GHSA-x7p5-p2c9-phvg", { ...osv, withdrawn: "2024-02-01T00:00:00Z" }, LATER);
    expect(await changedOnly()).toMatchObject({ skipped: 1, advisories: { deleted: 1 } });
    expect(await snapshot()).toMatchObject({ advisories: [], aliases: [], matches: [] });
  });

  test("a record a Sync changed while it was being merged stays pending", async () => {
    await storeFixture("nvd", "CVE-2024-4577");
    const [row] = await db.select().from(schema.sourceRecords);
    await markRecordsMerged(db, [{ id: row?.id as number, hash: "an older hash", aliases: [] }]);
    const [after] = await db.select().from(schema.sourceRecords);
    expect(after?.mergePending).toBe(true);
    await markRecordsMerged(db, [
      { id: row?.id as number, hash: row?.contentHash as string, aliases: ["CVE-2024-4577"] },
    ]);
    const [merged] = await db.select().from(schema.sourceRecords);
    expect(merged).toMatchObject({ mergePending: false, aliases: ["CVE-2024-4577"] });
  });
});
