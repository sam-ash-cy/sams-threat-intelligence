// `bun run catalog:export [file]`: writes the Catalog in the database to a
// catalog YAML file, the import and export format (ADR-0017, ADR-0036).
import { loadEnv } from "@sti/core";
import { formatCatalogYaml } from "../catalog/format-catalog-yaml.ts";
import { MAX_CATALOG_BYTES } from "../catalog/read-catalog-file.ts";
import { readCatalogFromDb } from "../catalog/read-catalog-from-db.ts";
import { dbConfigFromEnv, openDb } from "../open-db.ts";

const file = process.argv[2] ?? "catalog/export.yaml";
const env = loadEnv(process.env);

const handle = await openDb(dbConfigFromEnv(env));
try {
  await handle.migrate();
  const catalog = await readCatalogFromDb(handle.db);
  const bytes = await Bun.write(file, formatCatalogYaml(catalog));
  console.log(
    `Exported ${catalog.vendors.length} Vendors, ${catalog.categories.length} Categories and ${catalog.products.length} Products from ${handle.kind} to ${file}`,
  );
  if (bytes > MAX_CATALOG_BYTES) {
    console.warn(
      `  ${file} is larger than the ${MAX_CATALOG_BYTES / 1024 / 1024} MiB import limit: split it before loading it again`,
    );
  }
} finally {
  await handle.close();
}
