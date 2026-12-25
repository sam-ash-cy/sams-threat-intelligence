import { afterAll, beforeEach, expect, test } from "bun:test";
import { aCatalog, aCategory, aProduct, pkg } from "@sti/testing";
import { sql } from "drizzle-orm";
import { loadCatalog } from "../catalog/load-catalog-into-db.ts";
import { readCatalogFromDb } from "../catalog/read-catalog-from-db.ts";
import { schema } from "../index.ts";
import { createTestDb } from "../test-database.ts";
import { readAdminAudit } from "./admin-audit-store.ts";
import {
  deleteCatalogEntry,
  previewCatalogFilters,
  readCatalogEntryYaml,
  saveCatalogEdit,
} from "./catalog-editor-store.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const NOW = new Date("2026-12-24T12:00:00Z");

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE advisories, products, categories, vendors, match_decisions, admin_audit RESTART IDENTITY CASCADE`,
  );
  const web = aCategory().named("Web Servers").withSlug("web-servers");
  await loadCatalog(
    db,
    aCatalog()
      .withCategory(web, aCategory().named("Proxies").withSlug("proxies").under("web-servers"))
      .withProduct(
        aProduct()
          .named("nginx")
          .withSlug("nginx")
          .inCategories("web-servers")
          .withIdentifier(pkg("npm", "nginx")),
      )
      .build(),
  );
});

test("an entry read as YAML saves back unchanged, and the save is audited", async () => {
  const yaml = (await readCatalogEntryYaml(db, "product", "nginx")) as string;
  expect(yaml).toContain("nginx");
  const catalogBefore = await readCatalogFromDb(db);

  expect(await saveCatalogEdit(db, yaml, NOW)).toEqual({
    result: "saved",
    products: ["nginx"],
    categories: [],
  });
  const category = (await readCatalogEntryYaml(db, "category", "proxies")) as string;
  expect(await saveCatalogEdit(db, category, NOW)).toMatchObject({ result: "saved" });
  expect(await readCatalogFromDb(db)).toEqual(catalogBefore);

  const [entry] = (await readAdminAudit(db, { limit: 1 })).items;
  expect(entry).toMatchObject({ at: NOW, action: "catalog.save", target: "category:proxies" });
  expect(await readCatalogEntryYaml(db, "product", "missing")).toBeNull();
});

test("an edit changes Identifiers, and its audit row has before and after", async () => {
  const yaml = (await readCatalogEntryYaml(db, "product", "nginx")) as string;
  const edited = yaml.replace(/"?npm"?/, "PyPI");
  expect(await saveCatalogEdit(db, edited, NOW)).toMatchObject({ result: "saved" });
  const nginx = (await readCatalogFromDb(db)).products.find((p) => p.slug === "nginx");
  expect(nginx?.identifiers).toEqual([pkg("PyPI", "nginx")]);
  const [entry] = (await readAdminAudit(db, { limit: 1 })).items;
  expect(JSON.stringify(entry?.before)).toContain("npm");
  expect(JSON.stringify(entry?.after)).toContain("PyPI");
});

test("a refused edit names its problems and changes nothing", async () => {
  const catalogBefore = await readCatalogFromDb(db);
  const cases = [
    "products: [{ name: nginx, slug: nginx, identifiers: [{ nonsense: 1 }] }]",
    "categories: [{ name: Unknown Parent, parents: [{ name: no-such-category }] }]",
    // A cycle: Web Servers under its own child.
    "categories: [{ name: Web Servers, slug: web-servers, parents: [{ name: proxies }] }]",
    "vendors: [{ name: Someone }]",
    // A new slug with nginx's Identifier would overwrite nginx.
    "products: [{ name: nginx plus, identifiers: [{ package: { ecosystem: npm, name: nginx } }] }]",
    "products: [: broken",
  ];
  for (const yaml of cases) {
    const saved = await saveCatalogEdit(db, yaml, NOW);
    expect(saved.result).toBe("invalid");
    expect((saved as { problems: string[] }).problems.length).toBeGreaterThan(0);
  }
  expect(await readCatalogFromDb(db)).toEqual(catalogBefore);
  expect((await readAdminAudit(db, { limit: 100 })).items).toEqual([]);
});

test("the preview counts each filter's Advisories without saving", async () => {
  const yaml =
    "categories: [{ name: Critical, slug: critical, kind: advisory-filter, filter: { severity: [critical] } }]";
  expect(await previewCatalogFilters(db, yaml)).toEqual({
    result: "valid",
    filters: [{ slug: "critical", advisoryCount: 0 }],
  });
  expect((await previewCatalogFilters(db, "categories: [{ name: X, filter: {} }]")).result).toBe(
    "invalid",
  );
  expect((await readCatalogFromDb(db)).categories.map((c) => c.slug)).not.toContain("critical");
});

test("a Category with child Categories or Products is not deleted", async () => {
  expect(await deleteCatalogEntry(db, "category", "web-servers", NOW)).toEqual({
    result: "invalid",
    problems: [
      'Category "web-servers" still has child Categories; move or delete them first',
      'Category "web-servers" still has Products; move them to another Category first',
    ],
  });
  expect(await readCatalogEntryYaml(db, "category", "web-servers")).not.toBeNull();
  expect((await readAdminAudit(db, { limit: 100 })).items).toEqual([]);
});

test("a Product or an empty Category is deleted, its audit row keeping the entry", async () => {
  await db.insert(schema.matchDecisions).values([
    { advisoryDisplayId: "CVE-2026-1", productSlug: "nginx", decision: "rejected" },
    { advisoryDisplayId: "CVE-2026-1", productSlug: "other", decision: "rejected" },
  ]);
  expect(await deleteCatalogEntry(db, "product", "nginx", NOW)).toEqual({ result: "deleted" });
  // Its decisions go too, so a Product added back under the slug starts afresh.
  expect((await db.select().from(schema.matchDecisions)).map((d) => d.productSlug)).toEqual([
    "other",
  ]);
  expect(await readCatalogEntryYaml(db, "product", "nginx")).toBeNull();
  const [product] = (await readAdminAudit(db, { limit: 1 })).items;
  expect(product).toMatchObject({ action: "catalog.delete", target: "product:nginx", after: null });
  expect(JSON.stringify(product?.before)).toContain("nginx");

  expect(await deleteCatalogEntry(db, "category", "proxies", NOW)).toEqual({ result: "deleted" });
  // Now childless and empty, the parent goes too.
  expect(await deleteCatalogEntry(db, "category", "web-servers", NOW)).toEqual({
    result: "deleted",
  });
  expect((await readCatalogFromDb(db)).categories).toEqual([]);
  expect(await deleteCatalogEntry(db, "product", "nginx", NOW)).toEqual({ result: "not-found" });
  expect((await readAdminAudit(db, { limit: 100 })).items).toHaveLength(3);
});
