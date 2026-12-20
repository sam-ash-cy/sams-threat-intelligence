import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import type { Database } from "./open-db.ts";
import * as schema from "./schema.ts";
import { createTestDb } from "./test-database.ts";

const handle = await createTestDb();
const db: Database = handle.db;
afterAll(() => handle.close());

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE products, categories, sources, advisories RESTART IDENTITY CASCADE`,
  );
});

async function aProductRow(slug = "php") {
  const [row] = await db.insert(schema.products).values({ slug, name: slug }).returning();
  if (row === undefined) throw new Error("insert failed");
  return row;
}

/** Postgres error code (SQLSTATE) of a failed statement. */
async function sqlState(statement: Promise<unknown>): Promise<string | undefined> {
  try {
    await statement;
  } catch (error) {
    const cause = (error as { cause?: { code?: string } }).cause;
    return cause?.code ?? (error as { code?: string }).code;
  }
  return undefined;
}

/** Raw SQL rows; `execute` is typed `unknown` across both drivers. */
async function rows<T>(query: ReturnType<typeof sql>): Promise<T[]> {
  return ((await db.execute(query)) as unknown as { rows: T[] }).rows;
}

const UNIQUE = "23505";
const CHECK = "23514";
const FOREIGN_KEY = "23503";

describe("schema constraints (ADR-0020)", () => {
  test("an exact Identifier names one Product only", async () => {
    const a = await aProductRow("a");
    const b = await aProductRow("b");
    const row = { kind: "cpe" as const, value: "cpe:2.3:a:x:x", data: {} };
    await db.insert(schema.identifiers).values({ ...row, productId: a.id });
    expect(await sqlState(db.insert(schema.identifiers).values({ ...row, productId: b.id }))).toBe(
      UNIQUE,
    );
  });

  test("keywords may be shared, but not repeated on one Product", async () => {
    const a = await aProductRow("a");
    const b = await aProductRow("b");
    const row = { kind: "keyword" as const, value: "cms", data: {} };
    await db.insert(schema.identifiers).values([
      { ...row, productId: a.id },
      { ...row, productId: b.id },
    ]);
    expect(await sqlState(db.insert(schema.identifiers).values({ ...row, productId: a.id }))).toBe(
      UNIQUE,
    );
  });

  test("check constraints guard enumerated columns", async () => {
    const p = await aProductRow();
    expect(
      await sqlState(
        db.execute(
          sql`INSERT INTO identifiers (product_id, kind, value, data) VALUES (${p.id}, 'bogus', 'x', '{}')`,
        ),
      ),
    ).toBe(CHECK);
    expect(
      await sqlState(
        db.execute(sql`INSERT INTO sources (id, route) VALUES ('x', 'carrier-pigeon')`),
      ),
    ).toBe(CHECK);
    expect(
      await sqlState(
        db.insert(schema.advisories).values({ displayId: "CVE-1", title: "t", cvssScore: "10.5" }),
      ),
    ).toBe(CHECK);
    expect(
      await sqlState(
        db.execute(
          sql`INSERT INTO advisories (display_id, title, severity) VALUES ('CVE-2', 't', 'apocalyptic')`,
        ),
      ),
    ).toBe(CHECK);
  });

  test("Category kind rules: watch-all on products only, a filter on advisory-filter only, no self-parent (ADR-0039)", async () => {
    expect(
      await sqlState(
        db.execute(sql`INSERT INTO categories (slug, name, kind) VALUES ('a', 'A', 'topic')`),
      ),
    ).toBe(CHECK);
    expect(
      await sqlState(
        db
          .insert(schema.categories)
          .values({ slug: "b", name: "B", kind: "feed", watchAll: ["wordpress-plugin"] }),
      ),
    ).toBe(CHECK);
    expect(
      await sqlState(
        db.insert(schema.categories).values({ slug: "c", name: "C", filter: { cwe: [89] } }),
      ),
    ).toBe(CHECK);
    const [d] = await db.insert(schema.categories).values({ slug: "d", name: "D" }).returning();
    const id = d?.id as number;
    expect(
      await sqlState(db.insert(schema.categoryParents).values({ childId: id, parentId: id })),
    ).toBe(CHECK);
  });

  test("deleting a Product removes its links, Identifiers, feeds, Matches and Bulletins", async () => {
    const p = await aProductRow();
    const [category] = await db
      .insert(schema.categories)
      .values({ slug: "c", name: "C" })
      .returning();
    await db
      .insert(schema.productCategories)
      .values({ productId: p.id, categoryId: category?.id as number });
    const [identifier] = await db
      .insert(schema.identifiers)
      .values({ productId: p.id, kind: "cpe", value: "cpe:2.3:a:php:php", data: {} })
      .returning();
    await db
      .insert(schema.productFeeds)
      .values({ productId: p.id, url: "https://php.example.org/feed" });
    await db.insert(schema.sources).values({ id: "feed:x", route: "feed" });
    await db.insert(schema.bulletins).values({
      productId: p.id,
      sourceId: "feed:x",
      externalId: "1",
      title: "PHP 9 released",
      url: "https://php.example.org/9",
    });
    const [advisory] = await db
      .insert(schema.advisories)
      .values({ displayId: "CVE-2026-0001", title: "t" })
      .returning();
    await db.insert(schema.advisoryProducts).values({
      advisoryId: advisory?.id as number,
      productId: p.id,
      tier: "exact",
      identifierId: identifier?.id ?? null,
    });

    await db.execute(sql`DELETE FROM products WHERE id = ${p.id}`);

    const count = async (table: string) =>
      (await rows<{ n: number }>(sql`SELECT count(*)::int AS n FROM ${sql.identifier(table)}`))[0]
        ?.n;
    for (const table of [
      "product_categories",
      "identifiers",
      "product_feeds",
      "bulletins",
      "advisory_products",
    ]) {
      expect(await count(table)).toBe(0);
    }
    expect(await count("categories")).toBe(1);
    expect(await count("advisories")).toBe(1);
  });

  test("a Source Record is stored once per Source and external ID", async () => {
    await db.insert(schema.sources).values({ id: "osv", route: "aggregator" });
    const record = {
      sourceId: "osv",
      externalId: "GHSA-x",
      payload: { raw: true },
      contentHash: "h",
    };
    await db.insert(schema.sourceRecords).values(record);
    expect(await sqlState(db.insert(schema.sourceRecords).values(record))).toBe(UNIQUE);
    const [row] = await db.select().from(schema.sourceRecords);
    expect(row?.payload).toEqual({ raw: true });
  });

  test("an Alias points at one Advisory, and an Advisory needs to exist", async () => {
    const [advisory] = await db
      .insert(schema.advisories)
      .values({ displayId: "CVE-2026-0002", title: "t" })
      .returning();
    await db
      .insert(schema.aliases)
      .values({ alias: "CVE-2026-0002", advisoryId: advisory?.id as number, kind: "CVE" });
    expect(
      await sqlState(
        db
          .insert(schema.aliases)
          .values({ alias: "CVE-2026-0002", advisoryId: advisory?.id as number, kind: "CVE" }),
      ),
    ).toBe(UNIQUE);
    expect(
      await sqlState(
        db.insert(schema.aliases).values({ alias: "GHSA-x", advisoryId: 999, kind: "GHSA" }),
      ),
    ).toBe(FOREIGN_KEY);
  });

  test("timestamps are timezone-aware", async () => {
    const result = await rows<{ data_type: string }>(
      sql`SELECT DISTINCT data_type FROM information_schema.columns
          WHERE table_schema = 'public' AND data_type LIKE 'timestamp%'`,
    );
    expect(result.map((r) => r.data_type)).toEqual(["timestamp with time zone"]);
  });

  test("a Sync status must be a Coverage status", async () => {
    await db.insert(schema.sources).values({ id: "osv", route: "aggregator" });
    expect(
      await sqlState(
        db.execute(sql`INSERT INTO sync_cursors (source_id, status) VALUES ('osv', 'broken')`),
      ),
    ).toBe(CHECK);
  });
});

describe("JSONB values (jsonb-column.ts)", () => {
  test("are stored as JSON objects, arrays and strings, not as JSON text", async () => {
    const p = await aProductRow();
    await db.insert(schema.identifiers).values([
      { productId: p.id, kind: "cpe", value: "a", data: { cpe: "a" } },
      { productId: p.id, kind: "keyword", value: "b", data: ["b"] },
      { productId: p.id, kind: "keyword", value: "c", data: "c" },
    ]);
    const result = await rows<{ t: string }>(
      sql`SELECT jsonb_typeof(data) AS t FROM identifiers ORDER BY value`,
    );
    expect(result.map((r) => r.t)).toEqual(["object", "array", "string"]);
    const read = await db.select().from(schema.identifiers).orderBy(schema.identifiers.value);
    expect(read.map((r) => r.data)).toEqual([{ cpe: "a" }, ["b"], "c"]);
  });

  test("migration 0002 repairs values double-encoded by the old column type", async () => {
    const p = await aProductRow();
    await db.execute(
      sql`INSERT INTO identifiers (product_id, kind, value, data)
          VALUES (${p.id}, 'cpe', 'x', to_jsonb('{"cpe":"x"}'::text))`,
    );
    const repair = await Bun.file(
      `${import.meta.dir}/../migrations/0002_repair_double_encoded_jsonb.sql`,
    ).text();
    await db.execute(sql.raw(repair));
    const result = await rows<{ t: string; cpe: string }>(
      sql`SELECT jsonb_typeof(data) AS t, data->>'cpe' AS cpe FROM identifiers`,
    );
    expect(result).toEqual([{ t: "object", cpe: "x" }]);
  });
});
