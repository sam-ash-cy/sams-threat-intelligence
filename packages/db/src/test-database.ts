import { mkdir, readdir, rename } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { type DbHandle, MIGRATIONS_DIR, openDb } from "./open-db.ts";

/**
 * A throwaway, fully migrated PGlite database for DB tests (ADR-0021).
 *
 * Creating a PGlite instance and migrating it costs about 1.5 s, mostly initdb.
 * So the migrated data folder is dumped once into a template file, keyed by a
 * hash of the migrations, and every test database is restored from it. Workers
 * running in parallel share the file; a stale template is never reused because
 * any change to a migration changes the key.
 */

const CACHE_DIR = `${import.meta.dir}/../../../node_modules/.cache/sti-test-db`;

async function migrationsHash(): Promise<string> {
  const hasher = new Bun.CryptoHasher("sha256");
  const walk = async (dir: string): Promise<void> => {
    const entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) await walk(path);
      else hasher.update(entry.name).update(await Bun.file(path).bytes());
    }
  };
  await walk(MIGRATIONS_DIR);
  // The template's on-disk format belongs to the installed PGlite build.
  hasher.update(Bun.resolveSync("@electric-sql/pglite", import.meta.dir));
  return hasher.digest("hex").slice(0, 16);
}

async function buildTemplate(path: string): Promise<Blob> {
  const handle = await openDb({ kind: "pglite", client: new PGlite() });
  await handle.migrate();
  const client = (handle.db as unknown as { $client: PGlite }).$client;
  const dump = await client.dumpDataDir("none");
  await handle.close();
  await mkdir(CACHE_DIR, { recursive: true });
  // Write then rename, so a parallel worker never reads a half-written file.
  const tmp = `${path}.${process.pid}.${crypto.randomUUID()}.tmp`;
  await Bun.write(tmp, dump);
  await rename(tmp, path);
  return dump;
}

let template: Promise<Blob> | undefined;

function loadTemplate(): Promise<Blob> {
  template ??= (async () => {
    const path = `${CACHE_DIR}/${await migrationsHash()}.tar`;
    const file = Bun.file(path);
    if (await file.exists()) return new Blob([await file.arrayBuffer()]);
    return buildTemplate(path);
  })();
  return template;
}

/** Opens a fresh, migrated, empty in-memory database. Close it in `afterAll`. */
export async function createTestDb(): Promise<DbHandle> {
  const client = new PGlite({ loadDataDir: await loadTemplate() });
  return openDb({ kind: "pglite", client });
}
