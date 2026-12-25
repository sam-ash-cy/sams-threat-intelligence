import type { Catalog } from "@sti/core";
import { catalogToFile } from "@sti/core";

/**
 * Writes a Catalog as catalog-file YAML, the import and export format.
 * `parseCatalogYaml` reads it back to the same Catalog.
 */
export function formatCatalogYaml(catalog: Catalog): string {
  return `# Catalog exported from the database. Load it with \`bun run catalog:load <file>\`.\n${Bun.YAML.stringify(catalogToFile(catalog), null, 2)}\n`;
}
