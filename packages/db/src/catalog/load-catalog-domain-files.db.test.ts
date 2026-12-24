// The checks of ADR-0061 on every file in catalog/: they load together into an empty database.
import { afterAll, expect, test } from "bun:test";
import { matchTierFor, parseCatalog } from "@sti/core";
import { createTestDb } from "../test-database.ts";
import { loadCatalog } from "./load-catalog-into-db.ts";
import { readCatalogFile } from "./read-catalog-file.ts";

const folder = `${import.meta.dir}/../../../../catalog/`;
// Categories first, then the starter set, then the Vendors the domain files name.
const first = ["taxonomy.yaml", "starter.yaml", "vendors.yaml"];
const domainFiles = [...new Bun.Glob("*.yaml").scanSync(folder)]
  .filter((file) => !first.includes(file) && file !== "export.yaml")
  .sort();
const files = [...first, ...domainFiles];

const handle = await createTestDb();
afterAll(() => handle.close());

test("no Vendor, Product, Identifier or feed is listed twice across the files", async () => {
  // Parsed as one file, so the parser's duplicate checks see across files.
  const vendors: unknown[] = [];
  const products: unknown[] = [];
  for (const file of files) {
    const raw = Bun.YAML.parse(await Bun.file(folder + file).text()) as {
      vendors?: unknown[];
      products?: unknown[];
    };
    vendors.push(...(raw.vendors ?? []));
    products.push(...(raw.products ?? []));
  }
  expect(() => parseCatalog({ vendors, products }, "catalog/*.yaml")).not.toThrow();
});

test("every domain Product has a description, website, Category and an exact or name Identifier", async () => {
  for (const file of domainFiles) {
    for (const product of (await readCatalogFile(folder + file)).products) {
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
});

test("every file loads in order, and loading again changes nothing", async () => {
  // Unknown Vendors and Categories are refused by the load itself.
  const catalogs = await Promise.all(files.map((file) => readCatalogFile(folder + file)));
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
});
