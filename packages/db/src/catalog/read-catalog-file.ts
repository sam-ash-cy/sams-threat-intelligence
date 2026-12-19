import type { Catalog } from "@sti/core";
import { CatalogError, parseCatalog } from "@sti/core";

/** Largest catalog file accepted, a guard against a runaway or hostile file (ADR-0022). */
export const MAX_CATALOG_BYTES = 5 * 1024 * 1024;

/** Parses catalog YAML text with Bun's built-in YAML parser (ADR-0019). */
export function parseCatalogYaml(source: string, file = "<catalog>"): Catalog {
  if (source.length > MAX_CATALOG_BYTES) {
    throw new CatalogError(file, [{ at: "(file)", message: "file is too large" }]);
  }
  let raw: unknown;
  try {
    raw = Bun.YAML.parse(source);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CatalogError(file, [{ at: "(file)", message: `invalid YAML: ${message}` }]);
  }
  return parseCatalog(raw, file);
}

export async function readCatalogFile(path: string): Promise<Catalog> {
  const file = Bun.file(path);
  if (!(await file.exists())) {
    throw new CatalogError(path, [{ at: "(file)", message: "file not found" }]);
  }
  if (file.size > MAX_CATALOG_BYTES) {
    throw new CatalogError(path, [{ at: "(file)", message: "file is too large" }]);
  }
  return parseCatalogYaml(await file.text(), path);
}
