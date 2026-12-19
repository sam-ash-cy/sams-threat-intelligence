import { describe, expect, test } from "bun:test";
import { CatalogError } from "@sti/core";
import { MAX_CATALOG_BYTES, parseCatalogYaml, readCatalogFile } from "./read-catalog-file.ts";

const STARTER = `${import.meta.dir}/../../../../catalog/starter.yaml`;

describe("the committed starter catalog", () => {
  test("is valid and has the five testing-phase Products", async () => {
    const catalog = await readCatalogFile(STARTER);
    expect(catalog.products.map((p) => p.slug)).toEqual([
      "php",
      "wordpress",
      "elementor",
      "laravel",
      "drupal",
    ]);
    expect(catalog.categories).toHaveLength(4);
  });

  test("keeps structured Identifiers", async () => {
    const catalog = await readCatalogFile(STARTER);
    const laravel = catalog.products.find((p) => p.slug === "laravel");
    expect(laravel?.identifiers).toContainEqual({
      kind: "package",
      ecosystem: "Packagist",
      name: "laravel/framework",
    });
  });
});

describe("parseCatalogYaml", () => {
  test("reports invalid YAML as a CatalogError", () => {
    expect(() => parseCatalogYaml("products: [unclosed", "broken.yaml")).toThrow(CatalogError);
    expect(() => parseCatalogYaml("products: [unclosed", "broken.yaml")).toThrow(/broken\.yaml/);
  });

  test("parses identifier entries in YAML form", () => {
    const catalog = parseCatalogYaml(`
categories:
  - name: CMS
products:
  - name: Joomla
    categories: [CMS]
    identifiers:
      - cve-name: { vendor: Joomla!, product: Joomla! CMS }
`);
    expect(catalog.products[0]?.identifiers).toEqual([
      { kind: "cve-name", vendor: "Joomla!", product: "Joomla! CMS" },
    ]);
  });

  test("refuses oversized input", () => {
    expect(() => parseCatalogYaml(" ".repeat(MAX_CATALOG_BYTES + 1))).toThrow(/too large/);
  });

  test("reports a missing file", async () => {
    expect(readCatalogFile("/nonexistent/catalog.yaml")).rejects.toThrow(/file not found/);
  });
});
