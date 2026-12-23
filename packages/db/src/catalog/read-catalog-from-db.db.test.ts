import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import {
  aCatalog,
  aCategory,
  aProduct,
  cveName,
  keyword,
  pkg,
  wordpressPlugin,
} from "@sti/testing";
import { sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { createTestDb } from "../test-database.ts";
import { formatCatalogYaml } from "./format-catalog-yaml.ts";
import { loadCatalog } from "./load-catalog-into-db.ts";
import { parseCatalogYaml, readCatalogFile } from "./read-catalog-file.ts";
import { catalogIsEmpty, readCatalogFromDb } from "./read-catalog-from-db.ts";

const handle = await createTestDb();
const db: Database = handle.db;
afterAll(() => handle.close());

beforeEach(async () => {
  await db.execute(sql`TRUNCATE products, categories, vendors RESTART IDENTITY CASCADE`);
});

const STARTER = `${import.meta.dir}/../../../../catalog/starter.yaml`;

/** Exports the Catalog, loads the file into an emptied database, and reads it back. */
async function exportAndReload() {
  const yaml = formatCatalogYaml(await readCatalogFromDb(db));
  await db.execute(sql`TRUNCATE products, categories, vendors RESTART IDENTITY CASCADE`);
  await loadCatalog(db, parseCatalogYaml(yaml));
  return readCatalogFromDb(db);
}

describe("exporting the Catalog from the database", () => {
  test("is empty until something is loaded", async () => {
    expect(await catalogIsEmpty(db)).toBe(true);
    await loadCatalog(db, aCatalog().withCategory(aCategory().named("CMS")).build());
    expect(await catalogIsEmpty(db)).toBe(false);
  });

  test("the starter catalog exports to YAML that reads back the same and loads unchanged", async () => {
    const starter = await readCatalogFile(STARTER);
    await loadCatalog(db, starter);
    const fromDb = await readCatalogFromDb(db);
    const byName = <T extends { name: string }>(list: readonly T[]) =>
      [...list].sort((a, b) => a.name.localeCompare(b.name));
    expect(byName(fromDb.products)).toEqual(byName(starter.products));
    // Every starter Category has Products, so the import made each active.
    expect(byName(fromDb.categories)).toEqual(
      // The file's "keep the parents" mark is not stored.
      byName(starter.categories).map(({ keepsDatabaseParents: _, ...c }) => ({
        ...c,
        active: true,
      })),
    );

    const exported = parseCatalogYaml(formatCatalogYaml(fromDb));
    // `active` is left out of the file and follows the content again.
    expect(exported).toEqual({
      ...fromDb,
      categories: fromDb.categories.map((c) => ({ ...c, active: null })),
    });
    const summary = await loadCatalog(db, exported);
    expect(summary.products).toEqual({ created: 0, updated: 0, unchanged: 5 });
    expect(summary.identifiers).toEqual({ added: 0, removed: 0 });
  });

  test("keeps keywords, watch-all and names YAML would misread", async () => {
    const catalog = aCatalog()
      .withCategory(
        aCategory().named("Plugins: #1").withSlug("plugins").watchingAll("wordpress-plugin"),
      )
      .withProduct(
        aProduct().named("yes").inCategories("plugins").withIdentifier(wordpressPlugin("yes")),
        aProduct().named("Odd: 'name' #x").withIdentifier(keyword("null"), keyword("- dash")),
        aProduct().named("123").withIdentifier(pkg("npm", "@a/b"), cveName("Ven: dor", "P#")),
      )
      .build();
    await loadCatalog(db, catalog);
    const fromDb = await readCatalogFromDb(db);
    expect(await exportAndReload()).toEqual(fromDb);
    expect(fromDb.categories[0]?.watchAll).toEqual(["wordpress-plugin"]);
  });

  test("keeps the Category tree, kinds, text and links", async () => {
    const catalog = parseCatalogYaml(`
categories:
  - name: Standards
    kind: directory
    icon: scale
    featured: true
    active: false
  - name: NIST CSF
    kind: directory
    parents: [{ name: Standards, position: 3 }]
    related: [SQL Injection]
    description: The NIST Cybersecurity Framework.
    seo-title: NIST CSF
    seo-description: What it is.
    links: [{ label: NIST, url: "https://www.nist.gov/cyberframework" }]
  - name: SQL Injection
    kind: advisory-filter
    filter: { cwe: [89] }
`);
    await loadCatalog(db, catalog);
    const fromDb = await readCatalogFromDb(db);
    const byName = <T extends { name: string }>(list: readonly T[]) =>
      [...list].sort((a, b) => a.name.localeCompare(b.name));
    // Standards is left inactive; the other two have content, so are made active.
    expect(byName(fromDb.categories)).toEqual(
      byName(catalog.categories).map(({ keepsDatabaseParents: _, ...c }) => ({
        ...c,
        active: c.active ?? true,
      })),
    );
    expect(await exportAndReload()).toEqual(fromDb);
  });
});

describe("exporting Vendors", () => {
  test("a database holding only Vendors is not empty, so the starter is not seeded into it", async () => {
    await loadCatalog(db, parseCatalogYaml("vendors: [{ name: Acme }]"));
    expect(await catalogIsEmpty(db)).toBe(false);
  });

  test("Vendors, their names and each Product's Vendor, description and website export and load back unchanged", async () => {
    const catalog = parseCatalogYaml(`
vendors:
  - name: The PHP Group
    slug: php-group
    description: Makes PHP.
    website: https://www.php.net
    security-url: https://www.php.net/security
    cpe-vendors: [php]
    cve-vendors: [PHP Group]
products:
  - name: PHP
    vendor: php-group
    description: The PHP language.
    website: https://www.php.net
    identifiers: [{ cpe: "cpe:2.3:a:php:php" }]
`);
    await loadCatalog(db, catalog);
    const fromDb = await readCatalogFromDb(db);
    expect(fromDb.vendors).toEqual(catalog.vendors);
    expect(fromDb.products[0]).toMatchObject({
      vendor: "php-group",
      description: "The PHP language.",
      website: "https://www.php.net",
    });
    expect(await exportAndReload()).toEqual(fromDb);
  });
});
