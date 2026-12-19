// `bun run catalog:load [file]`: validates a catalog file and loads it (ADR-0004).
import { CatalogError, loadEnv } from "@sti/core";
import { CatalogConflictError, loadCatalog } from "../catalog/load-catalog-into-db.ts";
import { readCatalogFile } from "../catalog/read-catalog-file.ts";
import { dbConfigFromEnv, openDb } from "../open-db.ts";

const file = process.argv[2] ?? "catalog/starter.yaml";
const env = loadEnv(process.env);

let catalog: Awaited<ReturnType<typeof readCatalogFile>>;
try {
  catalog = await readCatalogFile(file);
} catch (error) {
  if (error instanceof CatalogError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}

const handle = await openDb(dbConfigFromEnv(env));
try {
  await handle.migrate();
  const summary = await loadCatalog(handle.db, catalog);
  const c = summary.categories;
  const p = summary.products;
  console.log(`Loaded ${file} into ${handle.kind}:`);
  console.log(`  Categories: ${c.created} created, ${c.updated} updated, ${c.unchanged} unchanged`);
  console.log(`  Products:   ${p.created} created, ${p.updated} updated, ${p.unchanged} unchanged`);
  console.log(
    `  Identifiers +${summary.identifiers.added} -${summary.identifiers.removed}, ` +
      `feeds +${summary.feeds.added} -${summary.feeds.removed}, ` +
      `category links +${summary.links.added} -${summary.links.removed}`,
  );
} catch (error) {
  if (error instanceof CatalogConflictError) {
    console.error(`${file}: ${error.message}`);
    process.exitCode = 1;
  } else {
    throw error;
  }
} finally {
  await handle.close();
}
