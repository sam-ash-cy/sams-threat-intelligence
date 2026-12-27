// `bun run catalog:load [file]`: validates a catalog file and imports it into
// the database, the Catalog's source of truth. Admin-only:
// there is no HTTP route for it. `--new-only` adds only the Categories, Vendors
// and Products the database lacks, so a server start picks up new catalog
// entries and never overwrites the Admin's edits. `--all` (`catalog:load-all`)
// loads every file in catalog/, all of them or none; with `--new-only`, file by file.
import { CatalogError, loadEnv } from "@sti/core";
import {
  CatalogConflictError,
  keepNewCatalogEntries,
  type LoadSummary,
  loadCatalog,
} from "../catalog/load-catalog-into-db.ts";
import { readCatalogFile } from "../catalog/read-catalog-file.ts";
import {
  type CatalogFileToLoad,
  readCatalogFilesInLoadOrder,
} from "../catalog/read-catalog-files-in-load-order.ts";
import { dbConfigFromEnv, openDb } from "../open-db.ts";

const args = process.argv.slice(2);
const newOnly = args.includes("--new-only");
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
  if (newOnly) {
    // Each file on its own, so one conflicting file never holds back the others.
    for (const one of files) {
      loading = one.file;
      try {
        const summary = await handle.db.transaction(async (tx) => {
          const fresh = await keepNewCatalogEntries(tx, one.catalog);
          const left = fresh.productsWithHeldIdentifiers;
          if (left.length > 0) {
            console.warn(
              `${one.file}: ${left.length} new Products left out, their Identifiers belong to Products in the database ` +
                `(${left.slice(0, 10).join(", ")}${left.length > 10 ? ", ..." : ""}); load them with catalog:load-all`,
            );
          }
          // The usual restart: nothing to write, so do not wait for a rebuild to let the load in.
          const { categories, vendors, products } = fresh.catalog;
          if (categories.length + vendors.length + products.length === 0) return undefined;
          return loadCatalog(tx, fresh.catalog);
        });
        if (summary === undefined) console.log(`${one.file}: nothing new`);
        else printSummary(one.file, handle.kind, summary);
      } catch (error) {
        if (!(error instanceof CatalogConflictError)) throw error;
        // At start-up the site still starts, on the Catalog it already has.
        console.warn(`Warning: ${one.file} not loaded (--new-only): ${error.message}`);
      }
    }
  } else {
    // One transaction, so a failed load leaves the database as it was.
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
