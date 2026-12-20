import type { Catalog, Identifier } from "@sti/core";

/** One catalog-file Identifier entry, e.g. `{ cpe: "cpe:2.3:a:php:php" }` (catalog/README.md). */
function identifierEntry(identifier: Exclude<Identifier, { kind: "keyword" }>): object {
  switch (identifier.kind) {
    case "package":
      return { package: { ecosystem: identifier.ecosystem, name: identifier.name } };
    case "cpe":
      return { cpe: identifier.cpe };
    case "wordpress-plugin":
    case "wordpress-theme":
      return { [identifier.kind]: identifier.slug };
    case "github-repo":
      return { "github-repo": identifier.repo };
    case "cve-name":
      return { "cve-name": { vendor: identifier.vendor, product: identifier.product } };
  }
}

/**
 * Writes a Catalog as catalog-file YAML, the import and export format
 * (ADR-0017). `parseCatalogYaml` reads it back to the same Catalog.
 */
export function formatCatalogYaml(catalog: Catalog): string {
  const categoryName = new Map(catalog.categories.map((c) => [c.slug, c.name]));
  const file = {
    categories: catalog.categories.map((c) => ({
      name: c.name,
      slug: c.slug,
      ...(c.watchAll.length > 0 ? { "watch-all": [...c.watchAll] } : {}),
    })),
    products: catalog.products.map((p) => {
      const keywords = p.identifiers.flatMap((i) => (i.kind === "keyword" ? [i.keyword] : []));
      const identifiers = [
        ...p.identifiers.flatMap((i) => (i.kind === "keyword" ? [] : [identifierEntry(i)])),
        ...(keywords.length > 0 ? [{ keywords }] : []),
      ];
      return {
        name: p.name,
        slug: p.slug,
        ...(p.categories.length > 0
          ? { categories: p.categories.map((slug) => categoryName.get(slug) ?? slug) }
          : {}),
        ...(identifiers.length > 0 ? { identifiers } : {}),
        ...(p.feeds.length > 0 ? { feeds: [...p.feeds] } : {}),
      };
    }),
  };
  return `# Catalog exported from the database (ADR-0017). Load it with \`bun run catalog:load <file>\`.\n${Bun.YAML.stringify(file, null, 2)}\n`;
}
