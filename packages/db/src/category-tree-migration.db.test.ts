import { afterAll, describe, expect, test } from "bun:test";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { MIGRATIONS_DIR } from "./open-db.ts";

/** Migration 0010 (ADR-0039) from an empty database and from one at 0009 holding Categories. */

const dirs: string[] = [];
afterAll(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

/** A copy of the migrations folder holding only those up to `last`. */
async function migrationsUpTo(last: number): Promise<string> {
  const dir = await mkdtemp(`${tmpdir()}/sti-migrations-`);
  dirs.push(dir);
  await cp(MIGRATIONS_DIR, dir, { recursive: true });
  const journalFile = `${dir}/meta/_journal.json`;
  const journal = await Bun.file(journalFile).json();
  journal.entries = journal.entries.filter((e: { idx: number }) => e.idx <= last);
  await Bun.write(journalFile, JSON.stringify(journal));
  return dir;
}

async function rows<T>(db: ReturnType<typeof drizzle>, query: ReturnType<typeof sql>) {
  return (await db.execute(query)).rows as T[];
}

const categoryColumns = sql`SELECT slug, kind, active, section, featured, links, filter, description,
  (SELECT count(*)::int FROM category_parents p WHERE p.child_id = c.id) AS parents
  FROM categories c ORDER BY slug`;

describe("migration 0010: the Category tree", () => {
  test("from an empty database", async () => {
    const client = new PGlite();
    const db = drizzle({ client });
    await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
    await db.execute(sql`INSERT INTO categories (slug, name) VALUES ('cms', 'CMS')`);
    expect(await rows(db, categoryColumns)).toEqual([
      {
        slug: "cms",
        kind: "products",
        active: true,
        section: false,
        featured: false,
        links: [],
        filter: null,
        description: null,
        parents: 0,
      },
    ]);
    await client.close();
  }, 60_000); // PGlite migrations, slow under a full parallel run

  test("from 0009: existing Categories become products, active, parentless and not sections", async () => {
    const client = new PGlite();
    const db = drizzle({ client });
    await migrate(db, { migrationsFolder: await migrationsUpTo(9) });
    await db.execute(
      sql`INSERT INTO categories (slug, name, watch_all) VALUES ('cms', 'CMS', '{}'), ('wp', 'WordPress plugins', '{wordpress-plugin}')`,
    );
    await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
    const migrated = await rows<{
      slug: string;
      kind: string;
      active: boolean;
      section: boolean;
      parents: number;
    }>(db, categoryColumns);
    expect(
      migrated.map(({ slug, kind, active, section, parents }) => ({
        slug,
        kind,
        active,
        section,
        parents,
      })),
    ).toEqual([
      { slug: "cms", kind: "products", active: true, section: false, parents: 0 },
      { slug: "wp", kind: "products", active: true, section: false, parents: 0 },
    ]);
    await client.close();
  }, 60_000); // PGlite migrations, slow under a full parallel run
});
