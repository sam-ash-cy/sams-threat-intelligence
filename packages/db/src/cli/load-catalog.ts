// `bun run catalog:load [file]`: validates a catalog file and imports it into
// the database, the Catalog's source of truth (ADR-0017, ADR-0036). Admin-only:
// there is no HTTP route for it. `--if-empty` seeds a new database only, so a
// server start never overwrites the Catalog. `--all` (`catalog:load-all`)
// loads every file in catalog/, all of them or none.
import { CatalogError, loadEnv } from "@sti/core";
import {
  CatalogConflictError,
  type LoadSummary,
  loadCatalog,
} from "../catalog/load-catalog-into-db.ts";
import { readCatalogFile } from "../catalog/read-catalog-file.ts";
import {
  type CatalogFileToLoad,
  readCatalogFilesInLoadOrder,
} from "../catalog/read-catalog-files-in-load-order.ts";
import { catalogIsEmpty } from "../catalog/read-catalog-from-db.ts";
import { dbConfigFromEnv, openDb } from "../open-db.ts";

const args = process.argv.slice(2);
const ifEmpty = args.includes("--if-empty");
const all = args.includes("--all");
const file = args.find((a) => !a.startsWith("--")) ?? "catalog/starter.yaml";
const env = loadEnv(process.env);

let files: CatalogFileToLoad[];
try {
  files = all
    ? await readCatalogFilesInLoadOrder("catalog")
    : [{ file, catalog: await readCatalogFile(file) }];
} catch (error) {
  if (error instanceof CatalogError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}

function printSummary(file: string, kind: string, summary: LoadSummary): void {
  const c = summary.categories;
  const p = summary.products;
  const v = summary.vendors;
  console.log(`Loaded ${file} into ${kind}:`);
  console.log(
    `  Vendors:    ${v.created} created, ${v.updated} updated, ${v.unchanged} unchanged; ` +
      `names +${summary.vendorNames.added} -${summary.vendorNames.removed}`,
  );
  console.log(`  Categories: ${c.created} created, ${c.updated} updated, ${c.unchanged} unchanged`);
  console.log(`  Products:   ${p.created} created, ${p.updated} updated, ${p.unchanged} unchanged`);
  console.log(
    `  Identifiers +${summary.identifiers.added} -${summary.identifiers.removed}, ` +
      `feeds +${summary.feeds.added} -${summary.feeds.removed}, ` +
      `Category feeds +${summary.categoryFeeds.added} -${summary.categoryFeeds.removed}, ` +
      `category links +${summary.links.added} -${summary.links.removed}`,
  );
  if (summary.productsFoundByIdentifiers > 0) {
    console.log(
      `  ${summary.productsFoundByIdentifiers} Products found by their Identifiers kept their slug in the database`,
    );
  }
}

const handle = await openDb(dbConfigFromEnv(env));
let loading = file;
try {
  await handle.migrate();
  if (ifEmpty && !(await catalogIsEmpty(handle.db))) {
    console.log(
      `The Catalog in ${handle.kind} is not empty; ${all ? "catalog/" : file} not loaded (--if-empty).`,
    );
  } else {
    // One transaction, so a failed start-up seed leaves the database empty to try again.
    const summaries = await handle.db.transaction(async (tx) => {
      const loaded: [string, LoadSummary][] = [];
      for (const one of files) {
        loading = one.file;
        loaded.push([one.file, await loadCatalog(tx, one.catalog)]);
      }
      return loaded;
    });
    for (const [name, summary] of summaries) printSummary(name, handle.kind, summary);
  }
} catch (error) {
  if (error instanceof CatalogConflictError) {
    console.error(`${loading}: ${error.message}`);
    process.exitCode = 1;
  } else {
    throw error;
  }
} finally {
  await handle.close();
}
