import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Route } from "@sti/core";
import { fixtureAdvisoryDraftReaders, readAdvisoryFixture } from "@sti/testing";
import { rebuildAdvisories } from "../advisories/rebuild-advisories.ts";
import { storeSourceRecords } from "../sync/store-source-records.ts";
import { registerSource } from "../sync/sync-state-store.ts";
import { createTestDb } from "../test-database.ts";
import { loadCatalog } from "./load-catalog-into-db.ts";
import { readCatalogFile } from "./read-catalog-file.ts";
import { readProductFixes } from "./read-product-fixes.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const NOW = new Date("2026-12-19T12:00:00Z");
const STARTER = `${import.meta.dir}/../../../../catalog/starter.yaml`;
const ROUTES: Record<string, Route> = { nvd: "keyed", "github-advisories": "keyed" };

async function store(sourceId: string, externalId: string, payload: unknown) {
  await registerSource(db, { id: sourceId, route: ROUTES[sourceId] ?? "aggregator" });
  await storeSourceRecords(
    db,
    sourceId,
    [{ externalId, payload, payloadJson: JSON.stringify(payload), modifiedAt: null }],
    NOW,
  );
}

const PATCH = "https://github.com/php/php-src/commit/4dd9a36";

beforeAll(async () => {
  await loadCatalog(db, await readCatalogFile(STARTER));
  await store(
    "cve-list",
    "CVE-2024-4577",
    await readAdvisoryFixture("cve-list-CVE-2024-4577.json"),
  );
  // NVD's record with a Patch link added, once more and once as a script link.
  const nvd = (await readAdvisoryFixture("nvd-CVE-2024-4577.json")) as {
    cve: { references: { url: string; tags?: string[] }[] };
  };
  nvd.cve.references.push(
    { url: PATCH, tags: ["Patch"] },
    { url: PATCH, tags: ["Patch"] },
    { url: "javascript:alert(1)", tags: ["Patch"] },
  );
  await store("nvd", "CVE-2024-4577", nvd);
  await store(
    "osv",
    "GHSA-x7p5-p2c9-phvg",
    await readAdvisoryFixture("osv-GHSA-x7p5-p2c9-phvg.json"),
  );
  await rebuildAdvisories(db, { readers: fixtureAdvisoryDraftReaders, now: NOW });
});

const read = (slug: string, limit = 50) =>
  readProductFixes(
    db,
    slug,
    { limit },
    {
      readers: fixtureAdvisoryDraftReaders,
      nameOf: (id) => `name of ${id}`,
    },
  );

test("each Source's stated versions for this Product, and its Patch links once, http(s) only", async () => {
  const page = await read("php");
  expect(page?.next).toBeNull();
  const [item] = page?.items ?? [];
  expect(item?.id).toBe("CVE-2024-4577");
  expect(item?.versions).toEqual([
    {
      sourceId: "cve-list",
      source: "name of cve-list",
      affected: [">= 8.1.*, < 8.1.29", ">= 8.2.*, < 8.2.20", ">= 8.3.*, < 8.3.8"],
      fixed: ["8.1.29", "8.2.20", "8.3.8"],
    },
    expect.objectContaining({ sourceId: "nvd", source: "name of nvd", fixed: [] }),
  ]);
  expect(item?.patches).toEqual([{ url: PATCH, source: "name of nvd" }]);
});

test("OSV's fixed version for a package Product", async () => {
  const [item] = (await read("laravel"))?.items ?? [];
  expect(item?.versions.map((v) => v.sourceId)).toEqual(["osv"]);
  expect(item?.versions[0]?.fixed.length).toBeGreaterThan(0);
});

test("pages like the Advisory list, and a Product not in the Catalog is null", async () => {
  expect((await read("php", 1))?.items).toHaveLength(1);
  expect(await read("wordpress")).toEqual({ items: [], next: null });
  expect(await read("nothing-here")).toBeNull();
});
