import type { Catalog } from "@sti/core";
import { readCatalogFile } from "./read-catalog-file.ts";

export interface CatalogFileToLoad {
  readonly file: string;
  readonly catalog: Catalog;
}

/** The Vendor and Category slugs a file declares, and those it names without declaring. */
function declaredAndNeeded({ vendors, categories, products }: Catalog) {
  const declared = new Set([
    ...vendors.map((v) => `vendor ${v.slug}`),
    ...categories.map((c) => `category ${c.slug}`),
  ]);
  const needed = [
    ...categories.flatMap((c) => [...(c.parents ?? []).map((p) => p.slug), ...(c.related ?? [])]),
    ...products.flatMap((p) => p.categories),
  ].map((slug) => `category ${slug}`);
  for (const product of products) {
    if (product.vendor !== null) needed.push(`vendor ${product.vendor}`);
  }
  return { declared, needed: needed.filter((name) => !declared.has(name)) };
}

/**
 * Every `.yaml` Catalog file of a folder, each after all the files that declare
 * a Vendor or Category it names; otherwise by file name. `export.yaml`, what
 * `catalog:export` writes, is left out.
 */
export async function readCatalogFilesInLoadOrder(folder: string): Promise<CatalogFileToLoad[]> {
  const names = [...new Bun.Glob("*.yaml").scanSync(folder)]
    .filter((name) => name !== "export.yaml")
    .sort();
  let waiting = await Promise.all(
    names.map(async (name) => {
      const file = `${folder}/${name}`;
      const catalog = await readCatalogFile(file);
      return { file, catalog, ...declaredAndNeeded(catalog) };
    }),
  );
  const ordered: CatalogFileToLoad[] = [];
  while (waiting.length > 0) {
    const next = waiting.find((one) =>
      one.needed.every((name) =>
        waiting.every((other) => other === one || !other.declared.has(name)),
      ),
    );
    if (next === undefined) {
      const stuck = waiting.map((one) => one.file).join(", ");
      throw new Error(`Catalog files need each other, so none can load first: ${stuck}`);
    }
    ordered.push({ file: next.file, catalog: next.catalog });
    waiting = waiting.filter((one) => one !== next);
  }
  return ordered;
}
