import { describe, expect, test } from "bun:test";
import { CatalogError } from "@sti/core";
import { MAX_CATALOG_BYTES, parseCatalogYaml, readCatalogFile } from "./read-catalog-file.ts";

const STARTER = `${import.meta.dir}/../../../../catalog/starter.yaml`;
const TAXONOMY = `${import.meta.dir}/../../../../catalog/taxonomy.yaml`;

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

describe("the committed taxonomy", () => {
  // Reading it also refuses a name or slug seeded twice, a fourth level and cycles.
  test("has the brief's 29 sections, and every other Category under one", async () => {
    const catalog = await readCatalogFile(TAXONOMY);
    const sections = catalog.categories.filter((c) => c.section);
    expect(sections).toHaveLength(29);
    expect(sections.every((c) => c.parents.length === 0)).toBe(true);
    const declared = new Set(catalog.categories.map((c) => c.slug));
    for (const c of catalog.categories.filter((c) => !c.section)) {
      expect(c.parents.length).toBeGreaterThan(0);
      for (const p of c.parents) expect(declared.has(p.slug)).toBe(true);
    }
    expect(catalog.products).toEqual([]);
  });

  test("gives each entry only slug, name, kind, section, parents, a filter, featured, feeds, a description, links and related Categories", async () => {
    const raw = Bun.YAML.parse(await Bun.file(TAXONOMY).text()) as {
      categories: Record<string, unknown>[];
    };
    const allowed = new Set([
      "slug",
      "name",
      "kind",
      "section",
      "parents",
      "filter",
      "featured",
      "feeds",
      "description",
      "links",
      "related",
    ]);
    for (const entry of raw.categories) {
      expect(Object.keys(entry).filter((k) => !allowed.has(k))).toEqual([]);
      expect(entry["slug"]).toBeDefined();
    }
  });

  test("gives each starter Category a parent, under the slug it already has", async () => {
    const starter = await readCatalogFile(STARTER);
    const taxonomy = await readCatalogFile(TAXONOMY);
    for (const c of starter.categories) {
      const there = taxonomy.categories.find((t) => t.slug === c.slug);
      expect(there?.name).toBe(c.name);
      expect(there?.parents.length).toBeGreaterThan(0);
    }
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
