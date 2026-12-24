// The checks of ADR-0061 on every file in catalog/: they load together into an empty database.
import { afterAll, expect, test } from "bun:test";
import { matchTierFor, parseCatalog } from "@sti/core";
import { createTestDb } from "../test-database.ts";
import { loadCatalog } from "./load-catalog-into-db.ts";
import { readCatalogFilesInLoadOrder } from "./read-catalog-files-in-load-order.ts";

const folder = `${import.meta.dir}/../../../../catalog`;
const ordered = await readCatalogFilesInLoadOrder(folder);
const files = ordered.map((one) => one.file);
// taxonomy.yaml and starter.yaml are older than the ADR-0061 rules for a domain file.
const domainFiles = ordered.filter((one) => !/(taxonomy|starter|vendors)\.yaml$/.test(one.file));

const handle = await createTestDb();
afterAll(() => handle.close());

test("no Vendor, Product, Identifier or feed is listed twice across the files", async () => {
  // Parsed as one file, so the parser's duplicate checks see across files.
  const vendors: unknown[] = [];
  const products: unknown[] = [];
  for (const file of files) {
    const raw = Bun.YAML.parse(await Bun.file(file).text()) as {
      vendors?: unknown[];
      products?: unknown[];
    };
    vendors.push(...(raw.vendors ?? []));
    products.push(...(raw.products ?? []));
  }
  expect(() => parseCatalog({ vendors, products }, "catalog/*.yaml")).not.toThrow();
}, 30_000); // reads every domain file, slow under a full parallel run

test("every domain Product has a description, website, Category and an exact or name Identifier", async () => {
  for (const { catalog } of domainFiles) {
    for (const product of catalog.products) {
      const tiers = product.identifiers.map((i) => matchTierFor(i.kind));
      expect({ slug: product.slug, ok: tiers.some((t) => t !== "possible") }).toEqual({
        slug: product.slug,
        ok: true,
      });
      expect(product.description).not.toBeNull();
      expect(product.website).not.toBeNull();
      expect(product.categories.length).toBeGreaterThan(0);
    }
  }
}, 30_000); // reads every domain file, slow under a full parallel run

test("the load order takes every file, each after the files it needs", () => {
  const all = [...new Bun.Glob("*.yaml").scanSync(folder)].filter((name) => name !== "export.yaml");
  const names = files.map((file) => file.slice(folder.length + 1));
  expect([...names].sort()).toEqual(all.sort());
  for (const { file } of domainFiles) {
    for (const needed of ["taxonomy.yaml", "vendors.yaml"]) {
      expect(names.indexOf(needed)).toBeLessThan(files.indexOf(file));
    }
  }
});

test("every file loads in order, and loading again changes nothing", async () => {
  // Unknown Vendors and Categories are refused by the load itself.
  const catalogs = ordered.map((one) => one.catalog);
  for (const catalog of catalogs) await loadCatalog(handle.db, catalog);
  for (const catalog of catalogs) {
    const again = await loadCatalog(handle.db, catalog);
    for (const counts of [again.vendors, again.categories, again.products]) {
      expect(counts.created + counts.updated).toBe(0);
    }
    for (const counts of [again.vendorNames, again.identifiers, again.links, again.feeds]) {
      expect(counts).toEqual({ added: 0, removed: 0 });
    }
  }
}, 120_000); // thousands of Products, loaded twice
